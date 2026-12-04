import React, { useMemo, useState } from 'react';
import { SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFonts } from 'expo-font';
import { Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_600SemiBold, Vazirmatn_700Bold } from '@expo-google-fonts/vazirmatn';

type ModuleKey = 'remittances' | 'brokers' | 'customers' | 'payments' | 'exchange' | 'reports' | 'balance' | 'backup';

const palette = {
  bg: '#061326', panel: '#10294D', card: '#17365F', blue: '#0789F9',
  cyan: '#16B8D4', violet: '#8065E8', teal: '#0B9E91', indigo: '#536DE8',
  purple: '#B05BD6', green: '#229B62', orange: '#D98232', text: '#F5F9FF',
  muted: '#A9BED8', border: '#315782'
};

const modules: { key: ModuleKey; title: string; icon: string; color: string; hint: string }[] = [
  { key: 'exchange', title: 'خرید و فروش ارز', icon: '💱', color: palette.cyan, hint: 'ثبت معاملات خرید و فروش ارز' },
  { key: 'remittances', title: 'حواله‌ها', icon: '💸', color: palette.violet, hint: 'ثبت و پیگیری حواله‌های ورودی و خروجی' },
  { key: 'brokers', title: 'صراف‌ها', icon: '🤝', color: palette.teal, hint: 'مدیریت حساب و بیلانس صراف‌ها' },
  { key: 'customers', title: 'مشتریان', icon: '👥', color: palette.indigo, hint: 'مدیریت حساب و بیلانس مشتریان' },
  { key: 'payments', title: 'دریافت و پرداخت', icon: '💳', color: palette.purple, hint: 'ثبت دریافت‌ها و پرداخت‌ها' },
  { key: 'reports', title: 'گزارش روزانه و ماهانه', icon: '📊', color: palette.green, hint: 'گزارش معاملات و سود و زیان' },
  { key: 'balance', title: 'بیلانس', icon: '💰', color: palette.orange, hint: 'نمایش نقدینه، طلب و بدهی‌ها' },
  { key: 'backup', title: 'پشتیبان‌گیری و امنیت', icon: '🔐', color: palette.blue, hint: 'مدیریت نسخه پشتیبان اطلاعات' }
];

const fontMap = {
  regular: 'Vazirmatn_400Regular',
  medium: 'Vazirmatn_500Medium',
  semibold: 'Vazirmatn_600SemiBold',
  bold: 'Vazirmatn_700Bold'
};

export default function App() {
  const [fontsLoaded] = useFonts({ Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_600SemiBold, Vazirmatn_700Bold });
  const [active, setActive] = useState<ModuleKey | null>(null);
  const selected = useMemo(() => modules.find(item => item.key === active), [active]);

  if (!fontsLoaded) return <SafeAreaView style={styles.safe}><Text style={styles.loading}>در حال آماده‌سازی حساب کتاب…</Text></SafeAreaView>;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={palette.bg} />
      {active && selected ? (
        <View style={styles.page}>
          <TouchableOpacity accessibilityRole="button" onPress={() => setActive(null)} style={styles.back}>
            <Text style={styles.backText}>→ بازگشت به داشبورد</Text>
          </TouchableOpacity>
          <View style={[styles.moduleIcon, { backgroundColor: selected.color }]}><Text style={styles.moduleEmoji}>{selected.icon}</Text></View>
          <Text style={styles.pageTitle}>{selected.title}</Text>
          <Text style={styles.hint}>{selected.hint}</Text>
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>نسخه React Native</Text>
            <Text style={styles.noticeText}>ساختار این بخش آماده شده است. انتقال عملیات، فرم‌ها و سوابق این ماژول از نسخه اصلی Java در مرحله‌های بعدی انجام می‌شود. اطلاعات نسخه قدیمی بدون تغییر باقی می‌ماند.</Text>
          </View>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <View style={styles.badge}><Text style={styles.badgeText}>پنل مدیریت مالی</Text></View>
            <Text style={styles.brand}>حساب کتاب</Text>
            <Text style={styles.subtitle}>مدیریت هوشمند صرافی و حواله‌جات</Text>
          </View>
          <View style={styles.summary}>
            <Text style={styles.summaryTitle}>خوش آمدید</Text>
            <Text style={styles.summaryText}>مدیریت حساب‌ها و عملیات مالی شما</Text>
          </View>
          <Text style={styles.section}>عملیات و مدیریت مالی</Text>
          <View style={styles.grid}>
            {modules.map(item => (
              <TouchableOpacity key={item.key} accessibilityRole="button" onPress={() => setActive(item.key)} style={[styles.tile, { backgroundColor: item.color }]}>
                <Text style={styles.emoji}>{item.icon}</Text>
                <Text style={styles.tileTitle}>{item.title}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.footer}>نسخه آزمایشی React Native • نسخه Java فعلی محفوظ است</Text>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.bg },
  content: { padding: 18, paddingBottom: 36 },
  header: { backgroundColor: palette.panel, borderRadius: 26, padding: 24, alignItems: 'flex-end', borderWidth: 1, borderColor: palette.border },
  badge: { backgroundColor: '#173D68', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, marginBottom: 18 },
  badgeText: { color: '#8ED6FF', fontFamily: fontMap.semibold, fontSize: 12 },
  brand: { color: palette.text, fontFamily: fontMap.bold, fontSize: 30, textAlign: 'right' },
  subtitle: { color: palette.muted, fontFamily: fontMap.regular, fontSize: 14, marginTop: 6, textAlign: 'right' },
  summary: { marginTop: 16, backgroundColor: '#0D2442', borderRadius: 20, padding: 18, borderWidth: 1, borderColor: palette.border, alignItems: 'flex-end' },
  summaryTitle: { color: palette.text, fontFamily: fontMap.semibold, fontSize: 17 },
  summaryText: { color: palette.muted, fontFamily: fontMap.regular, fontSize: 13, marginTop: 5 },
  section: { color: palette.text, fontFamily: fontMap.bold, fontSize: 18, textAlign: 'right', marginTop: 24, marginBottom: 12 },
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 },
  tile: { width: '48%', minHeight: 122, borderRadius: 22, padding: 16, justifyContent: 'space-between', alignItems: 'flex-end', borderWidth: 1, borderColor: '#FFFFFF35', elevation: 4 },
  emoji: { fontSize: 27 },
  tileTitle: { color: '#FFFFFF', fontFamily: fontMap.semibold, fontSize: 14, textAlign: 'right' },
  footer: { color: '#7894B5', fontFamily: fontMap.regular, fontSize: 11, textAlign: 'center', marginTop: 24 },
  loading: { color: palette.text, fontFamily: fontMap.medium, textAlign: 'center', marginTop: 40 },
  page: { flex: 1, padding: 20, alignItems: 'flex-end' },
  back: { alignSelf: 'flex-start', padding: 12, backgroundColor: palette.panel, borderRadius: 14 },
  backText: { color: palette.text, fontFamily: fontMap.medium },
  moduleIcon: { marginTop: 54, width: 72, height: 72, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  moduleEmoji: { fontSize: 34 },
  pageTitle: { color: palette.text, fontFamily: fontMap.bold, fontSize: 24, marginTop: 18, textAlign: 'right' },
  hint: { color: palette.muted, fontFamily: fontMap.regular, fontSize: 14, marginTop: 8, textAlign: 'right' },
  notice: { marginTop: 28, width: '100%', backgroundColor: palette.panel, padding: 18, borderRadius: 18, borderWidth: 1, borderColor: palette.border },
  noticeTitle: { color: '#8ED6FF', fontFamily: fontMap.semibold, fontSize: 16, textAlign: 'right' },
  noticeText: { color: palette.text, fontFamily: fontMap.regular, lineHeight: 26, marginTop: 8, textAlign: 'right' }
});