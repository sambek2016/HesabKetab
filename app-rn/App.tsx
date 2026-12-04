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
    CREATE TABLE IF NOT EXISTS customer_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL, remittance_id INTEGER NOT NULL DEFAULT 0, currency_code TEXT NOT NULL, amount REAL NOT NULL, description TEXT, date TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS exchange_transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, direction TEXT NOT NULL, currency_code TEXT NOT NULL, foreign_amount REAL NOT NULL, exchange_rate REAL NOT NULL, afn_amount REAL NOT NULL, customer_id INTEGER, date TEXT NOT NULL, note TEXT);
    CREATE TABLE IF NOT EXISTS payments (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER, transaction_id INTEGER, type TEXT NOT NULL, amount REAL NOT NULL, currency_code TEXT NOT NULL DEFAULT 'AFN', broker_id INTEGER DEFAULT 0, date TEXT NOT NULL, note TEXT);
    CREATE TABLE IF NOT EXISTS customer_manual_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL, currency_code TEXT NOT NULL, amount REAL NOT NULL, description TEXT, date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(customer_id) REFERENCES customers(id) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS idx_customer_manual_ledger ON customer_manual_ledger(customer_id, currency_code, date);
    CREATE TABLE IF NOT EXISTS remittances (
      id INTEGER PRIMARY KEY AUTOINCREMENT, tracking_number TEXT NOT NULL UNIQUE,
      direction TEXT NOT NULL, sender_name TEXT NOT NULL, sender_phone TEXT,
      receiver_name TEXT NOT NULL, receiver_phone TEXT, destination_country TEXT,
      destination_city TEXT, source_city TEXT, amount REAL NOT NULL,
      currency_code TEXT NOT NULL, payment_currency_code TEXT NOT NULL DEFAULT 'AFN',
      payment_amount REAL DEFAULT 0, exchange_rate REAL DEFAULT 1, fee REAL DEFAULT 0,
      fee_currency_code TEXT NOT NULL DEFAULT 'AFN', sender_customer_id INTEGER DEFAULT 0,
      receiver_customer_id INTEGER DEFAULT 0, broker_id INTEGER DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PENDING', date TEXT NOT NULL, note TEXT,
      image_path TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_remittance_date ON remittances(date);
    CREATE TABLE IF NOT EXISTS brokers (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      phone TEXT, address TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS broker_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT, broker_id INTEGER NOT NULL,
      remittance_id INTEGER NOT NULL, currency_code TEXT NOT NULL, amount REAL NOT NULL,
      description TEXT, date TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_broker_ledger ON broker_ledger(broker_id,currency_code);
    CREATE TABLE IF NOT EXISTS broker_exchange_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT, broker_id INTEGER NOT NULL,
      exchange_transaction_id INTEGER NOT NULL, currency_code TEXT NOT NULL,
      amount REAL NOT NULL, description TEXT, date TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_broker_exchange_ledger ON broker_exchange_ledger(broker_id,currency_code);
    CREATE TABLE IF NOT EXISTS broker_payment_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT, broker_id INTEGER NOT NULL,
      payment_id INTEGER NOT NULL, currency_code TEXT NOT NULL,
      amount REAL NOT NULL, description TEXT, date TEXT NOT NULL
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
       screen === 'brokers' ? <BrokersScreen onBack={() => setScreen(null)} /> :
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

type CustomerBalance = { currency_code: string; balance: number };
type CustomerEntry = { id: number; currency_code: string; amount: number; description: string | null; date: string };
function CustomersScreen({ onBack }: { onBack: () => void }) {
 const db=useSQLiteContext();
 const [customers,setCustomers]=useState<Customer[]>([]);
 const [balances,setBalances]=useState<Record<number,CustomerBalance[]>>({});
 const [query,setQuery]=useState(''); const [selected,setSelected]=useState<Customer|null>(null);
 const [addOpen,setAddOpen]=useState(false); const [entryOpen,setEntryOpen]=useState(false);
 const [name,setName]=useState(''); const [phone,setPhone]=useState(''); const [address,setAddress]=useState('');
 const [currency,setCurrency]=useState('AFN'); const [amount,setAmount]=useState(''); const [kind,setKind]=useState<'OWES_US'|'WE_OWE'>('OWES_US'); const [note,setNote]=useState('');
 const [entries,setEntries]=useState<CustomerEntry[]>([]); const [saving,setSaving]=useState(false);
 const load=useCallback(async()=>{
  setCustomers(await db.getAllAsync<Customer>('SELECT id,name,phone,address FROM customers ORDER BY id DESC'));
  const rows=await db.getAllAsync<CustomerBalance & {customer_id:number}>("SELECT customer_id,currency_code,SUM(amount) balance FROM (SELECT customer_id,currency_code,amount FROM customer_manual_ledger UNION ALL SELECT customer_id,currency_code,amount FROM customer_ledger UNION ALL SELECT customer_id,currency_code,CASE WHEN direction='BUY' THEN -foreign_amount ELSE foreign_amount END amount FROM exchange_transactions WHERE customer_id IS NOT NULL UNION ALL SELECT customer_id,currency_code,CASE WHEN type='RECEIVE' THEN -amount ELSE amount END amount FROM payments WHERE customer_id IS NOT NULL) GROUP BY customer_id,currency_code");
  const g:Record<number,CustomerBalance[]>={}; rows.forEach(x=>{(g[x.customer_id]??=[]).push({currency_code:x.currency_code,balance:x.balance});}); setBalances(g);
 },[db]);
 const loadEntries=useCallback(async(id:number)=>setEntries(await db.getAllAsync<CustomerEntry>('SELECT id,currency_code,amount,description,date FROM customer_manual_ledger WHERE customer_id=? ORDER BY id DESC',id)),[db]);
 useEffect(()=>{load();},[load]); useEffect(()=>{if(selected)loadEntries(selected.id);},[selected,loadEntries]);
 const money=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2});
 const saveCustomer=async()=>{if(!name.trim()||saving)return;setSaving(true);try{await db.runAsync('INSERT INTO customers(name,phone,address) VALUES(?,?,?)',name.trim(),phone.trim()||null,address.trim()||null);setName('');setPhone('');setAddress('');setAddOpen(false);await load();}finally{setSaving(false);}};
 const saveEntry=async()=>{const n=Number(amount.replace(/,/g,''));if(!selected||!Number.isFinite(n)||n<=0||saving)return;setSaving(true);try{const d=new Date().toISOString().slice(0,10);const v=kind==='OWES_US'?-n:n;await db.runAsync('INSERT INTO customer_manual_ledger(customer_id,currency_code,amount,description,date) VALUES(?,?,?,?,?)',selected.id,currency,v,note.trim()||(kind==='OWES_US'?'مشتری به ما بدهکار شد':'ما به مشتری بدهکار شدیم'),d);setAmount('');setNote('');setEntryOpen(false);await load();await loadEntries(selected.id);}finally{setSaving(false);}};
 const filtered=customers.filter(c=>(c.name+' '+(c.phone||'')+' '+(c.address||'')).toLowerCase().includes(query.toLowerCase().trim()));
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={()=>selected?setSelected(null):onBack()} iconColor={colors.text}/><Appbar.Content title={selected?selected.name:'مشتریان'} titleStyle={styles.appbarTitle}/>{selected?<Appbar.Action icon="cash-plus" onPress={()=>setEntryOpen(true)} iconColor={colors.text}/>:<Appbar.Action icon="account-plus-outline" onPress={()=>setAddOpen(true)} iconColor={colors.text}/>}</Appbar.Header>
  {selected?<ScrollView contentContainerStyle={styles.customerDetail}>
   <Surface style={styles.detailHero}><Avatar.Text size={56} label={selected.name.slice(0,1)} style={styles.customerAvatar}/><Text variant="titleLarge" style={styles.detailName}>{selected.name}</Text>{!!selected.phone&&<Text style={styles.customerMeta}>{selected.phone}</Text>}{!!selected.address&&<Text style={styles.customerMeta}>{selected.address}</Text>}<Divider style={styles.detailDivider}/><Text style={styles.detailSectionTitle}>ماندهٔ حساب به تفکیک ارز</Text>
    <View style={styles.balanceGrid}>{['AFN','USD','PKR','IRR','SAR','TRY'].map(code=>{const v=(balances[selected.id]||[]).find(x=>x.currency_code===code)?.balance||0;return <Surface key={code} style={styles.balanceTile}><Text style={styles.balanceCurrency}>{code}</Text><Text style={[styles.balanceValue,{color:v<0?'#FF9B9B':v>0?'#70DDB6':colors.text}]}>{money(v)}</Text><Text style={styles.balanceMeaning}>{v<0?'مشتری بدهکار است':v>0?'ما بدهکار هستیم':'تسویه'}</Text></Surface>;})}</View>
    <Button mode="contained" icon="plus" style={styles.addEntryButton} onPress={()=>setEntryOpen(true)}>ثبت بدهکاری یا بستانکاری</Button></Surface>
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>دفتر حساب و گردش‌های دستی</Text><Chip compact>{entries.length} مورد</Chip></View>
   {entries.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>گردشی ثبت نشده است.</Text></Surface>:entries.map(e=><Card key={e.id} style={styles.entryCard}><Card.Content style={styles.entryRow}><View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{e.description||'ثبت حساب'}</Text><Text style={styles.customerMeta}>{e.date} • {e.currency_code}</Text></View><Text style={[styles.entryAmount,{color:e.amount<0?'#FF9B9B':'#70DDB6'}]}>{e.amount<0?'−':'+'}{money(Math.abs(e.amount))} {e.currency_code}</Text></Card.Content></Card>)}
  </ScrollView>:<View style={styles.customerBody}><Searchbar placeholder="جستجوی نام، شماره یا آدرس" value={query} onChangeText={setQuery} style={styles.search} inputStyle={styles.searchInput}/><View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>فهرست مشتریان</Text><Chip compact>{customers.length} مشتری</Chip></View><ScrollView contentContainerStyle={styles.customerList}>
   {filtered.length===0?<Surface style={styles.empty}><Text style={styles.emptyTitle}>مشتری پیدا نشد</Text><Button onPress={()=>setAddOpen(true)}>افزودن مشتری</Button></Surface>:filtered.map(c=><Card key={c.id} style={styles.customerCard} onPress={()=>setSelected(c)}><Card.Content style={styles.customerRow}><Avatar.Text size={44} label={c.name.slice(0,1)} style={styles.customerAvatar}/><View style={styles.customerInfo}><Text style={styles.customerName}>{c.name}</Text>{!!c.phone&&<Text style={styles.customerMeta}>{c.phone}</Text>}<Text style={styles.customerMeta}>{(['AFN','USD','PKR','IRR','SAR','TRY'] as const).map(code=>{const v=(balances[c.id]||[]).find(x=>x.currency_code===code)?.balance||0;return v!==0?code+': '+money(v):'';}).filter(Boolean).join(' | ')||'حساب تسویه'}</Text></View><Icon source="chevron-left" size={22} color={colors.muted}/></Card.Content></Card>)}
  </ScrollView></View>}
  {!selected&&<FAB icon="plus" label="مشتری جدید" style={styles.fab} color="#fff" onPress={()=>setAddOpen(true)}/>}
  <Portal>
   <Dialog visible={addOpen} onDismiss={()=>setAddOpen(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>ثبت مشتری جدید</Dialog.Title><Dialog.Content><TextInput mode="outlined" label="نام مشتری *" value={name} onChangeText={setName} style={styles.formInput}/><TextInput mode="outlined" label="شماره تماس" value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.formInput}/><TextInput mode="outlined" label="آدرس" value={address} onChangeText={setAddress} style={styles.formInput}/></Dialog.Content><Dialog.Actions><Button onPress={()=>setAddOpen(false)}>انصراف</Button><Button mode="contained" onPress={saveCustomer} loading={saving} disabled={!name.trim()||saving}>ذخیره</Button></Dialog.Actions></Dialog>
   <Dialog visible={entryOpen} onDismiss={()=>setEntryOpen(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>ثبت گردش حساب</Dialog.Title><Dialog.Content><View style={styles.entryKinds}><Button compact mode={kind==='OWES_US'?'contained':'outlined'} onPress={()=>setKind('OWES_US')}>مشتری بدهکار شد</Button><Button compact mode={kind==='WE_OWE'?'contained':'outlined'} onPress={()=>setKind('WE_OWE')}>ما بدهکار شدیم</Button></View><Text style={styles.customerMeta}>انتخاب ارز</Text><View style={styles.currencyChoices}>{['AFN','USD','PKR','IRR','SAR','TRY'].map(c=><Chip key={c} selected={currency===c} onPress={()=>setCurrency(c)}>{c}</Chip>)}</View><TextInput mode="outlined" label="مبلغ" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={styles.formInput}/><TextInput mode="outlined" label="شرح / یادداشت" value={note} onChangeText={setNote} style={styles.formInput}/></Dialog.Content><Dialog.Actions><Button onPress={()=>setEntryOpen(false)}>انصراف</Button><Button mode="contained" onPress={saveEntry} loading={saving} disabled={!amount.trim()||saving}>ثبت گردش</Button></Dialog.Actions></Dialog>
  </Portal></View>;
}
type Broker = { id:number; name:string; phone:string|null; address:string|null };
type BrokerBalance = { currency_code:string; balance:number };
type BrokerEntry = { id:number; currency_code:string; amount:number; description:string|null; date:string; tracking_number:string };
function BrokersScreen({onBack}:{onBack:()=>void}) {
 const db=useSQLiteContext();
 const [brokers,setBrokers]=useState<Broker[]>([]);
 const [balances,setBalances]=useState<Record<number,BrokerBalance[]>>({});
 const [selected,setSelected]=useState<Broker|null>(null);
 const [entries,setEntries]=useState<BrokerEntry[]>([]);
 const [query,setQuery]=useState('');
 const [dialog,setDialog]=useState(false);
 const [name,setName]=useState(''); const [phone,setPhone]=useState(''); const [address,setAddress]=useState('');
 const [saving,setSaving]=useState(false);
 const currencies=['USD','AFN','PKR','IRR','SAR','TRY'];
 const money=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2});
 const load=useCallback(async()=>{
  setBrokers(await db.getAllAsync<Broker>('SELECT id,name,phone,address FROM brokers ORDER BY name COLLATE NOCASE'));
  const rows=await db.getAllAsync<BrokerBalance & {broker_id:number}>(`SELECT broker_id,currency_code,SUM(amount) balance FROM (
   SELECT broker_id,currency_code,amount FROM broker_ledger
   UNION ALL SELECT broker_id,currency_code,amount FROM broker_exchange_ledger
   UNION ALL SELECT broker_id,currency_code,amount FROM broker_payment_ledger
  ) GROUP BY broker_id,currency_code`);
  const grouped:Record<number,BrokerBalance[]>={};
  rows.forEach(r=>{(grouped[r.broker_id]??=[]).push({currency_code:r.currency_code,balance:r.balance});});
  setBalances(grouped);
 },[db]);
 const loadEntries=useCallback(async(id:number)=>{
  setEntries(await db.getAllAsync<BrokerEntry>(`SELECT id,currency_code,amount,description,date,tracking_number FROM (
   SELECT l.id,l.currency_code,l.amount,l.description,l.date,COALESCE(r.tracking_number,'') tracking_number
   FROM broker_ledger l LEFT JOIN remittances r ON r.id=l.remittance_id WHERE l.broker_id=?
   UNION ALL SELECT id,currency_code,amount,description,date,'' tracking_number FROM broker_exchange_ledger WHERE broker_id=?
   UNION ALL SELECT id,currency_code,amount,description,date,'' tracking_number FROM broker_payment_ledger WHERE broker_id=?
  ) ORDER BY date DESC,id DESC`,id,id,id));
 },[db]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{if(selected)loadEntries(selected.id);},[selected,loadEntries]);
 const save=async()=>{
  if(!name.trim()||saving)return;
  setSaving(true);
  try{
   const exists=await db.getFirstAsync<{id:number}>('SELECT id FROM brokers WHERE name=? COLLATE NOCASE',name.trim());
   if(exists){return;}
   await db.runAsync('INSERT INTO brokers(name,phone,address) VALUES(?,?,?)',name.trim(),phone.trim(),address.trim());
   setName('');setPhone('');setAddress('');setDialog(false);await load();
  }finally{setSaving(false);}
 };
 const filtered=brokers.filter(b=>(b.name+' '+(b.phone||'')+' '+(b.address||'')).toLowerCase().includes(query.toLowerCase().trim()));
 const all=currencies.map(c=>({code:c,owed:brokers.reduce((sum,b)=>sum+Math.max(0,-((balances[b.id]||[]).find(x=>x.currency_code===c)?.balance||0)),0),due:brokers.reduce((sum,b)=>sum+Math.max(0,(balances[b.id]||[]).find(x=>x.currency_code===c)?.balance||0),0)}));
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={()=>selected?setSelected(null):onBack()} iconColor={colors.text}/><Appbar.Content title={selected?selected.name:'صراف‌ها'} titleStyle={styles.appbarTitle}/>{!selected&&<Appbar.Action icon="account-plus-outline" onPress={()=>setDialog(true)} iconColor={colors.text}/>}</Appbar.Header>
  {selected?<ScrollView contentContainerStyle={styles.customerDetail}>
   <Surface style={styles.detailHero}><Avatar.Text size={56} label={selected.name.slice(0,1)} style={styles.customerAvatar}/><Text variant="titleLarge" style={styles.detailName}>{selected.name}</Text>{!!selected.phone&&<Text style={styles.customerMeta}>{selected.phone}</Text>}{!!selected.address&&<Text style={styles.customerMeta}>{selected.address}</Text>}<Divider style={styles.detailDivider}/><Text style={styles.detailSectionTitle}>مانده حساب به تفکیک ارز</Text>
    <View style={styles.balanceGrid}>{currencies.map(code=>{const v=(balances[selected.id]||[]).find(x=>x.currency_code===code)?.balance||0;return <Surface key={code} style={styles.balanceTile}><Text style={styles.balanceCurrency}>{code}</Text><Text style={[styles.balanceValue,{color:v<0?'#FF9B9B':v>0?'#70DDB6':colors.text}]}>{money(Math.abs(v))}</Text><Text style={styles.balanceMeaning}>{v<0?'صراف طلبکار است':v>0?'صراف بدهکار است':'تسویه'}</Text></Surface>;})}</View>
   </Surface>
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>دفتر حساب صراف</Text><Chip compact>{entries.length} گردش</Chip></View>
   {entries.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>هنوز گردش حسابی ثبت نشده است.</Text></Surface>:entries.map(e=><Card key={e.id} style={styles.entryCard}><Card.Content style={styles.entryRow}><View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{e.description||'گردش حساب'}</Text><Text style={styles.customerMeta}>{e.date}{e.tracking_number?' • حواله '+e.tracking_number:''} • {e.currency_code}</Text></View><Text style={[styles.entryAmount,{color:e.amount<0?'#FF9B9B':'#70DDB6'}]}>{e.amount<0?'−':'+'}{money(Math.abs(e.amount))} {e.currency_code}</Text></Card.Content></Card>)}
  </ScrollView>:<View style={styles.customerBody}>
   <Searchbar placeholder="جستجوی نام، شماره یا آدرس صراف" value={query} onChangeText={setQuery} style={styles.search} inputStyle={styles.searchInput}/>
   <Surface style={[styles.detailHero,{marginTop:14,alignItems:'stretch'}]}><Text style={styles.detailSectionTitle}>بیلانس مجموعی همه صراف‌ها</Text>{all.filter(x=>x.owed>0.000001||x.due>0.000001).map(x=><Text key={x.code} style={styles.customerMeta}>{x.code} • صراف‌ها از ما طلبکار: {money(x.owed)} | صراف‌ها به ما بدهکار: {money(x.due)}</Text>)}{all.every(x=>x.owed<0.000001&&x.due<0.000001)&&<Text style={styles.customerMeta}>همه حساب‌ها تسویه است.</Text>}</Surface>
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>فهرست صراف‌ها</Text><Chip compact>{brokers.length} صراف</Chip></View>
   <ScrollView contentContainerStyle={styles.customerList}>{filtered.length===0?<Surface style={styles.empty}><Text style={styles.emptyTitle}>صرافی پیدا نشد</Text><Button onPress={()=>setDialog(true)}>ثبت صراف</Button></Surface>:filtered.map(b=><Card key={b.id} style={styles.customerCard} onPress={()=>setSelected(b)}><Card.Content style={styles.customerRow}><Avatar.Text size={44} label={b.name.slice(0,1)} style={styles.customerAvatar}/><View style={styles.customerInfo}><Text style={styles.customerName}>{b.name}</Text>{!!b.phone&&<Text style={styles.customerMeta}>{b.phone}</Text>}<Text style={styles.customerMeta}>{currencies.map(c=>{const v=(balances[b.id]||[]).find(x=>x.currency_code===c)?.balance||0;return Math.abs(v)>0.000001?c+': '+money(Math.abs(v))+' '+(v<0?'طلبکار':'بدهکار'):'';}).filter(Boolean).join(' | ')||'حساب تسویه'}</Text></View><Icon source="chevron-left" size={22} color={colors.muted}/></Card.Content></Card>)}</ScrollView>
  </View>}
  <Portal><Dialog visible={dialog} onDismiss={()=>setDialog(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>ثبت صراف جدید</Dialog.Title><Dialog.Content><TextInput mode="outlined" label="نام صراف *" value={name} onChangeText={setName} style={styles.formInput}/><TextInput mode="outlined" label="شماره تماس" value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.formInput}/><TextInput mode="outlined" label="آدرس" value={address} onChangeText={setAddress} style={styles.formInput}/></Dialog.Content><Dialog.Actions><Button onPress={()=>setDialog(false)}>انصراف</Button><Button mode="contained" onPress={save} loading={saving} disabled={!name.trim()||saving}>ذخیره</Button></Dialog.Actions></Dialog></Portal>
 </View>;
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
  customerDetail: { padding: 16, paddingBottom: 35 },
  detailHero: { backgroundColor: colors.surface, borderRadius: 22, padding: 18, alignItems: 'center', borderWidth: 1, borderColor: colors.outline },
  detailName: { color: colors.text, marginTop: 10 },
  detailDivider: { width: '100%', marginVertical: 16, backgroundColor: colors.outline },
  detailSectionTitle: { color: colors.text, alignSelf: 'flex-end', marginBottom: 12 },
  balanceGrid: { width: '100%', flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9 },
  balanceTile: { width: '48.5%', backgroundColor: colors.surface2, borderRadius: 13, padding: 11, alignItems: 'flex-end' },
  balanceCurrency: { color: colors.muted, fontSize: 12 },
  balanceValue: { fontSize: 18, fontWeight: '700', marginTop: 5 },
  balanceMeaning: { color: colors.muted, fontSize: 11, marginTop: 3 },
  addEntryButton: { marginTop: 17, width: '100%' },
  entryCard: { backgroundColor: colors.surface, borderRadius: 15, marginBottom: 9 },
  entryRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  entryAmount: { fontWeight: '700', fontSize: 14 },
  entryKinds: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7, marginVertical: 9 },
  currencyChoices: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6, marginVertical: 8 },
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
