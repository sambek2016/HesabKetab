import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View, I18nManager, KeyboardAvoidingView, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_600SemiBold, Vazirmatn_700Bold } from '@expo-google-fonts/vazirmatn';
import { SQLiteProvider, useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import {
  MD3DarkTheme, PaperProvider, Appbar, Avatar, Button, Card, Chip, Dialog,
  Divider, FAB, Icon, Portal, Searchbar, Surface, Text, TextInput, configureFonts
} from 'react-native-paper';

I18nManager.allowRTL(true);

type ModuleKey = 'customers' | 'exchange' | 'remittances' | 'brokers' | 'payments' | 'reports' | 'balance' | 'backup';
type Customer = { id: number; name: string; phone: string | null; address: string | null };

const colors = {
  background: '#071426', surface: '#102541', surface2: '#142F50', primary: '#35A7FF',
  secondary: '#63D6E8', text: '#F4F8FF', muted: '#A9BDD5', outline: '#294B70',
  cyan: '#0B91B8', violet: '#7658C8', teal: '#087F78', indigo: '#435CC4',
  purple: '#914EB2', green: '#16835B', orange: '#B96C27', blue: '#176EB8'
};

const paperTheme = {
  ...MD3DarkTheme,
  roundness: 4,
  colors: {
    ...MD3DarkTheme.colors,
    primary: colors.primary, secondary: colors.secondary,
    background: colors.background, surface: colors.surface,
    surfaceVariant: colors.surface2, onSurface: colors.text,
    onSurfaceVariant: colors.muted, outline: colors.outline,
    elevation: { ...MD3DarkTheme.colors.elevation, level1: colors.surface, level2: colors.surface2 }
  },
  fonts: configureFonts({ config: {
    displayLarge: { fontFamily: 'Vazirmatn_700Bold' },
    displayMedium: { fontFamily: 'Vazirmatn_700Bold' },
    displaySmall: { fontFamily: 'Vazirmatn_700Bold' },
    headlineLarge: { fontFamily: 'Vazirmatn_700Bold' },
    headlineMedium: { fontFamily: 'Vazirmatn_700Bold' },
    headlineSmall: { fontFamily: 'Vazirmatn_700Bold' },
    titleLarge: { fontFamily: 'Vazirmatn_700Bold' },
    titleMedium: { fontFamily: 'Vazirmatn_600SemiBold' },
    titleSmall: { fontFamily: 'Vazirmatn_600SemiBold' },
    bodyLarge: { fontFamily: 'Vazirmatn_400Regular' },
    bodyMedium: { fontFamily: 'Vazirmatn_400Regular' },
    bodySmall: { fontFamily: 'Vazirmatn_400Regular' },
    labelLarge: { fontFamily: 'Vazirmatn_600SemiBold' },
    labelMedium: { fontFamily: 'Vazirmatn_500Medium' },
    labelSmall: { fontFamily: 'Vazirmatn_500Medium' }
  } })
};

async function initializeDatabase(db: SQLiteDatabase) {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT,
      address TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

const menuItems: { key: ModuleKey; title: string; icon: string; color: string; description: string }[] = [
  { key: 'exchange', title: 'خرید و فروش ارز', icon: 'swap-horizontal', color: colors.cyan, description: 'ثبت معاملات خرید و فروش ارز' },
  { key: 'remittances', title: 'حواله‌ها', icon: 'send', color: colors.violet, description: 'ثبت و پیگیری حواله‌های ورودی و خروجی' },
  { key: 'brokers', title: 'صراف‌ها', icon: 'handshake-outline', color: colors.teal, description: 'مدیریت حساب صراف‌ها' },
  { key: 'customers', title: 'مشتریان', icon: 'account-group', color: colors.indigo, description: 'مدیریت مشتریان و اطلاعات تماس' },
  { key: 'payments', title: 'دریافت و پرداخت', icon: 'cash-multiple', color: colors.purple, description: 'ثبت دریافت‌ها و پرداخت‌ها' },
  { key: 'reports', title: 'گزارش‌ها', icon: 'chart-box-outline', color: colors.green, description: 'گزارش روزانه، ماهانه و سود و زیان' },
  { key: 'balance', title: 'بیلانس', icon: 'scale-balance', color: colors.orange, description: 'نقدینه، طلب‌ها و بدهی‌ها' },
  { key: 'backup', title: 'پشتیبان‌گیری', icon: 'cloud-upload-outline', color: colors.blue, description: 'پشتیبان‌گیری و امنیت اطلاعات' }
];

function Root() {
  const [fontsLoaded] = useFonts({ Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_600SemiBold, Vazirmatn_700Bold });
  if (!fontsLoaded) return <View style={styles.loading}><Text>در حال آماده‌سازی حساب کتاب…</Text></View>;
  return (
    <PaperProvider theme={paperTheme}>
      <SQLiteProvider databaseName="hesab-ketab-rn.db" onInit={initializeDatabase}>
        <StatusBar style="light" backgroundColor={colors.background} />
        <AppShell />
      </SQLiteProvider>
    </PaperProvider>
  );
}

function AppShell() {
  const [screen, setScreen] = useState<ModuleKey | null>(null);
  const selected = useMemo(() => menuItems.find(x => x.key === screen), [screen]);
  return (
    <View style={styles.root}>
      {screen === 'customers' ? <CustomersScreen onBack={() => setScreen(null)} /> :
       screen && selected ? <PlaceholderScreen item={selected} onBack={() => setScreen(null)} /> :
       <Dashboard onOpen={setScreen} />}
    </View>
  );
}

function Dashboard({ onOpen }: { onOpen: (key: ModuleKey) => void }) {
  return (
    <ScrollView contentContainerStyle={styles.dashboard}>
      <Surface style={styles.hero} elevation={2}>
        <View style={styles.heroTop}>
          <Avatar.Icon size={48} icon="wallet-outline" style={styles.logo} color="#FFFFFF" />
          <Chip compact textStyle={styles.chipText} style={styles.chip}>پنل مدیریت مالی</Chip>
        </View>
        <Text variant="headlineMedium" style={styles.heroTitle}>حساب کتاب</Text>
        <Text variant="bodyMedium" style={styles.heroSubtitle}>مدیریت هوشمند صرافی و حواله‌جات</Text>
        <View style={styles.heroLine} />
        <Text variant="bodySmall" style={styles.heroFoot}>مدیریت حساب‌ها، معاملات و گزارش‌های مالی</Text>
      </Surface>

      <View style={styles.sectionHead}>
        <Text variant="titleLarge" style={styles.sectionTitle}>بخش‌های برنامه</Text>
        <Text variant="bodySmall" style={styles.sectionCaption}>برای ورود، یک بخش را انتخاب کنید</Text>
      </View>
      <View style={styles.grid}>
        {menuItems.map(item => (
          <Card key={item.key} mode="contained" style={[styles.menuCard, { backgroundColor: item.color }]} onPress={() => onOpen(item.key)}>
            <Card.Content style={styles.menuContent}>
              <View style={styles.iconBubble}><Icon source={item.icon} size={27} color="#FFFFFF" /></View>
              <Text variant="titleMedium" style={styles.menuTitle}>{item.title}</Text>
              <Text variant="bodySmall" style={styles.menuHint}>{item.description}</Text>
            </Card.Content>
          </Card>
        ))}
      </View>
      <Text variant="bodySmall" style={styles.footer}>نسخه React Native • اطلاعات نسخه Java جداگانه محفوظ است</Text>
    </ScrollView>
  );
}

function CustomersScreen({ onBack }: { onBack: () => void }) {
  const db = useSQLiteContext();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [query, setQuery] = useState('');
  const [dialogVisible, setDialogVisible] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  const loadCustomers = useCallback(async () => {
    const rows = await db.getAllAsync<Customer>('SELECT id, name, phone, address FROM customers ORDER BY id DESC');
    setCustomers(rows);
  }, [db]);
  useEffect(() => { loadCustomers(); }, [loadCustomers]);

  const filtered = customers.filter(c => [c.name, c.phone ?? '', c.address ?? ''].join(' ').includes(query.trim()));
  const saveCustomer = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await db.runAsync('INSERT INTO customers (name, phone, address) VALUES (?, ?, ?)', name.trim(), phone.trim() || null, address.trim() || null);
      setName(''); setPhone(''); setAddress(''); setDialogVisible(false);
      await loadCustomers();
    } finally { setSaving(false); }
  };

  return (
    <View style={styles.screen}>
      <Appbar.Header style={styles.appbar}>
        <Appbar.BackAction onPress={onBack} iconColor={colors.text} />
        <Appbar.Content title="مشتریان" titleStyle={styles.appbarTitle} />
        <Appbar.Action icon="account-plus-outline" onPress={() => setDialogVisible(true)} iconColor={colors.text} />
      </Appbar.Header>
      <View style={styles.customerBody}>
        <Searchbar placeholder="جستجوی نام، شماره یا آدرس" value={query} onChangeText={setQuery}
          style={styles.search} inputStyle={styles.searchInput} iconColor={colors.muted} />
        <View style={styles.customerSummary}>
          <Text variant="titleMedium" style={styles.summaryTitle}>فهرست مشتریان</Text>
          <Chip compact style={styles.countChip} textStyle={styles.countText}>{customers.length} مشتری</Chip>
        </View>
        <ScrollView contentContainerStyle={styles.customerList}>
          {filtered.length === 0 ? (
            <Surface style={styles.empty} elevation={0}>
              <Avatar.Icon size={62} icon="account-multiple-outline" style={styles.emptyIcon} color={colors.secondary} />
              <Text variant="titleMedium" style={styles.emptyTitle}>{query ? 'موردی پیدا نشد' : 'هنوز مشتری ثبت نشده است'}</Text>
              <Text variant="bodyMedium" style={styles.emptyText}>{query ? 'عبارت دیگری را جستجو کنید.' : 'با دکمه افزودن، اولین مشتری را ثبت کنید.'}</Text>
              {!query && <Button mode="contained" icon="plus" onPress={() => setDialogVisible(true)} style={styles.addFirst}>افزودن مشتری</Button>}
            </Surface>
          ) : filtered.map(customer => (
            <Card key={customer.id} mode="contained" style={styles.customerCard}>
              <Card.Content style={styles.customerRow}>
                <Avatar.Text size={44} label={customer.name.trim().slice(0, 1)} style={styles.customerAvatar} />
                <View style={styles.customerInfo}>
                  <Text variant="titleMedium" style={styles.customerName}>{customer.name}</Text>
                  {!!customer.phone && <Text variant="bodySmall" style={styles.customerMeta}>{customer.phone}</Text>}
                  {!!customer.address && <Text variant="bodySmall" style={styles.customerMeta}>{customer.address}</Text>}
                </View>
                <Icon source="chevron-left" size={22} color={colors.muted} />
              </Card.Content>
            </Card>
          ))}
        </ScrollView>
      </View>
      <FAB icon="plus" label="مشتری جدید" style={styles.fab} color="#FFFFFF" onPress={() => setDialogVisible(true)} />
      <Portal>
        <Dialog visible={dialogVisible} onDismiss={() => setDialogVisible(false)} style={styles.dialog}>
          <Dialog.Title style={styles.dialogTitle}>ثبت مشتری جدید</Dialog.Title>
          <Dialog.Content>
            <TextInput mode="outlined" label="نام مشتری *" value={name} onChangeText={setName} style={styles.formInput} textAlign="right" />
            <TextInput mode="outlined" label="شماره تماس" value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.formInput} textAlign="right" />
            <TextInput mode="outlined" label="آدرس" value={address} onChangeText={setAddress} style={styles.formInput} textAlign="right" />
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDialogVisible(false)}>انصراف</Button>
            <Button mode="contained" onPress={saveCustomer} loading={saving} disabled={!name.trim() || saving}>ذخیره مشتری</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

function PlaceholderScreen({ item, onBack }: { item: typeof menuItems[number]; onBack: () => void }) {
  return (
    <View style={styles.screen}>
      <Appbar.Header style={styles.appbar}>
        <Appbar.BackAction onPress={onBack} iconColor={colors.text} />
        <Appbar.Content title={item.title} titleStyle={styles.appbarTitle} />
      </Appbar.Header>
      <View style={styles.placeholder}>
        <Avatar.Icon size={72} icon={item.icon} style={{ backgroundColor: item.color }} color="#FFFFFF" />
        <Text variant="headlineSmall" style={styles.placeholderTitle}>{item.title}</Text>
        <Text variant="bodyMedium" style={styles.placeholderText}>این بخش در نوبت پیاده‌سازی است. ماژول‌ها به‌ترتیب تکمیل می‌شوند و نسخه اصلی Java بدون تغییر باقی می‌ماند.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  dashboard: { padding: 18, paddingBottom: 38 },
  hero: { backgroundColor: colors.surface, borderRadius: 26, padding: 22, borderWidth: 1, borderColor: colors.outline },
  heroTop: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' },
  logo: { backgroundColor: colors.primary },
  chip: { backgroundColor: '#1B4168' },
  chipText: { color: '#A8DFFF' },
  heroTitle: { color: colors.text, textAlign: 'right', marginTop: 20 },
  heroSubtitle: { color: colors.muted, textAlign: 'right', marginTop: 5 },
  heroLine: { height: 1, backgroundColor: colors.outline, marginVertical: 17 },
  heroFoot: { color: colors.secondary, textAlign: 'right' },
  sectionHead: { marginTop: 25, marginBottom: 13, alignItems: 'flex-end' },
  sectionTitle: { color: colors.text },
  sectionCaption: { color: colors.muted, marginTop: 3 },
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  menuCard: { width: '48.2%', borderRadius: 20, borderWidth: 1, borderColor: '#FFFFFF28' },
  menuContent: { minHeight: 145, alignItems: 'flex-end', justifyContent: 'space-between', paddingVertical: 16 },
  iconBubble: { width: 48, height: 48, borderRadius: 16, backgroundColor: '#FFFFFF20', alignItems: 'center', justifyContent: 'center' },
  menuTitle: { color: '#FFFFFF', textAlign: 'right', marginTop: 12 },
  menuHint: { color: '#FFFFFFD0', textAlign: 'right', marginTop: 4, lineHeight: 19 },
  footer: { color: '#7894B5', textAlign: 'center', marginTop: 25 },
  screen: { flex: 1, backgroundColor: colors.background },
  appbar: { backgroundColor: colors.background },
  appbarTitle: { color: colors.text, textAlign: 'right' },
  customerBody: { flex: 1, paddingHorizontal: 16 },
  search: { backgroundColor: colors.surface, borderRadius: 16, marginTop: 8 },
  searchInput: { color: colors.text, textAlign: 'right' },
  customerSummary: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 12 },
  summaryTitle: { color: colors.text },
  countChip: { backgroundColor: '#183C60' },
  countText: { color: '#A8DFFF' },
  customerList: { paddingBottom: 100, gap: 10 },
  customerCard: { backgroundColor: colors.surface, borderRadius: 17, borderWidth: 1, borderColor: colors.outline },
  customerRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  customerAvatar: { backgroundColor: '#1C5683' },
  customerInfo: { flex: 1, alignItems: 'flex-end' },
  customerName: { color: colors.text, textAlign: 'right' },
  customerMeta: { color: colors.muted, textAlign: 'right', marginTop: 3 },
  empty: { backgroundColor: colors.surface, borderRadius: 22, padding: 25, alignItems: 'center', marginTop: 20, borderWidth: 1, borderColor: colors.outline },
  emptyIcon: { backgroundColor: '#173C5E', marginBottom: 12 },
  emptyTitle: { color: colors.text, textAlign: 'center' },
  emptyText: { color: colors.muted, textAlign: 'center', marginTop: 6 },
  addFirst: { marginTop: 17 },
  fab: { position: 'absolute', right: 18, bottom: 22, backgroundColor: colors.primary },
  dialog: { backgroundColor: colors.surface, borderRadius: 22 },
  dialogTitle: { color: colors.text, textAlign: 'right' },
  formInput: { marginBottom: 10, backgroundColor: colors.background },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  placeholderTitle: { color: colors.text, marginTop: 18 },
  placeholderText: { color: colors.muted, textAlign: 'center', lineHeight: 27, marginTop: 10 }
});

export default Root;
