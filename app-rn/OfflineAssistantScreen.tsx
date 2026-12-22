import React, { useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform, ScrollView, TurboModuleRegistry, View, type TurboModule } from 'react-native';
import { ActivityIndicator, Appbar, Button, Card, Text, TextInput } from 'react-native-paper';
import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from 'expo-speech';
import { initLlama } from 'llama.rn';
import { createPcmLiveStream } from 'react-native-sherpa-onnx/audio';

// Use Sherpa's native STT TurboModule directly. The package's /stt JS entry imports
// download/validation, which statically imports ReactNativeFS; this app intentionally
// does not autolink that optional peer because its Codegen spec is incompatible with RN 0.81.
type SherpaSttModule = TurboModule & {
  resolveModelPath(config: { type: string; path: string }): Promise<string>;
  initializeStt(
    instanceId: string, modelDir: string, preferInt8?: boolean, modelType?: string,
    debug?: boolean, hotwordsFile?: string, hotwordsScore?: number, numThreads?: number,
    provider?: string, ruleFsts?: string, ruleFars?: string, dither?: number,
    modelOptions?: Object, modelingUnit?: string, bpeVocab?: string,
  ): Promise<{ success: boolean; error?: string }>;
  transcribeSamples(instanceId: string, samples: number[], sampleRate: number): Promise<{ text: string }>;
  unloadStt(instanceId: string): Promise<void>;
};

const sherpaStt = TurboModuleRegistry.getEnforcing<SherpaSttModule>('SherpaOnnx');

type ChatMessage = { role: 'user' | 'assistant'; content: string };
type Props = { onBack: () => void };

const MODEL_NAME = 'Qwen3-8B-Q4_K_M.gguf';
const MODEL_URL = 'https://huggingface.co/Qwen/Qwen3-8B-GGUF/resolve/main/Qwen3-8B-Q4_K_M.gguf';
const MODEL_SIZE_LABEL = '۵٫۰۳ گیگابایت';
const SYSTEM_PROMPT = [
  'تو دستیار هوشمند برنامه حساب‌کتاب هستی.',
  'همیشه به فارسی یا دری روشن و محترمانه پاسخ بده، مگر کاربر زبان دیگری بخواهد.',
  'هیچ مبلغ، مانده، سود، زیان یا اطلاعات حساب‌داری را حدس نزن.',
  'تا وقتی ابزارهای خواندن دیتابیس به تو داده نشده‌اند، صریح بگو که هنوز به اطلاعات مالی برنامه وصل نیستی.',
  'هیچ‌گاه ادعا نکن معامله‌ای ثبت، ویرایش یا حذف کرده‌ای.',
  'برای پاسخ‌های عمومی کوتاه و دقیق باش. /no_think',
].join('\n');

export default function OfflineAssistantScreen({ onBack }: Props) {
  const [modelExists, setModelExists] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [loadingModel, setLoadingModel] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [speakingMessage, setSpeakingMessage] = useState<number | null>(null);
  const [speechModelExists, setSpeechModelExists] = useState(false);
  const [speechDownloading, setSpeechDownloading] = useState(false);
  const [speechDownloadProgress, setSpeechDownloadProgress] = useState(0);
  const [speechLoading, setSpeechLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: 'سلام! من دستیار آفلاین حساب‌کتاب هستم. پس از نصب مدل می‌توانی درباره موضوعات عمومی و حساب‌کتاب به فارسی یا دری پرسش کنی. پاسخ‌ها را نیز می‌توانی با صدای گوشی بشنوی.' },
  ]);
  const contextRef = useRef<any>(null);
  const speechEngineRef = useRef<any>(null);
  const pcmRef = useRef<any>(null);
  const pcmUnsubscribeRef = useRef<(() => void) | null>(null);
  const audioSamplesRef = useRef<number[]>([]);
  const downloadRef = useRef<any>(null);
  const scrollRef = useRef<ScrollView>(null);
  const modelDirectory = (FileSystem.documentDirectory || '') + 'offline-ai/';
  const modelPath = modelDirectory + MODEL_NAME;
  const speechModelDirectory = modelDirectory + 'whisper-fa/';
  const speechModelFiles = [
    { name: 'tiny-encoder.int8.onnx', url: 'https://huggingface.co/csukuangfj/sherpa-onnx-whisper-tiny/resolve/main/tiny-encoder.int8.onnx', minSize: 8_000_000 },
    { name: 'tiny-decoder.int8.onnx', url: 'https://huggingface.co/csukuangfj/sherpa-onnx-whisper-tiny/resolve/main/tiny-decoder.int8.onnx', minSize: 50_000_000 },
    { name: 'tiny-tokens.txt', url: 'https://huggingface.co/csukuangfj/sherpa-onnx-whisper-tiny/resolve/main/tiny-tokens.txt', minSize: 300_000 },
  ];

  useEffect(() => {
    let active = true;
    void FileSystem.getInfoAsync(modelPath).then(info => {
      if (active) setModelExists(!!info.exists && (info.size || 0) > 4_000_000_000);
    }).catch(() => {});
    void Promise.all(speechModelFiles.map(async file => FileSystem.getInfoAsync(speechModelDirectory + file.name))).then(infos => {
      if (active) setSpeechModelExists(infos.every((info, index) => info.exists && (info.size || 0) >= speechModelFiles[index].minSize));
    }).catch(() => {});
    return () => {
      active = false;
      try { void contextRef.current?.release?.(); } catch {}
      void Speech.stop();
      try { void pcmRef.current?.stop?.(); } catch {}
      try { pcmUnsubscribeRef.current?.(); } catch {}
      try { void speechEngineRef.current?.destroy?.(); } catch {}
      pcmRef.current = null;
      speechEngineRef.current = null;
      contextRef.current = null;
    };
  }, []);

  const downloadModel = async () => {
    if (downloading) return;
    setError('');
    setDownloading(true);
    setDownloadProgress(0);
    try {
      if (!FileSystem.documentDirectory) throw new Error('فضای ذخیره‌سازی برنامه در دسترس نیست.');
      await FileSystem.makeDirectoryAsync(modelDirectory, { intermediates: true });
      const tempPath = modelPath + '.part';
      const oldTemp = await FileSystem.getInfoAsync(tempPath);
      if (oldTemp.exists) await FileSystem.deleteAsync(tempPath, { idempotent: true });
      const task = FileSystem.createDownloadResumable(
        MODEL_URL,
        tempPath,
        { headers: { 'Cache-Control': 'no-cache' } },
        progress => {
          const total = progress.totalBytesExpectedToWrite;
          if (total > 0) setDownloadProgress(Math.min(100, Math.round(progress.totalBytesWritten / total * 100)));
        },
      );
      downloadRef.current = task;
      const result = await task.downloadAsync();
      downloadRef.current = null;
      if (!result || result.status < 200 || result.status >= 300) throw new Error('دریافت فایل مدل کامل نشد.');
      const info = await FileSystem.getInfoAsync(tempPath);
      if (!info.exists || (info.size || 0) < 4_000_000_000) throw new Error('حجم فایل دریافت‌شده درست نیست؛ لطفاً دوباره تلاش کن.');
      await FileSystem.moveAsync({ from: tempPath, to: modelPath });
      setModelExists(true);
      setDownloadProgress(100);
    } catch (e: any) {
      setError(e?.message || 'دریافت مدل ناموفق بود. اتصال اینترنت و فضای خالی گوشی را بررسی کن.');
    } finally {
      downloadRef.current = null;
      setDownloading(false);
    }
  };

  const loadModel = async () => {
    if (loadingModel || ready) return;
    setError('');
    setLoadingModel(true);
    try {
      const info = await FileSystem.getInfoAsync(modelPath);
      if (!info.exists) throw new Error('ابتدا باید مدل را دریافت کنی.');
      const context = await initLlama({
        model: modelPath,
        n_ctx: 4096,
        n_batch: 256,
        n_gpu_layers: 0,
        use_mlock: false,
      });
      contextRef.current = context;
      setReady(true);
      setMessages(prev => [...prev, { role: 'assistant', content: 'مدل Qwen3-8B با موفقیت روی گوشی بارگذاری شد. اکنون می‌توانی بدون اینترنت گفتگو کنی.' }]);
    } catch (e: any) {
      setError(e?.message || 'بارگذاری مدل روی این گوشی ناموفق بود.');
      setReady(false);
    } finally {
      setLoadingModel(false);
    }
  };


  const downloadSpeechModel = async () => {
    if (speechDownloading) return;
    setSpeechDownloading(true);
    setSpeechDownloadProgress(0);
    setError('');
    try {
      await FileSystem.makeDirectoryAsync(speechModelDirectory, { intermediates: true });
      let completedBytes = 0;
      const totalExpected = 100_000_000;
      for (let i = 0; i < speechModelFiles.length; i += 1) {
        const file = speechModelFiles[i];
        const target = speechModelDirectory + file.name;
        const existing = await FileSystem.getInfoAsync(target);
        if (existing.exists && (existing.size || 0) >= file.minSize) {
          completedBytes += file.minSize;
          continue;
        }
        const temp = target + '.part';
        const stale = await FileSystem.getInfoAsync(temp);
        if (stale.exists) await FileSystem.deleteAsync(temp, { idempotent: true });
        const task = FileSystem.createDownloadResumable(file.url, temp, {}, progress => {
          const ratio = progress.totalBytesExpectedToWrite > 0
            ? progress.totalBytesWritten / progress.totalBytesExpectedToWrite : 0;
          setSpeechDownloadProgress(Math.min(99, Math.round((completedBytes + file.minSize * ratio) / totalExpected * 100)));
        });
        const result = await task.downloadAsync();
        if (!result || result.status < 200 || result.status >= 300) throw new Error('دریافت فایل تشخیص گفتار کامل نشد.');
        const info = await FileSystem.getInfoAsync(temp);
        if (!info.exists || (info.size || 0) < file.minSize) throw new Error('یکی از فایل‌های مدل صوتی ناقص دریافت شد.');
        await FileSystem.moveAsync({ from: temp, to: target });
        completedBytes += file.minSize;
        setSpeechDownloadProgress(Math.min(99, Math.round(completedBytes / totalExpected * 100)));
      }
      setSpeechModelExists(true);
      setSpeechDownloadProgress(100);
    } catch (e: any) {
      setError(e?.message || 'دریافت مدل تشخیص گفتار ناموفق بود.');
    } finally {
      setSpeechDownloading(false);
    }
  };

  const startVoiceInput = async () => {
    if (recording || transcribing || speechLoading) return;
    setError('');
    try {
      if (Platform.OS === 'android') {
        const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
        if (permission !== PermissionsAndroid.RESULTS.GRANTED) throw new Error('برای استفاده از میکروفون باید اجازه ضبط صدا را بدهی.');
      }
      if (!speechModelExists) throw new Error('ابتدا مدل تشخیص گفتار فارسی را دریافت کن.');
      setSpeechLoading(true);
      if (!speechEngineRef.current) {
        const instanceId = 'offline-assistant-whisper';
        const nativeModelPath = await sherpaStt.resolveModelPath({ type: 'file', path: speechModelDirectory });
        const initialized = await sherpaStt.initializeStt(
          instanceId,
          nativeModelPath,
          true,
          'whisper',
          false,
          undefined,
          undefined,
          4,
          undefined,
          undefined,
          undefined,
          undefined,
          { whisper: { language: 'fa', task: 'transcribe' } },
        );
        if (!initialized.success) throw new Error(initialized.error || 'راه‌اندازی مدل تشخیص گفتار ناموفق بود.');
        speechEngineRef.current = {
          transcribeSamples: (samples: number[], sampleRate: number) => sherpaStt.transcribeSamples(instanceId, samples, sampleRate),
          destroy: () => sherpaStt.unloadStt(instanceId),
        };
      }
      setSpeechLoading(false);
      audioSamplesRef.current = [];
      const pcm = createPcmLiveStream({ sampleRate: 16000, channelCount: 1 });
      pcmRef.current = pcm;
      pcmUnsubscribeRef.current = pcm.onData((samples: Float32Array) => {
        const remaining = 60 * 16000 - audioSamplesRef.current.length;
        if (remaining > 0) audioSamplesRef.current.push(...Array.from(samples.slice(0, remaining)));
      });
      pcm.onError((message: string) => setError('خطای میکروفون: ' + message));
      await pcm.start();
      setRecording(true);
    } catch (e: any) {
      setSpeechLoading(false);
      setRecording(false);
      setError(e?.message || 'شروع ضبط صدا ممکن نشد.');
    }
  };

  const stopVoiceInput = async () => {
    if (!recording || transcribing) return;
    setRecording(false);
    setTranscribing(true);
    try {
      await pcmRef.current?.stop?.();
      pcmUnsubscribeRef.current?.();
      pcmUnsubscribeRef.current = null;
      pcmRef.current = null;
      const samples = audioSamplesRef.current;
      audioSamplesRef.current = [];
      if (samples.length < 8000) throw new Error('صدای ضبط‌شده کوتاه یا خالی است؛ دوباره صحبت کن.');
      const result = await speechEngineRef.current.transcribeSamples(samples, 16000);
      const transcript = (result.text || '').trim();
      if (!transcript) throw new Error('گفتار تشخیص داده نشد. نزدیک‌تر و واضح‌تر صحبت کن.');
      setDraft(current => current.trim() ? current.trim() + ' ' + transcript : transcript);
    } catch (e: any) {
      setError(e?.message || 'تبدیل صدا به متن ناموفق بود.');
    } finally {
      setTranscribing(false);
    }
  };

  const speakMessage = async (content: string, index: number) => {
    const text = content.trim();
    if (!text) return;
    try {
      await Speech.stop();
      const voices = await Speech.getAvailableVoicesAsync();
      const offlinePersianVoice = voices.find(voice => /^fa([_-]|$)/i.test(voice.language) && !voice.networkConnectionRequired);
      if (!offlinePersianVoice) {
        setError('صدای فارسی آفلاین روی گوشی پیدا نشد. از تنظیمات تبدیل متن به گفتار، صدای فارسی را دریافت و نصب کن.');
        return;
      }
      setSpeakingMessage(index);
      Speech.speak(text, {
        voice: offlinePersianVoice.identifier,
        rate: 0.9,
        onDone: () => setSpeakingMessage(null),
        onStopped: () => setSpeakingMessage(null),
        onError: () => setSpeakingMessage(null),
      });
    } catch (e: any) {
      setSpeakingMessage(null);
      setError('پخش صدا ممکن نشد. صدای فارسی را در تنظیمات تبدیل متن به گفتار گوشی بررسی کن.');
    }
  };

  const sendMessage = async () => {
    const question = draft.trim();
    if (!question || !contextRef.current || busy) return;
    setDraft('');
    setError('');
    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: question }, { role: 'assistant', content: '' }];
    setMessages(nextMessages);
    setBusy(true);
    try {
      const result = await contextRef.current.completion({
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          ...nextMessages.filter(x => x.content.trim()).slice(-10).map(x => ({ role: x.role, content: x.content })),
        ],
        n_predict: 512,
        temperature: 0.4,
        top_k: 20,
        top_p: 0.8,
        stop: ['<|im_end|>', '<|endoftext|>', '<|end|>'],
      }, (data: any) => {
        if (data?.token) setMessages(current => {
          const copy = [...current];
          const last = copy[copy.length - 1];
          if (last?.role === 'assistant') copy[copy.length - 1] = { ...last, content: last.content + data.token };
          return copy;
        });
      });
      setMessages(current => {
        const copy = [...current];
        const last = copy[copy.length - 1];
        if (last?.role === 'assistant') copy[copy.length - 1] = { ...last, content: result.text || last.content || 'پاسخی تولید نشد.' };
        return copy;
      });
    } catch (e: any) {
      setError(e?.message || 'تولید پاسخ با خطا روبه‌رو شد.');
      setMessages(current => current.filter((m, i) => !(i === current.length - 1 && m.role === 'assistant' && !m.content)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#F2F5F9' }}>
      <Appbar.Header>
        <Appbar.BackAction onPress={onBack} />
        <Appbar.Content title="دستیار هوشمند آفلاین" titleStyle={{ textAlign: 'right' }} />
      </Appbar.Header>
      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, gap: 12 }} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}>
        <Card>
          <Card.Content style={{ gap: 10 }}>
            <Text variant="titleMedium" style={{ textAlign: 'right' }}>مدل Qwen3-8B</Text>
            <Text style={{ textAlign: 'right', lineHeight: 23 }}>
              برای اولین استفاده، فایل مدل باید یک‌بار دریافت شود. پس از آن، پاسخ‌گویی مدل روی همین گوشی و بدون اینترنت انجام می‌شود.
            </Text>
            <Text variant="bodySmall" style={{ textAlign: 'right', color: '#64748B' }}>حجم تقریبی: {MODEL_SIZE_LABEL} · فضای خالی پیشنهادی: حداقل ۸ گیگابایت</Text>
            {!modelExists ? (
              <Button mode="contained" icon="download" loading={downloading} disabled={downloading} onPress={downloadModel}>دریافت مدل</Button>
            ) : (
              <Button mode="contained" icon="check-circle" disabled={ready || loadingModel} loading={loadingModel} onPress={loadModel}>
                {ready ? 'مدل آماده است' : 'بارگذاری مدل روی گوشی'}
              </Button>
            )}
            {downloading && <View style={{ gap: 6 }}>
              <Text style={{ textAlign: 'center' }}>{downloadProgress}٪</Text>
              <View style={{ height: 7, borderRadius: 8, backgroundColor: '#D7E0EA', overflow: 'hidden' }}>
                <View style={{ height: 7, width: downloadProgress + '%', backgroundColor: '#087E8B' }} />
              </View>
              <Text variant="bodySmall" style={{ textAlign: 'right' }}>دانلود چند گیگابایتی است؛ تا پایان دریافت، برنامه را نبند.</Text>
            </View>}
            {loadingModel && <ActivityIndicator />}
          </Card.Content>
        </Card>

        <Card>
          <Card.Content style={{ gap: 10 }}>
            <Text variant="titleMedium" style={{ textAlign: 'right' }}>گفتگوی صوتی آفلاین</Text>
            <Text style={{ textAlign: 'right', lineHeight: 23 }}>
              مدل تشخیص گفتار چندزبانه Whisper Tiny را یک‌بار دریافت کن. سپس با دکمه ضبط، فارسی یا دری صحبت کن؛ متن تشخیص‌داده‌شده در کادر پیام قرار می‌گیرد و می‌توانی آن را ارسال کنی.
            </Text>
            <Text variant="bodySmall" style={{ textAlign: 'right', color: '#64748B' }}>حجم مدل گفتار حدود ۱۰۰ مگابایت است. برای شنیدن پاسخ آفلاین، صدای فارسی گوشی نیز باید نصب باشد.</Text>
            {!speechModelExists ? (
              <Button mode="outlined" icon="download" loading={speechDownloading} disabled={speechDownloading} onPress={downloadSpeechModel}>دریافت مدل تشخیص گفتار</Button>
            ) : (
              <Text style={{ textAlign: 'right', color: '#087E8B' }}>مدل تشخیص گفتار فارسی آماده است.</Text>
            )}
            {speechDownloading && <View style={{ gap: 6 }}>
              <Text style={{ textAlign: 'center' }}>{speechDownloadProgress}٪</Text>
              <View style={{ height: 7, borderRadius: 8, backgroundColor: '#D7E0EA', overflow: 'hidden' }}>
                <View style={{ height: 7, width: speechDownloadProgress + '%', backgroundColor: '#087E8B' }} />
              </View>
            </View>}
            <Button mode={recording ? 'contained' : 'outlined'} icon={recording ? 'stop' : 'microphone'} buttonColor={recording ? '#B42318' : undefined} textColor={recording ? '#FFFFFF' : undefined} loading={speechLoading || transcribing} disabled={!speechModelExists || speechDownloading || speechLoading || transcribing} onPress={() => void (recording ? stopVoiceInput() : startVoiceInput())}>
              {recording ? 'پایان ضبط و تبدیل گفتار' : transcribing ? 'در حال تشخیص گفتار…' : speechLoading ? 'آماده‌سازی مدل صوتی…' : 'شروع ضبط صدا'}
            </Button>
            <Text variant="bodySmall" style={{ textAlign: 'right', color: '#64748B' }}>هر نوبت ضبط حداکثر ۶۰ ثانیه است. صدا برای تشخیص روی خود گوشی پردازش می‌شود و به سرور ارسال نمی‌شود.</Text>
          </Card.Content>
        </Card>
        <Card>
          <Card.Content style={{ gap: 10 }}>
            <Text variant="titleSmall" style={{ textAlign: 'right' }}>گفتگو</Text>
            {messages.map((message, index) => (
              <View key={index} style={{ alignSelf: message.role === 'user' ? 'flex-start' : 'stretch', maxWidth: '96%', backgroundColor: message.role === 'user' ? '#E0ECF8' : '#FFFFFF', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#DCE5EF' }}>
                <Text style={{ textAlign: 'right', lineHeight: 25 }}>{message.content || (busy ? 'در حال فکر کردن…' : '')}</Text>
                {message.role === 'assistant' && !!message.content.trim() && <Button compact mode="text" icon={speakingMessage === index ? 'volume-high' : 'volume-medium'} onPress={() => void speakMessage(message.content, index)}>
                  {speakingMessage === index ? 'در حال پخش صدا' : 'شنیدن پاسخ'}
                </Button>}
              </View>
            ))}
            {!ready && <Text variant="bodySmall" style={{ textAlign: 'right', color: '#64748B' }}>برای گفتگو ابتدا مدل را دریافت و بارگذاری کن.</Text>}
            <TextInput mode="outlined" value={draft} onChangeText={setDraft} placeholder="سؤالت را به فارسی یا دری بنویس…" multiline disabled={!ready || busy} />
            <Button mode="contained" icon="send" onPress={sendMessage} disabled={!ready || !draft.trim() || busy} loading={busy}>ارسال پرسش</Button>
          </Card.Content>
        </Card>
        <Card>
          <Card.Content>
            <Text variant="bodySmall" style={{ textAlign: 'right', color: '#64748B', lineHeight: 22 }}>
              گفتگو و تولید پاسخ به‌صورت محلی انجام می‌شود. پخش پاسخ از صدای فارسی نصب‌شده روی گوشی استفاده می‌کند؛ برای گفتگوی صوتی دوطرفه، تشخیص گفتار آفلاین و سازگار با زبان فارسی/دری باید جداگانه روی دستگاه آزمایش شود. اتصال امن و فقط‌خواندنی به گزارش‌ها و محاسبات واقعی حساب‌داری در مرحله بعد افزوده خواهد شد؛ مدل اجازه ثبت یا تغییر معاملات را ندارد.
            </Text>
          </Card.Content>
        </Card>
        {!!error && <Text style={{ color: '#B42318', textAlign: 'right' }}>{error}</Text>}
      </ScrollView>
    </View>
  );
}
