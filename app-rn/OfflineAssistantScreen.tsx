import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { ActivityIndicator, Appbar, Button, Card, Text, TextInput } from 'react-native-paper';
import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from 'expo-speech';
import { initLlama } from 'llama.rn';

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
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: 'سلام! من دستیار آفلاین حساب‌کتاب هستم. پس از نصب مدل می‌توانی درباره موضوعات عمومی و حساب‌کتاب به فارسی یا دری پرسش کنی. پاسخ‌ها را نیز می‌توانی با صدای گوشی بشنوی.' },
  ]);
  const contextRef = useRef<any>(null);
  const downloadRef = useRef<any>(null);
  const scrollRef = useRef<ScrollView>(null);
  const modelDirectory = (FileSystem.documentDirectory || '') + 'offline-ai/';
  const modelPath = modelDirectory + MODEL_NAME;

  useEffect(() => {
    let active = true;
    void FileSystem.getInfoAsync(modelPath).then(info => {
      if (active) setModelExists(!!info.exists && (info.size || 0) > 4_000_000_000);
    }).catch(() => {});
    return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#FFFFFF' }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
        <Appbar.Header style={{ backgroundColor: '#FFFFFF', elevation: 0 }}>
          <Appbar.BackAction onPress={onBack} />
          <Appbar.Content
            title="دستیار هوشمند"
            subtitle={ready ? 'Qwen3 · آماده و آفلاین' : 'مدل آفلاین Qwen3'}
            titleStyle={{ textAlign: 'right', fontWeight: '700' }}
            subtitleStyle={{ textAlign: 'right' }}
          />
        </Appbar.Header>

        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 20, flexGrow: 1, gap: 18 }}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {!ready && (
            <Card mode="outlined" style={{ borderColor: '#DCE5EF', backgroundColor: '#F8FAFC' }}>
              <Card.Content style={{ gap: 10 }}>
                <Text variant="titleMedium" style={{ textAlign: 'right', fontWeight: '700' }}>راه‌اندازی دستیار آفلاین</Text>
                <Text style={{ textAlign: 'right', lineHeight: 23 }}>
                  برای شروع گفتگو، مدل Qwen3 را یک‌بار دریافت و سپس روی گوشی بارگذاری کن. بعد از آن برای گفتگو به اینترنت نیاز نیست.
                </Text>
                <Text variant="bodySmall" style={{ textAlign: 'right', color: '#64748B' }}>حجم مدل: {MODEL_SIZE_LABEL} · فضای خالی پیشنهادی: حداقل ۸ گیگابایت</Text>
                {!modelExists ? (
                  <Button mode="contained" icon="download" loading={downloading} disabled={downloading} onPress={downloadModel}>دریافت مدل هوش مصنوعی</Button>
                ) : (
                  <Button mode="contained" icon="play-circle" disabled={loadingModel} loading={loadingModel} onPress={loadModel}>بارگذاری مدل و شروع گفتگو</Button>
                )}
                {downloading && (
                  <View style={{ gap: 6 }}>
                    <Text style={{ textAlign: 'center' }}>{downloadProgress}٪</Text>
                    <View style={{ height: 7, borderRadius: 8, backgroundColor: '#D7E0EA', overflow: 'hidden' }}>
                      <View style={{ height: 7, width: downloadProgress + '%', backgroundColor: '#087E8B' }} />
                    </View>
                    <Text variant="bodySmall" style={{ textAlign: 'right' }}>دانلود چند گیگابایتی است؛ تا پایان دریافت، برنامه را نبند.</Text>
                  </View>
                )}
                {loadingModel && <ActivityIndicator />}
              </Card.Content>
            </Card>
          )}

          {!ready && (
            <View style={{ alignItems: 'center', paddingVertical: 22, gap: 8 }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: '#E8F1F8', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 30 }}>✦</Text>
              </View>
              <Text variant="titleLarge" style={{ fontWeight: '700', textAlign: 'center' }}>چه کمکی از دستم برمی‌آید؟</Text>
              <Text style={{ color: '#64748B', textAlign: 'center', lineHeight: 22 }}>پس از آماده‌شدن مدل، پرسشت را به فارسی، دری یا انگلیسی بنویس.</Text>
            </View>
          )}

          {messages.map((message, index) => (
            <View
              key={index}
              style={{
                alignSelf: message.role === 'user' ? 'flex-start' : 'stretch',
                maxWidth: message.role === 'user' ? '88%' : '100%',
                backgroundColor: message.role === 'user' ? '#EEF2F6' : '#FFFFFF',
                paddingVertical: 10,
                paddingHorizontal: message.role === 'user' ? 14 : 2,
                borderRadius: 18,
                gap: 4,
              }}
            >
              <Text style={{ textAlign: 'right', lineHeight: 27, fontSize: 15 }}>
                {message.content || (busy ? 'در حال فکر کردن…' : '')}
              </Text>
              {message.role === 'assistant' && !!message.content.trim() && (
                <View style={{ alignSelf: 'flex-end', marginTop: 2 }}>
                  <Button
                    compact
                    mode="text"
                    icon={speakingMessage === index ? 'volume-high' : 'volume-medium'}
                    onPress={() => void speakMessage(message.content, index)}
                  >
                    {speakingMessage === index ? 'در حال پخش' : 'پخش صوتی'}
                  </Button>
                </View>
              )}
            </View>
          ))}
          {busy && <ActivityIndicator style={{ alignSelf: 'flex-end' }} />}
          {!!error && <Text style={{ color: '#B42318', textAlign: 'right', lineHeight: 22 }}>{error}</Text>}
        </ScrollView>

        <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: Platform.OS === 'android' ? 8 : 12, borderTopWidth: 1, borderTopColor: '#EEF0F2', backgroundColor: '#FFFFFF', gap: 7 }}>
          {!ready && (
            <Text variant="bodySmall" style={{ textAlign: 'center', color: '#64748B' }}>
              برای نوشتن پیام، ابتدا مدل را دریافت و بارگذاری کن.
            </Text>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderWidth: 1, borderColor: '#D5DADF', borderRadius: 26, paddingLeft: 6, paddingRight: 12, paddingVertical: 5, backgroundColor: '#FFFFFF' }}>
            <Button
              compact
              mode="contained"
              icon="arrow-up"
              onPress={sendMessage}
              disabled={!ready || !draft.trim() || busy}
              loading={busy}
              style={{ borderRadius: 22, minWidth: 42 }}
              contentStyle={{ height: 42 }}
            />
            <TextInput
              mode="flat"
              value={draft}
              onChangeText={setDraft}
              placeholder="پیامت را بنویس…"
              multiline
              disabled={!ready || busy}
              underlineColor="transparent"
              activeUnderlineColor="transparent"
              style={{ flex: 1, maxHeight: 120, backgroundColor: 'transparent', textAlign: 'right' }}
              contentStyle={{ textAlign: 'right', paddingTop: 9, paddingBottom: 8 }}
              onSubmitEditing={() => { if (ready && draft.trim() && !busy) void sendMessage(); }}
            />
          </View>
          <Text variant="bodySmall" style={{ textAlign: 'center', color: '#94A3B8', fontSize: 11 }}>
            پاسخ‌ها روی گوشی تولید می‌شوند · ورودی صوتی فعلاً غیرفعال است · پخش پاسخ فارسی آفلاین
          </Text>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
