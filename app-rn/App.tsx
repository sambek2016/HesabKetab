import OfflineAssistantScreen from './OfflineAssistantScreen';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { strToU8, zipSync } from 'fflate';
import { type LayoutChangeEvent, ScrollView as RNScrollView, RefreshControl as RNRefreshControl, StyleSheet, View as RNView, Image, I18nManager, KeyboardAvoidingView, Platform, Alert as NativeAlert, Share, AppState, BackHandler, StatusBar as RNStatusBar, Animated, Easing, PanResponder, Modal, Pressable } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { decode as decodeBase64 } from 'base64-arraybuffer';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import { supabase, isSupabaseConfigured } from './supabase';
import { runBidirectionalSync } from './sync-orchestrator';
import { calculateWeightedFxProfit, calculateDailySystemClosing, calculateCounterAmount } from './accounting';
import { useFonts } from 'expo-font';
import { Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_600SemiBold, Vazirmatn_700Bold } from '@expo-google-fonts/vazirmatn';
import { SQLiteProvider, useSQLiteContext, openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import {
  MD3DarkTheme, MD3LightTheme, PaperProvider, Appbar as PaperAppbar, Avatar, Button as PaperButton, Card, Chip as PaperChip, Dialog as PaperDialog,
  Divider, FAB as PaperFAB, Icon, IconButton, Portal, Searchbar as PaperSearchbar, Surface, Text as PaperText, TextInput as PaperTextInput, configureFonts
} from 'react-native-paper';

I18nManager.allowRTL(true);

Notifications.setNotificationHandler({handleNotification:async()=>({shouldPlaySound:true,shouldSetBadge:false,shouldShowBanner:true,shouldShowList:true})});

const AuthActionsContext = createContext<(() => Promise<void>) | null>(null);
const CloudSyncContext = createContext<(() => Promise<boolean>) | null>(null);
type AppearanceApi={mode:'dark'|'light';language:'fa'|'en';setMode:(v:'dark'|'light')=>Promise<void>;setLanguage:(v:'fa'|'en')=>Promise<void>};
const AppearanceContext=createContext<AppearanceApi|null>(null);
let activeLanguage:'fa'|'en'='fa';
const lightPalette={background:'#F2F5F9',surface:'#FFFFFF',surface2:'#E8EEF5',primary:'#1769AA',secondary:'#087E8B',text:'#172435',muted:'#536579',outline:'#C6D1DD'};
const darkPalette={background:'#071426',surface:'#102541',surface2:'#142F50',primary:'#35A7FF',secondary:'#63D6E8',text:'#F4F8FF',muted:'#A9BDD5',outline:'#294B70'};
function useAppearance(){const v=useContext(AppearanceContext);if(!v)throw new Error('تنظیمات ظاهر در دسترس نیست');return v;}
function SectionInfoTitle({title,description}:{title:string;description:string}){
 return <View style={{alignSelf:'stretch',flexDirection:'row-reverse',alignItems:'center',gap:2}}>
  <PaperText variant="titleMedium" style={{color:'#FFFFFF',textAlign:'right',flexShrink:1,fontWeight:'800'}}>{title}</PaperText>
  <DescriptionInfoButton title={title} description={description}/>
 </View>;
}

function DescriptionInfoButton({title,description}:{title:string;description:string}){
 const [visible,setVisible]=useState(false);
 const {mode}=useAppearance();
 const dialogColors=mode==='dark'?darkPalette:lightPalette;
 return <>
  <IconButton icon="information-outline" size={19} iconColor={dialogColors.secondary} onPress={()=>setVisible(true)} accessibilityLabel="نمایش توضیحات"/>
  <Portal>
   <PaperDialog visible={visible} onDismiss={()=>setVisible(false)} style={{backgroundColor:dialogColors.surface}}>
    <PaperDialog.Title style={{color:dialogColors.text,textAlign:'right'}}>{title}</PaperDialog.Title>
    <PaperDialog.Content><PaperText style={{color:dialogColors.text,textAlign:'right',lineHeight:25}}>{description}</PaperText></PaperDialog.Content>
    <PaperDialog.Actions><PaperButton onPress={()=>setVisible(false)}>فهمیدم</PaperButton></PaperDialog.Actions>
   </PaperDialog>
  </Portal>
 </>;
}

const englishText:Record<string,string>={
['انتقال اطلاعات نسخه قدیمی Java']:'Import data from the old Java app',
['فایل پشتیبان DB که از برنامه Java گرفته‌ای انتخاب کن. اطلاعات موجود حذف نمی‌شود؛ مشتریان، صرافان، حواله‌ها، دریافت‌وپرداخت‌ها، خریدوفروش ارز و دفترکل‌ها به اطلاعات فعلی اضافه می‌شوند. موارد تکراری صراف و شماره حواله دوباره وارد نمی‌شوند.']:'Select the DB backup exported from the Java app. Existing data will not be deleted. Customers, brokers, remittances, payments, exchange transactions and ledgers will be added to the current data. Duplicate brokers and remittance numbers will not be imported again.',
['قبل از انتقال، از برنامه جدید نیز پشتیبان بگیر. عکس‌هایی که فقط در حافظه خصوصی برنامه قدیمی بوده‌اند، داخل فایل DB نیستند.']:'Back up the new app before importing. Photos stored only in the old app private storage are not included in the DB file.',
['انتخاب فایل پشتیبان Java و انتقال']:'Choose Java DB backup and import',
['فایل پشتیبان نسخه قدیمی باید با پسوند DB یا SQLite باشد.']:'The legacy backup file must have a DB or SQLite extension.',
['فایل SQLite خراب یا ناقص است.']:'The SQLite file is damaged or incomplete.',
['این فایل، پشتیبان شناخته‌شده برنامه حساب‌کتاب نسخه Java نیست.']:'This is not a recognized Hesab Ketab Java database backup.',
['این فایل پشتیبان قبلاً وارد شده است؛ برای جلوگیری از ثبت دوباره اطلاعات، انتقال تکراری انجام نشد.']:'This backup has already been imported. The import was stopped to prevent duplicate records.',
['برخی ارتباط‌های مالی در فایل قدیمی ناقص است؛ برای جلوگیری از ورود ناقص، عملیات لغو شد.']:'Some financial relationships in the old database are incomplete. Import was cancelled to avoid partial data.',
['انتقال نسخه قدیمی ناموفق بود: ']:'Legacy import failed: ',
['انتقال نسخه Java کامل شد. ']:'Legacy Java import completed. ',
['مصرف انتقال‌یافته از نسخه Java']:'Imported expense from Java version',
['حساب فعال']:'Active account',
['حساب غیرفعال / بایگانی‌شده']:'Inactive / archived account',
['عکس ذخیره شد، اما ثبت مسیر عکس در سرور کامل نشد؛ دوباره تازه‌سازی کن.']:'The photo was uploaded, but its path was not synced to the server. Please sync again.',
['عکس تذکره آپلود شد، اما همگام‌سازی آن با سرور کامل نشد.']:'The ID photo was uploaded, but syncing it to the server did not finish.',
['عکس آپلود شد، اما همگام‌سازی عکس با سرور کامل نشد؛ پرداخت انجام نشد.']:'The photo was uploaded, but it did not sync to the server. Payment was not completed.',
['همگام‌سازی حواله با سرور کامل نشد.']:'Remittance sync with the server did not complete.',
['اتصال همگام‌سازی سرور در دسترس نیست.']:'Server sync is unavailable.',

['پنل مدیریت مالی']:'Financial Management',['حساب کتاب']:'Hesab Ketab',['مدیریت هوشمند صرافی و حواله‌جات']:'Smart Exchange & Remittance Management',['مدیریت حساب‌ها، معاملات و گزارش‌های مالی']:'Manage accounts, transactions and financial reports',['خروج']:'Sign out',['بخش‌های مالی']:'Financial Sections',['برای ورود، یک بخش را انتخاب کنید']:'Select a section to continue',['بستن']:'Close',['ورود']:'Sign in',['خروج از حساب']:'Sign out',['در حال بررسی حساب کاربری…']:'Checking account…',['در حال آماده‌سازی حساب کتاب…']:'Preparing Hesab Ketab…',['در حال بررسی قفل امنیتی…']:'Checking security lock…',['قفل امنیتی حساب کتاب']:'Hesab Ketab Security Lock',['ورود با اثر انگشت']:'Unlock with fingerprint',['بازگشت به صفحه اصلی']:'Back to Home',['حالت نمایش']:'Appearance',['حالت تاریک یا روشن را انتخاب کنید.']:'Choose dark or light appearance.',['حالت تاریک']:'Dark mode',['حالت روشن']:'Light mode',['زبان برنامه']:'App language',['فارسی']:'Persian',['ذخیره تغییرات']:'Save changes',['ذخیره']:'Save',['انصراف']:'Cancel',['جستجو']:'Search',['ویرایش']:'Edit',['حذف']:'Delete',['افزودن']:'Add',['ثبت']:'Submit',['ثبت مشتری جدید']:'Add Customer',['افزودن مشتری']:'Add Customer',['مشتریان']:'Customers',['فهرست مشتریان']:'Customer List',['طلب و بدهی هر صراف به تفکیک ارز؛ برای مشاهدهٔ جزئیات، حساب را لمس کنید.']:'Broker receivables and payables by currency. Tap an account for details.',['ماندهٔ حساب صراف‌ها صفر است.']:'All broker balances are zero.',['جزئیاتی برای نمایش وجود ندارد.']:'No details to display.',['انتقال بین حساب‌ها']:'Account Transfer',['نوع حساب']:'Account Type',['مشتری به مشتری']:'Customer to Customer',['صراف به صراف']:'Broker to Broker',['حساب مبدا']:'Source Account',['ارز انتقال']:'Transfer Currency',['این انتقال فقط حساب دو طرف را تغییر می‌دهد و به نقدینهٔ صندوق اضافه یا از آن کم نمی‌کند.']:'This transfer updates both accounts only; it does not change cash on hand.',['یادآوری بدهی و حواله']:'Debt & Remittance Reminders',['انتخاب تاریخ']:'Choose date',['پاک‌کردن تاریخ']:'Clear date',['سررسید بدهی']:'Customer debt due date',['سررسید پرداخت (اختیاری)']:'Payment due date (optional)',['برای تاریخ سررسید مشتری و حوالهٔ پرداخت‌نشده، اعلان روی همین گوشی تنظیم می‌شود. اعلان‌ها محلی‌اند و برای هر گوشی باید جداگانه فعال شوند.']:'Notifications are scheduled on this phone for customer debts and unpaid remittances. Enable them separately on each device.',['فعال‌سازی / بروزرسانی یادآوری‌ها']:'Enable / Refresh Reminders',['سررسید ثبت‌شده‌ای پیدا نشد. برای مشتری تاریخ سررسید و برای حواله تاریخ سررسید تعیین کنید.']:'No due dates found. Set due dates for customers and remittances.',['فعالیتی برای نمایش وجود ندارد.']:'No activity to display.',['برای این فعالیت قدیمی، نسخهٔ کامل رکورد در سرور ذخیره نشده است.']:'The full record for this older activity was not stored on the server.',['مجموع رکوردهای ذخیره‌شده از سرور']:'Total records received from server',['برای دیدن جزئیات، روی نام هر جدول بزن. اطلاعات هنوز فقط در صندوق بررسی است و با معاملات اصلی یکجا نشده است.']:'Tap a table name to view details. These records are still in the review inbox and have not been merged into live transactions.',['در حال خواندن صندوق…']:'Reading inbox…',['هنوز رکوردی در صندوق نیست. ابتدا از بخش همگام‌سازی، دریافت از سرور را اجرا کن.']:'The inbox is empty. Run server sync first.',['جدولی با این جستجو پیدا نشد.']:'No table matches this search.',['در این جدول رکوردی نیست.']:'This table is empty.',['رکوردی با این جستجو پیدا نشد.']:'No records match this search.',['این رکوردها فقط برای بررسی هستند؛ هنوز به جدول‌های اصلی معاملات انتقال داده نشده‌اند.']:'These records are for review only and have not been moved to the main transaction tables.',['جزئیات کامل رکورد']:'Full Record Details',['پشتیبان کامل اطلاعات و عکس‌ها']:'Full Data & Photo Backup',['تمام جدول‌های دیتابیس، معاملات، حواله‌ها، مشتریان، صراف‌ها، تاریخچه و عکس‌های ذخیره‌شده در گوشی داخل یک فایل پشتیبان قرار می‌گیرند.']:'All database tables, transactions, remittances, customers, brokers, history and locally stored photos are included in one backup file.',['ساخت و ذخیره پشتیبان کامل']:'Create & Save Full Backup',['بازیابی اطلاعات و عکس‌ها']:'Restore Data & Photos',['بازیابی، اطلاعات فعلی جدول‌های موجود را با نسخهٔ پشتیبان جایگزین می‌کند. پیش از بازیابی، از اطلاعات فعلی نیز پشتیبان بگیر.']:'Restore replaces existing table data with the backup. Back up current data first.',['انتخاب فایل و بازیابی']:'Choose File & Restore',['فایل پشتیبان شامل اطلاعات مالی و عکس‌ها است؛ آن را فقط در فضای امن نگه‌داری کن.']:'The backup contains financial data and photos. Store it securely.',['تأیید بازیابی اطلاعات']:'Confirm Data Restore',['با ادامه، داده‌های فعلی جدول‌های موجود پاک و داده‌های فایل انتخابی وارد می‌شوند. آیا مطمئنی؟']:'Continuing will replace current table data with the selected backup. Are you sure?',['ادامه و انتخاب فایل']:'Continue & Choose File',['این بخش در نوبت پیاده‌سازی است. ماژول‌ها به‌ترتیب تکمیل می‌شوند و نسخه اصلی Java بدون تغییر باقی می‌ماند.']:'This section is not implemented yet. Modules are being completed in sequence; the original Java version remains unchanged.',['مشتری پیدا نشد']:'No customer found',['ویرایش مشتری']:'Edit Customer',['حذف مشتری']:'Delete Customer',['ثبت صراف جدید']:'Add Broker',['افزودن صراف جدید']:'Add Broker',['صراف‌ها']:'Brokers',['فهرست صراف‌ها']:'Broker List',['فهرست صرافان']:'Brokers',['صرافی پیدا نشد']:'No broker found',['ویرایش صراف']:'Edit Broker',['حذف صراف']:'Delete Broker',['فهرست حواله‌ها']:'Remittances',['ثبت حواله جدید']:'New Remittance',['حواله ارسالی']:'Outgoing Remittance',['حواله دریافتی']:'Incoming Remittance',['پرداخت شد']:'Paid',['پرداخت‌نشده']:'Unpaid',['پرداخت‌شده']:'Paid',['لغو حواله']:'Cancel Remittance',['ویرایش حواله']:'Edit Remittance',['جزئیات حواله']:'Remittance Details',['پرداخت حواله']:'Pay Remittance',['پاس به صراف']:'Forward to Broker',['اشتراک حواله']:'Share Remittance',['عکس رسید ضمیمه شده است']:'Receipt photo attached',['مصارف']:'Expenses',['ثبت مصرف جدید']:'Add Expense',['فهرست مصارف']:'Expense List',['گزارش‌ها']:'Reports',['گزارش‌ها، یادآوری سررسید و تاریخچه فعالیت‌ها']:'Reports, due reminders and activity history',['گزارش‌های مالی']:'Financial Reports',['بازهٔ گزارش مالی']:'Report Date Range',['تاریخ آغاز و پایان را جداگانه تعیین کنید؛ برای همهٔ تاریخ‌ها هر دو خانه را خالی بگذارید.']:'Choose a start and end date. Leave both blank for all dates.',['از تاریخ (YYYY-MM-DD)']:'From date (YYYY-MM-DD)',['تا تاریخ (YYYY-MM-DD)']:'To date (YYYY-MM-DD)',['امروز']:'Today',['ماه جاری']:'Current Month',['همه تاریخ‌ها']:'All Dates',['نمایش گزارش و به‌روزرسانی سرور']:'Run Report & Sync Server',['تلاش دوباره']:'Retry',['سود و زیان حواله‌ها']:'Remittance Profit & Loss',['سود و زیان خرید و فروش ارز']:'Foreign Exchange Profit & Loss',['مصارف عمومی']:'General Expenses',['کارمزد حواله به تفکیک صراف']:'Remittance Fees by Broker',['درآمد کارمزد']:'Fee Income',['ساخت حساب کارمند از داخل برنامه']:'Create Employee Account',['صراف مربوط به کارمند را انتخاب کن:']:'Choose the employee’s broker:',['بخش‌هایی که معاملات مدیر در آن‌ها نمایش داده شود:']:'Sections where manager transactions are visible:',['همه بخش‌های مالی برای کارمند باز می‌ماند؛ انتخاب هر مورد فقط تعیین می‌کند معاملات مدیر در آن بخش دیده شود یا کارمند فقط اطلاعات و معاملات مربوط به خودش و صراف تعیین‌شده را ببیند.']:'All financial sections remain available to employees. These options only control whether manager transactions appear; employees always see their own data and assigned broker data.',['برای ساخت حساب، ابتدا فهرست صراف‌ها را در همین گوشی بارگذاری کن.']:'Load the broker list on this phone before creating an account.',['حساب با نقش کارمند ساخته می‌شود. رمز را فقط به صاحب حساب بده. کلید محرمانهٔ سرور در گوشی ذخیره نمی‌شود.']:'The account is created with the employee role. Share the password only with its owner. The server secret is never stored on this phone.',['اتصال صراف‌های این گوشی به صراف مرکزی']:'Link this phone’s brokers to central brokers',['اگر همین صراف در گوشی دیگری هم ثبت شده، از فهرست زیر حساب مرکزیِ درست را انتخاب کن. این کار را فقط پس از اطمینان از یکسان‌بودن صراف انجام بده.']:'If this broker exists on another phone, select its matching central account below. Do this only after confirming they are the same broker.',['هنوز صراف مرکزی ثبت نشده است.']:'No central broker has been registered yet.',['در حال دریافت حساب‌ها…']:'Loading accounts…',['حسابی پیدا نشد.']:'No account found.',['حساب مدیر برای جلوگیری از قفل‌شدن دسترسی از اینجا تغییر نمی‌کند.']:'The administrator account cannot be changed here to prevent loss of access.',['بدون صراف']:'No broker',['نمایش معاملات مدیر در بخش‌ها:']:'Show manager transactions in these sections:',['خاموش‌کردن هر گزینه، خودِ بخش را از کارمند پنهان نمی‌کند؛ فقط معاملات مدیر در همان بخش مخفی می‌شود. معاملات و اطلاعات مربوط به خود کارمند و صراف تعیین‌شده باقی می‌ماند.']:'Turning off an option does not hide the section; it only hides manager transactions. Employee and assigned broker records remain visible.',['توجه: شماره صراف‌ها از بانک اطلاعاتی همین گوشی خوانده می‌شود. پیش از فعال‌کردن کارمند روی چند گوشی، باید شناسه ثابت صراف‌ها در همگام‌سازی مرکزی یکسان‌سازی شود.']:'Note: broker numbers come from this phone’s database. Central broker IDs must be aligned before enabling employees across multiple phones.',['سقف گوشی‌های مدیر']:'Administrator device limit',['ذخیره محدودیت']:'Save limit',['این سقف فقط برای حساب مدیر است؛ هر حساب کارمند فقط یک گوشی فعال دارد. گوشی جدید کارمند تا لغو گوشی قبلی و تأیید مدیر در انتظار می‌ماند.']:'This limit applies only to the administrator. Each employee account has one active phone. A new employee phone remains pending until the old one is revoked and the manager approves the new one.',['گزارش دستگاه‌ها']:'Device Report',['فهرست گوشی‌ها و درخواست‌ها']:'Devices & Requests',['هنوز گوشی ثبت نشده است.']:'No devices registered yet.',['حذف گوشی']:'Remove Device',['این بخش فعلاً فقط برای مدیر قابل استفاده است.']:'This section is currently available to administrators only.',['فهرست بخش‌ها برای کارمند نمایش داده می‌شود؛ دسترسی مشاهده و ثبت عملیات مالی به‌صورت مرحله‌ای و پس از فعال‌شدن مجوزهای امن سرور باز خواهد شد. فعلاً فقط گزارش‌ها و بخش‌های مجاز قابل مشاهده‌اند.']:'Sections are listed for employees. Viewing and recording financial operations will be enabled after secure server permissions are completed. Only permitted reports and sections are currently available.',['تغییر رمز PIN']:'Change PIN',['خاموش‌کردن PIN']:'Disable PIN',['فعال‌کردن PIN']:'Enable PIN',['قفل‌کردن فوری برنامه']:'Lock App Now',['رمز PIN فقط روی همین گوشی ذخیره می‌شود و با رمز ورود حساب کاربری سرور فرق دارد.']:'The PIN is stored only on this phone and is different from your server account password.',['مشکل یا پرسش خود را بنویسید. پاسخ پشتیبانی در همین بخش نمایش داده می‌شود. رمز عبور و اطلاعات محرمانه مالی را ارسال نکنید.']:'Describe your issue or question. Support replies appear here. Do not send passwords or confidential financial information.',['ثبت پاسخ']:'Send Reply',['نسخه React Native • اطلاعات نسخه Java جداگانه محفوظ است']:'React Native version • Java version data remains separate',['ماندهٔ حساب به تفکیک ارز']:'Account Balance by Currency',['ثبت دریافت یا پرداخت']:'Record Receipt or Payment',['دفتر حساب و تمام گردش‌ها']:'Ledger & Full Transaction History',['گردشی ثبت نشده است.']:'No ledger entries yet.',['بیلانس مجموعی همه مشتریان']:'Total Customer Balance',['بدهکار ما']:'We Owe',['بدهکار مشتری']:'Customer Owes',['انتقال بین دو مشتری']:'Transfer Between Customers',['ویرایش اطلاعات مشتری']:'Edit Customer Details',['ثبت گردش حساب']:'Record Ledger Entry',['مشتری بدهکار شد']:'Customer is Debited',['ما بدهکار شدیم']:'We are Debited',['ثبت گردش']:'Save Entry',['بیلانس شخصی کارمند این صراف']:'Cash Balance',['در حال محاسبه…']:'Calculating…',['تغییر عکس پروفایل']:'Change Profile Photo',['بیلانس صراف با مرکز']:'Broker–Center Balance',['مشتریان صراف']:'Broker Customers',['مصارف صراف']:'Broker Expenses',['دفتر حساب صراف']:'Broker Ledger',['نام و مشخصات این صراف در فهرست مدیر قابل مشاهده است؛ بیلانس و گردش مالی فقط برای صراف تعیین‌شده به کارمند نمایش داده می‌شود.']:'This broker’s name and details are visible in the manager directory. Only the assigned broker’s balance and ledger are visible to the employee.',['بیلانس مجموعی همه صراف‌ها']:'Total Broker Balance',['بدهی ما']:'We Owe',['طلب ما']:'Owed to Us',['ثبت صراف']:'Save Broker',['برای این صراف کارمند متصل و فعال پیدا نشد.']:'No active employee is linked to this broker.',['انتقال بین دو صراف']:'Transfer Between Brokers',['صراف مبدأ']:'Source Broker',['صراف مقصد']:'Destination Broker',['ویرایش اطلاعات صراف']:'Edit Broker Details',['همه']:'All',['حوالهٔ سررسیدگذشته‌ای وجود ندارد.']:'No overdue remittances.',['حواله‌ای ثبت نشده است.']:'No remittances recorded.',['عکس با کمره']:'Take Photo',['انتخاب از گالری']:'Choose from Gallery',['عکس تذکره با کمره']:'Take ID Photo',['انتخاب عکس تذکره']:'Choose ID Photo',['اشتراک']:'Share',['پاس‌کردن حواله به صراف دیگر']:'Forward Remittance to Another Broker',['صراف اجراکننده را انتخاب کنید:']:'Select the processing broker:',['این کار حواله را پرداخت‌شده نمی‌کند؛ فقط صراف اجراکننده را ثبت و مبلغ را در حساب او منظور می‌کند.']:'This does not mark the remittance as paid; it records the processing broker and posts the amount to their account.',['تأیید و پاس‌کردن']:'Confirm & Forward',['یک صراف را انتخاب کنید تا فرم حواله باز شود.']:'Select a broker to open the remittance form.',['بدون حساب مشتری']:'No Customer Account',['مشتریان مرکز']:'Center Customers',['مشتری مرکز ثبت نشده است.']:'No center customers registered.',['در حال دریافت فهرست مشتریان صراف...']:'Loading broker customers…',['مشتری این صراف پیدا نشد. اتصال صراف به حساب مرکزی را در مدیریت صراف‌ها بررسی کنید.']:'No customers found for this broker. Check its central account link in broker management.',['پرداخت‌کننده: مرکز']:'Payer: Center',['حساب مشتری فرستنده']:'Sender Customer Account',['حساب مشتری گیرنده']:'Receiver Customer Account',['ارز مبدأ (اجباری)']:'Source Currency (Required)',['برای ادامه، ارز مبلغ مبدأ را انتخاب کنید.']:'Select the source currency to continue.',['ارز مقصد (اجباری)']:'Destination Currency (Required)',['ارز مبلغ مقصد را انتخاب کنید.']:'Select the destination currency.',['ارز کارمزد (اجباری)']:'Fee Currency (Required)',['ارز کارمزد صراف (اجباری)']:'Broker Fee Currency (Required)',['افزودن صراف']:'Add Broker',['ثبت و اتصال صراف']:'Save & Link Broker',['نرخ‌های ارز در برابر افغانی']:'Exchange Rates vs AFN',['ثبت نرخ جدید']:'Add Exchange Rate',['جزئیات معامله ارز']:'Exchange Transaction Details',['ثبت یا ویرایش نرخ ارز']:'Add or Edit Exchange Rate',['ارز مبدأ معامله']:'Transaction Source Currency',['ارز مقصد معامله']:'Transaction Destination Currency',['بدون مشتری']:'No Customer',['ثبت مصارف دفتر و هزینه‌های جاری']:'Record Office & Operating Expenses',['مانند کرایه، برق، انترنت، معاش، ترانسپورت و سایر هزینه‌ها. این ثبت به حساب مشتری یا صراف اضافه نمی‌شود.']:'Examples: rent, electricity, internet, salary, transport and other costs. These expenses are not added to a customer or broker account.',['در این بازه کارمزد حواله‌ای ثبت نشده است.']:'No remittance fees recorded for this period.',['این مبلغ قبل از کسر مصارف عمومی است.']:'This amount is before general expenses.',['محاسبه با روش میانگین بهای خرید انجام می‌شود: سود فروش = (نرخ فروش − میانگین نرخ خرید) × مقدار فروشِ دارای موجودی.']:'Calculated using weighted-average purchase cost: sale profit = (sale rate − average purchase rate) × quantity sold from available inventory.',['اگر مقدار فروخته‌شده از خریدهای ثبت‌شده بیشتر باشد، بخش بدون سابقهٔ خرید در سود محاسبه نمی‌شود.']:'If sales exceed recorded purchases, the portion without purchase history is excluded from profit.',['سود و زیان هر جفت‌ارز جداگانه محاسبه می‌شود؛ برای نمونه USD در برابر AFN و USD در برابر PKR گزارش مستقل دارند.']:'Non-AFN currency trades update both currency balances; weighted-average profit currently covers trades converted to AFN only.',['در این بازه فروش دارای سابقهٔ خرید ثبت نشده است.']:'No sales with recorded purchase history in this period.',['مقدار فروش محاسبه‌شده']:'Calculated Sales Quantity',['مصرفی در این بازه ثبت نشده است.']:'No expenses recorded for this period.',['کارمزدی برای صراف‌ها در این بازه ثبت نشده است.']:'No broker fees recorded for this period.',['درآمد کارمزد و مصرف به تفکیک کارمند']:'Employee Fees & Expenses',['رکوردی برای تفکیک کارمندان وجود ندارد.']:'No employee records to break down.',['جزئیات گردش گزارش']:'Report Transaction Details',['موجودی فعلی صفحه بیلانس خودکار نمایش داده می‌شود؛ آن را با موجودی واقعی شمارش‌شده مقایسه کنید. افتتاحیه نیز جداگانه ثبت می‌ماند.']:'Record opening balance, system closing balance and actual cash count. Differences are calculated and saved on the server.',['مرکز']:'Center',['حساب صراف تعیین‌شده']:'Assigned Broker Account',['موجودی فعلی صفحه بیلانس']:'System Closing Balance',['همان بیلانس مرکز که در برنامه مدیر نمایش داده می‌شود.']:'The same center balance shown in the manager app.',['فقط گردش‌های قابل شناسایی متعلق به حساب شما: مصارف شخصی، حواله‌های ثبت‌شده یا پرداخت‌شده توسط شما و معاملات متصل به مشتریان شما.']:'Only transactions identifiable as yours: personal expenses, remittances created or paid by you, and transactions linked to your customers.',['بیلانس نقد']:'Cash Balance',['بدهکار یا طلبکار']:'Debtor or Creditor',['این بیلانس، معاملات حساب صراف با مرکز را نشان می‌دهد؛ نقد واقعی در بخش «بیلانس نقد» جداگانه محاسبه می‌شود.']:'This is the broker’s settlement balance with the center. Actual cash is calculated separately in Cash Balance.',['موجودی نقد واقعی بر اساس دریافت و پرداخت، حواله‌های نقدی، خرید و فروش بدون مشتری و مصارف محاسبه می‌شود. گردش‌های حساب با مرکز جداگانه نمایش داده می‌شود.']:'Based on cash receipts/payments, currency trades and recorded expenses. Customer-linked remittances affect customer accounts; general remittances affect cash.',['مصارف کسرشده از نقدینه']:'Expenses Deducted from Cash',['مصارف ثبت‌شده در محاسبهٔ نقدینه از موجودی هر ارز کم شده‌اند.']:'Recorded expenses are deducted from each currency’s cash balance.',['مصرفی ثبت نشده است.']:'No expenses recorded.',['طلب‌ها و بدهی‌های مشتریان']:'Customer Receivables & Payables',['بدهکاری و بستانکاری دستی نیز در همین حساب مشتری جمع می‌شود؛ این گردش‌ها نقدینهٔ صندوق را تغییر نمی‌دهند مگر آن‌که دریافت یا پرداخت واقعی جداگانه ثبت شود.']:'Manual credits and debits are included in each customer account. They do not change cash unless an actual receipt or payment is recorded.',['ماندهٔ حساب مشتریان صفر است.']:'Customer account balances are zero.',['حساب صراف‌ها']:'Broker Accounts',['صندوق پشتیبانی']:'Support Inbox',['سررسید بدهی مشتری']:'Customer Debt Due',['سررسید حواله']:'Remittance Due',['درآمد کارمزد حواله‌ها جداگانه نشان داده می‌شود. مصارف عمومی در بخش بعدی جداست و تا وقتی به هر حواله وصل نشده، از سود یک حوالهٔ مشخص کم نمی‌شود.']:'Remittance fee income is shown separately. General expenses appear below and are not deducted from an individual remittance profit unless linked to that remittance.',['کلید اتصال در فایل .env تنظیم نشده یا Expo هنوز دوباره راه‌اندازی نشده است.']:'The connection key is missing from .env or Expo has not been restarted.',['گردش‌های مالی']:'Financial Transactions',['گردشی برای نمایش وجود ندارد.']:'No transactions to display.',['بیلانس']:'Balance',['بیلانس مرکز']:'Center Balance',['بیلانس شخصی کارمند']:'Employee Personal Balance',['بیلانس افتتاحیه']:'Opening Balance',['بیلانس اختتامیه']:'Closing Balance',['بستن حساب روزانه']:'Daily Closing',['ثبت بستن حساب']:'Save Daily Closing',['موجودی واقعی']:'Actual Cash Count',['یادآوری سررسید']:'Due Date Reminders',['سررسید گذشته است']:'Overdue',['سررسید امروز است']:'Due Today',['در انتظار سررسید']:'Upcoming',['تنظیمات']:'Settings',['ظاهر و زبان']:'Appearance & Language',['پشتیبانی']:'Support',['ارسال درخواست به پشتیبانی']:'Submit Support Request',['موضوع درخواست']:'Request Subject',['نوع درخواست']:'Request Type',['ارسال درخواست']:'Send Request',['پاسخ پشتیبانی']:'Support Reply',['تاریخچه فعالیت‌ها']:'Activity History',['تمام جزئیات فعالیت']:'Full Activity Details',['تاریخ و ساعت']:'Date & Time',['کاربر انجام‌دهنده']:'Performed By',['شناسه رکورد']:'Record ID',['شناسه کاربر']:'User ID',['به‌روزرسانی بیلانس از سرور']:'Refresh Balance from Server',['به‌روزرسانی']:'Refresh',['در حال دریافت…']:'Loading…',['در حال دریافت اطلاعات…']:'Loading information…',['نوع فایل را انتخاب کنید؛ نام فایل همراه تاریخ امروز ساخته می‌شود.']:'Choose a file type. The filename includes today’s date.',['ذخیره و اشتراک PDF']:'Save & Share PDF',['خروجی Excel واقعی (XLSX)']:'Export Excel (XLSX)',['ورود به حساب کتاب']:'Sign in to Hesab Ketab',['برای ورود، ایمیل و رمز عبور حسابی را وارد کنید که مدیر در سرور ساخته است.']:'Enter the email and password created for you by the administrator.',['ایمیل']:'Email',['رمز عبور']:'Password',['رمز PIN']:'PIN',['حساب وارد شده، اما پروفایل قابل تأیید نیست.']:'Signed in, but the profile could not be verified.',['هنوز درخواستی ثبت نشده است.']:'No requests have been submitted yet.',['هنوز نرخی ثبت نشده است.']:'No exchange rates have been added yet.',['هنوز گردش حسابی ثبت نشده است.']:'No account activity has been recorded yet.',['انتخاب ارز']:'Select Currency',['ارز']:'Currency',['مبلغ']:'Amount',['تاریخ']:'Date',['توضیحات']:'Description',['نام']:'Name',['شماره تماس']:'Phone Number',['آدرس']:'Address',['دریافت']:'Receive',['پرداخت']:'Payment',['نوع ارز']:'Currency Type',['معاملات مرکز']:'Center Transactions',['معاملات خودم']:'My Transactions',['آخرین معاملات']:'Recent Transactions',['ثبت معامله']:'Save Transaction',['خرید ارز']:'Buy Currency',['فروش ارز']:'Sell Currency',['ذخیره نرخ']:'Save Rate',['نرخ ارز']:'Exchange Rate',['مدیریت گوشی‌ها']:'Device Management',['مدیریت کارمندان']:'Employee Management',['تأیید گوشی']:'Approve Device',['لغو دسترسی']:'Revoke Access',['غیرفعال‌سازی کارمند']:'Deactivate Employee',['ایجاد حساب کارمند']:'Create Employee Account',['تنظیمات حساب کاربر']:'User Account Settings',['ذخیره ایمیل و رمز حساب']:'Save Account Email & Password',['قفل و رمز PIN']:'PIN & Security',['پشتیبان‌گیری و بازیابی']:'Backup & Restore',['صندوق بررسی اطلاعات دریافتی']:'Incoming Data Review',['برای این صراف مشتری ثبت نشده است.']:'No customers for this broker.',['برای این صراف مصرف ثبت نشده است.']:'No expenses for this broker.',['حساب مبدأ']:'Source Account',['حساب مقصد']:'Destination Account',['ثبت انتقال']:'Save Transfer',['جزئیات گردش مشتری']:'Customer Ledger Details',['جزئیات گردش صراف']:'Broker Ledger Details',['جزئیات دریافت و پرداخت']:'Payment Details',['سوابق دریافت و پرداخت']:'Payment History',
["تنظیمات ظاهر در دسترس نیست"]:"Appearance settings are unavailable.",
["همگام‌سازی ناممکن است"]:"Sync unavailable",
["اتصال حساب به سرور در دسترس نیست."]:"The account is not connected to the server.",
["به‌روزرسانی ناموفق"]:"Refresh failed",
["همگام‌سازی با سرور کامل نشد. اتصال اینترنت و پیام خطای همگام‌سازی را بررسی کنید."]:"Server sync did not finish. Check your internet connection and the sync error message.",
["دریافت اطلاعات از سرور انجام نشد."]:"Could not retrieve data from the server.",
["رمز عددی"]:"PIN",
["تکرار رمز"]:"Confirm PIN",
["نام کارمند"]:"Employee name",
["ایمیل ورود"]:"Login email",
["رمز عبور (حداقل ۸ حرف یا عدد)"]:"Password (at least 8 characters)",
["صراف این گوشی: "]:"Broker on this phone: ",
["حساب‌ها"]:"Accounts",
["شناسه حساب: "]:"Account ID: ",
["رمز جدید (اختیاری؛ حداقل ۸ حرف)"]:"New password (optional; at least 8 characters)",
["صراف تعیین‌شده: "]:"Assigned broker: ",
["حداکثر تعداد گوشی‌های مدیر"]:"Maximum number of manager devices",
["مجموع سوابق: "]:"Total records: ",
["تأییدشده: "]:"Approved: ",
["در انتظار: "]:"Pending: ",
["لغوشده: "]:"Revoked: ",
["ایمیل کارمند: "]:"Employee email: ",
["دستگاه: "]:"Device: ",
["شناسه: "]:"ID: ",
["وضعیت: "]:"Status: ",
["زبان فارسی انتخاب شد؛ برای اعمال جهت راست‌به‌چپ برنامه را دوباره باز کنید."]:"Persian selected. Restart the app to apply the right-to-left layout.",
["English selected. Restart the app to apply the left-to-right layout."]:"English selected. Restart the app to apply the left-to-right layout.",
["ذخیره حالت نمایش ناموفق بود."]:"Could not save appearance setting.",
["ذخیره زبان ناموفق بود."]:"Could not save language setting.",
["مدیریت حساب‌ها"]:"Account management",
["گزارش روزانه، ماهانه و سود و زیان"]:"Daily, monthly, and profit & loss reports",
["یادآوری بدهی مشتری و حواله‌های سررسیدشده"]:"Reminders for customer debts and due remittances",
["مشاهده ثبت، ویرایش و حذف اطلاعات"]:"View record creation, edits, and deletions",
["راهنمای استفاده و راه‌های دریافت کمک"]:"Help and support",
["ذخیره و بازیابی نسخه پشتیبان"]:"Save and restore a backup",
["تغییر، فعال یا خاموش‌کردن رمز و قفل فوری"]:"Change, enable, or disable the PIN and lock the app",
["PDF آماده شد"]:"PDF is ready",
["خلاصه مشکل یا پرسش"]:"Briefly describe the issue or question",
["شرح کامل مشکل یا درخواست..."]:"Describe the issue or request in detail…",
["درخواست ارسال شد"]:"Request submitted",
["خطا"]:"Error",
["شرح"]:"Description",
["افزودن عکس پروفایل"]:"Add profile photo",
["عکس پروفایل مشتری در سرور ذخیره شد و با دستگاه‌های مجاز همگام می‌شود."]:"The customer profile photo was saved to the server and syncs with authorized devices.",
["خواندن فایل عکس ناموفق بود."]:"Could not read the image file.",
["عکس پروفایل ذخیره نشد."]:"Profile photo was not saved.",
["نام تکراری"]:"Duplicate name",
["مشتری دیگری با این نام وجود دارد."]:"Another customer already has this name.",
["آیا این مشتری حذف شود؟"]:"Delete this customer?",
["حذف ممکن نیست"]:"Cannot delete",
["این مشتری سابقه مالی یا حواله دارد. برای حفظ تاریخچه، نام او را ویرایش کنید."]:"This customer has financial or remittance history. Edit the name to preserve the history.",
["مشتری بدهکار است"]:"Customer owes money",
["ما به مشتری بدهکار هستیم"]:"We owe the customer",
["تسویه"]:"Settlement",
["ثبت حساب"]:"Save account",
["اطلاعات ناقص"]:"Incomplete information",
["انجام شد"]:"Done",
["انتقال صراف به صراف ثبت شد."]:"Broker-to-broker transfer recorded.",
["انتقال ثبت نشد: "]:"Transfer was not recorded: ",
["دسترسی محدود"]:"Restricted access",
["کارمند فقط می‌تواند حواله ارسالی را به صراف تعیین‌شده ثبت کند."]:"Employees can only create outgoing remittances for their assigned broker.",
["امکان ویرایش نیست"]:"Editing unavailable",
["حوالهٔ پرداخت‌شده یا لغوشده قابل ویرایش نیست."]:"Paid or cancelled remittances cannot be edited.",
["انتخاب صراف ضروری است"]:"Broker required",
["برای ثبت حواله، یک صراف را انتخاب کنید یا از همین بخش صراف جدید اضافه کنید."]:"Select a broker to register the remittance, or add a new broker in this section.",
["انتخاب ارز ضروری است"]:"Currency required",
["برای مبلغ مبدأ، لطفاً ارز را انتخاب کنید."]:"Select a currency for the source amount.",
["برای مبلغ پرداختی مقصد، ارز را انتخاب کنید."]:"Select a currency for the destination payment.",
["برای کارمزد، ارز را انتخاب کنید."]:"Select a currency for the fee.",
["این حواله دیگر قابل ویرایش نیست."]:"This remittance can no longer be edited.",
["شناسایی کارمند ناموفق بود"]:"Could not identify employee",
["ایمیل حساب کارمند از نشست معتبر دریافت نشد. دوباره وارد حساب شو."]:"Could not get the employee email from a valid session. Sign in again.",
["ایمیل حساب کارمند معتبر نیست."]:"The employee account email is invalid.",
["حواله پرداخت شده"]:"Remittance paid",
["وضعیت حوالهٔ پرداخت‌شده قابل تغییر یا لغو نیست."]:"A paid remittance cannot be changed or cancelled.",
["بررسی نشست ناموفق بود: "]:"Session check failed: ",
["خواندن حساب کاربری ناموفق بود: "]:"Could not load account: ",
["بررسی مجوز گوشی ناموفق بود: "]:"Device permission check failed: ",
["خواندن هویت صراف‌های مرکزی ناموفق بود: "]:"Could not load central broker identities: ",
["خواندن ارتباط کارمند و صراف برای همگام‌سازی مشتریان ناموفق بود: "]:"Could not load employee-to-broker links for customer sync: ",
["ارسال "]:"Sent ",
["همگام‌سازی ناموفق: "]:"Sync failed: ",
["ادغام انجام شد: "]:"Merge completed: ",
["ادغام ناموفق: "]:"Merge failed: ",
["دریافت از سرور ناموفق: "]:"Server download failed: ",
["همگام‌سازی با سرور ناموفق بود: "]:"Server sync failed: ",
["ساخت حساب ناموفق بود: "]:"Account creation failed: ",
["تغییر ایمیل یا رمز ناموفق بود: "]:"Email or password update failed: ",
["ذخیره انجام نشد: "]:"Save failed: ",
["ذخیره محدودیت ناموفق بود: "]:"Saving the limit failed: ",
["ارسال درخواست ناموفق بود: "]:"Request submission failed: ",
["ثبت پاسخ ناموفق بود: "]:"Reply submission failed: ",
["تنظیم یادآوری ناموفق بود: "]:"Setting reminders failed: ",
["خواندن سررسیدها ناموفق بود: "]:"Could not load due dates: ",
["ساخت پشتیبان ناموفق بود: "]:"Backup creation failed: ",
["بازیابی انجام نشد: "]:"Restore failed: ",
["فایل عکس پیدا نشد: "]:"Photo file not found: ",
["حذف گوشی ناموفق بود: "]:"Removing device failed: ",
["تغییر وضعیت انجام نشد: "]:"Status update failed: ",
["خواندن فهرست گوشی‌ها ناموفق بود: "]:"Could not load device list: ",
["حساب ساخته شد، اما اختصاص شناسه مرکزی صراف انجام نشد: "]:"Account was created, but assigning its central broker ID failed: ",
["حساب ساخته شد، اما فعال‌سازی پس از تعیین مجوزها انجام نشد: "]:"Account was created, but activation after setting permissions failed: ",
["خواندن فهرست صراف‌های مرکزی ناموفق بود: "]:"Could not load central broker list: ",
["اتصال صراف ناموفق بود: "]:"Broker linking failed: ",
["ثبت شناسه مرکزی صراف «"]:"Registering central identity for broker “",
["اتصال صراف «"]:"Linking broker “",
["خواندن اتصال قبلی صراف «"]:"Could not read previous link for broker “",
["افغانی"]:"Afghan afghani",
["دالر"]:"US dollar",
["کلدار"]:"Pakistani rupee",
["تومان"]:"Iranian toman",
["ریال سعودی"]:"Saudi riyal",
["لیره"]:"Turkish lira",
["حمل"]:"Hamal",
["ثور"]:"Sawr",
["جوزا"]:"Jawza",
["سرطان"]:"Saratan",
["اسد"]:"Asad",
["سنبله"]:"Sunbula",
["میزان"]:"Mizan",
["عقرب"]:"Aqrab",
["قوس"]:"Qaws",
["جدی"]:"Jadi",
["دلو"]:"Dalw",
["حوت"]:"Hut",
["جنوری"]:"January",
["فبروری"]:"February",
["مارچ"]:"March",
["اپریل"]:"April",
["می"]:"May",
["جون"]:"June",
["جولای"]:"July",
["اگست"]:"August",
["سپتمبر"]:"September",
["اکتوبر"]:"October",
["نومبر"]:"November",
["دسمبر"]:"December",
["پرداخت حواله دریافتی به گیرنده"]:"Payment of incoming remittance to recipient",
["کارمزد صراف حواله ارسالی"]:"Broker commission for outgoing remittance",
["حواله پاس‌شده به صراف "]:"Remittance forwarded to broker ",
  ["اطلاعات محلی نمایش داده شد"]:"Local data is being displayed",
  ["همگام‌سازی با سرور انجام نشد. تغییرات محلی محفوظ می‌ماند و پس از اتصال دوباره ارسال می‌شود."]:"Server sync failed. Local changes are saved and will be uploaded when the connection returns.",
  ["به‌روزرسانی سرور ناموفق بود"]:"Server refresh failed",
  ["اطلاعات ذخیره‌شده روی گوشی نمایش داده شد. "]:"Data saved on this phone is being displayed. ",
  ["پس از اتصال اینترنت دوباره تلاش کنید."]:"Please try again when you are connected to the internet.",
  ["فایل XLSX آماده شد"]:"XLSX file is ready",
  ["خطا در خروجی"]:"Export error",
  ["ساخت فایل انجام نشد."]:"The file could not be created.",
  ["خروجی "]:"Export ",
  ["خرید و فروش ارز"]:"Foreign Exchange",
  ["ثبت معاملات خرید و فروش ارز"]:"Record currency purchases and sales",
  ["حواله‌ها"]:"Remittances",
  ["ثبت و پیگیری حواله‌های ورودی و خروجی"]:"Create and track incoming and outgoing remittances",
  ["مشاهده نقدینه، طلب‌ها و بدهی‌ها"]:"View cash, receivables and payables",
  ["دریافت و پرداخت"]:"Receipts & Payments",
  ["ثبت دریافت‌ها و پرداخت‌ها"]:"Record receipts and payments",
  ["ثبت کرایه، برق، معاش و سایر هزینه‌ها"]:"Record rent, utilities, salaries and other expenses",
  ["گزارش"]:"Reports",
  ["امنیت، پشتیبان‌گیری و پشتیبانی برنامه"]:"Security, backup and app support",
  ["بخش مشتریان و صراف‌ها"]:"Customers & Brokers",
  ["دفتر صراف‌ها"]:"Broker Directory",
  ["بخش گزارش"]:"Reports Section",
  ["پشتیبان‌گیری"]:"Backup",
  ["برای ورود اولیه اتصال اینترنت لازم است."]:"An internet connection is required for the first sign-in.",
  ["خواندن نشست ذخیره‌شده ممکن نشد."]:"Could not read the saved session.",
  ["پروفایل این کاربر در سرور پیدا نشد."]:"This user profile was not found on the server.",
  ["این حساب توسط مدیر غیرفعال شده است."]:"This account has been deactivated by the administrator.",
  ["برای استفاده آفلاین، این حساب باید قبلاً روی همین گوشی وارد و تأیید شده باشد."]:"To use offline mode, this account must have been signed in and approved on this phone before.",
  ["پروفایل ذخیره‌شده‌ای برای استفاده آفلاین پیدا نشد؛ یک‌بار با اینترنت وارد شوید."]:"No saved profile is available for offline use. Sign in once while connected to the internet.",
  ["شناسه گوشی ذخیره‌شده پیدا نشد."]:"The saved device ID was not found.",
  ["پاسخ ثبت دستگاه از سرور معتبر نیست."]:"The device registration response from the server is invalid.",
  ["این گوشی تأیید شده است."]:"This device is approved.",
  ["این گوشی در انتظار تأیید مدیر است."]:"This device is awaiting administrator approval.",
  ["حالت آفلاین؛ مجوز آخرین‌بار تأییدشدهٔ این گوشی استفاده شد."]:"Offline mode: using this device’s last approved permission.",
  ["تأیید این گوشی قبلاً ذخیره نشده است؛ برای استفاده، یک‌بار با اینترنت و تأیید مدیر وارد شوید."]:"Approval for this device has not been saved. Sign in once with internet access and administrator approval.",
  ["این حساب حذف یا غیرفعال شده است. دسترسی برنامه بسته شد."]:"This account has been deleted or deactivated. App access has been blocked.",
  ["دسترسی این گوشی لغو شده است. ورود دوباره لازم است."]:"Access for this device has been revoked. Please sign in again.",
  ["اینترنت قطع است؛ اطلاعات ذخیره‌شده روی همین گوشی در دسترس است. پس از اتصال، مجوز حساب دوباره بررسی می‌شود."]:"You are offline. Data saved on this phone is available. Account permissions will be checked again when you reconnect.",
  ["تأیید امنیتی حساب از سرور ممکن نشد: "]:"Could not verify account security with the server: ",
  ["تنظیمات اتصال سرور پیدا نشد. فایل app-rn/.env را بررسی کنید و Expo را دوباره اجرا کنید."]:"Server connection settings were not found. Check app-rn/.env and restart Expo.",
  ["ایمیل و رمز عبور را وارد کنید."]:"Enter your email and password.",
  ["ورود ناموفق بود: "]:"Sign-in failed: ",
  ["ورود به حساب نیاز به اینترنت دارد: "]:"Signing in requires an internet connection: ",
  ["سرور رکورد همگام‌سازی‌شده را برنگرداند."]:"The server did not return the synchronized record.",
  ["همگام‌سازی در دسترس نیست یا همگام‌سازی دیگری جریان دارد."]:"Sync is unavailable or another sync is already running.",
  ["همگام‌سازی با سرور در حال انجام است…"]:"Syncing with the server…",
  ["همگام‌سازی با سرور با موفقیت انجام شد."]:"Server sync completed successfully.",
  ["در حال بررسی مجوز این گوشی…"]:"Checking this device’s permission…",
  ["درخواست تأیید گوشی ثبت شد"]:"Device approval request submitted",
  ["تأیید گوشی انجام نشد"]:"Device approval failed",
  ["حالت آفلاین؛ اطلاعات محلی فعال است. "]:"Offline mode: local data is available. ",
  ["تغییرات در صف ارسال: "]:"Changes queued for upload: ",
  ["تلاش برای اتصال"]:"Try to reconnect",
  ["برای محافظت از اطلاعات مالی، یک رمز ۴ تا ۸ رقمی تعیین کن."]:"Set a 4–8 digit PIN to protect your financial data.",
  ["برای ورود رمز امنیتی را وارد کن."]:"Enter your security PIN to continue.",
  ["ثبت رمز و ورود"]:"Set PIN & Continue",
  ["بازکردن قفل"]:"Unlock",
  ["بازکردن قفل حساب کتاب"]:"Unlock Hesab Ketab",
  ["استفاده از رمز"]:"Use PIN",
  ["اثر انگشت یا تشخیص چهره در دسترس نیست."]:"Fingerprint or face recognition is unavailable.",
  ["رمز فعلی درست نیست."]:"The current PIN is incorrect.",
  ["رمز جدید باید ۴ تا ۸ رقم باشد."]:"The new PIN must contain 4–8 digits.",
  ["رمز جدید و تکرار آن یکسان نیست."]:"The new PINs do not match.",
  ["رمز امنیتی تغییر کرد."]:"Security PIN changed.",
  ["ذخیره رمز جدید انجام نشد."]:"Could not save the new PIN.",
  ["قفل PIN خاموش شد."]:"PIN lock disabled.",
  ["خاموش‌کردن قفل انجام نشد."]:"Could not disable the lock.",
  ["رمز باید ۴ تا ۸ رقم باشد."]:"PIN must contain 4–8 digits.",
  ["رمز و تکرار آن یکسان نیست."]:"PIN entries do not match.",
  ["قفل PIN فعال شد."]:"PIN lock enabled.",
  ["فعال‌سازی قفل انجام نشد."]:"Could not enable the lock.",
  ["به دلیل تلاش‌های ناموفق، قفل موقت فعال است. یک دقیقه بعد دوباره تلاش کن."]:"Too many failed attempts. The app is temporarily locked. Try again in one minute.",
  ["دو رمز یکسان نیستند."]:"The PIN entries do not match.",
  ["۵ بار رمز اشتباه وارد شد؛ قفل برای یک دقیقه فعال گردید."]:"Five incorrect PIN attempts. The app is locked for one minute.",
  ["رمز نادرست است. "]:"Incorrect PIN. ",
  [" فرصت باقی مانده."]:" attempts remaining.",
  ["ذخیره یا بررسی تنظیمات امنیتی انجام نشد. دوباره تلاش کن."]:"Could not save or verify security settings. Please try again.",
  ["نام، ایمیل، رمز حداقل ۸ حرفی و صراف را کامل وارد کن."]:"Enter the employee name, email, password (at least 8 characters), and broker.",
  ["صراف انتخاب‌شده معتبر نیست."]:"The selected broker is invalid.",
  ["شناسه مرکزی صراف آماده نیست؛ فهرست را تازه‌سازی کن."]:"The broker’s central ID is not ready. Refresh the list.",
  ["حساب کارمند ساخته و به صراف مرکزی وصل شد: "]:"Employee account created and linked to the central broker: ",
  [" — رمز را امن به کارمند بده."]:" — share the password securely with the employee.",
  ["اتصال سرور تنظیم نشده است."]:"Server connection is not configured.",
  ["» به شناسه مرکزی موجود ناموفق بود: "]:"” to the existing central ID failed: ",
  ["» ناموفق بود: "]:"” failed: ",
  ["سرور برای صراف «"]:"The server did not return a central ID for broker “",
  ["» شناسه مرکزی برنگرداند."]:"”.",
  ["خواندن حساب‌ها ناموفق بود: "]:"Could not load accounts: ",
  ["اتصال صراف این گوشی به شناسه مرکزی انتخاب‌شده ذخیره شد."]:"This phone’s broker was linked to the selected central ID.",
  ["ورود این کارمند مسدود و دسترسی تمام گوشی‌هایش لغو می‌شود. سوابق مالی و نام ثبت‌کننده برای حفظ تاریخچه باقی می‌ماند."]:"This employee will be blocked and access from all their devices will be revoked. Financial records and the creator’s name will be retained.",
  ["دسترسی کارمند غیرفعال و حساب او بایگانی شد؛ سوابق مالی باقی ماند."]:"Employee access was disabled and the account archived. Financial records were retained.",
  ["غیرفعال‌سازی کارمند کامل نشد: "]:"Could not deactivate employee: ",
  ["تغییر حساب مدیر از این صفحه مجاز نیست."]:"The administrator account cannot be changed from this page.",
  ["شماره صراف معتبر نیست؛ یکی از صراف‌های همین گوشی را انتخاب کن."]:"The broker ID is invalid. Select a broker registered on this phone.",
  ["برای فعال‌کردن کارمند، ابتدا یک صراف تعیین کن."]:"Assign a broker before activating the employee.",
  ["صراف انتخاب‌شده شناسه مرکزی ندارد؛ فهرست را تازه‌سازی کن."]:"The selected broker has no central ID. Refresh the list.",
  ["کارمند بایگانی شد؛ ورود و گوشی‌های قبلی مسدود شدند و سوابق مالی باقی ماند."]:"Employee archived. Sign-in and previous devices were blocked; financial records were retained.",
  ["حساب کارمند دوباره فعال شد. گوشی قبلی همچنان لغوشده است؛ گوشی جدید باید درخواست بدهد و مدیر آن را تأیید کند."]:"Employee account reactivated. The previous device remains revoked; a new device must request access and be approved by the administrator.",
  ["تنظیمات کارمند ذخیره شد."]:"Employee settings saved.",
  ["ذخیره تغییرات ناموفق بود: "]:"Could not save changes: ",
  ["تنظیمات صراف"]:"Broker Settings",
  ["برای مدیریت کارمندان هر صراف، نام صراف را انتخاب کنید."]:"Select a broker to manage its employees.",
  ["در حال دریافت فهرست صراف‌ها…"]:"Loading broker list…",
  ["صرافی ثبت نشده است."]:"No brokers have been registered.",
  [" کارمند"]:" employees",
  ["بازگشت به فهرست صراف‌ها"]:"Back to broker list",
  ["کارمندان صراف "]:"Employees of ",
  ["نام، ایمیل، رمز ورود، وضعیت حساب و بخش‌های قابل نمایش را از اینجا تنظیم کنید."]:"Manage the employee’s name, email, password, account status, and visible sections here.",
  ["برای این صراف هنوز کارمندی ثبت نشده است."]:"No employees have been registered for this broker yet.",
  ["کارمند بدون نام"]:"Unnamed employee",
  ["ایمیل کارمند را وارد کن."]:"Enter the employee’s email.",
  ["رمز جدید باید حداقل ۸ حرف باشد."]:"The new password must be at least 8 characters.",
  ["غیرفعال‌کردن حساب"]:"Deactivate account",
  ["فعال‌کردن حساب"]:"Activate account",
  ["بخش‌های قابل نمایش برای کارمند:"]:"Sections visible to the employee:",
  ["با خاموش‌کردن هر گزینه، آن بخش برای کارمند پنهان می‌شود؛ دسترسی داده‌ها و سوابق مالی سرور همچنان رعایت می‌شود."]:"Turning off an option hides that section from the employee. Server-side data permissions and financial history remain enforced.",
  ["ایجاد حساب کارمند برای این صراف"]:"Create an employee account for this broker",
  ["اطلاعات هنوز در دسترس نیست."]:"Information is not available yet.",
};
Object.assign(englishText, {
["ظاهر و زبان"]:"Appearance & Language",
["غیرفعال‌سازی کارمند"]:"Deactivate Employee",
["انصراف"]:"Cancel",
["مدیریت کارمندان"]:"Employee Management",
["تنظیمات حساب کاربر"]:"User account settings",
["ذخیره تغییرات"]:"Save changes",
["در حال بررسی حساب کاربری…"]:"Checking user account…",
["در حال آماده‌سازی حساب کتاب…"]:"Preparing Hesab Ketab…",
["در حال بررسی قفل امنیتی…"]:"Checking security lock…",
["ورود به حساب کتاب"]:"Sign in to Hesab Ketab",
["برای ورود، ایمیل و رمز عبور حسابی را وارد کنید که مدیر در سرور ساخته است."]:"Enter the email and password for the account created for you by the administrator.",
["کلید اتصال در فایل .env تنظیم نشده یا Expo هنوز دوباره راه‌اندازی نشده است."]:"The connection key is missing from .env or Expo has not been restarted.",
["حساب وارد شده، اما پروفایل قابل تأیید نیست."]:"Signed in, but the profile could not be verified.",
["خروج از حساب"]:"Sign out",
["در حال دریافت فهرست مشتریان صراف..."]:"Loading broker customer list...",
["مشتری این صراف پیدا نشد. اتصال صراف به حساب مرکزی را در مدیریت صراف‌ها بررسی کنید."]:"No customer found for this broker. Check the broker’s central account link in Broker Management.",
["پرداخت‌کننده: مرکز"]:"Payer: Center",
["مشتریان مرکز"]:"Center Customers",
["مشتری مرکز ثبت نشده است."]:"No center customers have been registered.",
["سررسید بدهی مشتری"]:"Customer debt due date",
["سررسید حواله"]:"Remittance due date",
["ماندهٔ حساب مشتریان صفر است."]:"Customer account balances are zero.",
["صندوق پشتیبانی"]:"Support Inbox",
["درآمد کارمزد و مصرف به تفکیک کارمند"]:"Fee income and expenses by employee",
["رکوردی برای تفکیک کارمندان وجود ندارد."]:"No records are available for employee breakdown.",
["جزئیات گردش گزارش"]:"Report Ledger Details",
["بیلانس مدیر • نقدینهٔ خالص"]:"Manager Balance • Net Cash",
["مصارف کسرشده از نقدینه"]:"Expenses deducted from cash",
["طلب‌ها و بدهی‌های مشتریان"]:"Customer Receivables & Payables",
["حساب صراف‌ها"]:"Broker Accounts",
["صراف اجراکننده را انتخاب کنید:"]:"Select the broker who will process this remittance:",
["پاس‌کردن حواله به صراف دیگر"]:"Forward remittance to another broker",
["تأیید و پاس‌کردن"]:"Confirm & Forward",
["یک صراف را انتخاب کنید تا فرم حواله باز شود."]:"Select a broker to open the remittance form.",
["بدون حساب مشتری"]:"No customer account",
["حساب مشتری فرستنده"]:"Sender customer account",
["حساب مشتری گیرنده"]:"Receiver customer account",
["ارز مبدأ (اجباری)"]:"Source currency (required)",
["برای ادامه، ارز مبلغ مبدأ را انتخاب کنید."]:"Select the source amount currency to continue.",
["ارز مقصد (اجباری)"]:"Destination currency (required)",
["ارز مبلغ مقصد را انتخاب کنید."]:"Select the destination amount currency.",
["ارز کارمزد (اجباری)"]:"Fee currency (required)",
["ارز کارمزد صراف (اجباری)"]:"Broker fee currency (required)",
["ثبت و اتصال صراف"]:"Save & Link Broker",
["نرخ‌های ارز در برابر افغانی"]:"Exchange Rates Against AFN",
["ثبت نرخ جدید"]:"Add Exchange Rate",
["جزئیات معامله ارز"]:"Exchange Transaction Details",
["ثبت یا ویرایش نرخ ارز"]:"Add or Edit Exchange Rate",
["ارز مبدأ معامله"]:"Transaction Source Currency",
["ارز مقصد معامله"]:"Transaction Destination Currency",
["بدون مشتری"]:"No customer",
["ثبت مصارف دفتر و هزینه‌های جاری"]:"Record office and operating expenses",
["مانند کرایه، برق، انترنت، معاش، ترانسپورت و سایر هزینه‌ها. این ثبت به حساب مشتری یا صراف اضافه نمی‌شود."]:"Examples: rent, electricity, internet, salaries, transport, and other costs. These expenses are not added to a customer or broker account.",
["در این بازه کارمزد حواله‌ای ثبت نشده است."]:"No remittance fees were recorded in this period.",
["این مبلغ قبل از کسر مصارف عمومی است."]:"This amount is before general expenses are deducted.",
["محاسبه با روش میانگین بهای خرید انجام می‌شود: سود فروش = (نرخ فروش − میانگین نرخ خرید) × مقدار فروشِ دارای موجودی."]:"Calculated using weighted average purchase cost: sales profit = (selling rate − average purchase rate) × quantity sold from available stock.",
["اگر مقدار فروخته‌شده از خریدهای ثبت‌شده بیشتر باشد، بخش بدون سابقهٔ خرید در سود محاسبه نمی‌شود."]:"If the quantity sold exceeds recorded purchases, the portion without purchase history is excluded from profit.",
["سود و زیان هر جفت‌ارز جداگانه محاسبه می‌شود؛ برای نمونه USD در برابر AFN و USD در برابر PKR گزارش مستقل دارند."]:"Profit and loss is calculated separately for each currency pair. For example, USD/AFN and USD/PKR have separate reports.",
["در این بازه فروش دارای سابقهٔ خرید ثبت نشده است."]:"No sales with a recorded purchase history were found in this period.",
["مقدار فروش محاسبه‌شده"]:"Calculated sales quantity",
["مصرفی در این بازه ثبت نشده است."]:"No expenses were recorded in this period.",
["کارمزدی برای صراف‌ها در این بازه ثبت نشده است."]:"No broker fees were recorded in this period.",
["بیلانس افتتاحیه، اختتامیهٔ سیستم و موجودی واقعی را ثبت کنید؛ اختلاف خودکار محاسبه و در سرور ذخیره می‌شود."]:"Enter the opening balance, system closing balance, and actual cash count. The difference is calculated automatically and saved to the server.",
["حساب صراف تعیین‌شده"]:"Assigned broker account",
["بیلانس اختتامیهٔ سیستم"]:"System closing balance",
["همان بیلانس مرکز که در برنامه مدیر نمایش داده می‌شود."]:"The center’s total balance after separating transactions attributable to your personal account.",
["فقط گردش‌های قابل شناسایی متعلق به حساب شما: مصارف شخصی، حواله‌های ثبت‌شده یا پرداخت‌شده توسط شما و معاملات متصل به مشتریان شما."]:"Only transactions attributable to your account: personal expenses, remittances created or paid by you, and transactions linked to your customers.",
["بر اساس دریافت و پرداخت نقدی، خرید و فروش ارز و مصارف ثبت‌شده. حواله‌های متصل به مشتری فقط در حساب مشتری و حواله‌های عمومی در نقدینه محاسبه می‌شوند."]:"Based on cash receipts and payments, currency exchange, and recorded expenses. Customer-linked remittances affect only customer accounts; general remittances are included in cash.",
["مصارف ثبت‌شده در محاسبهٔ نقدینه از موجودی هر ارز کم شده‌اند."]:"Recorded expenses have been deducted from each currency’s cash balance.",
["بدهکاری و بستانکاری دستی نیز در همین حساب مشتری جمع می‌شود؛ این گردش‌ها نقدینهٔ صندوق را تغییر نمی‌دهند مگر آن‌که دریافت یا پرداخت واقعی جداگانه ثبت شود."]:"Manual debits and credits are also included in this customer account. They do not change cash on hand unless an actual receipt or payment is recorded separately.",
["درآمد کارمزد حواله‌ها جداگانه نشان داده می‌شود. مصارف عمومی در بخش بعدی جداست و تا وقتی به هر حواله وصل نشده، از سود یک حوالهٔ مشخص کم نمی‌شود."]:"Remittance fee income is shown separately. General expenses appear in the next section and are not deducted from an individual remittance’s profit unless linked to that remittance.",
["در حال دریافت اطلاعات…"]:"Loading information…",
["تاریخ و ساعت"]:"Date & Time",
["کاربر انجام‌دهنده"]:"Performed By",
["شناسه رکورد"]:"Record ID",
["شناسه کاربر"]:"User ID",
});
Object.assign(englishText, {
 ["تلاش برای اتصال"]:"Trying to connect",
 ["برای مدیریت کارمندان هر صراف، نام صراف را انتخاب کنید."]:"Select a broker to manage its employees.",
 ["در حال دریافت فهرست صراف‌ها…"]:"Loading broker list…",
 ["صرافی ثبت نشده است."]:"No brokers have been registered.",
 ["بازگشت به فهرست صراف‌ها"]:"Back to broker list",
 ["نام، ایمیل، رمز ورود، وضعیت حساب و بخش‌های قابل نمایش را از اینجا تنظیم کنید."]:"Manage the employee's name, email, password, account status, and visible sections here.",
 ["برای این صراف هنوز کارمندی ثبت نشده است."]:"No employees have been registered for this broker yet.",
 ["بخش‌های قابل نمایش برای کارمند:"]:"Sections visible to the employee:",
 ["با خاموش‌کردن هر گزینه، آن بخش برای کارمند پنهان می‌شود؛ دسترسی داده‌ها و سوابق مالی سرور همچنان رعایت می‌شود."]:"Turning off an option hides that section from the employee. Server-side data permissions and financial history remain enforced.",
 ["ایجاد حساب کارمند برای این صراف"]:"Create an employee account for this broker",
 ["حساب‌کتاب"]:"Hesab Ketab",
 ["حساب‌کتاب یک برنامه برای مدیریت منظم و یک‌جای امور مالی صرافی و کسب‌وکار است. با این برنامه می‌توانید حواله‌ها، معاملات، حساب صراف‌ها، دریافت‌ها و پرداخت‌ها و بیلانس‌ها را ثبت و پیگیری کنید."]:"Hesab Ketab is an all-in-one financial management app for exchange businesses and other businesses. Use it to record and track remittances, transactions, broker accounts, receipts, payments, and balances.",
 ["امکانات و مزیت‌ها"]:"Features & Benefits",
 ["• ثبت و پیگیری حواله‌ها و وضعیت پرداخت آن‌ها"]:"• Record and track remittances and their payment status",
 ["• مدیریت حساب صراف‌ها، معاملات و کارمزدها"]:"• Manage broker accounts, transactions, and fees",
 ["• مشاهده بیلانس‌ها و گزارش‌های مالی برای بررسی دقیق‌تر حساب‌ها"]:"• Review balances and financial reports for better account oversight",
 ["• همگام‌سازی اطلاعات با سرور برای دسترسی هماهنگ به اطلاعات"]:"• Sync information with the server for consistent access across devices",
 ["اطلاعات برنامه"]:"App Information",
 ["نسخه برنامه: 1.0.0"]:"App version: 1.0.0",
 ["فناوری: React Native و Expo"]:"Technology: React Native & Expo",
 ["سازنده"]:"Developer",
 ["تأیید تاریخ"]:"Confirm Date",
 ["عکس با کمره"]:"Take Photo",
 ["انتخاب از گالری"]:"Choose from Gallery",
 ["عکس تذکره با کمره"]:"Take ID Photo",
 ["آخرین معاملات"]:"Recent Transactions",
 ["فهرست مصارف"]:"Expense List",
 ["مشتریان صراف"]:"Broker Customers",
});
Object.assign(englishText, {
 ["خطای نامشخص"]:"Unknown error",
 ["خطای ناشناخته"]:"Unknown error",
 ["خطا"]:"Error",
 ["موفق"]:"Successful",
 ["انجام شد"]:"Completed",
 ["ثبت شد"]:"Saved",
 ["ثبت نشد"]:"Not saved",
 ["دسترسی محدود"]:"Limited access",
 ["اطلاعات ناقص"]:"Incomplete information",
 ["انتخاب ارز ضروری است"]:"Currency selection is required",
 ["اتصال سرور برقرار نیست."]:"Server connection is unavailable.",
 ["اتصال سرور تنظیم نشده است."]:"Server connection is not configured.",
 ["نشست ورود معتبر نیست."]:"The login session is invalid.",
 ["نشست کاربری معتبر نیست."]:"The user session is invalid.",
 ["خطا در خروجی"]:"Export error",
 ["PDF آماده شد"]:"PDF is ready",
 ["فایل XLSX آماده شد"]:"XLSX file is ready",
 ["ساخت فایل انجام نشد."]:"Could not create the file.",
 ["دریافت پول"]:"Receive Money",
 ["پرداخت پول"]:"Pay Money",
 ["دریافت پول از صراف"]:"Receive Money from Broker",
 ["پرداخت پول به صراف"]:"Pay Money to Broker",
 ["دریافت/پرداخت"]:"Receipt / Payment",
 ["تسویه"]:"Settlement",
 ["حساب تسویه"]:"Settlement Account",
 ["خرید"]:"Buy",
 ["فروش"]:"Sell",
 ["خرید و فروش ارز"]:"Currency Exchange",
 ["معامله ارز"]:"Currency Transaction",
 ["معاملات ارز"]:"Currency Transactions",
 ["حواله‌ها"]:"Remittances",
 ["حواله"]:"Remittance",
 ["حواله ورودی"]:"Incoming Remittance",
 ["حواله خروجی"]:"Outgoing Remittance",
 ["حواله ارسالی"]:"Outgoing Remittance",
 ["حواله دریافتی"]:"Incoming Remittance",
 ["حواله قدیمی"]:"Legacy Remittance",
 ["حواله پاس‌شده به صراف "]:"Remittance forwarded to broker ",
 ["حواله ارسالی به صراف"]:"Remittance sent to broker",
 ["حواله دریافتی از صراف"]:"Remittance received from broker",
 ["پرداخت حواله دریافتی به گیرنده"]:"Pay Incoming Remittance to Recipient",
 ["کارمزد حواله ارسالی"]:"Outgoing Remittance Fee",
 ["کارمزد صراف حواله%"]:"Broker Remittance Fee %",
 ["کارمزد حواله%"]:"Remittance Fee %",
 ["مبلغ حواله دریافتی (مقصد)"]:"Incoming Remittance Amount (Destination)",
 ["مبلغ حواله ارسالی (مبدأ)"]:"Outgoing Remittance Amount (Source)",
 ["مبلغ حواله"]:"Remittance Amount",
 ["مبلغ پرداختی"]:"Payment Amount",
 ["ارز پرداختی"]:"Payment Currency",
 ["پرداخت‌کننده"]:"Payer",
 ["فرستنده"]:"Sender",
 ["گیرنده"]:"Recipient",
 ["ارسالی"]:"Outgoing",
 ["دریافتی"]:"Incoming",
 ["در انتظار"]:"Pending",
 ["لغوشده"]:"Cancelled",
 ["لغو شده توسط "]:"Cancelled by ",
 ["پاس شد"]:"Forwarded",
 ["شرح"]:"Description",
 ["یادداشت"]:"Note",
 ["بدون یادداشت"]:"No note",
 ["بدون حساب مشتری"]:"No customer account",
 ["حساب عمومی"]:"General Account",
 ["صراف"]:"Broker",
 ["صراف مربوط"]:"Assigned Broker",
 ["صراف ثبت‌شده"]:"Registered Broker",
 ["صراف بدهکار است"]:"Broker Owes",
 ["صراف طلبکار است"]:"Broker Is Owed",
 ["صراف: "]:"Broker: ",
 ["کارمند"]:"Employee",
 ["کاربر"]:"User",
 ["مشتریان من"]:"My Customers",
 ["ما بدهکار هستیم"]:"We Owe",
 ["گردش حساب"]:"Account Ledger",
 ["ثبت گردش حساب"]:"Record Account Entry",
 ["امکان ویرایش نیست"]:"Editing is not available",
 ["حذف ممکن نیست"]:"Cannot Delete",
 ["نام تکراری"]:"Duplicate Name",
 ["نامشخص"]:"Unknown",
 ["شرح: "]:"Description: ",
 ["مبلغ: "]:"Amount: ",
 ["شناسه"]:"ID",
 ["زمان ثبت"]:"Created At",
 ["وضعیت"]:"Status",
 ["نوع"]:"Type",
 ["شماره پیگیری"]:"Tracking Number",
 ["شناسه صراف"]:"Broker ID",
 ["شناسه مشتری"]:"Customer ID",
 ["نرخ تبدیل"]:"Exchange Rate",
 ["کارمزد"]:"Fee",
 ["دسته‌بندی"]:"Category",
 ["زمان نامشخص"]:"Unknown Time",
 ["اجناس"]:"Items",
 ["معاملات حساب"]:"Account Transactions",
 ["حساب مبدأ"]:"Source Account",
 ["حساب مقصد"]:"Destination Account",
 ["انتقال به "]:"Transfer to ",
 ["انتقال از "]:"Transfer from ",
 ["انتقال به صراف "]:"Transfer to broker ",
 ["انتقال از صراف "]:"Transfer from broker ",
 ["کسر"]:"Deduction",
 ["افزایش"]:"Increase",
 ["سود "]:"Profit ",
 ["زیان "]:"Loss ",
 ["خاموش"]:"Off",
 ["پرسش عمومی"]:"General Question",
 ["گزارش خطا"]:"Bug Report",
 ["سایر"]:"Other",
 ["انتخاب صراف"]:"Select Broker",
 ["انتخاب مشتری فرستنده"]:"Select Sender Customer",
 ["انتخاب مشتری گیرنده"]:"Select Recipient Customer",
 ["مبدأ، مقصد متفاوت و مبلغ معتبر را انتخاب کنید."]:"Select different source and destination accounts and enter a valid amount.",
 ["برای ورود اولیه اتصال اینترنت لازم است."]:"An internet connection is required for the first sign-in.",
 ["خواندن نشست ذخیره‌شده ممکن نشد."]:"Could not read the saved session.",
 ["پروفایل این کاربر در سرور پیدا نشد."]:"This user's server profile was not found.",
 ["این حساب توسط مدیر غیرفعال شده است."]:"This account has been deactivated by the administrator.",
 ["ایمیل و رمز عبور را وارد کنید."]:"Enter your email and password.",
 ["ورود ناموفق بود: "]:"Sign-in failed: ",
 ["ورود به حساب نیاز به اینترنت دارد: "]:"Signing in requires an internet connection: ",
 ["اتصال برقرار نیست."]:"No connection.",
 ["این گوشی تأیید شده است."]:"This device is approved.",
 ["در انتظار تأیید مدیر"]:"Pending administrator approval",
 ["حالت آفلاین"]:"Offline mode",
 ["همگام‌سازی با سرور در حال انجام است…"]:"Syncing with the server…",
 ["دریافت از سرور ناموفق: "]:"Server download failed: ",
 ["همگام‌سازی ناموفق: "]:"Synchronization failed: ",
 ["ذخیره تغییرات ناموفق بود: "]:"Could not save changes: ",
 ["انتقال ثبت نشد: "]:"Transfer was not saved: ",
 ["ثبت پاسخ"]:"Send Reply",
 ["موضوع درخواست"]:"Request Subject",
 ["نوع درخواست"]:"Request Type",
 ["پاسخ پشتیبانی"]:"Support Reply",
 ["تأیید گوشی"]:"Approve Device",
 ["لغو دسترسی"]:"Revoke Access",
 ["غیرفعال‌سازی کارمند"]:"Deactivate Employee",
 ["تنظیمات صراف"]:"Broker Settings",
 ["بخش مشتریان و صراف‌ها"]:"Customers & Brokers",
 ["دفتر صراف‌ها"]:"Broker Ledger",
 ["بخش گزارش"]:"Reports Section",
 ["پشتیبان‌گیری"]:"Backup",
 ["ثبت معاملات خرید و فروش ارز"]:"Record currency purchases and sales",
 ["ثبت و پیگیری حواله‌های ورودی و خروجی"]:"Record and track incoming and outgoing remittances",
 ["مشاهده نقدینه، طلب‌ها و بدهی‌ها"]:"View cash, receivables, and payables",
 ["مدیریت مشتریان و صراف‌ها"]:"Manage customers and brokers",
 ["ثبت دریافت‌ها و پرداخت‌ها"]:"Record receipts and payments",
 ["ثبت کرایه، برق، معاش و سایر هزینه‌ها"]:"Record rent, electricity, salaries, and other expenses",
 ["امنیت، پشتیبان‌گیری و پشتیبانی برنامه"]:"App security, backup, and support",
 ["اطلاعات محلی نمایش داده شد"]:"Local information is displayed",
 ["به‌روزرسانی سرور ناموفق بود"]:"Server update failed",
 ["اطلاعات ذخیره‌شده روی گوشی نمایش داده شد. "]:"Information saved on this device is displayed. ",
 ["پس از اتصال اینترنت دوباره تلاش کنید."]:"Please try again when an internet connection is available.",
 ["همگام‌سازی با سرور انجام نشد. تغییرات محلی محفوظ می‌ماند و پس از اتصال دوباره ارسال می‌شود."]:"Server sync failed. Local changes are preserved and will be sent when the connection is restored.",
 ["قبل: "]:"Before: ",
 [" | بعد: "]:" | After: ",
 [" | نرخ "]:" | Rate ",
 [" • یادداشت: "]:" • Note: ",
 [" • نرخ "]:" • Rate ",
 [" • شهر مبدا: "]:" • Origin city: ",
 [" • شهر مقصد: "]:" • Destination city: ",
 [" • مبلغ مقصد: "]:" • Destination amount: ",
 [" • کارمزد: "]:" • Fee: ",
 [" • وضعیت: "]:" • Status: ",
 [" • مبلغ مقابل: "]:" • Counter amount: ",
 [" • مقصد: "]:" • Destination: ",
 [" • مجموع "]:" • Total ",
 [" • حواله "]:" • Remittance ",
 ["بیلانس"]:"Balance",
 ["موجودی واقعی"]:"Actual Cash",
 ["افغانی"]:"Afghani",
 ["دالر"]:"US Dollar",
 ["کلدار"]:"Pakistani Rupee",
 ["تومان"]:"Toman",
 ["ریال سعودی"]:"Saudi Riyal",
 ["لیره"]:"Lira",
 ["صفر"]:"zero",
 ["میلیارد"]:"billion",
 ["میلیون"]:"million",
 ["هزار"]:"thousand",
 ["منفی "]:"minus ",
 ["جنوری"]:"January",["فبروری"]:"February",["مارچ"]:"March",["اپریل"]:"April",
 ["می"]:"May",["جون"]:"June",["جولای"]:"July",["اگست"]:"August",
 ["سپتمبر"]:"September",["اکتوبر"]:"October",["نومبر"]:"November",["دسمبر"]:"December",
 ["حمل"]:"March–April",["ثور"]:"April–May",["جوزا"]:"May–June",["سرطان"]:"June–July",
 ["اسد"]:"July–August",["سنبله"]:"August–September",["میزان"]:"September–October",
 ["عقرب"]:"October–November",["قوس"]:"November–December",["جدی"]:"December–January",
 ["دلو"]:"January–February",["حوت"]:"February–March"
});

Object.assign(englishText, {
 ['نقد واقعی']:'Actual Cash',
 ['ضمیمه‌کردن عکس رسید اختیاری است. روش موردنظر را انتخاب کنید.']:'Attaching a payment receipt photo is optional. Choose how to proceed.',
 ['دوربین']:'Camera',
 ['خلاصهٔ مصرف']:'Expense Summary',
 ['روزانه']:'Daily',
 ['ماهانه']:'Monthly',
 ['تمام وقت']:'All Time',
 ['خلاصهٔ نتیجه در این بازه']:'Summary for This Period',
 ['تنظیم اعلان']:'Set Reminder',
 ['کوچک‌کردن خلاصه مصرف']:'Collapse expense summary',
 ['بازکردن خلاصه مصرف']:'Expand expense summary',
 ['تنظیمات قفل و PIN']:'PIN & Lock Settings',
 ['وضعیت قفل PIN: ']: 'PIN lock status: ',
 ['قفل خودکار هنگام خارج‌شدن از برنامه: ']: 'Auto-lock when leaving the app: ',
 ['فعال']:'Enabled',
 ['خاموش']:'Disabled',
 ['خاموش‌کردن قفل خودکار']:'Disable Auto-Lock',
 ['فعال‌کردن قفل خودکار']:'Enable Auto-Lock',
 ['تنظیم قفل خودکار ذخیره شد.']:'Auto-lock setting saved.',
 ['رمز فعلی']:'Current PIN',
 ['رمز جدید (۴ تا ۸ رقم)']:'New PIN (4–8 digits)',
 ['تکرار رمز جدید']:'Confirm New PIN',
 ['قفل برنامه فعال شد.']:'App locked.',
 ['خواندن تنظیمات قفل ممکن نشد.']:'Could not load lock settings.',
 ['خاموش‌کردن قفل انجام نشد.']:'Could not disable the lock.',
 ['فعال‌سازی قفل انجام نشد.']:'Could not enable the lock.',
 ['قفل برنامه']:'App Lock',
 ['رمز امنیتی']:'Security PIN',
 ['رمز نادرست است. ']:'Incorrect PIN. ',
 [' فرصت باقی مانده.']:' attempts remaining.'
});

function tr(value:unknown,language:'fa'|'en'=activeLanguage):unknown{
 if(language!=='en'||typeof value!=='string')return value;
 const exact=englishText[value];if(exact)return exact;
 const trimmed=value.trim();const translated=englishText[trimmed];
 if(translated){const at=value.indexOf(trimmed);return value.slice(0,at)+translated+value.slice(at+trimmed.length);}
 let output=value;
 const keys=Object.keys(englishText).filter(key=>key.length>2&&output.includes(key)).sort((a,b)=>b.length-a.length);
 for(const key of keys) output=output.split(key).join(englishText[key]);
 return output;
}
const Alert={alert:(title?:string,message?:string,buttons?:any[],options?:any)=>NativeAlert.alert(String(tr(title)||''),tr(message) as string|undefined,buttons?.map(b=>({...b,text:tr(b.text) as string})) as any,options)};
function translateNode(node:React.ReactNode,language:'fa'|'en'):React.ReactNode{
 if(typeof node==='string')return tr(node,language) as string;
 if(Array.isArray(node))return node.map((child,index)=><React.Fragment key={index}>{translateNode(child,language)}</React.Fragment>);
 if(React.isValidElement(node)&&(node as React.ReactElement<any>).props?.children!==undefined)return React.cloneElement(node as any,undefined,translateNode((node as React.ReactElement<any>).props.children,language));
 return node;
}
function localizedStyle(style:any,language:'fa'|'en'){const flat=StyleSheet.flatten(style)||{};if(language!=='en')return style;const next={...flat};if(next.flexDirection==='row-reverse')next.flexDirection='row';if(next.alignItems==='flex-end')next.alignItems='flex-start';if(next.textAlign==='right')next.textAlign='left';return next;}
function View(props:any){const appearance=useContext(AppearanceContext);const language=appearance?.language||'fa';return <RNView {...props} style={localizedStyle(props.style,language)}/>;}
function roomyContentStyle(style:any){const flat=StyleSheet.flatten(style)||{};const next={...flat};for(const key of ['padding','paddingHorizontal','paddingVertical','paddingTop','paddingBottom','paddingLeft','paddingRight'])if(typeof next[key]==='number'&&next[key]>0&&next[key]<36)next[key]+=2;if(typeof next.gap==='number')next.gap=Math.min(next.gap+3,22);if(typeof next.rowGap==='number')next.rowGap=Math.min(next.rowGap+3,22);return next;}
const ScrollView=React.forwardRef<any,any>((props,ref)=>{const appearance=useContext(AppearanceContext);const language=appearance?.language||'fa';const syncNow=useContext(CloudSyncContext);const [refreshing,setRefreshing]=useState(false);const bounded=!!props.nestedScrollEnabled||!!StyleSheet.flatten(props.style)?.maxHeight;const onPullRefresh=async()=>{if(refreshing)return;setRefreshing(true);try{if(syncNow)await syncNow();if(props.onRefresh)await props.onRefresh();}finally{setRefreshing(false);}};const refreshControl=props.refreshControl??(!bounded?<RNRefreshControl refreshing={refreshing} onRefresh={onPullRefresh} tintColor={appearance?.mode==='dark'?'#FFFFFF':'#1769AA'} colors={['#1769AA']} />:undefined);return <RNScrollView ref={ref} {...props} refreshControl={refreshControl} style={localizedStyle(props.style,language)} contentContainerStyle={localizedStyle(roomyContentStyle(props.contentContainerStyle),language)}/>;});
function Text(props:any){const appearance=useContext(AppearanceContext);const language=appearance?.language||'fa';return <PaperText {...props} style={localizedStyle(props.style,language)}>{translateNode(props.children,language)}</PaperText>;}
function Button(props:any){const appearance=useContext(AppearanceContext);const language=appearance?.language||'fa';return <PaperButton {...props} style={localizedStyle(props.style,language)} contentStyle={localizedStyle(props.contentStyle,language)} accessibilityLabel={tr(props.accessibilityLabel,language) as any}>{translateNode(props.children,language)}</PaperButton>;}
const Appbar={...PaperAppbar,Header:(props:any)=><PaperAppbar.Header {...props} statusBarHeight={0}/>,Content:(props:any)=>{const appearance=useContext(AppearanceContext);const language=appearance?.language||'fa';return <PaperAppbar.Content {...props} title={tr(props.title,language)} titleStyle={localizedStyle(props.titleStyle,language)}/>;},Action:(props:any)=>{const appearance=useContext(AppearanceContext);const language=appearance?.language||'fa';return <PaperAppbar.Action {...props} accessibilityLabel={tr(props.accessibilityLabel,language) as any}/>;},BackAction:(props:any)=>{const appearance=useContext(AppearanceContext);const language=appearance?.language||'fa';return <PaperAppbar.BackAction {...props} accessibilityLabel={tr(props.accessibilityLabel,language) as any}/>;}};
const Chip=(props:any)=>{const appearance=useContext(AppearanceContext);const language=appearance?.language||'fa';return <PaperChip {...props} text={tr(props.text,language) as any}>{translateNode(props.children,language)}</PaperChip>;};
const Dialog=Object.assign((props:React.ComponentProps<typeof PaperDialog>)=><PaperDialog {...props}/>,{
 Title:(props:any)=>{const appearance=useContext(AppearanceContext);const language=appearance?.language||'fa';return <PaperDialog.Title {...props} style={localizedStyle(props.style,language)}>{translateNode(props.children,language)}</PaperDialog.Title>;},
 Content:PaperDialog.Content,Actions:PaperDialog.Actions,ScrollArea:PaperDialog.ScrollArea
});

const FAB=(props:any)=>{const appearance=useContext(AppearanceContext);return <PaperFAB {...props} label={tr(props.label,appearance?.language||'fa') as any} accessibilityLabel={tr(props.accessibilityLabel,appearance?.language||'fa') as any}/>;};


const TextInput=Object.assign((props:React.ComponentProps<typeof PaperTextInput>)=>{const appearance=useContext(AppearanceContext);const language=appearance?.language||'fa';return <PaperTextInput {...props} label={tr(props.label,language) as any} placeholder={tr(props.placeholder,language) as any} style={localizedStyle(props.style,language)} contentStyle={localizedStyle(props.contentStyle,language)} textAlign={language==='en'?'left':props.textAlign}/>;},{Icon:PaperTextInput.Icon,Affix:PaperTextInput.Affix});
const Searchbar=(props:React.ComponentProps<typeof PaperSearchbar>)=>{const appearance=useContext(AppearanceContext);const language=appearance?.language||'fa';return <PaperSearchbar {...props} placeholder={tr(props.placeholder,language) as any} style={localizedStyle(props.style,language)}/>;};




async function refreshWithCloud(load:()=>Promise<void>,syncNow:(()=>Promise<boolean>)|null){
 try{
  const synced=syncNow?await syncNow():false;
  await load();
  if(!synced)Alert.alert('اطلاعات محلی نمایش داده شد','همگام‌سازی با سرور انجام نشد. تغییرات محلی محفوظ می‌ماند و پس از اتصال دوباره ارسال می‌شود.');
 }catch(e:any){
  try{await load();}catch{}
  Alert.alert('به‌روزرسانی سرور ناموفق بود','اطلاعات ذخیره‌شده روی گوشی نمایش داده شد. '+(e?.message||'پس از اتصال اینترنت دوباره تلاش کنید.'));
 }
}

type ModuleKey = 'assistant' | 'dashboard' | 'parties' | 'customers' | 'exchange' | 'remittances' | 'brokers' | 'payments' | 'expenses' | 'reports' | 'balance' | 'backup' | 'activity' | 'inbox' | 'settings' | 'reportCenter' | 'support' | 'pinSettings' | 'devices' | 'employees' | 'reminders' | 'appearance' | 'about';
type Customer = { id: number; name: string; phone: string | null; address: string | null; image_path?: string | null; owner_user_id?: string | null; broker_uuid?: string | null; local_broker_id?: number | null; due_date?: string | null };


const currencyFa=(code:string)=>({AFN:'افغانی',USD:'دالر',PKR:'کلدار',IRR:'تومان',SAR:'ریال سعودی',TRY:'لیره ترکی',EUR:'یورو',AED:'درهم',CNY:'یوان',GBP:'پوند',KWD:'دینار کویت',INR:'روپیه هند'}[code]||code);
const jalaliMonths=['حمل','ثور','جوزا','سرطان','اسد','سنبله','میزان','عقرب','قوس','جدی','دلو','حوت'];
function gregorianToJalali(gy:number,gm:number,gd:number){
 const gdm=[0,31,59,90,120,151,181,212,243,273,304,334];const gy2=gm>2?gy+1:gy;
 let days=355666+365*gy+Math.floor((gy2+3)/4)-Math.floor((gy2+99)/100)+Math.floor((gy2+399)/400)+gd+gdm[gm-1];
 let jy=-1595+33*Math.floor(days/12053);days%=12053;jy+=4*Math.floor(days/1461);days%=1461;
 if(days>365){jy+=Math.floor((days-1)/365);days=(days-1)%365;}
 let jm,jd;if(days<186){jm=1+Math.floor(days/31);jd=1+days%31;}else{jm=7+Math.floor((days-186)/30);jd=1+(days-186)%30;}
 return {jy,jm,jd};
}
function dateBoth(value:string){
 if(!value)return '';const m=value.slice(0,10).match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m)return value;
 const gy=Number(m[1]),gm=Number(m[2]),gd=Number(m[3]),j=gregorianToJalali(gy,gm,gd);
 if(activeLanguage==='en')return new Date(gy,gm-1,gd).toLocaleDateString('en-US',{day:'numeric',month:'short',year:'numeric'});
 const months=['جنوری','فبروری','مارچ','اپریل','می','جون','جولای','اگست','سپتمبر','اکتوبر','نومبر','دسمبر'];
 return `${j.jd} ${jalaliMonths[j.jm-1]} ${j.jy}  |  ${gd} ${months[gm-1]} ${gy}`;
}
function timeOnly(value?:string|null){if(!value)return '—';const normalized=value.includes('T')?value:value.replace(' ','T');const hasZone=/([zZ]|[+-]\d{2}:?\d{2})$/.test(normalized);const parsed=new Date(hasZone?normalized:normalized+'Z');return Number.isNaN(parsed.getTime())?value.slice(11,16)||'—':parsed.toLocaleTimeString(activeLanguage==='en'?'en-US':'fa-AF',{hour:'2-digit',minute:'2-digit',hour12:false});}
const wordOnes=['','یک','دو','سه','چهار','پنج','شش','هفت','هشت','نه'],wordTeens=['ده','یازده','دوازده','سیزده','چهارده','پانزده','شانزده','هفده','هجده','نوزده'],wordTens=['','','بیست','سی','چهل','پنجاه','شصت','هفتاد','هشتاد','نود'],wordHundreds=['','یکصد','دویست','سهصد','چهارصد','پانصد','ششصد','هفتصد','هشتصد','نهصد'];
function underThousandWords(n:number){const a:string[]=[];const h=Math.floor(n/100),r=n%100;if(h)a.push(wordHundreds[h]);if(r>=10&&r<20)a.push(wordTeens[r-10]);else{const t=Math.floor(r/10),o=r%10;if(t)a.push(wordTens[t]);if(o)a.push(wordOnes[o]);}return a.join(' و ');}
const enOnes=['zero','one','two','three','four','five','six','seven','eight','nine'],enTeens=['ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'],enTens=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
function englishUnderThousand(n:number){const parts:string[]=[];const h=Math.floor(n/100),r=n%100;if(h)parts.push(enOnes[h]+' hundred');if(r>=10&&r<20)parts.push(enTeens[r-10]);else{const t=Math.floor(r/10),o=r%10;if(t)parts.push(enTens[t]);if(o)parts.push(enOnes[o]);}return parts.join(' ');}
function amountWords(value:number){let n=Math.floor(Math.abs(value));if(activeLanguage==='en'){if(!n)return 'zero';const units=[{v:1000000000,n:'billion'},{v:1000000,n:'million'},{v:1000,n:'thousand'},{v:1,n:''}];const parts:string[]=[];for(const u of units){const q=Math.floor(n/u.v);if(q){parts.push(englishUnderThousand(q)+(u.n?' '+u.n:''));n%=u.v;}}return (value<0?'minus ':'')+parts.join(' ');}if(!n)return 'صفر';const units=[{v:1000000000,n:'میلیارد'},{v:1000000,n:'میلیون'},{v:1000,n:'هزار'},{v:1,n:''}];const parts:string[]=[];for(const u of units){const q=Math.floor(n/u.v);if(q){parts.push(underThousandWords(q)+(u.n?' '+u.n:''));n%=u.v;}}return (value<0?'منفی ':'')+parts.join(' و ');}
function currencyInWords(code:string){if(activeLanguage==='en'){const names:Record<string,string>={AFN:'Afghan afghanis',USD:'US dollars',PKR:'Pakistani rupees',IRR:'Iranian tomans',SAR:'Saudi riyals',TRY:'Turkish lira'};return names[code]||code;}const names:Record<string,string>={AFN:'افغانی',USD:'دالر',PKR:'کلدار',IRR:'تومان',SAR:'ریال سعودی',TRY:'لیره'};return names[code]||code;}

const colors = {
  background: '#071426', surface: '#102541', surface2: '#142F50', primary: '#35A7FF',
  secondary: '#63D6E8', text: '#F4F8FF', muted: '#A9BDD5', outline: '#294B70',
  cyan: '#0B91B8', violet: '#7658C8', teal: '#087F78', indigo: '#435CC4',
  purple: '#914EB2', green: '#16835B', orange: '#B96C27', blue: '#176EB8'
};


async function exportDateStamp(){return today();}
function safeExportName(value:string){return value.replace(/[\\:*?"<>|]/g,'-').replace(/\//g,'-').replace(/\s+/g,'-').replace(/-+/g,'-').slice(0,90);}
async function exportPdf(title:string,rows:string[][],fileBase:string){
 const esc=(v:string)=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const language=activeLanguage==='en'?'en':'fa';const direction=language==='en'?'ltr':'rtl';const align=language==='en'?'left':'right';
 const body=rows.map(row=>'<tr>'+row.map(cell=>'<td>'+esc(String(tr(cell)??''))+'</td>').join('')+'</tr>').join('');
 const html='<!doctype html><html lang="'+language+'"><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;direction:'+direction+';padding:24px;color:#172033}h2{text-align:center}table{width:100%;border-collapse:collapse}td{border:1px solid #9aa5b5;padding:8px;text-align:'+align+';font-size:12px}</style></head><body><h2>'+esc(String(tr(title)??''))+'</h2><table>'+body+'</table></body></html>';
 const file=await Print.printToFileAsync({html});
 const target=(FileSystem.cacheDirectory||'')+safeExportName(fileBase)+'-'+exportDateStamp()+'.pdf';
 try{await FileSystem.deleteAsync(target,{idempotent:true});}catch{}
 await FileSystem.moveAsync({from:file.uri,to:target});
 if(await Sharing.isAvailableAsync())await Sharing.shareAsync(target,{mimeType:'application/pdf',dialogTitle:title});
 else Alert.alert('PDF آماده شد',target);
}
function xmlEscape(value:string){return String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');}
function excelColumn(index:number){let n=index+1,out='';while(n>0){const r=(n-1)%26;out=String.fromCharCode(65+r)+out;n=Math.floor((n-1)/26);}return out;}
function bytesToBase64(bytes:Uint8Array){const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';let out='';for(let i=0;i<bytes.length;i+=3){const a=bytes[i],b=i+1<bytes.length?bytes[i+1]:0,c=i+2<bytes.length?bytes[i+2]:0;out+=chars[a>>2]+chars[((a&3)<<4)|(b>>4)]+(i+1<bytes.length?chars[((b&15)<<2)|(c>>6)]:'=')+(i+2<bytes.length?chars[c&63]:'=');}return out;}
async function exportExcel(title:string,rows:string[][],fileBase:string){
 const localizedRows=rows.map(row=>row.map(cell=>String(tr(cell)??'')));const localizedTitle=String(tr(title)??'');
 const sheetRows=localizedRows.map((row,ri)=>'<row r="'+(ri+1)+'">'+row.map((cell,ci)=>{const ref=excelColumn(ci)+(ri+1);const value=String(cell??'');if(/^-?\d+(?:\.\d+)?$/.test(value.trim()))return '<c r="'+ref+'"><v>'+value.trim()+'</v></c>';return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xmlEscape(value)+'</t></is></c>';}).join('')+'</row>').join('');
 const files:Record<string,string>={
  '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
  '_rels/.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  'xl/workbook.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'+xmlEscape(localizedTitle.slice(0,31)||(activeLanguage==='en'?'Report':'گزارش'))+'" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+sheetRows+'</sheetData></worksheet>'
 };
 const bytes=zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,strToU8(v)])),{level:6});
 const target=(FileSystem.cacheDirectory||'')+safeExportName(fileBase)+'-'+exportDateStamp()+'.xlsx';
 await FileSystem.writeAsStringAsync(target,bytesToBase64(bytes),{encoding:FileSystem.EncodingType.Base64});
 if(await Sharing.isAvailableAsync())await Sharing.shareAsync(target,{mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',dialogTitle:title,UTI:'org.openxmlformats.spreadsheetml.sheet'});
 else Alert.alert('فایل XLSX آماده شد',target);
}
function ExportMenu({title,rows,fileBase}:{title:string;rows:string[][];fileBase:string}){
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const run=async(kind:'pdf'|'excel')=>{if(busy)return;setBusy(true);try{if(kind==='pdf')await exportPdf(title,rows,fileBase);else await exportExcel(title,rows,fileBase);setOpen(false);}catch(e){Alert.alert('خطا در خروجی',e instanceof Error?e.message:'ساخت فایل انجام نشد.');}finally{setBusy(false);}};
 return <><Appbar.Action icon="file-export-outline" onPress={()=>setOpen(true)} iconColor={colors.text}/><Portal><Dialog visible={open} onDismiss={()=>setOpen(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>خروجی {title}</Dialog.Title><Dialog.Content><Text style={styles.customerMeta}>نوع فایل را انتخاب کنید؛ نام فایل همراه تاریخ امروز ساخته می‌شود.</Text><View style={{gap:10,marginTop:14}}><Button mode="outlined" icon="file-pdf-box" loading={busy} disabled={busy} onPress={()=>run('pdf')}>ذخیره و اشتراک PDF</Button><Button mode="outlined" icon="file-excel" loading={busy} disabled={busy} onPress={()=>run('excel')}>خروجی Excel واقعی (XLSX)</Button></View></Dialog.Content><Dialog.Actions><Button onPress={()=>setOpen(false)} disabled={busy}>بستن</Button></Dialog.Actions></Dialog></Portal></>;
}

function makePaperTheme(mode:'dark'|'light'='dark') {
 const base=mode==='light'?MD3LightTheme:MD3DarkTheme;
 return {
  ...base,
  roundness: 6,
  colors: {
    ...base.colors,
    primary: colors.primary, secondary: colors.secondary,
    background: colors.background, surface: colors.surface,
    surfaceVariant: colors.surface2, onSurface: colors.text,
    onSurfaceVariant: colors.muted, outline: colors.outline, outlineVariant: colors.outline,
    primaryContainer: mode==='dark'?'#173B60':'#DCEEFF',
    secondaryContainer: mode==='dark'?'#16434A':'#D8F3F1', onPrimary: '#FFFFFF',
    elevation: { ...base.colors.elevation, level1: colors.surface, level2: colors.surface2 }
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
}

async function initializeDatabase(db: SQLiteDatabase) {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS cloud_sync_inbox (
      remote_id TEXT PRIMARY KEY,
      source_table TEXT NOT NULL,
      local_id TEXT NOT NULL,
      origin_device_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      broker_id INTEGER,
      broker_uuid TEXT,
      remote_updated_at TEXT,
      received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deleted_at TEXT,
      updated_by TEXT
    );
    CREATE TABLE IF NOT EXISTS cloud_sync_state (
      state_key TEXT PRIMARY KEY,
      state_value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS daily_cash_openings_cache (
      remote_id TEXT PRIMARY KEY,
      scope_type TEXT NOT NULL,
      broker_uuid TEXT,
      currency_code TEXT NOT NULL,
      opening_balance REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS daily_cash_closings_cache (
      remote_id TEXT PRIMARY KEY,
      scope_type TEXT NOT NULL,
      broker_uuid TEXT,
      currency_code TEXT NOT NULL,
      close_date TEXT NOT NULL,
      difference REAL NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_daily_cash_openings_cache_scope
      ON daily_cash_openings_cache(scope_type,broker_uuid,currency_code);
    CREATE INDEX IF NOT EXISTS idx_daily_cash_closings_cache_scope
      ON daily_cash_closings_cache(scope_type,broker_uuid,currency_code,close_date);
    CREATE TABLE IF NOT EXISTS cloud_sync_outbox (
      source_table TEXT NOT NULL,
      local_id TEXT NOT NULL,
      operation TEXT NOT NULL DEFAULT 'upsert',
      broker_id INTEGER,
      changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(source_table, local_id)
    );
    CREATE TABLE IF NOT EXISTS cloud_sync_links (
      source_table TEXT NOT NULL,
      local_id TEXT NOT NULL,
      remote_local_id TEXT NOT NULL,
      origin_device_id TEXT NOT NULL,
      remote_id TEXT,
      remote_updated_at TEXT,
      PRIMARY KEY(source_table, origin_device_id, remote_local_id)
    );
    CREATE INDEX IF NOT EXISTS idx_cloud_sync_links_local
      ON cloud_sync_links(source_table, local_id);
    CREATE TABLE IF NOT EXISTS canonical_broker_links (
      local_broker_id INTEGER PRIMARY KEY,
      broker_uuid TEXT NOT NULL,
      source_device_id TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS broker_directory_cache (
      broker_uuid TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      local_broker_id INTEGER
    );
    
    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT,
      address TEXT,
      owner_user_id TEXT,
      due_date TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS customer_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL, remittance_id INTEGER NOT NULL DEFAULT 0, currency_code TEXT NOT NULL, amount REAL NOT NULL, description TEXT, date TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS exchange_rates (
      currency_code TEXT PRIMARY KEY, currency_name TEXT NOT NULL,
      buy_rate REAL NOT NULL, sell_rate REAL NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS rate_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT, currency_code TEXT NOT NULL,
      buy_rate REAL NOT NULL, sell_rate REAL NOT NULL,
      recorded_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS exchange_transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, direction TEXT NOT NULL, currency_code TEXT NOT NULL, foreign_amount REAL NOT NULL, exchange_rate REAL NOT NULL, afn_amount REAL NOT NULL, customer_id INTEGER, date TEXT NOT NULL, note TEXT, counter_currency_code TEXT NOT NULL DEFAULT 'AFN');
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      barcode TEXT,
      quantity REAL DEFAULT 0,
      purchase_price REAL DEFAULT 0,
      sale_price REAL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS account_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      mode TEXT NOT NULL,
      customer_id INTEGER,
      total_amount REAL NOT NULL,
      paid_amount REAL DEFAULT 0,
      date TEXT NOT NULL,
      note TEXT
    );
    CREATE TABLE IF NOT EXISTS transaction_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      quantity REAL NOT NULL,
      price REAL NOT NULL,
      total REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS payments (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER, transaction_id INTEGER, type TEXT NOT NULL, amount REAL NOT NULL, currency_code TEXT NOT NULL DEFAULT 'AFN', broker_id INTEGER DEFAULT 0, date TEXT NOT NULL, note TEXT);
    CREATE TABLE IF NOT EXISTS expenses (id INTEGER PRIMARY KEY AUTOINCREMENT, category TEXT NOT NULL, amount REAL NOT NULL, currency_code TEXT NOT NULL DEFAULT 'AFN', date TEXT NOT NULL, note TEXT, owner_user_id TEXT);
    CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);
    CREATE TABLE IF NOT EXISTS customer_manual_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL, currency_code TEXT NOT NULL, amount REAL NOT NULL, description TEXT, date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(customer_id) REFERENCES customers(id) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS idx_customer_manual_ledger ON customer_manual_ledger(customer_id, currency_code, date);
    CREATE TABLE IF NOT EXISTS remittances (
      id INTEGER PRIMARY KEY AUTOINCREMENT, tracking_number TEXT NOT NULL,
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
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT NOT NULL,
      operation TEXT NOT NULL, record_id TEXT, details TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
    CREATE TRIGGER IF NOT EXISTS audit_customers_insert AFTER INSERT ON customers BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('customers','ثبت',CAST(NEW.id AS TEXT),COALESCE(NEW.name,'') || ' | ' || COALESCE(NEW.phone,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_customers_update AFTER UPDATE ON customers BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('customers','ویرایش',CAST(NEW.id AS TEXT),'قبل: ' || COALESCE(OLD.name,'') || ' | ' || COALESCE(OLD.phone,'') || ' | بعد: ' || COALESCE(NEW.name,'') || ' | ' || COALESCE(NEW.phone,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_customers_delete AFTER DELETE ON customers BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('customers','حذف',CAST(OLD.id AS TEXT),COALESCE(OLD.name,'') || ' | ' || COALESCE(OLD.phone,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_brokers_insert AFTER INSERT ON brokers BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('brokers','ثبت',CAST(NEW.id AS TEXT),COALESCE(NEW.name,'') || ' | ' || COALESCE(NEW.phone,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_brokers_update AFTER UPDATE ON brokers BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('brokers','ویرایش',CAST(NEW.id AS TEXT),'قبل: ' || COALESCE(OLD.name,'') || ' | ' || COALESCE(OLD.phone,'') || ' | بعد: ' || COALESCE(NEW.name,'') || ' | ' || COALESCE(NEW.phone,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_brokers_delete AFTER DELETE ON brokers BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('brokers','حذف',CAST(OLD.id AS TEXT),COALESCE(OLD.name,'') || ' | ' || COALESCE(OLD.phone,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_payments_insert AFTER INSERT ON payments BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('payments','ثبت',CAST(NEW.id AS TEXT),COALESCE(NEW.type,'') || ' | ' || CAST(NEW.amount AS TEXT) || ' ' || COALESCE(NEW.currency_code,'') || ' | ' || COALESCE(NEW.date,''));
    END;    CREATE TRIGGER IF NOT EXISTS audit_payments_update AFTER UPDATE ON payments BEGIN      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('payments','ویرایش',CAST(NEW.id AS TEXT),'قبل: ' || COALESCE(OLD.type,'') || ' | ' || CAST(OLD.amount AS TEXT) || ' ' || COALESCE(OLD.currency_code,'') || ' | ' || COALESCE(OLD.date,'') || ' | بعد: ' || COALESCE(NEW.type,'') || ' | ' || CAST(NEW.amount AS TEXT) || ' ' || COALESCE(NEW.currency_code,'') || ' | ' || COALESCE(NEW.date,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_payments_delete AFTER DELETE ON payments BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('payments','حذف',CAST(OLD.id AS TEXT),COALESCE(OLD.type,'') || ' | ' || CAST(OLD.amount AS TEXT) || ' ' || COALESCE(OLD.currency_code,'') || ' | ' || COALESCE(OLD.date,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_remittances_insert AFTER INSERT ON remittances BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('remittances','ثبت',CAST(NEW.id AS TEXT),COALESCE(NEW.tracking_number,'') || ' | ' || COALESCE(NEW.direction,'') || ' | ' || CAST(NEW.amount AS TEXT) || ' ' || COALESCE(NEW.currency_code,'') || ' | ' || COALESCE(NEW.status,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_remittances_update AFTER UPDATE ON remittances BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('remittances','ویرایش',CAST(NEW.id AS TEXT),'قبل: ' || COALESCE(OLD.tracking_number,'') || ' | ' || COALESCE(OLD.direction,'') || ' | ' || CAST(OLD.amount AS TEXT) || ' ' || COALESCE(OLD.currency_code,'') || ' | ' || COALESCE(OLD.status,'') || ' | بعد: ' || COALESCE(NEW.tracking_number,'') || ' | ' || COALESCE(NEW.direction,'') || ' | ' || CAST(NEW.amount AS TEXT) || ' ' || COALESCE(NEW.currency_code,'') || ' | ' || COALESCE(NEW.status,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_remittances_delete AFTER DELETE ON remittances BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('remittances','حذف',CAST(OLD.id AS TEXT),COALESCE(OLD.tracking_number,'') || ' | ' || COALESCE(OLD.direction,'') || ' | ' || CAST(OLD.amount AS TEXT) || ' ' || COALESCE(OLD.currency_code,'') || ' | ' || COALESCE(OLD.status,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_exchange_insert AFTER INSERT ON exchange_transactions BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('exchange_transactions','ثبت',CAST(NEW.id AS TEXT),COALESCE(NEW.direction,'') || ' | ' || CAST(NEW.foreign_amount AS TEXT) || ' ' || COALESCE(NEW.currency_code,'') || ' | نرخ ' || CAST(NEW.exchange_rate AS TEXT) || ' | ' || COALESCE(NEW.date,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_exchange_update AFTER UPDATE ON exchange_transactions BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('exchange_transactions','ویرایش',CAST(NEW.id AS TEXT),'قبل: ' || COALESCE(OLD.direction,'') || ' | ' || CAST(OLD.foreign_amount AS TEXT) || ' ' || COALESCE(OLD.currency_code,'') || ' | نرخ ' || CAST(OLD.exchange_rate AS TEXT) || ' | ' || COALESCE(OLD.date,'') || ' | بعد: ' || COALESCE(NEW.direction,'') || ' | ' || CAST(NEW.foreign_amount AS TEXT) || ' ' || COALESCE(NEW.currency_code,'') || ' | نرخ ' || CAST(NEW.exchange_rate AS TEXT) || ' | ' || COALESCE(NEW.date,''));
    END;
    CREATE TRIGGER IF NOT EXISTS audit_exchange_delete AFTER DELETE ON exchange_transactions BEGIN
      INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('exchange_transactions','حذف',CAST(OLD.id AS TEXT),COALESCE(OLD.direction,'') || ' | ' || CAST(OLD.foreign_amount AS TEXT) || ' ' || COALESCE(OLD.currency_code,'') || ' | نرخ ' || CAST(OLD.exchange_rate AS TEXT) || ' | ' || COALESCE(OLD.date,''));
    END;
  `);
  for (const table of ['customers','brokers']) {
    const columns = await db.getAllAsync<{name:string}>(`PRAGMA table_info(${table})`);
    if (!columns.some(c => c.name === 'image_path')) await db.execAsync(`ALTER TABLE ${table} ADD COLUMN image_path TEXT`);
    if (table === 'customers' && !columns.some(c => c.name === 'owner_user_id')) await db.execAsync('ALTER TABLE customers ADD COLUMN owner_user_id TEXT');
    if (table === 'customers' && !columns.some(c => c.name === 'due_date')) await db.execAsync('ALTER TABLE customers ADD COLUMN due_date TEXT');
    if (table === 'customers' && !columns.some(c => c.name === 'broker_uuid')) await db.execAsync('ALTER TABLE customers ADD COLUMN broker_uuid TEXT');
    if (table === 'customers' && !columns.some(c => c.name === 'local_broker_id')) await db.execAsync('ALTER TABLE customers ADD COLUMN local_broker_id INTEGER');
  }
  const expenseColumns = await db.getAllAsync<{name:string}>('PRAGMA table_info(expenses)');
  if (!expenseColumns.some(c => c.name === 'owner_user_id')) await db.execAsync('ALTER TABLE expenses ADD COLUMN owner_user_id TEXT');
  if (!expenseColumns.some(c => c.name === 'broker_uuid')) await db.execAsync('ALTER TABLE expenses ADD COLUMN broker_uuid TEXT');
  const exchangeColumns = await db.getAllAsync<{name:string}>('PRAGMA table_info(exchange_transactions)');
  if (!exchangeColumns.some(c => c.name === 'counter_currency_code')) await db.execAsync("ALTER TABLE exchange_transactions ADD COLUMN counter_currency_code TEXT NOT NULL DEFAULT 'AFN'");
  const remittanceColumns = await db.getAllAsync<{name:string}>('PRAGMA table_info(remittances)');
  if (!remittanceColumns.some(c => c.name === 'forwarded_broker_id')) await db.execAsync('ALTER TABLE remittances ADD COLUMN forwarded_broker_id INTEGER DEFAULT 0');
  if (!remittanceColumns.some(c => c.name === 'created_by_user_id')) await db.execAsync('ALTER TABLE remittances ADD COLUMN created_by_user_id TEXT');
  if (!remittanceColumns.some(c => c.name === 'created_by_name')) await db.execAsync('ALTER TABLE remittances ADD COLUMN created_by_name TEXT');
  if (!remittanceColumns.some(c => c.name === 'paid_by_user_id')) await db.execAsync('ALTER TABLE remittances ADD COLUMN paid_by_user_id TEXT');
  if (!remittanceColumns.some(c => c.name === 'paid_by_name')) await db.execAsync('ALTER TABLE remittances ADD COLUMN paid_by_name TEXT');
  if (!remittanceColumns.some(c => c.name === 'paid_by_email')) await db.execAsync('ALTER TABLE remittances ADD COLUMN paid_by_email TEXT');
  if (!remittanceColumns.some(c => c.name === 'receiver_id_image_path')) await db.execAsync('ALTER TABLE remittances ADD COLUMN receiver_id_image_path TEXT');
  if (!remittanceColumns.some(c => c.name === 'cancelled_by_email')) await db.execAsync('ALTER TABLE remittances ADD COLUMN cancelled_by_email TEXT');
  if (!remittanceColumns.some(c => c.name === 'cancelled_by_user_id')) await db.execAsync('ALTER TABLE remittances ADD COLUMN cancelled_by_user_id TEXT');
  if (!remittanceColumns.some(c => c.name === 'cancelled_by_name')) await db.execAsync('ALTER TABLE remittances ADD COLUMN cancelled_by_name TEXT');
  if (!remittanceColumns.some(c => c.name === 'cancelled_by_role')) await db.execAsync('ALTER TABLE remittances ADD COLUMN cancelled_by_role TEXT');
  if (!remittanceColumns.some(c => c.name === 'paid_at')) await db.execAsync('ALTER TABLE remittances ADD COLUMN paid_at TEXT');
  if (!remittanceColumns.some(c => c.name === 'due_date')) await db.execAsync('ALTER TABLE remittances ADD COLUMN due_date TEXT');
  if (!remittanceColumns.some(c => c.name === 'broker_fee')) await db.execAsync('ALTER TABLE remittances ADD COLUMN broker_fee REAL NOT NULL DEFAULT 0');
  if (!remittanceColumns.some(c => c.name === 'broker_fee_currency_code')) await db.execAsync('ALTER TABLE remittances ADD COLUMN broker_fee_currency_code TEXT');
  if (!remittanceColumns.some(c => c.name === 'sender_party_type')) await db.execAsync('ALTER TABLE remittances ADD COLUMN sender_party_type TEXT');
  if (!remittanceColumns.some(c => c.name === 'sender_party_name')) await db.execAsync('ALTER TABLE remittances ADD COLUMN sender_party_name TEXT');
  if (!remittanceColumns.some(c => c.name === 'payer_party_type')) await db.execAsync('ALTER TABLE remittances ADD COLUMN payer_party_type TEXT');
  if (!remittanceColumns.some(c => c.name === 'payer_party_name')) await db.execAsync('ALTER TABLE remittances ADD COLUMN payer_party_name TEXT');
  if (!remittanceColumns.some(c => c.name === 'delivered_at')) await db.execAsync('ALTER TABLE remittances ADD COLUMN delivered_at TEXT');
  if (!remittanceColumns.some(c => c.name === 'read_at')) await db.execAsync('ALTER TABLE remittances ADD COLUMN read_at TEXT');
  // Older installs enforced tracking_number globally. Rebuild only when that legacy constraint exists,
  // preserving all columns, row IDs, indexes and audit triggers while moving uniqueness to broker scope.
  const remittanceIndexes = await db.getAllAsync<{name:string;unique:number}>('PRAGMA index_list(\'remittances\')');
  let hasGlobalTrackingUnique = false;
  for (const index of remittanceIndexes) {
    if (!index.unique) continue;
    const indexColumns = await db.getAllAsync<{name:string|null}>(`PRAGMA index_info("${String(index.name).replace(/"/g,'""')}")`);
    if (indexColumns.length === 1 && indexColumns[0].name === 'tracking_number') { hasGlobalTrackingUnique = true; break; }
  }
  if (hasGlobalTrackingUnique) {
    const savedIndexes = await db.getAllAsync<{sql:string}>('SELECT sql FROM sqlite_master WHERE type=\'index\' AND tbl_name=\'remittances\' AND sql IS NOT NULL');
    const savedTriggers = await db.getAllAsync<{sql:string}>('SELECT sql FROM sqlite_master WHERE type=\'trigger\' AND tbl_name=\'remittances\' AND sql IS NOT NULL');
    const columns = await db.getAllAsync<{name:string;type:string;notnull:number;dflt_value:string|null;pk:number}>('PRAGMA table_info(remittances)');
    await db.withTransactionAsync(async()=>{
      await db.execAsync('DROP TABLE IF EXISTS remittances_number_scope_new');
      const definitions = columns.map(c=>{
        const type=c.type||'TEXT';
        let definition='"'+c.name.replace(/"/g,'""')+'" '+type;
        if(c.pk) definition+=' PRIMARY KEY'+(c.name==='id'&&type.toUpperCase()==='INTEGER'?' AUTOINCREMENT':'');
        else if(c.notnull) definition+=' NOT NULL';
        if(c.dflt_value!==null) definition+=' DEFAULT '+c.dflt_value;
        return definition;
      });
      await db.execAsync('CREATE TABLE remittances_number_scope_new ('+definitions.join(',')+')');
      const names=columns.map(c=>'"'+c.name.replace(/"/g,'""')+'"').join(',');
      await db.execAsync('INSERT INTO remittances_number_scope_new ('+names+') SELECT '+names+' FROM remittances');
      await db.execAsync('DROP TABLE remittances');
      await db.execAsync('ALTER TABLE remittances_number_scope_new RENAME TO remittances');
      for(const item of savedIndexes) await db.execAsync(item.sql);
      for(const item of savedTriggers) await db.execAsync(item.sql);
    });
  }
  await db.execAsync('DROP INDEX IF EXISTS idx_remittance_tracking_by_broker; CREATE UNIQUE INDEX idx_remittance_tracking_by_broker ON remittances(COALESCE(broker_id,0),tracking_number) WHERE trim(COALESCE(tracking_number,\'\'))<>\'\'');
  // Manager-only payer display override: deliberately excluded from cloud sync.
  await db.execAsync('CREATE TABLE IF NOT EXISTS manager_remittance_overrides (remittance_id INTEGER PRIMARY KEY, payer_broker_id INTEGER NOT NULL, payer_broker_name TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  const syncTables: Array<[string,string]> = [
    ['customers','id'],['customer_ledger','id'],['exchange_rates','currency_code'],['rate_history','id'],
    ['exchange_transactions','id'],['products','id'],['account_transactions','id'],['transaction_items','id'],
    ['payments','id'],['expenses','id'],['customer_manual_ledger','id'],['remittances','id'],['brokers','id'],
    ['broker_ledger','id'],['broker_exchange_ledger','id'],['broker_payment_ledger','id']
  ];
  const linkColumns=await db.getAllAsync<{name:string;pk:number}>('PRAGMA table_info(cloud_sync_links)');
  const linkPk=linkColumns.filter(c=>c.pk>0).sort((a,b)=>a.pk-b.pk).map(c=>c.name).join(',');
  if(linkPk!=='source_table,origin_device_id,remote_local_id'){
    await db.execAsync(`
      ALTER TABLE cloud_sync_links RENAME TO cloud_sync_links_legacy;
      CREATE TABLE cloud_sync_links (
        source_table TEXT NOT NULL,local_id TEXT NOT NULL,remote_local_id TEXT NOT NULL,
        origin_device_id TEXT NOT NULL,remote_id TEXT,remote_updated_at TEXT,
        PRIMARY KEY(source_table,origin_device_id,remote_local_id)
      );
      INSERT OR IGNORE INTO cloud_sync_links(source_table,local_id,remote_local_id,origin_device_id,remote_id,remote_updated_at)
      SELECT source_table,local_id,remote_local_id,origin_device_id,remote_id,remote_updated_at FROM cloud_sync_links_legacy;
      DROP TABLE cloud_sync_links_legacy;
    `);
  }
  await db.execAsync('CREATE INDEX IF NOT EXISTS idx_cloud_sync_links_local ON cloud_sync_links(source_table,local_id)');
  const inboxColumns=await db.getAllAsync<{name:string}>('PRAGMA table_info(cloud_sync_inbox)');
  if(!inboxColumns.some(c=>c.name==='deleted_at'))await db.execAsync('ALTER TABLE cloud_sync_inbox ADD COLUMN deleted_at TEXT');
   if(!inboxColumns.some(c=>c.name==='updated_by'))await db.execAsync('ALTER TABLE cloud_sync_inbox ADD COLUMN updated_by TEXT');
  if(!inboxColumns.some(c=>c.name==='broker_uuid'))await db.execAsync('ALTER TABLE cloud_sync_inbox ADD COLUMN broker_uuid TEXT');
  const outboxColumns=await db.getAllAsync<{name:string}>('PRAGMA table_info(cloud_sync_outbox)');
  if(!outboxColumns.some(c=>c.name==='broker_id'))await db.execAsync('ALTER TABLE cloud_sync_outbox ADD COLUMN broker_id INTEGER');
  for (const [table,key] of syncTables) {
    const hasBroker=['remittances','payments','broker_ledger','broker_exchange_ledger','broker_payment_ledger'].includes(table);
    const oldBroker=hasBroker?'CAST(OLD.broker_id AS INTEGER)':'NULL';
    await db.execAsync(`
      CREATE TRIGGER IF NOT EXISTS sync_${table}_insert AFTER INSERT ON ${table} BEGIN
        INSERT OR REPLACE INTO cloud_sync_outbox(source_table,local_id,operation,broker_id,changed_at)
        VALUES('${table}',CAST(NEW.${key} AS TEXT),'upsert',${hasBroker?'CAST(NEW.broker_id AS INTEGER)':'NULL'},CURRENT_TIMESTAMP);
      END;
      CREATE TRIGGER IF NOT EXISTS sync_${table}_update AFTER UPDATE ON ${table} BEGIN
        INSERT OR REPLACE INTO cloud_sync_outbox(source_table,local_id,operation,broker_id,changed_at)
        VALUES('${table}',CAST(NEW.${key} AS TEXT),'upsert',${hasBroker?'CAST(NEW.broker_id AS INTEGER)':'NULL'},CURRENT_TIMESTAMP);
      END;
      CREATE TRIGGER IF NOT EXISTS sync_${table}_delete AFTER DELETE ON ${table} BEGIN
        INSERT OR REPLACE INTO cloud_sync_outbox(source_table,local_id,operation,broker_id,changed_at)
        VALUES('${table}',CAST(OLD.${key} AS TEXT),'delete',${oldBroker},CURRENT_TIMESTAMP);
      END;
    `);
  }
}

const menuItems: { key: ModuleKey; title: string; icon: string; color: string; description: string }[] = [
  { key: 'assistant', title: 'دستیار هوشمند', icon: 'robot-outline', color: colors.cyan, description: 'پرسش و پاسخ هوشمند روی همین گوشی، بدون اینترنت' },
  { key: 'exchange', title: 'خرید و فروش ارز', icon: 'swap-horizontal', color: colors.cyan, description: 'ثبت معاملات خرید و فروش ارز' },
  { key: 'remittances', title: 'حواله‌ها', icon: 'send', color: colors.violet, description: 'ثبت و پیگیری حواله‌های ورودی و خروجی' },
  { key: 'balance', title: 'بیلانس', icon: 'scale-balance', color: colors.teal, description: 'مشاهده نقدینه، طلب‌ها و بدهی‌ها' },
  { key: 'parties', title: 'مشتریان', icon: 'account-group', color: colors.indigo, description: 'مدیریت مشتریان و صراف‌ها' },
  { key: 'payments', title: 'دریافت و پرداخت', icon: 'cash-multiple', color: colors.purple, description: 'ثبت دریافت‌ها و پرداخت‌ها' },
  { key: 'expenses', title: 'مصارف', icon: 'cash-minus', color: colors.orange, description: 'ثبت کرایه، برق، معاش و سایر هزینه‌ها' },
  { key: 'reportCenter', title: 'گزارش', icon: 'chart-box-outline', color: colors.green, description: 'گزارش‌ها، یادآوری سررسید و تاریخچه فعالیت‌ها' },
  { key: 'settings', title: 'تنظیمات', icon: 'cog-outline', color: colors.blue, description: 'امنیت، پشتیبان‌گیری و پشتیبانی برنامه' },
];
const employeePermissionOptions: {key:ModuleKey;title:string}[] = [
 {key:'exchange',title:'خرید و فروش ارز'},{key:'remittances',title:'حواله‌ها'},
 {key:'parties',title:'بخش مشتریان و صراف‌ها'},{key:'customers',title:'مشتریان'},
 {key:'brokers',title:'دفتر صراف‌ها'},{key:'payments',title:'دریافت و پرداخت'},
 {key:'expenses',title:'مصارف'},{key:'reportCenter',title:'بخش گزارش'},
 {key:'reports',title:'گزارش‌ها'},{key:'balance',title:'بیلانس'},
 {key:'activity',title:'تاریخچه فعالیت‌ها'},{key:'settings',title:'تنظیمات'},
 {key:'backup',title:'پشتیبان‌گیری'},{key:'pinSettings',title:'قفل و رمز PIN'},
 {key:'support',title:'پشتیبانی'},{key:'reminders',title:'یادآوری سررسید'},{key:'appearance',title:'ظاهر و زبان'}
];
const defaultEmployeeModules = employeePermissionOptions.map(x=>x.key);
const employeeModuleGroups: Partial<Record<ModuleKey,ModuleKey[]>> = {
 parties:['customers','brokers'],
 reportCenter:['reports','activity','reminders'],
 settings:['backup','pinSettings','support','appearance']
};
function normalizeEmployeeModules(values:ModuleKey[]) {
 const selected=new Set([...values,'balance','brokers']);
 for(const [parent,children] of Object.entries(employeeModuleGroups) as [ModuleKey,ModuleKey[]][]) {
  if(selected.has(parent))children.forEach(child=>selected.add(child));
 }
 return employeePermissionOptions.map(item=>item.key).filter(key=>selected.has(key));
}



type AccountProfile = { display_name: string | null; role: 'admin' | 'employee'; active: boolean; broker_id: number | null; assigned_broker_uuid: string | null; allowed_modules?: ModuleKey[] | null };
const CACHED_PROFILE_KEY='hesab-ketab-offline-profile-v1';
const CACHED_SESSION_KEY='hesab-ketab-offline-session-v1';
const CACHED_DEVICE_APPROVAL_KEY='hesab-ketab-offline-device-approved-v1';
// Reuse only this account's previously verified profile/device while offline; revalidate and clear revoked access online.
const isNetworkUnavailable=(e:any)=>/network request failed|failed to fetch|networkerror|network error|fetch failed|timed? ?out|internet|offline|connection refused|unable to resolve host|no address associated/i.test(String(e?.message||e?.error_description||e||''));

function AuthGate({ children }: { children: React.ReactNode }) {
 const db=useSQLiteContext();
 const [syncBusy,setSyncBusy]=useState(false);
 const syncPassLock=useRef(false);
 const [syncMessage,setSyncMessage]=useState('');
 const [session,setSession]=useState<any>(null);
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [profile,setProfile]=useState<AccountProfile|null>(null);
 const [error,setError]=useState('');
 const [deviceState,setDeviceState]=useState<'checking'|'approved'|'pending'|'error'>('checking');
 const [deviceMessage,setDeviceMessage]=useState('');
 const [offlineMode,setOfflineMode]=useState(false);
 const offlineModeRef=useRef(offlineMode);
 offlineModeRef.current=offlineMode;
 const [pendingCount,setPendingCount]=useState(0);
 useEffect(()=>{
  let alive=true;
  const restore=async()=>{
   try{
    const raw=await SecureStore.getItemAsync(CACHED_SESSION_KEY),cached=raw?JSON.parse(raw):null;
    if(supabase){
     try{
      const {data,error}=await supabase.auth.getSession();
      if(!alive)return;
      if(data?.session){setSession(data.session);await SecureStore.setItemAsync(CACHED_SESSION_KEY,JSON.stringify({user:{id:data.session.user.id,email:data.session.user.email||''}}));}
      else if(cached?.user?.id){setSession({user:cached.user,offline:true});setOfflineMode(true);}
      else if(error)setError('بررسی نشست ناموفق بود: '+error.message);
     }catch(e){
      if(cached?.user?.id){setSession({user:cached.user,offline:true});setOfflineMode(true);}
      else setError('برای ورود اولیه اتصال اینترنت لازم است.');
     }
    }else if(cached?.user?.id){setSession({user:cached.user,offline:true});setOfflineMode(true);}
   }catch{setError('خواندن نشست ذخیره‌شده ممکن نشد.');}
   finally{if(alive)setLoading(false);}
  };
  void restore();
  const subscription=supabase?.auth.onAuthStateChange((_event,nextSession)=>{
   if(!alive)return;
   if(nextSession){setSession(nextSession);if(_event==='SIGNED_IN'||_event==='USER_UPDATED')setProfile(null);setError('');setOfflineMode(false);void SecureStore.setItemAsync(CACHED_SESSION_KEY,JSON.stringify({user:{id:nextSession.user.id,email:nextSession.user.email||''}}));}
   else if(_event==='SIGNED_OUT'){setSession(null);setProfile(null);}
  }).data.subscription;
  return()=>{alive=false;subscription?.unsubscribe();};
 },[]);
 useEffect(()=>{
  if(!session?.user?.id){setProfile(null);return;}
  let alive=true;setLoading(true);
  const loadProfile=async()=>{
   try{
    if(supabase&&!session.offline){
     const {data,error}=await supabase.from('user_profiles').select('display_name, role, active, broker_id, assigned_broker_uuid, allowed_modules').eq('user_id',session.user.id).maybeSingle();
     if(error)throw error;
     if(!data)throw new Error('پروفایل این کاربر در سرور پیدا نشد.');
     if(!data.active){await SecureStore.deleteItemAsync(CACHED_PROFILE_KEY);setProfile(null);setError('این حساب توسط مدیر غیرفعال شده است.');return;}
     setProfile(data as AccountProfile);setError('');setOfflineMode(false);
     await SecureStore.setItemAsync(CACHED_PROFILE_KEY,JSON.stringify({user_id:session.user.id,profile:data}));
    }else{
     const raw=await SecureStore.getItemAsync(CACHED_PROFILE_KEY),cached=raw?JSON.parse(raw):null;
     if(cached?.user_id===session.user.id&&cached?.profile?.active){setProfile(cached.profile as AccountProfile);setOfflineMode(true);setError('');}
     else setError('برای استفاده آفلاین، این حساب باید قبلاً روی همین گوشی وارد و تأیید شده باشد.');
    }
   }catch(e:any){
    if(!alive)return;
    if(isNetworkUnavailable(e)){
     const raw=await SecureStore.getItemAsync(CACHED_PROFILE_KEY),cached=raw?JSON.parse(raw):null;
     if(cached?.user_id===session.user.id&&cached?.profile?.active){setProfile(cached.profile as AccountProfile);setOfflineMode(true);setError('');}
     else setError('پروفایل ذخیره‌شده‌ای برای استفاده آفلاین پیدا نشد؛ یک‌بار با اینترنت وارد شوید.');
    }else setError('خواندن حساب کاربری ناموفق بود: '+(e?.message||'خطای نامشخص'));
   }finally{if(alive)setLoading(false);}
  };
  void loadProfile();return()=>{alive=false;};
 },[session]);
 useEffect(()=>{
  if(!session?.user?.id||!profile){setDeviceState('checking');return;}
  let alive=true;setDeviceState('checking');setDeviceMessage('');
  (async()=>{
   try{
    const deviceKey='hesab-ketab-sync-device-v1';
    let deviceId=await SecureStore.getItemAsync(deviceKey);
    if(!deviceId){
     if(session.offline)throw new Error('شناسه گوشی ذخیره‌شده پیدا نشد.');
     deviceId='xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&0x3|0x8)).toString(16);});
     await SecureStore.setItemAsync(deviceKey,deviceId,{keychainAccessible:SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY});
    }
    if(supabase&&!session.offline){
     const label=Platform.OS==='android'?'Android device':Platform.OS==='ios'?'iPhone/iPad':'Mobile device';
     const {data,error}=await supabase.rpc('request_my_device',{p_device_fingerprint:deviceId,p_device_label:label});
     if(error)throw error;
     const row=Array.isArray(data)?data[0]:data;
     if(!row?.device_status)throw new Error('پاسخ ثبت دستگاه از سرور معتبر نیست.');
     if(!alive)return;
     if(row.device_status==='approved'){
      await SecureStore.setItemAsync(CACHED_DEVICE_APPROVAL_KEY,JSON.stringify({user_id:session.user.id,device_id:deviceId,approved:true}));
      setDeviceState('approved');setDeviceMessage('این گوشی تأیید شده است.');setOfflineMode(false);
     }else{
      await SecureStore.deleteItemAsync(CACHED_DEVICE_APPROVAL_KEY);
      setDeviceState('pending');setDeviceMessage('این گوشی در انتظار تأیید مدیر است. دستگاه‌های تأییدشده: '+row.approved_count+' از '+row.device_limit);
     }
     return;
    }
    throw new Error('offline');
   }catch(e:any){
    if(!alive)return;
    if(!session.offline&&!isNetworkUnavailable(e)){setDeviceState('error');setDeviceMessage('بررسی مجوز گوشی ناموفق بود: '+(e?.message||'خطای نامشخص'));return;}
    const deviceId=await SecureStore.getItemAsync('hesab-ketab-sync-device-v1');
    const raw=await SecureStore.getItemAsync(CACHED_DEVICE_APPROVAL_KEY),cached=raw?JSON.parse(raw):null;
    if(cached?.approved&&cached.user_id===session.user.id&&cached.device_id===deviceId){
     setDeviceState('approved');setDeviceMessage('حالت آفلاین؛ مجوز آخرین‌بار تأییدشدهٔ این گوشی استفاده شد.');setOfflineMode(true);
    }else{setDeviceState('error');setDeviceMessage('تأیید این گوشی قبلاً ذخیره نشده است؛ برای استفاده، یک‌بار با اینترنت و تأیید مدیر وارد شوید.');}
   }
  })();
  return()=>{alive=false;};
 },[session?.user?.id,session?.offline,profile?.role,profile?.broker_id,profile?.allowed_modules?.join(',')]);
 // Re-check the server account and this device while the app is open or returns to foreground.
 // Deleted/inactive profiles and revoked devices are signed out locally, even if an old JWT remains cached.
 useEffect(()=>{
  if(!supabase||!session?.user?.id||!profile)return;
  let alive=true;
  let checking=false;
  const verifyAccess=async()=>{
   const client=supabase;
   if(!client||!alive||checking||AppState.currentState!=='active')return;
   checking=true;
   try{
    if(session.offline){
     const {data}=await client.auth.getSession();
     if(data?.session){setSession(data.session);setOfflineMode(false);return;}
     setOfflineMode(true);return;
    }
    const userId=session.user.id;
    const [{data:account,error:accountError},deviceId]=await Promise.all([
     client.from('user_profiles').select('display_name,role,active,broker_id,assigned_broker_uuid,allowed_modules').eq('user_id',userId).maybeSingle(),
     SecureStore.getItemAsync('hesab-ketab-sync-device-v1')
    ]);
    if(!alive)return;
    if(accountError)throw accountError;
    if(!account?.active){
     setProfile(null);setDeviceState('error');
     setDeviceMessage('این حساب حذف یا غیرفعال شده است. دسترسی برنامه بسته شد.');
     await SecureStore.deleteItemAsync(CACHED_SESSION_KEY);
     await SecureStore.deleteItemAsync(CACHED_PROFILE_KEY);
     await SecureStore.deleteItemAsync(CACHED_DEVICE_APPROVAL_KEY);
     await client.auth.signOut({scope:'local'});
     return;
    }
    setProfile(account as AccountProfile);
    await SecureStore.setItemAsync(CACHED_PROFILE_KEY,JSON.stringify({user_id:userId,profile:account}));
    if(deviceId){
     const {data:device,error:deviceError}=await client.from('user_devices')
      .select('status').eq('user_id',userId).eq('device_fingerprint',deviceId).maybeSingle();
     if(!alive)return;
     if(deviceError)throw deviceError;
     if(!device||device.status!=='approved'){
      setProfile(null);setDeviceState('error');
      setDeviceMessage('دسترسی این گوشی لغو شده است. ورود دوباره لازم است.');
      await SecureStore.deleteItemAsync(CACHED_SESSION_KEY);
      await SecureStore.deleteItemAsync(CACHED_PROFILE_KEY);
      await SecureStore.deleteItemAsync(CACHED_DEVICE_APPROVAL_KEY);
      await client.auth.signOut({scope:'local'});
      return;
     }
    }
    setOfflineMode(false);
   }catch(e:any){
    if(!alive)return;
    if(isNetworkUnavailable(e)){
     setOfflineMode(true);
     setDeviceMessage('اینترنت قطع است؛ اطلاعات ذخیره‌شده روی همین گوشی در دسترس است. پس از اتصال، مجوز حساب دوباره بررسی می‌شود.');
    }else{setProfile(null);setDeviceState('error');setError('تأیید امنیتی حساب از سرور ممکن نشد: '+(e?.message||'خطای نامشخص'));}
   }finally{checking=false;}
  };
  verifyAccess();
  const timer=setInterval(verifyAccess,30000);
  const appStateSub=AppState.addEventListener('change',state=>{if(state==='active')verifyAccess();});
  return()=>{alive=false;clearInterval(timer);appStateSub.remove();};
 },[session?.user?.id,profile?.role,profile?.broker_id]);
 const signIn=async()=>{
  if(!supabase){setError('تنظیمات اتصال سرور پیدا نشد. فایل app-rn/.env را بررسی کنید و Expo را دوباره اجرا کنید.');return;}
  if(!email.trim()||!password){setError('ایمیل و رمز عبور را وارد کنید.');return;}
  setBusy(true);setError('');
  try{const {error}=await supabase.auth.signInWithPassword({email:email.trim().toLowerCase(),password});if(error)setError('ورود ناموفق بود: '+error.message);}
  catch(e:any){setError('ورود به حساب نیاز به اینترنت دارد: '+(e?.message||'اتصال برقرار نیست.'));}
  finally{setBusy(false);}
 };
 const syncToCloud=async()=>{
  if(!supabase||!session?.user?.id||!profile)return;
  setSyncBusy(true);setSyncMessage('');
  try{
   const deviceKey='hesab-ketab-sync-device-v1';
   let deviceId=await SecureStore.getItemAsync(deviceKey);
   if(!deviceId){
    deviceId='xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&0x3|0x8)).toString(16);});
    await SecureStore.setItemAsync(deviceKey,deviceId,{keychainAccessible:SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY});
   }
   if(profile.role==='admin'){
    const localBrokers=await db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM brokers ORDER BY id');
    const {data:centralRows,error:centralError}=await supabase.from('broker_accounts').select('id,name,source_device_id,source_local_id').eq('active',true);
    if(centralError)throw new Error('خواندن هویت صراف‌های مرکزی ناموفق بود: '+centralError.message);
    const central=[...(centralRows||[])];
    for(const local of localBrokers){
     const current=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',local.id);
     if(current?.broker_uuid)continue;
     const norm=(s:string)=>s.trim().replace(/\s+/g,' ').toLocaleLowerCase();
     const same=central.filter((x:any)=>norm(x.name)===norm(local.name));
     const {data:alias,error:aliasError}=await supabase!.from('broker_account_sources').select('broker_uuid').eq('source_device_id',deviceId).eq('source_local_id',String(local.id)).maybeSingle();
     if(aliasError)throw new Error('خواندن اتصال قبلی صراف «'+local.name+'» ناموفق بود: '+aliasError.message);
     const exact=same.filter((x:any)=>x.source_device_id===deviceId&&String(x.source_local_id)===String(local.id));
     let canonical=(alias?.broker_uuid?central.find((x:any)=>x.id===alias.broker_uuid):null)||(exact.length===1?exact[0]:(same.length===1?same[0]:null));
     if(!canonical&&same.length===0){
      const {data:id,error}=await supabase.rpc('admin_register_broker_identity',{p_source_device_id:deviceId,p_source_local_id:String(local.id),p_name:local.name});
      if(error)throw new Error('ثبت هویت صراف «'+local.name+'» ناموفق بود: '+error.message);
      if(!id)throw new Error('شناسه مرکزی صراف «'+local.name+'» ساخته نشد.');
      canonical={id,name:local.name,source_device_id:deviceId,source_local_id:String(local.id)};
      central.push(canonical);
     }
     if(canonical){
      const {error}=await supabase.rpc('admin_link_broker_source',{p_broker_uuid:canonical.id,p_source_device_id:deviceId,p_source_local_id:String(local.id)});
      if(error)throw new Error('اتصال صراف «'+local.name+'» به شناسه مرکزی ناموفق بود: '+error.message);
      await db.runAsync('INSERT OR REPLACE INTO canonical_broker_links(local_broker_id,broker_uuid,source_device_id,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)',local.id,String(canonical.id),deviceId);
     }
    }
   }
   const adminTables=['customers','brokers','products','exchange_rates','rate_history','remittances','exchange_transactions','account_transactions','payments','customer_ledger','transaction_items','customer_manual_ledger','broker_ledger','broker_exchange_ledger','broker_payment_ledger','expenses'];
   const employeeTables=['remittances','customers','customer_manual_ledger','customer_ledger','payments','account_transactions','transaction_items','expenses','exchange_transactions','broker_exchange_ledger'];
   const tables=profile.role==='admin'?adminTables:employeeTables;
   if(profile.role==='admin'){
    // Resolve local broker IDs to stable central UUIDs before uploading any
    // remittance. Numeric broker IDs are device-local and must never be used
    // as cross-device identity.
    const localBrokers=await db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM brokers ORDER BY id');
    const {data:centralRows,error:centralError}=await supabase.from('broker_accounts').select('id,name,source_device_id,source_local_id').eq('active',true);
    if(centralError)throw new Error('خواندن هویت صراف‌های مرکزی ناموفق بود: '+centralError.message);
    const {data:sourceAliases,error:sourceAliasesError}=await supabase.from('broker_account_sources').select('broker_uuid,source_device_id,source_local_id').eq('source_device_id',deviceId);
    if(sourceAliasesError)throw new Error('خواندن ارتباط شناسه‌های محلی صراف ناموفق بود: '+sourceAliasesError.message);
    const aliasesByLocalId=new Map((sourceAliases||[]).map((x:any)=>[String(x.source_local_id),String(x.broker_uuid)]));
    const central=[...(centralRows||[])];
    const normalizeBrokerName=(value:string)=>String(value||'').trim().replace(/\s+/g,' ').toLocaleLowerCase();
    for(const broker of localBrokers){
     const existing=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',broker.id);
     const sourceAliasId=aliasesByLocalId.get(String(broker.id))||null;
     let canonicalId=sourceAliasId;
     if(sourceAliasId){
      const sourceAccount=central.find((x:any)=>String(x.id)===sourceAliasId);
      if(!sourceAccount||normalizeBrokerName(sourceAccount.name)!==normalizeBrokerName(broker.name)){
       throw new Error('اتصال مرکزی صراف «'+broker.name+'» با نام حساب سرور مطابقت ندارد؛ برای جلوگیری از جابه‌جایی حساب‌ها همگام‌سازی متوقف شد.');
      }
     }else if(existing?.broker_uuid){
      canonicalId=existing.broker_uuid;
     }else{
      const exact=central.filter((x:any)=>x.source_device_id===deviceId&&String(x.source_local_id)===String(broker.id));
      if(exact.length===1)canonicalId=String(exact[0].id);
      else if(exact.length>1)continue;
      if(!canonicalId){
       const sameName=central.filter((x:any)=>normalizeBrokerName(x.name)===normalizeBrokerName(broker.name));
       if(sameName.length===1)canonicalId=String(sameName[0].id);
       else if(sameName.length>1)continue;
       else{
        const {data:registered,error:registerError}=await supabase.rpc('admin_register_broker_identity',{p_source_device_id:deviceId,p_source_local_id:String(broker.id),p_name:broker.name});
        if(registerError)throw new Error('ثبت شناسه مرکزی صراف «'+broker.name+'» ناموفق بود: '+registerError.message);
        if(!registered)throw new Error('سرور برای صراف «'+broker.name+'» شناسه مرکزی برنگرداند.');
        canonicalId=String(registered);
        central.push({id:canonicalId,name:broker.name,source_device_id:deviceId,source_local_id:String(broker.id)});
       }
      }
     }
     if(!sourceAliasId){
      const {error:linkError}=await supabase.rpc('admin_link_broker_source',{p_broker_uuid:canonicalId,p_source_device_id:deviceId,p_source_local_id:String(broker.id)});
      if(linkError)throw new Error('اتصال صراف «'+broker.name+'» به شناسه مرکزی ناموفق بود: '+linkError.message);
     }
     if(canonicalId!==existing?.broker_uuid||!existing?.broker_uuid){
      await db.runAsync('INSERT OR REPLACE INTO canonical_broker_links(local_broker_id,broker_uuid,source_device_id,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)',broker.id,canonicalId,deviceId);
     }
    }
   }
   const ownerBrokerUuids=new Map<string,string>();
   if(profile.role==='admin'){
    const {data:owners,error:ownersError}=await supabase.from('user_profiles').select('user_id,assigned_broker_uuid').eq('role','employee');
    if(ownersError)throw new Error('خواندن ارتباط کارمند و صراف برای همگام‌سازی مشتریان ناموفق بود: '+ownersError.message);
    for(const owner of owners||[])if(owner.assigned_broker_uuid)ownerBrokerUuids.set(owner.user_id,String(owner.assigned_broker_uuid));
   }
   const relationMap:Record<string,Record<string,string>>={
    customer_ledger:{customer_id:'customers',remittance_id:'remittances'},
    exchange_transactions:{customer_id:'customers'},account_transactions:{customer_id:'customers'},
    transaction_items:{transaction_id:'account_transactions',product_id:'products'},
    payments:{customer_id:'customers',transaction_id:'account_transactions',broker_id:'brokers'},    customer_manual_ledger:{customer_id:'customers'},
    remittances:{sender_customer_id:'customers',receiver_customer_id:'customers',broker_id:'brokers',forwarded_broker_id:'brokers'},    broker_ledger:{broker_id:'brokers',remittance_id:'remittances'},
    broker_exchange_ledger:{broker_id:'brokers',exchange_transaction_id:'exchange_transactions'},
    broker_payment_ledger:{broker_id:'brokers',payment_id:'payments'}
   };
   let uploaded=0,waiting=0;
   for(const table of tables){
    const rows=await db.getAllAsync<Record<string,any>>('SELECT * FROM '+table);
    let eligible=rows;
    if(profile.role==='employee'){
     if(['customers','expenses'].includes(table)){
      eligible=rows.filter(row=>row.owner_user_id===session.user.id||(table==='customers'&&!!profile.assigned_broker_uuid&&String(row.broker_uuid||'')===String(profile.assigned_broker_uuid)));
     }else if(['customer_manual_ledger','customer_ledger','payments'].includes(table)){
      eligible=[];
      for(const ledgerRow of rows){
       const parent=await db.getFirstAsync<{owner_user_id:string|null}>('SELECT owner_user_id FROM customers WHERE id=?',Number(ledgerRow.customer_id||0));
       if(parent?.owner_user_id===session.user.id||(table==='payments'&&!Number(ledgerRow.customer_id||0)&&Number(ledgerRow.broker_id)===Number(profile.broker_id)))eligible.push(ledgerRow);
      }
     }else if(table==='account_transactions'){
      eligible=[];
      for(const transaction of rows){
       const parent=transaction.customer_id?await db.getFirstAsync<{owner_user_id:string|null}>('SELECT owner_user_id FROM customers WHERE id=?',Number(transaction.customer_id)):null;
       if(!transaction.customer_id||parent?.owner_user_id===session.user.id)eligible.push(transaction);
      }
     }else if(table==='transaction_items'){
      eligible=[];
      for(const transactionItem of rows){
       const parent=await db.getFirstAsync<{customer_id:number|null}>('SELECT customer_id FROM account_transactions WHERE id=?',Number(transactionItem.transaction_id||0));
       const customer=parent?.customer_id?await db.getFirstAsync<{owner_user_id:string|null}>('SELECT owner_user_id FROM customers WHERE id=?',Number(parent.customer_id)):null;
       if(parent&&(!parent.customer_id||customer?.owner_user_id===session.user.id))eligible.push(transactionItem);
      }
     }else if(table==='exchange_transactions'){
      eligible=[];
      for(const trade of rows){
       const linked=await db.getFirstAsync<{broker_id:number}>('SELECT broker_id FROM broker_exchange_ledger WHERE exchange_transaction_id=? AND broker_id=? LIMIT 1',Number(trade.id),Number(profile.broker_id));
       const customerOwned=trade.customer_id?await db.getFirstAsync<{owner_user_id:string|null}>('SELECT owner_user_id FROM customers WHERE id=?',Number(trade.customer_id)):null;
       if(linked||customerOwned?.owner_user_id===session.user.id)eligible.push(trade);
      }
     }else{
      eligible=rows.filter(row=>Number(row.broker_id)===Number(profile.broker_id)&&Number(profile.broker_id)>0);
     }
    }
    for(let i=0;i<eligible.length;i+=100){
     const batch:any[]=[];
     const linkRows:Array<{localId:string;remoteLocalId:string;originDeviceId:string}>=[];
     for(const row of eligible.slice(i,i+100)){
      const localId=String(row.id??row.currency_code??'');
      const existingLink=await db.getFirstAsync<{remote_local_id:string;origin_device_id:string}>(
       'SELECT remote_local_id,origin_device_id FROM cloud_sync_links WHERE source_table=? AND local_id=?',table,localId
      );
      if(profile.role==='employee'&&table==='remittances'&&!existingLink&&!(row.direction==='OUTGOING'&&row.status==='PENDING'&&row.created_by_user_id===session.user.id)){waiting++;continue;}
      const syncRefs:Record<string,{source_table:string;origin_device_id:string;local_id:string}>={};
      const payloadOverrides:Record<string,any>={};
      let missingParent=false;
      for(const [field,parentTable] of Object.entries(relationMap[table]||{})){
       const parentLocalId=Number(row[field]||0);
       if(!parentLocalId)continue;
       if(profile.role==='employee'&&field==='broker_id')continue;
       const parentLink=await db.getFirstAsync<{remote_local_id:string;origin_device_id:string}>(
        'SELECT remote_local_id,origin_device_id FROM cloud_sync_links WHERE source_table=? AND local_id=?',parentTable,String(parentLocalId)
       );
       if(!parentLink){
        if(profile.role==='employee'&&(parentTable==='customers'||table==='transaction_items'&&parentTable==='account_transactions'||table==='broker_exchange_ledger'&&parentTable==='exchange_transactions'||table==='payments'&&parentTable==='account_transactions')){missingParent=true;break;}
      if(profile.role==='employee'&&(parentTable==='account_transactions'||parentTable==='brokers'||parentTable==='exchange_transactions')){
         payloadOverrides[field]=parentTable==='account_transactions'?null:0;
         continue;
        }
        missingParent=true;break;
       }
       syncRefs[field]={source_table:parentTable,origin_device_id:parentLink.origin_device_id,local_id:parentLink.remote_local_id};
      }
      if(missingParent){waiting++;continue;}
      if(table==='remittances'&&Number(row.forwarded_broker_id||0)>0){
       const forwardedCanonical=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',Number(row.forwarded_broker_id));
       if(forwardedCanonical?.broker_uuid)payloadOverrides.forwarded_broker_uuid=forwardedCanonical.broker_uuid;
      }
      let brokerLocalId=table==='brokers'?Number(row.id):Number(row.broker_id)||0;
      if(table==='exchange_transactions'&&profile.role==='admin'){
       const linked=await db.getFirstAsync<{broker_id:number}>('SELECT broker_id FROM broker_exchange_ledger WHERE exchange_transaction_id=? ORDER BY id DESC LIMIT 1',Number(row.id));
       brokerLocalId=Number(linked?.broker_id||0);
      }
      const canonicalBroker=brokerLocalId?await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',brokerLocalId):null;
      if(brokerLocalId>0&&!canonicalBroker?.broker_uuid){waiting++;continue;}
      const ownerBrokerUuid=['customers','expenses'].includes(table)&&row.owner_user_id?ownerBrokerUuids.get(String(row.owner_user_id))||null:null;
      if(profile.role==='admin'&&['customers','expenses'].includes(table)&&row.owner_user_id&&!ownerBrokerUuid){waiting++;continue;}
      const localCustomerBrokerUuid=table==='customers'&&Number(row.local_broker_id||0)>0?(await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',Number(row.local_broker_id)))?.broker_uuid||null:null;
      let relatedCustomerBrokerUuid:string|null=null;
      if(profile.role==='admin'&&['customer_manual_ledger','customer_ledger','payments','account_transactions'].includes(table)&&Number(row.customer_id||0)>0){
       const parentCustomer=await db.getFirstAsync<{broker_uuid:string|null;owner_user_id:string|null;local_broker_id:number|null}>('SELECT broker_uuid,owner_user_id,local_broker_id FROM customers WHERE id=?',Number(row.customer_id));
       relatedCustomerBrokerUuid=parentCustomer?.broker_uuid||(parentCustomer?.local_broker_id?(await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',parentCustomer.local_broker_id))?.broker_uuid||null:null)||(parentCustomer?.owner_user_id?ownerBrokerUuids.get(String(parentCustomer.owner_user_id))||null:null);
      }
      const recordBrokerUuid=profile.role==='employee'?profile.assigned_broker_uuid:(row.broker_uuid||localCustomerBrokerUuid||ownerBrokerUuid||relatedCustomerBrokerUuid||canonicalBroker?.broker_uuid||null);
      const remoteLocalId=existingLink?.remote_local_id||localId;
      const originDeviceId=existingLink?.origin_device_id||deviceId;
      const {local_broker_id:_localBrokerId,...syncableRow}=row;
      const uploadPayload:Record<string,any>={...syncableRow,...payloadOverrides,...(['customers','expenses'].includes(table)&&recordBrokerUuid?{broker_uuid:recordBrokerUuid}:{}),...(profile.role==='employee'&&['customers','expenses'].includes(table)?{owner_user_id:session.user.id}:{}),_sync_refs:syncRefs};
      if(profile.role==='employee'&&table==='remittances'&&!existingLink){delete uploadPayload.cancelled_by_user_id;delete uploadPayload.cancelled_by_name;delete uploadPayload.cancelled_by_role;}
      batch.push({
       source_table:table,local_id:remoteLocalId,origin_device_id:originDeviceId,
       payload:uploadPayload,deleted_at:null,broker_id:row.broker_id==null?null:Number(row.broker_id)||null,
       broker_uuid:recordBrokerUuid,
       created_by:row.created_by_user_id||session.user.id,updated_by:session.user.id
      });
      linkRows.push({localId,remoteLocalId,originDeviceId});
     }
     if(!batch.length)continue;
     const {error}=await supabase.from('financial_records').upsert(batch,{onConflict:'source_table,local_id,origin_device_id'});
     if(error)throw error;
     for(const item of linkRows){
      await db.runAsync(
       'INSERT OR REPLACE INTO cloud_sync_links(source_table,local_id,remote_local_id,origin_device_id,remote_id,remote_updated_at) VALUES(?,?,?,?,NULL,NULL)',
       table,item.localId,item.remoteLocalId,item.originDeviceId
      );
      await db.runAsync('DELETE FROM cloud_sync_outbox WHERE source_table=? AND local_id=?',table,item.localId);
     }
     uploaded+=batch.length;
    }
   }
   setSyncMessage(activeLanguage==='en'?'Uploaded '+uploaded+' records successfully.'+(waiting?' '+waiting+' records are still pending because their parent link is missing.':''):'ارسال '+uploaded+' رکورد موفق بود.'+(waiting?'؛ '+waiting+' رکورد به‌دلیل نبود ارتباط اصلی هنوز ارسال نشد.':''));
  }catch(e:any){setSyncMessage('همگام‌سازی ناموفق: '+(e?.message||'خطای نامشخص'));}
  finally{setSyncBusy(false);}
 };
 const syncPendingToCloud=async()=>{
   if(!supabase||!session?.user?.id||!profile)return;
   const deviceKey='hesab-ketab-sync-device-v1';
   let deviceId=await SecureStore.getItemAsync(deviceKey);
   if(!deviceId){
    deviceId='xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&0x3|0x8)).toString(16);});
    await SecureStore.setItemAsync(deviceKey,deviceId,{keychainAccessible:SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY});
   }
   if(profile.role==='admin'){
    // Resolve local broker IDs to stable central UUIDs before uploading
    // remittances. Numeric broker IDs are device-local and are never compared
    // across phones as if they were global identities.
    const localBrokers=await db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM brokers ORDER BY id');
    const {data:centralRows,error:centralError}=await supabase.from('broker_accounts').select('id,name,source_device_id,source_local_id').eq('active',true);
    if(centralError)throw new Error('خواندن هویت صراف‌های مرکزی ناموفق بود: '+centralError.message);
    const {data:sourceAliases,error:sourceAliasesError}=await supabase.from('broker_account_sources').select('broker_uuid,source_device_id,source_local_id').eq('source_device_id',deviceId);
    if(sourceAliasesError)throw new Error('خواندن ارتباط شناسه‌های محلی صراف ناموفق بود: '+sourceAliasesError.message);
    const aliasesByLocalId=new Map((sourceAliases||[]).map((x:any)=>[String(x.source_local_id),String(x.broker_uuid)]));
    const central=[...(centralRows||[])];
    const normalizeBrokerName=(value:string)=>String(value||'').trim().replace(/\s+/g,' ').toLocaleLowerCase();
    for(const broker of localBrokers){
     const existing=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',broker.id);
     const sourceAliasId=aliasesByLocalId.get(String(broker.id))||null;
     let canonicalId:string|null=null;
     if(sourceAliasId){
      const sourceAccount=central.find((x:any)=>String(x.id)===sourceAliasId);
      if(!sourceAccount||normalizeBrokerName(sourceAccount.name)!==normalizeBrokerName(broker.name)){
       throw new Error('اتصال مرکزی صراف «'+broker.name+'» با نام حساب سرور مطابقت ندارد؛ برای جلوگیری از جابه‌جایی حساب‌ها همگام‌سازی متوقف شد.');
      }
      canonicalId=sourceAliasId;
     }
     if(!canonicalId&&existing?.broker_uuid){
      const existingAccount=central.find((x:any)=>String(x.id)===String(existing.broker_uuid));
      if(existingAccount&&normalizeBrokerName(existingAccount.name)===normalizeBrokerName(broker.name))canonicalId=String(existing.broker_uuid);
     }
     if(!canonicalId){
      const exact=central.filter((x:any)=>x.source_device_id===deviceId&&String(x.source_local_id)===String(broker.id));
      if(exact.length===1)canonicalId=String(exact[0].id);
      else if(exact.length>1)continue;
     }
     if(!canonicalId){
      const sameName=central.filter((x:any)=>normalizeBrokerName(x.name)===normalizeBrokerName(broker.name));
      if(sameName.length===1)canonicalId=String(sameName[0].id);
      else if(sameName.length>1)continue;
     }
     if(!canonicalId){
      const {data:registered,error:registerError}=await supabase.rpc('admin_register_broker_identity',{p_source_device_id:deviceId,p_source_local_id:String(broker.id),p_name:broker.name});
      if(registerError)throw new Error('ثبت شناسه مرکزی صراف «'+broker.name+'» ناموفق بود: '+registerError.message);
      if(!registered)throw new Error('سرور برای صراف «'+broker.name+'» شناسه مرکزی برنگرداند.');
      canonicalId=String(registered);
      central.push({id:canonicalId,name:broker.name,source_device_id:deviceId,source_local_id:String(broker.id)});
     }
     if(!sourceAliasId){
      const {error:linkError}=await supabase.rpc('admin_link_broker_source',{p_broker_uuid:canonicalId,p_source_device_id:deviceId,p_source_local_id:String(broker.id)});
      if(linkError)throw new Error('اتصال صراف «'+broker.name+'» به شناسه مرکزی ناموفق بود: '+linkError.message);
     }
     if(canonicalId!==existing?.broker_uuid){
      await db.runAsync('INSERT OR REPLACE INTO canonical_broker_links(local_broker_id,broker_uuid,source_device_id,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)',broker.id,canonicalId,deviceId);
     }
    }
   }
   const ownerBrokerUuids=new Map<string,string>();
   if(profile.role==='admin'){
    // Global manager-owned records are center records, not private employee records.
    await db.runAsync('UPDATE customers SET owner_user_id=NULL WHERE owner_user_id=?',session.user.id);
    await db.runAsync('UPDATE expenses SET owner_user_id=NULL WHERE owner_user_id=?',session.user.id);
    const {data:owners,error:ownersError}=await supabase.from('user_profiles').select('user_id,assigned_broker_uuid').eq('role','employee');
    if(ownersError)throw new Error('خواندن ارتباط کارمند و صراف برای همگام‌سازی مشتریان ناموفق بود: '+ownersError.message);
    for(const owner of owners||[])if(owner.assigned_broker_uuid)ownerBrokerUuids.set(owner.user_id,String(owner.assigned_broker_uuid));
   }
   const allowed=profile.role==='admin'
    ? ['customers','customer_ledger','exchange_rates','rate_history','exchange_transactions','products','account_transactions','transaction_items','payments','expenses','customer_manual_ledger','remittances','brokers','broker_ledger','broker_exchange_ledger','broker_payment_ledger']
    : ['remittances','customers','customer_ledger','customer_manual_ledger','exchange_transactions','account_transactions','transaction_items','payments','expenses','broker_ledger','broker_exchange_ledger','broker_payment_ledger'];
   const pending=[...(await db.getAllAsync<{source_table:string;local_id:string;operation:string;broker_id:number|null}>(
    'SELECT source_table,local_id,operation,broker_id FROM cloud_sync_outbox ORDER BY changed_at ASC LIMIT 200'
   ))];
   if(profile.role==='admin'){
    // Repair older employee-owned customer/expense rows whose cloud record was uploaded
    // before broker_uuid was attached. Only enqueue rows with missing or mismatched linkage.
    const ownedRecords=await db.getAllAsync<{source_table:string;local_id:string;owner_user_id:string;remote_id:string|null}>(`\n     SELECT 'customers' source_table,CAST(c.id AS TEXT) local_id,c.owner_user_id,l.remote_id FROM customers c\n     LEFT JOIN cloud_sync_links l ON l.source_table='customers' AND l.local_id=CAST(c.id AS TEXT)\n     WHERE c.owner_user_id IS NOT NULL\n     UNION ALL\n     SELECT 'expenses',CAST(e.id AS TEXT),e.owner_user_id,l.remote_id FROM expenses e\n     LEFT JOIN cloud_sync_links l ON l.source_table='expenses' AND l.local_id=CAST(e.id AS TEXT)\n     WHERE e.owner_user_id IS NOT NULL\n    `);
    const remoteIds=[...new Set(ownedRecords.map(x=>x.remote_id).filter((x):x is string=>!!x))];
    const remoteBrokerUuids=new Map<string,string|null>();
    for(let i=0;i<remoteIds.length;i+=100){
     const {data,error}=await supabase.from('financial_records').select('id,broker_uuid').in('id',remoteIds.slice(i,i+100));
     if(error)throw error;
     for(const row of data||[])remoteBrokerUuids.set(String(row.id),row.broker_uuid?String(row.broker_uuid):null);
    }
    const queued=new Set(pending.map(x=>x.source_table+'|'+x.local_id));
    for(const row of ownedRecords){
     const expected=ownerBrokerUuids.get(row.owner_user_id);
     if(!expected)continue;
     const remote=row.remote_id?remoteBrokerUuids.get(row.remote_id):null;
     if((!row.remote_id||remote!==expected)&&!queued.has(row.source_table+'|'+row.local_id)){
      pending.push({source_table:row.source_table,local_id:row.local_id,operation:'upsert',broker_id:null});
      queued.add(row.source_table+'|'+row.local_id);
     }
    }
   }
   if(profile.role==='admin'){
    // Repair legacy customer-ledger rows whose parent customer already has a broker identity.
    const customerLedgerRows=await db.getAllAsync<{source_table:string;local_id:string;remote_id:string|null;expected_broker_uuid:string}>(`
     SELECT 'customer_manual_ledger' source_table,CAST(l.id AS TEXT) local_id,cl.remote_id,c.broker_uuid expected_broker_uuid
     FROM customer_manual_ledger l JOIN customers c ON c.id=l.customer_id
     LEFT JOIN cloud_sync_links cl ON cl.source_table='customer_manual_ledger' AND cl.local_id=CAST(l.id AS TEXT)
     WHERE c.broker_uuid IS NOT NULL
     UNION ALL
     SELECT 'customer_ledger',CAST(l.id AS TEXT),cl.remote_id,c.broker_uuid
     FROM customer_ledger l JOIN customers c ON c.id=l.customer_id
     LEFT JOIN cloud_sync_links cl ON cl.source_table='customer_ledger' AND cl.local_id=CAST(l.id AS TEXT)
     WHERE c.broker_uuid IS NOT NULL
     UNION ALL
     SELECT 'payments',CAST(p.id AS TEXT),cl.remote_id,c.broker_uuid
     FROM payments p JOIN customers c ON c.id=p.customer_id
     LEFT JOIN cloud_sync_links cl ON cl.source_table='payments' AND cl.local_id=CAST(p.id AS TEXT)
     WHERE c.broker_uuid IS NOT NULL
    `);
    const childRemoteIds=[...new Set(customerLedgerRows.map(x=>x.remote_id).filter((x):x is string=>!!x))];
    const childRemoteBrokerUuids=new Map<string,string|null>();
    for(let i=0;i<childRemoteIds.length;i+=100){
     const {data,error}=await supabase.from('financial_records').select('id,broker_uuid').in('id',childRemoteIds.slice(i,i+100));
     if(error)throw error;
     for(const remote of data||[])childRemoteBrokerUuids.set(String(remote.id),remote.broker_uuid?String(remote.broker_uuid):null);
    }
    const queuedChildren=new Set(pending.map(x=>x.source_table+'|'+x.local_id));
    for(const row of customerLedgerRows){
     if((row.remote_id&&childRemoteBrokerUuids.get(row.remote_id)===row.expected_broker_uuid)||queuedChildren.has(row.source_table+'|'+row.local_id))continue;
     pending.push({source_table:row.source_table,local_id:row.local_id,operation:'upsert',broker_id:null});
     queuedChildren.add(row.source_table+'|'+row.local_id);
    }
   }
   const eligible=pending.filter(item=>allowed.includes(item.source_table));
   const manualRemittanceIds=new Set((await db.getAllAsync<{id:number}>("SELECT id FROM remittances WHERE trim(COALESCE(tracking_number,''))<>''")).map(x=>String(x.id)));
   eligible.sort((a,b)=>{
    const priority=(item:any)=>item.source_table!=='remittances'?1:(manualRemittanceIds.has(String(item.local_id))?0:2);
    return priority(a)-priority(b);
   });
   const relationMap:Record<string,Record<string,string>>={
    customer_ledger:{customer_id:'customers',remittance_id:'remittances'},
    exchange_transactions:{customer_id:'customers'},account_transactions:{customer_id:'customers'},
    transaction_items:{transaction_id:'account_transactions',product_id:'products'},
    payments:{customer_id:'customers',transaction_id:'account_transactions',broker_id:'brokers'},
    customer_manual_ledger:{customer_id:'customers'},
    remittances:{sender_customer_id:'customers',receiver_customer_id:'customers',broker_id:'brokers',forwarded_broker_id:'brokers'},
    broker_ledger:{broker_id:'brokers',remittance_id:'remittances'},
    broker_exchange_ledger:{broker_id:'brokers',exchange_transaction_id:'exchange_transactions'},
    broker_payment_ledger:{broker_id:'brokers',payment_id:'payments'}
   };
   const employeeOwnsCustomer=async(customerId:number)=>{
    if(!customerId)return false;
    const customer=await db.getFirstAsync<{owner_user_id:string|null}>('SELECT owner_user_id FROM customers WHERE id=?',customerId);
    return customer?.owner_user_id===session.user.id;
   };
   const employeeCanSyncRow=async(table:string,row:Record<string,any>):Promise<boolean>=>{
    const assigned=Number(profile.broker_id);
    if(!assigned)return false;
    if(table==='customers'||table==='expenses')return row.owner_user_id===session.user.id;
    if(table==='customer_manual_ledger'||table==='customer_ledger')return employeeOwnsCustomer(Number(row.customer_id||0));
    if(table==='exchange_transactions'||table==='account_transactions'){
     return !Number(row.customer_id||0)||employeeOwnsCustomer(Number(row.customer_id));
    }
    if(table==='transaction_items'){
     const parent=await db.getFirstAsync<{customer_id:number|null}>('SELECT customer_id FROM account_transactions WHERE id=?',Number(row.transaction_id||0));
     return !!parent&&(!Number(parent.customer_id||0)||employeeOwnsCustomer(Number(parent.customer_id)));
    }
    if(table==='payments'){
     if(Number(row.customer_id||0)>0)return employeeOwnsCustomer(Number(row.customer_id));
     return Number(row.broker_id)===assigned;
    }
    if(table==='remittances'){
     if(row.direction==='OUTGOING'&&row.status==='PENDING'&&row.created_by_user_id===session.user.id)return true;
     // The original broker remains the sender; a forwarded broker is the payer.
     // Either identity may authorize syncing this existing employee-visible remittance.
     return Number(row.broker_id)===assigned||Number(row.forwarded_broker_id)===assigned;
    }
    if(['broker_ledger','broker_exchange_ledger','broker_payment_ledger'].includes(table))return Number(row.broker_id)===assigned;
    return false;
   };
   let failedItems=0;
   let deferredItems=0;
   let uploadedItems=0;
   let refreshedPaymentActor:{userId:string;email:string;displayName:string}|null=null;
   let firstFailure='';
   let firstDeferred='';
   for(const item of eligible){
    try{
    const key=item.source_table==='exchange_rates'?'currency_code':'id';
    const link=await db.getFirstAsync<{remote_local_id:string;origin_device_id:string;remote_id:string|null}>(
     'SELECT remote_local_id,origin_device_id,remote_id FROM cloud_sync_links WHERE source_table=? AND local_id=?',
     item.source_table,item.local_id
    );
    if(item.operation==='delete'){
     if(profile.role==='employee'&&item.source_table!=='customers'){deferredItems++;if(!firstDeferred)firstDeferred='حذف این نوع رکورد از حساب کارمند مجاز نیست.';continue;}
     if(!link){await db.runAsync('DELETE FROM cloud_sync_outbox WHERE source_table=? AND local_id=?',item.source_table,item.local_id);continue;}
     const deletedBrokerId=item.source_table==='brokers'?Number(item.local_id):Number(item.broker_id)||0;
     const deletedBrokerLink=deletedBrokerId?await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',deletedBrokerId):null;
     const deletedBrokerUuid=profile.role==='employee'&&item.source_table==='customers'?profile.assigned_broker_uuid:deletedBrokerLink?.broker_uuid??null;
     const tombstone={
      source_table:item.source_table,local_id:link.remote_local_id,origin_device_id:link.origin_device_id,
      payload:{id:item.local_id,broker_id:item.broker_id,...(profile.role==='employee'&&item.source_table==='customers'?{owner_user_id:session.user.id}:{})},broker_id:item.broker_id,broker_uuid:deletedBrokerUuid,
      deleted_at:new Date().toISOString(),created_by:session.user.id,updated_by:session.user.id
     };
     const {data:saved,error}=await supabase.from('financial_records').upsert(tombstone,{onConflict:'source_table,local_id,origin_device_id'}).select('id,updated_at').single();
     if(error)throw error;
     await db.runAsync('UPDATE cloud_sync_links SET remote_id=?,remote_updated_at=? WHERE source_table=? AND origin_device_id=? AND remote_local_id=?',saved.id,saved.updated_at,item.source_table,link.origin_device_id,link.remote_local_id);
     await db.runAsync('DELETE FROM cloud_sync_outbox WHERE source_table=? AND local_id=?',item.source_table,item.local_id);
     uploadedItems++;
     continue;
    }
    const row=await db.getFirstAsync<Record<string,any>>(
     'SELECT * FROM '+item.source_table+' WHERE '+key+'=?',item.local_id
    );
    if(!row){await db.runAsync('DELETE FROM cloud_sync_outbox WHERE source_table=? AND local_id=?',item.source_table,item.local_id);continue;}
    if(profile.role==='employee'&&item.source_table==='remittances'&&!link&&!(row.direction==='OUTGOING'&&row.status==='PENDING'&&row.created_by_user_id===session.user.id)){
     await db.runAsync('DELETE FROM cloud_sync_outbox WHERE source_table=? AND local_id=?',item.source_table,item.local_id);
     continue;
    }
    if(profile.role==='employee'&&!await employeeCanSyncRow(item.source_table,row)){deferredItems++;if(!firstDeferred)firstDeferred='این رکورد به حساب یا صراف تخصیص‌یافته تعلق ندارد.';continue;}
    const syncRefs:Record<string,{source_table:string;origin_device_id:string;local_id:string}>={};
    const payloadOverrides:Record<string,any>={};
    let missingParent=false;
    for(const [field,parentTable] of Object.entries(relationMap[item.source_table]||{})){
     const parentLocalId=Number(row[field]||0);
     if(!parentLocalId)continue;
     if(profile.role==='employee'&&field==='broker_id')continue;
     const parentLink=await db.getFirstAsync<{remote_local_id:string;origin_device_id:string}>(
      'SELECT remote_local_id,origin_device_id FROM cloud_sync_links WHERE source_table=? AND local_id=?',
      parentTable,String(parentLocalId)
     );
     if(!parentLink){
      if(profile.role==='employee'&&item.source_table==='customer_manual_ledger'&&parentTable==='customers'){
       missingParent=true;break;
      }
      if(profile.role==='employee'&&(parentTable==='customers'||item.source_table==='transaction_items'&&parentTable==='account_transactions'||item.source_table==='broker_exchange_ledger'&&parentTable==='exchange_transactions'||item.source_table==='payments'&&parentTable==='account_transactions')){missingParent=true;break;}
      if(profile.role==='employee'&&(parentTable==='account_transactions'||parentTable==='brokers'||parentTable==='exchange_transactions')){
       payloadOverrides[field]=parentTable==='account_transactions'?null:0;
       continue;
      }
      missingParent=true;break;
     }
     syncRefs[field]={source_table:parentTable,origin_device_id:parentLink.origin_device_id,local_id:parentLink.remote_local_id};
    }
    if(item.source_table==='remittances'&&profile.role==='admin'&&Number(row.forwarded_broker_id||0)>0){
     const forwardedCanonical=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',Number(row.forwarded_broker_id));
     // Never publish a forwarded remittance without the canonical broker identity.
     // The employee-side database guard authorizes payment by forwarded_broker_uuid,
     // not by the device-local forwarded_broker_id.
     if(!forwardedCanonical?.broker_uuid){
      deferredItems++;
      if(!firstDeferred)firstDeferred='شناسه مرکزی صراف دریافت‌کننده حواله هنوز مشخص نیست؛ حواله تا تکمیل ارتباط صراف ارسال نمی‌شود.';
      continue;
     }
     payloadOverrides.forwarded_broker_uuid=forwardedCanonical.broker_uuid;
    }
    if(missingParent){deferredItems++;if(!firstDeferred)firstDeferred='رکورد وابسته هنوز در سرور ثبت نشده است؛ ابتدا باید رکورد اصلی ارسال شود.';continue;}
    let canonicalBrokerId=item.source_table==='brokers'?Number(row.id):Number(row.broker_id)||0;
    if(item.source_table==='exchange_transactions'&&profile.role==='admin'){
     const linked=await db.getFirstAsync<{broker_id:number}>('SELECT broker_id FROM broker_exchange_ledger WHERE exchange_transaction_id=? ORDER BY id DESC LIMIT 1',Number(row.id));
     canonicalBrokerId=Number(linked?.broker_id||0);
    }
    const canonicalBroker=canonicalBrokerId?await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',canonicalBrokerId):null;
    let syncPayload:Record<string,any>={...row,...payloadOverrides,_sync_refs:syncRefs};
    if(profile.role==='employee'&&item.source_table==='remittances'&&row.status==='PAID'&&link?.remote_id){
     // Refresh the JWT before a guarded payment update so its email claim matches
     // the current auth.users/user_profiles email checked by the database trigger.
     if(!refreshedPaymentActor){
      const {data:refreshedAuth,error:refreshError}=await supabase.auth.refreshSession();
      if(refreshError)throw new Error('تازه‌سازی نشست کارمند برای ثبت پرداخت ناموفق بود: '+refreshError.message);
      const refreshedUser=refreshedAuth.user||refreshedAuth.session?.user;
      if(!refreshedUser||refreshedUser.id!==session.user.id||!refreshedUser.email)throw new Error('هویت تازه‌شده کارمند با حساب واردشده مطابقت ندارد.');
      const {data:actorProfile,error:actorProfileError}=await supabase.from('user_profiles').select('display_name,email,role,active').eq('user_id',refreshedUser.id).maybeSingle();
      if(actorProfileError)throw new Error('خواندن هویت کارمند از سرور ناموفق بود: '+actorProfileError.message);
      if(!actorProfile||!actorProfile.active||actorProfile.role!=='employee'||String(actorProfile.email||'').trim().toLowerCase()!==refreshedUser.email.trim().toLowerCase())throw new Error('ایمیل نشست و پروفایل کارمند در سرور یکسان نیست؛ پرداخت ارسال نشد.');
      refreshedPaymentActor={userId:refreshedUser.id,email:refreshedUser.email,displayName:actorProfile.display_name||''};
     }
     // Preserve the authoritative server payload. If the local inbox lacks it,
     // fetch it directly instead of falling back to a potentially stale local row.
     const cached=await db.getFirstAsync<{payload_json:string}>('SELECT payload_json FROM cloud_sync_inbox WHERE remote_id=?',link.remote_id);
     let originalPayload:Record<string,any>|null=null;
     if(cached){try{const parsed=JSON.parse(cached.payload_json);if(parsed&&typeof parsed==='object')originalPayload=parsed;}catch{}}
     if(!originalPayload){
      const {data:remoteRecord,error:remoteRecordError}=await supabase.from('financial_records').select('payload').eq('id',link.remote_id).maybeSingle();
      if(remoteRecordError)throw new Error('دریافت اصل حواله از سرور برای ثبت پرداخت ناموفق بود: '+remoteRecordError.message);
      if(!remoteRecord?.payload||typeof remoteRecord.payload!=='object')throw new Error('اصل حواله از سرور پیدا نشد؛ پرداخت تا دریافت اطلاعات اصلی ارسال نمی‌شود.');
      originalPayload=remoteRecord.payload;
     }
     syncPayload={...originalPayload,...(typeof row.image_path==='string'&&row.image_path.trim()?{image_path:row.image_path.trim()}:{}),status:'PAID',paid_by_user_id:refreshedPaymentActor.userId,paid_by_name:refreshedPaymentActor.displayName||row.paid_by_name,paid_by_email:refreshedPaymentActor.email,paid_at:row.paid_at};
    }
    if(profile.role==='employee'&&item.source_table==='remittances'&&!link){delete syncPayload.cancelled_by_user_id;delete syncPayload.cancelled_by_name;delete syncPayload.cancelled_by_email;delete syncPayload.cancelled_by_role;delete syncPayload.paid_by_user_id;delete syncPayload.paid_by_name;delete syncPayload.paid_by_email;}
    let recordCreator=row.created_by_user_id||session.user.id;
    let remoteRecordBrokerUuid:string|null|undefined;
    let remoteRecordBrokerId:number|null|undefined;
    // A legacy customer may have a local sync link whose remote_id was never stored.
    // Treat that stale link as a new central insert, preserving its composite identity.
    let missingLinkedCustomerRecord=profile.role==='employee'&&item.source_table==='customers'&&!!link&&!link.remote_id;
    if(profile.role==='employee'&&link?.remote_id){
     const {data:remoteMeta,error:remoteMetaError}=await supabase.from('financial_records').select('created_by,broker_id,broker_uuid').eq('id',link.remote_id).maybeSingle();
     if(remoteMetaError)throw remoteMetaError;
     if(!remoteMeta){
      // A legacy customer can retain a local sync link after its central row was removed.
      // Recreate only that customer using its existing composite sync identity.
      if(item.source_table==='customers')missingLinkedCustomerRecord=true;
      else throw new Error('رکورد مرکزی برای همگام‌سازی پیدا نشد.');
     }
     if(remoteMeta){
      if(remoteMeta.created_by)recordCreator=remoteMeta.created_by;
      if(item.source_table==='remittances'){
       remoteRecordBrokerUuid=remoteMeta.broker_uuid??null;
       remoteRecordBrokerId=remoteMeta.broker_id==null?null:Number(remoteMeta.broker_id);
      }
     }
    }
    if(profile.role==='employee'&&['customers','expenses'].includes(item.source_table))syncPayload.owner_user_id=session.user.id;
    const ownerBrokerUuid=['customers','expenses'].includes(item.source_table)&&row.owner_user_id?ownerBrokerUuids.get(String(row.owner_user_id))||null:null;
    if(profile.role==='admin'&&['customers','expenses'].includes(item.source_table)&&row.owner_user_id&&!ownerBrokerUuid){deferredItems++;if(!firstDeferred)firstDeferred='برای این مشتری یا مصرف‌کننده ارتباط صراف مشخص نیست.';continue;}
    let recordBrokerUuid=profile.role==='employee'?profile.assigned_broker_uuid:(ownerBrokerUuid||canonicalBroker?.broker_uuid||null);
    // A forwarded remittance keeps its original central broker identity. The
    // assigned forwarded broker is authorized by the narrow server policy.
    if(profile.role==='employee'&&item.source_table==='remittances'&&link?.remote_id){
     if(remoteRecordBrokerUuid===undefined||remoteRecordBrokerId===undefined)throw new Error('هویت صراف اصلی حواله از سرور تأیید نشد.');
     recordBrokerUuid=remoteRecordBrokerUuid;
    }
    if(profile.role==='admin'&&!recordBrokerUuid){
     const relatedCustomerId=Number(row.customer_id||row.sender_customer_id||row.receiver_customer_id||0);
     if(relatedCustomerId>0){
      const parentCustomer=await db.getFirstAsync<{broker_uuid:string|null;owner_user_id:string|null}>('SELECT broker_uuid,owner_user_id FROM customers WHERE id=?',relatedCustomerId);
      if(parentCustomer?.broker_uuid)recordBrokerUuid=parentCustomer.broker_uuid;
      else if(parentCustomer?.owner_user_id)recordBrokerUuid=ownerBrokerUuids.get(String(parentCustomer.owner_user_id))||null;
     }
    }
    if(item.source_table==='remittances'&&!String(row.tracking_number||'').trim()){
     if(!recordBrokerUuid)throw new Error('هویت مرکزی صراف برای شماره‌گذاری حوالهٔ آفلاین مشخص نیست.');
     const reservationKey='remittance-sync-reservation-'+String(recordBrokerUuid).replace(/[^a-zA-Z0-9._-]/g,'_')+'-'+String(row.id);
     let assignedNumber=await SecureStore.getItemAsync(reservationKey);
     if(!assignedNumber||!assignedNumber.trim()){
      const {data:reserved,error:reserveError}=await supabase.rpc('reserve_remittance_number',{p_broker_uuid:recordBrokerUuid});
      if(reserveError)throw new Error('شماره‌گذاری حوالهٔ آفلاین ناموفق بود: '+reserveError.message);
      if(reserved===null||reserved===undefined||!String(reserved).trim())throw new Error('سرور برای حوالهٔ آفلاین نمبر برنگرداند.');
      assignedNumber=String(reserved).trim();
      await SecureStore.setItemAsync(reservationKey,assignedNumber,{keychainAccessible:SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY});
     }
     await db.runAsync("UPDATE remittances SET tracking_number=? WHERE id=? AND trim(COALESCE(tracking_number,''))=''",assignedNumber,Number(row.id));
     const persisted=await db.getFirstAsync<{tracking_number:string}>('SELECT tracking_number FROM remittances WHERE id=?',Number(row.id));
     if(!persisted?.tracking_number?.trim())throw new Error('نمبر رسمی حواله در گوشی ذخیره نشد؛ همگام‌سازی دوباره تلاش خواهد شد.');
     row.tracking_number=persisted.tracking_number;
     syncPayload={...syncPayload,tracking_number:persisted.tracking_number};
     try{await SecureStore.deleteItemAsync(reservationKey);}catch{}
    }
    const record={
     source_table:item.source_table,local_id:link?.remote_local_id||item.local_id,
     origin_device_id:link?.origin_device_id||deviceId,payload:syncPayload,deleted_at:null,
     broker_id:profile.role==='employee'&&item.source_table==='remittances'&&link?.remote_id?remoteRecordBrokerId:(row.broker_id==null?null:Number(row.broker_id)||null),
     broker_uuid:recordBrokerUuid,
     created_by:recordCreator,updated_by:session.user.id
    };
    let saved:{id:string;updated_at:string}|null=null;
    let saveError:any=null;
    let savedRemoteLocalId=record.local_id;
    let savedOriginDeviceId=record.origin_device_id;
    if(profile.role==='employee'&&link&&!missingLinkedCustomerRecord){
     // ON CONFLICT still fires BEFORE INSERT triggers. Updating an existing row
     // directly is required for employee payment/cancellation identity guards.
     const result=await supabase.from('financial_records').update(record)
      .eq('source_table',item.source_table).eq('local_id',link.remote_local_id).eq('origin_device_id',link.origin_device_id)
      .select('id,updated_at').single();
     saved=result.data;saveError=result.error;
    }else{
     const result=await supabase.from('financial_records').upsert(record,{onConflict:'source_table,local_id,origin_device_id'})
      .select('id,updated_at').single();
     saved=result.data;saveError=result.error;
    }
    // A legacy manager copy can be queued as a new row even though the same
    // remittance was already created by the broker device. Reconcile only when
    // the creator and identifying details match; otherwise keep the conflict
    // visible instead of merging two genuinely different remittances.
    if(saveError&&item.source_table==='remittances'&&/Tracking number already exists for this broker/i.test(String(saveError.message||''))){
     const tracking=String(syncPayload.tracking_number||row.tracking_number||'').trim();
     if(tracking&&recordBrokerUuid){
      const {data:duplicate,error:duplicateLookupError}=await supabase.from('financial_records')
       .select('id,local_id,origin_device_id,created_by,updated_at,payload')
       .eq('source_table','remittances').eq('broker_uuid',recordBrokerUuid)
       .eq('payload->>tracking_number',tracking).is('deleted_at',null).maybeSingle();
      if(duplicateLookupError)throw duplicateLookupError;
      if(duplicate){
       const existingPayload=(duplicate.payload&&typeof duplicate.payload==='object')?duplicate.payload:{};
       const sameCreator=String(existingPayload.created_by_user_id||duplicate.created_by||'')===String(row.created_by_user_id||recordCreator||'');
       const sameFields=['direction','sender_name','receiver_name','amount','currency_code','date'].every(
        field=>String(existingPayload[field]??'').trim().toLowerCase()===String(syncPayload[field]??row[field]??'').trim().toLowerCase()
       );
       if(sameCreator&&sameFields){
        saved={id:duplicate.id,updated_at:duplicate.updated_at};
        savedRemoteLocalId=String(duplicate.local_id);
        savedOriginDeviceId=String(duplicate.origin_device_id);
        saveError=null;
       }
      }
     }
    }
    if(saveError)throw saveError;
    if(!saved)throw new Error('سرور رکورد همگام‌سازی‌شده را برنگرداند.');
    await db.runAsync(
     'INSERT OR REPLACE INTO cloud_sync_links(source_table,local_id,remote_local_id,origin_device_id,remote_id,remote_updated_at) VALUES(?,?,?,?,?,?)',
     item.source_table,item.local_id,savedRemoteLocalId,savedOriginDeviceId,saved.id,saved.updated_at
    );
    await db.runAsync('DELETE FROM cloud_sync_outbox WHERE source_table=? AND local_id=?',item.source_table,item.local_id);
    }catch(error:any){
     failedItems++;
     if(!firstFailure)firstFailure=String(error?.message||error||'خطای نامشخص');
     // Keep this item queued, but continue uploading the remaining independent items.
    }
   }
   if(failedItems||deferredItems){
    const details=[uploadedItems+' مورد ارسال شد.'];
    if(deferredItems)details.push(deferredItems+' مورد منتظر ارتباط اصلی یا مجوز است: '+firstDeferred);
    if(failedItems)details.push(failedItems+' مورد با خطای سرور در صف ماند: '+firstFailure);
    const message=details.join(' ');
    setSyncMessage(message);
    throw new Error(message);
   }else if(uploadedItems)setSyncMessage('ارسال '+uploadedItems+' مورد موفق بود.');
  };
  const mergeCloudInbox=async():Promise<boolean>=>{
   if(!profile||!supabase){return false;}
   setSyncBusy(true);setSyncMessage('');
   try{
    const deviceKey='hesab-ketab-sync-device-v1';
    let deviceId=await SecureStore.getItemAsync(deviceKey);
    if(!deviceId){
     deviceId='xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&0x3|0x8)).toString(16);});
     await SecureStore.setItemAsync(deviceKey,deviceId,{keychainAccessible:SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY});
    }
    // Rebuild manager-side broker identity links after local app data is cleared.
    // Broker IDs are device-local, so restore only aliases matching the exact
    // source device/local ID carried by each downloaded broker record.
    if(profile.role==='admin'){
     const remoteBrokers=await db.getAllAsync<{local_id:string;origin_device_id:string;broker_uuid:string|null}>(
      "SELECT local_id,origin_device_id,broker_uuid FROM cloud_sync_inbox WHERE source_table='brokers' AND deleted_at IS NULL"
     );
     for(const remoteBroker of remoteBrokers){
      if(!remoteBroker.broker_uuid)continue;
      const {data:alias,error:aliasError}=await supabase.from('broker_account_sources')
       .select('broker_uuid')
       .eq('broker_uuid',remoteBroker.broker_uuid)
       .eq('source_device_id',remoteBroker.origin_device_id)
       .eq('source_local_id',String(remoteBroker.local_id))
       .maybeSingle();
      if(aliasError)throw new Error('بازیابی ارتباط صراف با شناسه مرکزی ناموفق بود: '+aliasError.message);
      if(!alias?.broker_uuid)continue;
      const existing=await db.getFirstAsync<{local_broker_id:number}>(
       'SELECT local_broker_id FROM canonical_broker_links WHERE broker_uuid=?',remoteBroker.broker_uuid
      );
      if(existing)continue;
      const preferredId=Number(remoteBroker.local_id);
      const collision=Number.isSafeInteger(preferredId)&&preferredId>0
       ?await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',preferredId)
       :null;
      let localBrokerId=Number.isSafeInteger(preferredId)&&preferredId>0&&!collision?preferredId:0;
      if(!localBrokerId){
       let hash=0;const seed=remoteBroker.origin_device_id+':'+remoteBroker.local_id;
       for(let i=0;i<seed.length;i++)hash=(Math.imul(hash,31)+seed.charCodeAt(i))|0;
       localBrokerId=-(Math.abs(hash)%1000000000+1);
      }
      await db.runAsync(
       'INSERT OR IGNORE INTO canonical_broker_links(local_broker_id,broker_uuid,source_device_id,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)',
       localBrokerId,remoteBroker.broker_uuid,remoteBroker.origin_device_id
      );
     }
    }
    const order=['brokers','customers','products','exchange_rates','rate_history','remittances','exchange_transactions','account_transactions','payments','customer_ledger','transaction_items','customer_manual_ledger','broker_ledger','broker_exchange_ledger','broker_payment_ledger','expenses'];
    const refs:Record<string,Record<string,string>>={
     customer_ledger:{customer_id:'customers',remittance_id:'remittances'},
     exchange_transactions:{customer_id:'customers'},
     account_transactions:{customer_id:'customers'},
     transaction_items:{transaction_id:'account_transactions',product_id:'products'},
     payments:{customer_id:'customers',transaction_id:'account_transactions',broker_id:'brokers'},
     customer_manual_ledger:{customer_id:'customers'},
     remittances:{sender_customer_id:'customers',receiver_customer_id:'customers',broker_id:'brokers',forwarded_broker_id:'brokers'},
     broker_ledger:{broker_id:'brokers',remittance_id:'remittances'},
     broker_exchange_ledger:{broker_id:'brokers',exchange_transaction_id:'exchange_transactions'},
     broker_payment_ledger:{broker_id:'brokers',payment_id:'payments'}
    };
    let merged=0,skipped=0,updated=0;
    const acknowledgeRemittanceDelivery=async(remoteId:string,payload:Record<string,any>,brokerUuid:string|null)=>{
     const client=supabase;
     const activeUserId=session?.user?.id||'';
     const createdBy=String(payload.created_by_user_id||'');
     // Do not decide receipt eligibility from cached client profile fields or a
     // possibly stale delivered_at value. The database RPC is authoritative:
     // it validates the authenticated employee and assigned broker UUID.
     if(!client||!activeUserId||!remoteId||createdBy===activeUserId)return;
     try{const {error}=await client.rpc('mark_remittance_receipt',{p_record_id:remoteId,p_seen:false});if(error)console.warn('Remittance delivery receipt failed',error.message);}
     catch(error){console.warn('Remittance delivery receipt failed',error);}
    };
    for(const table of order){
     const records=await db.getAllAsync<{remote_id:string;local_id:string;origin_device_id:string;payload_json:string;remote_updated_at:string|null;deleted_at:string|null;broker_id:number|null;broker_uuid:string|null;updated_by:string|null}>(
      'SELECT remote_id,local_id,origin_device_id,payload_json,remote_updated_at,deleted_at,broker_id,broker_uuid,updated_by FROM cloud_sync_inbox WHERE source_table=? ORDER BY received_at ASC',table
     );
     const columns=(await db.getAllAsync<{name:string}>('PRAGMA table_info('+table+')')).map(x=>x.name);
     const key=table==='exchange_rates'?'currency_code':'id';
     for(const remote of records){
      let payload:Record<string,any>;
      try{payload=JSON.parse(remote.payload_json);}catch{skipped++;continue;}
      if(!payload||typeof payload!=='object'){skipped++;continue;}
      if(remote.deleted_at)continue;
      let link=await db.getFirstAsync<{local_id:string;remote_updated_at:string|null}>(
       'SELECT local_id,remote_updated_at FROM cloud_sync_links WHERE source_table=? AND origin_device_id=? AND remote_local_id=?',
       table,remote.origin_device_id,remote.local_id
      );
      if(!link&&remote.origin_device_id===deviceId){
       const own=await db.getFirstAsync<Record<string,any>>('SELECT '+key+' FROM '+table+' WHERE '+key+'=?',remote.local_id);
       if(own){
        await db.runAsync('INSERT OR REPLACE INTO cloud_sync_links(source_table,local_id,remote_local_id,origin_device_id,remote_id,remote_updated_at) VALUES(?,?,?,?,?,?)',table,String(own[key]),remote.local_id,remote.origin_device_id,remote.remote_id,remote.remote_updated_at);
        continue;
       }
      }
      // Always merge changed cloud payloads, including read receipts on rows originally created by this device.
      // Do not skip an unchanged cloud row when its linked SQLite row has been
      // deleted or cleared. The merge path below must recreate the missing row.
      let linkedLocalRecordExists=true;
      if(link){
       const linkedRecord=await db.getFirstAsync<Record<string,any>>('SELECT '+key+' FROM '+table+' WHERE '+key+'=?',link.local_id);
       linkedLocalRecordExists=!!linkedRecord;
      }
      if(link&&linkedLocalRecordExists&&link.remote_updated_at===remote.remote_updated_at){if(table==='remittances')await acknowledgeRemittanceDelivery(remote.remote_id,payload,remote.broker_uuid);continue;}
      if(link){
       const pending=await db.getFirstAsync<{local_id:string}>('SELECT local_id FROM cloud_sync_outbox WHERE source_table=? AND local_id=?',table,link.local_id);
       // A manager-confirmed PAID state is authoritative over stale local queued edits.
       // Do not let an old outbox item hide a completed payment from the employee.
       const remoteTerminalRemittance=table==='remittances'&&['PAID','CANCELLED'].includes(String(payload.status||'').toUpperCase());
       // A terminal server state (paid or cancelled) always wins over stale local edits.
       // This prevents an old queued payment/cancellation from overwriting the first server action.
       if(pending&&!remoteTerminalRemittance){skipped++;continue;}
       if(pending&&remoteTerminalRemittance)await db.runAsync('DELETE FROM cloud_sync_outbox WHERE source_table=? AND local_id=?',table,link.local_id);
      }
      const mapped={...payload};
      if(['customers','expenses'].includes(table)&&remote.broker_uuid)mapped.broker_uuid=remote.broker_uuid;
      const employeeForwardedToMe=profile.role==='employee'&&table==='remittances'&&payload.forwarded_broker_uuid===profile.assigned_broker_uuid;
      if(employeeForwardedToMe){
       // Preserve the original sender broker_id. Only the payer/forwarded broker
       // is represented by this employee's local broker row.
       mapped.forwarded_broker_id=Number(profile.broker_id);
      }
      let blocked=false;
      for(const [field,parentTable] of Object.entries(refs[table]||{})){
       const value=Number(mapped[field]||0);
       if(!value)continue;
       if(parentTable==='brokers'&&profile.role==='employee'){
        if(employeeForwardedToMe&&field==='forwarded_broker_id')continue;
        if(field==='broker_id'&&remote.broker_uuid===profile.assigned_broker_uuid){
         mapped[field]=Number(profile.broker_id);continue;
        }
        const brokerRefMeta=(mapped._sync_refs&&mapped._sync_refs[field])||{source_table:parentTable,origin_device_id:remote.origin_device_id,local_id:String(value)};
        const brokerRecord=await db.getFirstAsync<{broker_uuid:string|null}>(
         'SELECT broker_uuid FROM cloud_sync_inbox WHERE source_table=? AND origin_device_id=? AND local_id=? ORDER BY received_at DESC LIMIT 1',
         brokerRefMeta.source_table,brokerRefMeta.origin_device_id,String(brokerRefMeta.local_id)
        );
        let resolvedBrokerUuid=brokerRecord?.broker_uuid||null;
        // Older manager uploads may have a valid source alias while the
        // financial_records.broker_uuid on the broker row is still NULL.
        // Resolve only an alias belonging to this employee's assigned broker.
        if(!resolvedBrokerUuid&&profile.assigned_broker_uuid&&brokerRefMeta.source_table==='brokers'){
         const {data:assignedSource,error:assignedSourceError}=await supabase.from('broker_account_sources')
          .select('broker_uuid')
          .eq('broker_uuid',profile.assigned_broker_uuid)
          .eq('source_device_id',brokerRefMeta.origin_device_id)
          .eq('source_local_id',String(brokerRefMeta.local_id))
          .maybeSingle();
         if(assignedSourceError)throw new Error('تطبیق شناسهٔ مرکزی صراف پرداخت‌کننده ناموفق بود: '+assignedSourceError.message);
         if(assignedSource?.broker_uuid)resolvedBrokerUuid=String(assignedSource.broker_uuid);
        }
        // When a manager forwards a remittance to this employee, the original
        // sender broker may be a different broker. Keep its source-local ID and
        // _sync_refs intact; sender_party_name remains the display identity. Do not
        // force that unrelated sender through this employee's assigned-broker map.
        if(employeeForwardedToMe&&field==='broker_id'&&resolvedBrokerUuid!==profile.assigned_broker_uuid)continue;
        if(!resolvedBrokerUuid){
         if(employeeForwardedToMe&&field==='broker_id')continue;
         blocked=true;break;
        }
        if(resolvedBrokerUuid===profile.assigned_broker_uuid){mapped[field]=Number(profile.broker_id);continue;}
        const localBroker=await db.getFirstAsync<{local_broker_id:number}>('SELECT local_broker_id FROM canonical_broker_links WHERE broker_uuid=?',resolvedBrokerUuid);
        if(localBroker){mapped[field]=Number(localBroker.local_broker_id);continue;}
        blocked=true;break;
       }
       if(field==='broker_id'){
        if(remote.broker_uuid){
         const localBrokerLinks=await db.getAllAsync<{local_broker_id:number}>(
          'SELECT local_broker_id FROM canonical_broker_links WHERE broker_uuid=?',remote.broker_uuid
         );
         if(localBrokerLinks.length!==1){blocked=true;break;}
         mapped[field]=Number(localBrokerLinks[0].local_broker_id);
        }else{
         const refMeta=(mapped._sync_refs&&mapped._sync_refs[field])||{source_table:parentTable,origin_device_id:remote.origin_device_id,local_id:String(value)};
         const parent=await db.getFirstAsync<{local_id:string}>(
          'SELECT local_id FROM cloud_sync_links WHERE source_table=? AND origin_device_id=? AND remote_local_id=?',
          refMeta.source_table,refMeta.origin_device_id,String(refMeta.local_id)
         );
         if(!parent){blocked=true;break;}
         mapped[field]=Number(parent.local_id);
        }
        continue;
       }
       
       const refMeta=(mapped._sync_refs&&mapped._sync_refs[field])||{source_table:parentTable,origin_device_id:remote.origin_device_id,local_id:String(value)};
       const parent=await db.getFirstAsync<{local_id:string}>(
        'SELECT local_id FROM cloud_sync_links WHERE source_table=? AND origin_device_id=? AND remote_local_id=?',
        refMeta.source_table,refMeta.origin_device_id,String(refMeta.local_id)
       );
       if(!parent){
        if(profile.role==='employee'&&['customers','account_transactions','exchange_transactions','products'].includes(parentTable)){
         mapped[field]=parentTable==='account_transactions'?null:0;continue;
        }
        blocked=true;break;
       }
       mapped[field]=Number(parent.local_id);
      }
      if(blocked){skipped++;continue;}
      const values:Record<string,any>={};
      for(const col of columns){
       if(col==='image_path'){continue;}
       if(Object.prototype.hasOwnProperty.call(mapped,col))values[col]=mapped[col];
      }
      // Receipt files live in the shared remittance-receipts bucket. Unlike
      // device-local customer photos, their storage path must sync to every
      // authorized device so employees can open the manager-uploaded receipt.
      if(table==='remittances'&&typeof mapped.image_path==='string'&&mapped.image_path.startsWith('receipts/')){
       values.image_path=mapped.image_path;
      }
      let localId:string|number=link?.local_id||'';
      let registerBrokerAlias=false;
      if(table==='brokers'&&profile.role==='employee'){
       if(!remote.broker_uuid||(remote.broker_uuid!==profile.assigned_broker_uuid&&!(profile.allowed_modules||[]).includes('brokers'))){skipped++;continue;}
       const brokerLink=await db.getFirstAsync<{local_broker_id:number}>('SELECT local_broker_id FROM canonical_broker_links WHERE broker_uuid=?',remote.broker_uuid);
       if(remote.broker_uuid===profile.assigned_broker_uuid){
        localId=Number(profile.broker_id);
        // A prior directory-only sync may have created a negative alias for
        // this same broker. Keep exactly one mapping for the assigned broker.
        await db.runAsync('DELETE FROM canonical_broker_links WHERE broker_uuid=? AND local_broker_id<>?',remote.broker_uuid,localId);
       }else if(brokerLink)localId=Number(brokerLink.local_broker_id);
       else{let hash=0;for(let i=0;i<remote.broker_uuid.length;i++)hash=(Math.imul(hash,31)+remote.broker_uuid.charCodeAt(i))|0;localId=-(Math.abs(hash)%1000000000+1);await db.runAsync('INSERT OR REPLACE INTO canonical_broker_links(local_broker_id,broker_uuid,source_device_id,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)',localId,remote.broker_uuid,'manager-directory');}
       values[key]=localId;
       const existingBroker=await db.getFirstAsync<{id:number}>('SELECT id FROM brokers WHERE id=?',localId);
       const brokerCols=Object.keys(values).filter(k=>k!==key);
       if(existingBroker){
        if(brokerCols.length)await db.runAsync('UPDATE brokers SET '+brokerCols.map(k=>k+'=?').join(',')+' WHERE id=?',...brokerCols.map(k=>values[k]),localId);
       }else{
        const insertCols=Object.keys(values);
        await db.runAsync('INSERT INTO brokers ('+insertCols.join(',')+') VALUES ('+insertCols.map(()=>'?').join(',')+')',...insertCols.map(k=>values[k]));
       }
       await db.runAsync('INSERT OR REPLACE INTO canonical_broker_links(local_broker_id,broker_uuid,source_device_id,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)',localId,remote.broker_uuid,deviceId);
       merged++;
      }else if(link){
       // A local table row may have been cleared while its cloud identity link survived.
       // Recreate that row at the linked local ID instead of silently updating zero rows.
       values[key]=table==='exchange_rates'?String(localId):Number(localId);
       const localRecord=await db.getFirstAsync<Record<string,any>>('SELECT '+key+' FROM '+table+' WHERE '+key+'=?',localId);
       const sets=Object.keys(values).filter(k=>k!==key);
       if(localRecord){
        if(sets.length)await db.runAsync('UPDATE '+table+' SET '+sets.map(k=>k+'=?').join(',')+' WHERE '+key+'=?',...sets.map(k=>values[k]),localId);
        updated++;
       }else{
        const insertCols=Object.keys(values);
        await db.runAsync('INSERT INTO '+table+' ('+insertCols.join(',')+') VALUES ('+insertCols.map(()=>'?').join(',')+')',...insertCols.map(k=>values[k]));
        merged++;
       }
      }else{
       if(table==='brokers'){
        if(!remote.broker_uuid){skipped++;continue;}
        const canonicalLinks=await db.getAllAsync<{local_broker_id:number}>(
         'SELECT local_broker_id FROM canonical_broker_links WHERE broker_uuid=?',remote.broker_uuid
        );
        if(canonicalLinks.length===1){
         localId=Number(canonicalLinks[0].local_broker_id);
        }else if(canonicalLinks.length>1){
         skipped++;continue;
        }else{
         const existing=await db.getFirstAsync<{id:number}>('SELECT id FROM brokers WHERE name=? COLLATE NOCASE',String(mapped.name||''));
         if(existing){
          const {data:sourceAlias,error:sourceAliasError}=await supabase!.from('broker_account_sources').select('broker_uuid').eq('source_device_id',remote.origin_device_id).eq('source_local_id',String(remote.local_id)).maybeSingle();
          if(sourceAliasError)throw new Error('بررسی هویت صراف محلی ناموفق بود: '+sourceAliasError.message);
          if(sourceAlias?.broker_uuid!==remote.broker_uuid){skipped++;continue;}
          localId=existing.id;
          registerBrokerAlias=true;
         }
        }
       }
       if(table==='remittances'&&mapped.tracking_number){
        const linkedBroker=remote.broker_uuid?await db.getFirstAsync<{local_broker_id:number}>('SELECT local_broker_id FROM canonical_broker_links WHERE broker_uuid=? LIMIT 1',remote.broker_uuid):null;
        const matchBrokerId=linkedBroker?.local_broker_id??(Number(mapped.broker_id)||0);
        const existing=await db.getFirstAsync<{id:number}>(`SELECT id FROM remittances WHERE COALESCE(broker_id,0)=? AND lower(trim(tracking_number))=lower(trim(?))`,matchBrokerId,String(mapped.tracking_number));
        if(existing)localId=existing.id;
       }
       if(!localId){
        // Numeric SQLite IDs are local to each device. Never reuse a foreign
        // device's primary key when importing a new cloud record; allocate a
        // local ID and preserve the cross-device identity in cloud_sync_links.
        const insertCols=Object.keys(values).filter(k=>table==='exchange_rates'||remote.origin_device_id===deviceId||k!==key);
        if(!insertCols.length){skipped++;continue;}
        const result=await db.runAsync('INSERT INTO '+table+' ('+insertCols.join(',')+') VALUES ('+insertCols.map(()=>'?').join(',')+')',...insertCols.map(k=>values[k]));
        localId=table==='exchange_rates'?String(values.currency_code):result.lastInsertRowId;
        if(table==='brokers'&&remote.broker_uuid)registerBrokerAlias=true;
       }else{
        const sets=Object.keys(values).filter(k=>k!==key);
        if(sets.length)await db.runAsync('UPDATE '+table+' SET '+sets.map(k=>k+'=?').join(',')+' WHERE '+key+'=?',...sets.map(k=>values[k]),localId);
       }
       merged++;
      }
      if(registerBrokerAlias&&table==='brokers'&&remote.broker_uuid){
       const {error:aliasError}=await supabase.rpc('admin_link_broker_source',{
        p_broker_uuid:remote.broker_uuid,p_source_device_id:deviceId,p_source_local_id:String(localId)
       });
       if(aliasError)throw new Error('ثبت هویت مرکزی صراف واردشده ناموفق بود: '+aliasError.message);
       await db.runAsync(
        'INSERT OR REPLACE INTO canonical_broker_links(local_broker_id,broker_uuid,source_device_id,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)',
        Number(localId),remote.broker_uuid,deviceId
       );
      }
      await db.runAsync(
       'INSERT OR REPLACE INTO cloud_sync_links(source_table,local_id,remote_local_id,origin_device_id,remote_id,remote_updated_at) VALUES(?,?,?,?,?,?)',
       table,String(localId),remote.local_id,remote.origin_device_id,remote.remote_id,remote.remote_updated_at
      );
      if(table==='remittances')await acknowledgeRemittanceDelivery(remote.remote_id,payload,remote.broker_uuid);
      await db.runAsync('DELETE FROM cloud_sync_outbox WHERE source_table=? AND local_id=?',table,String(localId));
     }
    }
    const childRefs:Record<string,Array<[string,string]>>={
     customers:[['customer_ledger','customer_id'],['exchange_transactions','customer_id'],['account_transactions','customer_id'],['payments','customer_id'],['customer_manual_ledger','customer_id'],['remittances','sender_customer_id'],['remittances','receiver_customer_id']],
     brokers:[['payments','broker_id'],['remittances','broker_id'],['remittances','forwarded_broker_id'],['broker_ledger','broker_id'],['broker_exchange_ledger','broker_id'],['broker_payment_ledger','broker_id']],
     remittances:[['customer_ledger','remittance_id'],['broker_ledger','remittance_id']],
     account_transactions:[['transaction_items','transaction_id'],['payments','transaction_id']],
     products:[['transaction_items','product_id']],
     exchange_transactions:[['broker_exchange_ledger','exchange_transaction_id']],
     payments:[['broker_payment_ledger','payment_id']]
    };
    for(const table of [...order].reverse()){
     const tombstones=await db.getAllAsync<{local_id:string;origin_device_id:string;remote_updated_at:string|null}>(
      'SELECT local_id,origin_device_id,remote_updated_at FROM cloud_sync_inbox WHERE source_table=? AND deleted_at IS NOT NULL',table
     );
     const key=table==='exchange_rates'?'currency_code':'id';
     for(const remote of tombstones){
      const link=await db.getFirstAsync<{local_id:string}>(
       'SELECT local_id FROM cloud_sync_links WHERE source_table=? AND origin_device_id=? AND remote_local_id=?',
       table,remote.origin_device_id,remote.local_id
      );
      if(!link)continue;
      // A server tombstone is authoritative for every device, including the
      // device that originally created the record. Clear stale queued uploads
      // first so the deleted record cannot be recreated by the outbox.
      await db.runAsync('DELETE FROM cloud_sync_outbox WHERE source_table=? AND local_id=?',table,link.local_id);
      let hasChildren=false;
      for(const [childTable,field] of childRefs[table]||[]){
       const child=await db.getFirstAsync<{n:number}>('SELECT COUNT(*) AS n FROM '+childTable+' WHERE '+field+'=?',Number(link.local_id));
       if(Number(child?.n||0)>0){hasChildren=true;break;}
      }
      if(hasChildren){skipped++;continue;}
      await db.runAsync('DELETE FROM '+table+' WHERE '+key+'=?',link.local_id);
      await db.runAsync(
       'UPDATE cloud_sync_links SET remote_updated_at=? WHERE source_table=? AND origin_device_id=? AND remote_local_id=?',
       remote.remote_updated_at,table,remote.origin_device_id,remote.local_id
      );
     }
    }
    setSyncMessage(activeLanguage==='en'?'Merge complete: '+merged+' new records, '+updated+' updates. '+skipped+' records remain in the inbox because of missing links, local changes, or active dependencies.':'ادغام انجام شد: '+merged+' رکورد جدید، '+updated+' ویرایش؛ '+skipped+' رکورد به‌دلیل ارتباط ناقص، تغییر محلی یا وابستگی فعال در صندوق باقی ماند.');
    return true;
   }catch(e:any){if(isNetworkUnavailable(e)){setOfflineMode(true);setSyncMessage('');}else setSyncMessage('ادغام ناموفق: '+(e?.message||'خطای نامشخص'));return false;}
   finally{setSyncBusy(false);}
  };
  const syncFromCloud=async()=>{
  if(!supabase||!session?.user?.id||!profile)return;
  const syncClient=supabase;
  setSyncBusy(true);setSyncMessage('');
  try{
   const pageSize=500;
   let offset=0;
   let received=0;
   let latestUpdatedAt:string|null=null;
   const stateKey='last_pull_'+session.user.id;
   const savedCursor=await db.getFirstAsync<{state_value:string}>('SELECT state_value FROM cloud_sync_state WHERE state_key=?',stateKey);
   const cursor=savedCursor?.state_value||null;
   // Re-read a rolling window so records uploaded late or missed by an older cursor are not lost forever.
   const pullFrom=cursor&&Number.isFinite(Date.parse(cursor))?new Date(Date.parse(cursor)-30*24*60*60*1000).toISOString():null;
   while(true){
    let request=supabase.from('financial_records')
     .select('id,source_table,local_id,origin_device_id,payload,broker_id,broker_uuid,updated_at,updated_by,deleted_at')
     .order('updated_at',{ascending:true})
     .order('id',{ascending:true})
     .range(offset,offset+pageSize-1);
    if(pullFrom)request=request.gte('updated_at',pullFrom);
    const {data,error}=await request;
    if(error)throw error;
    const rows=data||[];
    if(rows.length){
     await db.withTransactionAsync(async()=>{
      for(const row of rows){
       // Manager recovery: older broker records may have NULL broker_uuid even
       // though their stable identity is already registered in broker_account_sources.
       // Resolve it by the exact source device + source-local ID before inbox merge.
       if(profile.role==='admin'&&row.source_table==='brokers'&&!row.broker_uuid&&!row.deleted_at){
        const {data:sourceAlias,error:sourceAliasError}=await syncClient.from('broker_account_sources')
         .select('broker_uuid')
         .eq('source_device_id',row.origin_device_id)
         .eq('source_local_id',String(row.local_id))
         .maybeSingle();
        if(sourceAliasError)throw new Error('بازیابی شناسه مرکزی صراف ناموفق بود: '+sourceAliasError.message);
        if(sourceAlias?.broker_uuid)row.broker_uuid=String(sourceAlias.broker_uuid);
       }
       await db.runAsync(
        'INSERT OR REPLACE INTO cloud_sync_inbox (remote_id,source_table,local_id,origin_device_id,payload_json,broker_id,broker_uuid,remote_updated_at,received_at,deleted_at,updated_by) VALUES (?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP,?,?)',
        row.id,row.source_table,row.local_id,row.origin_device_id,JSON.stringify(row.payload),row.broker_id??null,row.broker_uuid??null,row.updated_at,row.deleted_at??null,row.updated_by??null
       );
      }
     });
     received+=rows.length;
     const pageLatest: string | null = rows.reduce<string | null>((latest,row)=>!latest||row.updated_at>latest?row.updated_at:latest,latestUpdatedAt);
     latestUpdatedAt=pageLatest;
    }
    if(rows.length<pageSize)break;
    offset+=pageSize;
   }
   if(profile.role==='employee'&&((profile.allowed_modules||[]).includes('brokers')||(profile.allowed_modules||[]).includes('remittances'))){
    const {data:directoryRows,error:directoryError}=await supabase.from('broker_accounts').select('id,name,source_device_id').eq('active',true).order('name');
    if(directoryError)throw new Error('دریافت فهرست صراف‌های مدیر ناموفق بود: '+directoryError.message);
    await db.runAsync('DELETE FROM broker_directory_cache');
    for(const item of directoryRows||[]){
     const mapped=await db.getFirstAsync<{local_broker_id:number}>('SELECT local_broker_id FROM canonical_broker_links WHERE broker_uuid=? ORDER BY updated_at DESC LIMIT 1',item.id);
     const assignedLocalId=profile.role==='employee'&&String(item.id)===String(profile.assigned_broker_uuid)&&Number(profile.broker_id)>0?Number(profile.broker_id):null;
     let localId:number;
     if(assignedLocalId!==null){
      localId=assignedLocalId;
      await db.runAsync('DELETE FROM canonical_broker_links WHERE broker_uuid=? AND local_broker_id<>?',item.id,localId);
      await db.runAsync('INSERT OR REPLACE INTO canonical_broker_links(local_broker_id,broker_uuid,source_device_id,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)',localId,item.id,'manager-directory');
     }else if(mapped)localId=Number(mapped.local_broker_id);
     else{let hash=0;for(let i=0;i<item.id.length;i++)hash=(Math.imul(hash,31)+item.id.charCodeAt(i))|0;localId=-(Math.abs(hash)%1000000000+1);await db.runAsync('INSERT OR REPLACE INTO canonical_broker_links(local_broker_id,broker_uuid,source_device_id,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)',localId,item.id,'manager-directory');}
     await db.runAsync('INSERT OR REPLACE INTO broker_directory_cache(broker_uuid,name,local_broker_id) VALUES(?,?,?)',item.id,item.name,localId);
    }
   }
   if(latestUpdatedAt)await db.runAsync('INSERT OR REPLACE INTO cloud_sync_state(state_key,state_value) VALUES(?,?)',stateKey,latestUpdatedAt);
    // Store successful pull time separately from the row cursor; even an empty pull is a successful sync.
    await db.runAsync('INSERT OR REPLACE INTO cloud_sync_state(state_key,state_value) VALUES(?,?)','last_sync_completed_at_'+session.user.id,new Date().toISOString());
    setSyncMessage('');
   return true;
  }catch(e:any){
   if(isNetworkUnavailable(e)){setOfflineMode(true);setSyncMessage('');}
   else setSyncMessage('دریافت از سرور ناموفق: '+(e?.message||'خطای نامشخص'));
   return false;
  }finally{setSyncBusy(false);}
 };

 useEffect(()=>{
  if(!supabase||!session?.user?.id||!profile)return;
  let active=true;
  let running=false;
  let rerunRequested=false;
  let lastLocalOutboxAttempt=0;
  const pullUpdates=async()=>{
   if(!active||AppState.currentState!=='active')return;
   if(running||syncPassLock.current){rerunRequested=true;return;}
   running=true;syncPassLock.current=true;setSyncBusy(true);setSyncMessage('');
   try{const result=await runBidirectionalSync(syncPendingToCloud,syncFromCloud,mergeCloudInbox);if(result.pullSucceeded&&result.mergeSucceeded){setOfflineMode(false);if(result.uploadError){const reason=result.uploadError instanceof Error?result.uploadError.message:String(result.uploadError);setSyncMessage('دریافت و به‌روزرسانی اطلاعات سرور موفق بود؛ اما ارسال بعضی تغییرات محلی هنوز کامل نشده است: '+reason);}else{setSyncMessage('');}}}catch(e:any){if(isNetworkUnavailable(e)){setOfflineMode(true);setSyncMessage('');}else setSyncMessage('همگام‌سازی دریافت از سرور ناموفق بود: '+(e?.message||'خطای نامشخص'));}finally{running=false;syncPassLock.current=false;setSyncBusy(false);if(rerunRequested&&active&&AppState.currentState==='active'){rerunRequested=false;void pullUpdates();}}
  };
  pullUpdates();
  // Upload local SQLite outbox changes promptly instead of waiting for the old 30s timer.
  const localOutboxTimer=setInterval(async()=>{
   if(!active||offlineModeRef.current||running||syncPassLock.current||AppState.currentState!=='active')return;
   try{
    const pending=await db.getFirstAsync<{n:number}>('SELECT COUNT(*) AS n FROM cloud_sync_outbox');
    if(Number(pending?.n||0)>0&&Date.now()-lastLocalOutboxAttempt>=2000){
     lastLocalOutboxAttempt=Date.now();
     void pullUpdates();
    }
   }catch{}
  },500);
  // Other phones' changes arrive through Supabase Realtime.
  const realtimeChannel=supabase!.channel('financial-records-sync-'+session.user.id)
   .on('postgres_changes',{event:'*',schema:'public',table:'financial_records'},()=>{void pullUpdates();})
   .subscribe();
  const fallbackTimer=setInterval(pullUpdates,30000);
  const appStateSub=AppState.addEventListener('change',state=>{
   if(state==='active')pullUpdates();
  });
  return()=>{
   active=false;
   clearInterval(localOutboxTimer);
   clearInterval(fallbackTimer);
   appStateSub.remove();
   void supabase!.removeChannel(realtimeChannel);
  };
 },[session?.user?.id,profile?.role,profile?.broker_id]);

 const syncNow=async():Promise<boolean>=>{
  if(!supabase||!session?.user?.id||!profile||syncPassLock.current){setSyncMessage('همگام‌سازی در دسترس نیست یا همگام‌سازی دیگری جریان دارد.');return false;}
  syncPassLock.current=true;setSyncBusy(true);setSyncMessage('');
  try{const result=await runBidirectionalSync(syncPendingToCloud,syncFromCloud,mergeCloudInbox);if(!result.pullSucceeded||!result.mergeSucceeded)return false;setOfflineMode(false);if(result.uploadError){const reason=result.uploadError instanceof Error?result.uploadError.message:String(result.uploadError);setSyncMessage('اطلاعات سرور دریافت و در گوشی به‌روزرسانی شد؛ اما ارسال بعضی تغییرات محلی هنوز کامل نشده است: '+reason);return true;}setSyncMessage('');return true;}
  catch(e:any){if(isNetworkUnavailable(e)){setOfflineMode(true);setSyncMessage('');}else setSyncMessage('همگام‌سازی با سرور ناموفق بود: '+(e?.message||'خطای نامشخص'));return false;}
  finally{syncPassLock.current=false;setSyncBusy(false);}
 };
 const syncNowRef=useRef(syncNow);
 syncNowRef.current=syncNow;
 const stableSyncNow=useCallback(()=>syncNowRef.current(),[]);
 useEffect(()=>{
  if(!profile)return;
  let active=true;
  const refreshPending=async()=>{try{const row=await db.getFirstAsync<{n:number}>('SELECT COUNT(*) AS n FROM cloud_sync_outbox');if(active)setPendingCount(Number(row?.n||0));}catch{}};
  void refreshPending();const timer=setInterval(refreshPending,5000);
  return()=>{active=false;clearInterval(timer);};
 },[db,profile?.role,profile?.broker_id]);
 const signOut=async()=>{try{if(supabase&&session?.user?.id)await supabase.from('push_devices').update({active:false,updated_at:new Date().toISOString()}).eq('user_id',session.user.id);if(supabase)await supabase.auth.signOut({scope:'local'});}catch{}await SecureStore.deleteItemAsync(CACHED_SESSION_KEY);await SecureStore.deleteItemAsync(CACHED_PROFILE_KEY);await SecureStore.deleteItemAsync(CACHED_DEVICE_APPROVAL_KEY);setPassword('');setProfile(null);setSession(null);setOfflineMode(false);};
 if(loading)return <View style={styles.loading}><Text style={{color:colors.text}}>در حال بررسی حساب کاربری…</Text></View>;
 if(!session){
  return <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1,backgroundColor:colors.background,justifyContent:'center',padding:22}}>
   <Surface style={{backgroundColor:colors.surface,borderRadius:22,padding:20,gap:12,borderWidth:1,borderColor:colors.outline}}>
    <Avatar.Icon size={64} icon="wallet-outline" style={{backgroundColor:colors.blue,alignSelf:'center'}} color="#FFFFFF"/>
    <Text variant="headlineSmall" style={{color:colors.text,textAlign:'center'}}>ورود به حساب کتاب</Text>
    <Text style={{color:colors.muted,textAlign:'center',lineHeight:24}}>برای ورود، ایمیل و رمز عبور حسابی را وارد کنید که مدیر در سرور ساخته است.</Text>
    <TextInput mode="outlined" label="ایمیل" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" textAlign="left"/>
    <TextInput mode="outlined" label="رمز عبور" value={password} onChangeText={setPassword} secureTextEntry textAlign="left"/>
    {!!error&&<Text style={{color:'#FF9B9B',textAlign:I18nManager.isRTL?'right':'left'}}>{error}</Text>}
    {!isSupabaseConfigured&&<Text style={{color:'#FFBE91',textAlign:'right'}}>کلید اتصال در فایل .env تنظیم نشده یا Expo هنوز دوباره راه‌اندازی نشده است.</Text>}
    <Button mode="contained" loading={busy} disabled={busy} onPress={signIn}>ورود</Button>
   </Surface>
  </KeyboardAvoidingView>;
 }
 if(!profile)return <View style={[styles.loading,{padding:24,gap:14}]}>
  <Text style={{color:colors.text,textAlign:'center'}}>حساب وارد شده، اما پروفایل قابل تأیید نیست.</Text>
  {!!error&&<Text style={{color:'#FF9B9B',textAlign:'center'}}>{error}</Text>}
  <Button mode="outlined" onPress={signOut}>خروج از حساب</Button>
 </View>;
 if(deviceState!=='approved')return <View style={[styles.loading,{padding:24,gap:14}]}>
  <Text style={{color:colors.text,textAlign:'center',fontSize:18}}>{deviceState==='checking'?'در حال بررسی مجوز این گوشی…':deviceState==='pending'?'درخواست تأیید گوشی ثبت شد':'تأیید گوشی انجام نشد'}</Text>
  {!!deviceMessage&&<Text style={{color:deviceState==='error'?'#FF9B9B':colors.muted,textAlign:'center',lineHeight:24}}>{deviceMessage}</Text>}
  <Button mode="outlined" onPress={signOut}>خروج از حساب</Button>
 </View>;
 return <CloudSyncContext.Provider value={stableSyncNow}><AuthActionsContext.Provider value={signOut}><View style={{flex:1,paddingTop:Platform.OS==='android'?(RNStatusBar.currentHeight??24):0}}>
  {offlineMode&&<View style={{backgroundColor:'#7A4B13',paddingHorizontal:14,paddingVertical:8,flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Text style={{color:'#FFFFFF',fontSize:12,flex:1}}>حالت آفلاین؛ اطلاعات محلی فعال است. {pendingCount>0?'تغییرات در صف ارسال: '+pendingCount:''}</Text><Button compact textColor="#FFFFFF" onPress={()=>{void syncNow();}}>تلاش برای اتصال</Button></View>}
  {!!syncMessage&&!syncBusy&&<View style={{backgroundColor:'#8B2525',paddingHorizontal:14,paddingVertical:8}}><Text style={{color:'#FFFFFF',fontSize:12,textAlign:'right',lineHeight:20}}>{syncMessage}</Text><Button compact textColor="#FFFFFF" onPress={()=>setSyncMessage('')}>بستن</Button></View>}
  <View style={{flex:1,minWidth:0}}>{children}</View>
 </View></AuthActionsContext.Provider></CloudSyncContext.Provider>;
}

const MemoAppShell=React.memo(AppShell);

function Root() {
  const [fontsLoaded] = useFonts({ Vazirmatn_400Regular, Vazirmatn_500Medium, Vazirmatn_600SemiBold, Vazirmatn_700Bold });
  const [mode,setModeState]=useState<'dark'|'light'>('dark');
  const [language,setLanguageState]=useState<'fa'|'en'>('fa');
  const [settingsReady,setSettingsReady]=useState(false);
  useEffect(()=>{let alive=true;(async()=>{try{const m=await SecureStore.getItemAsync('appearance_mode');const l=await SecureStore.getItemAsync('app_language');if(alive){const initialMode=m==='light'?'light':'dark';Object.assign(colors,initialMode==='light'?lightPalette:darkPalette);styles=StyleSheet.create(buildStyles() as any);setModeState(initialMode);setLanguageState(l==='en'?'en':'fa');activeLanguage=l==='en'?'en':'fa';I18nManager.allowRTL(true);I18nManager.forceRTL(l!=='en');}}catch{}finally{if(alive)setSettingsReady(true);}})();return()=>{alive=false;};},[]);
  const setMode=useCallback(async(v:'dark'|'light')=>{setModeState(v);Object.assign(colors,v==='light'?lightPalette:darkPalette);styles=StyleSheet.create(buildStyles() as any);await SecureStore.setItemAsync('appearance_mode',v);},[]);
  const setLanguage=useCallback(async(v:'fa'|'en')=>{setLanguageState(v);activeLanguage=v;await SecureStore.setItemAsync('app_language',v);},[]);
  useEffect(()=>{Object.assign(colors,mode==='light'?lightPalette:darkPalette);styles=StyleSheet.create(buildStyles() as any);},[mode]);
  const theme=useMemo(()=>makePaperTheme(mode),[mode]);
  if (!fontsLoaded||!settingsReady) return <View style={styles.loading}><Text>در حال آماده‌سازی حساب کتاب…</Text></View>;
  return (
    <AppearanceContext.Provider value={{mode,language,setMode,setLanguage}}>
     <PaperProvider theme={theme}>
      <SQLiteProvider databaseName="hesab-ketab-rn.db" onInit={initializeDatabase}>
       <StatusBar style={mode==='dark'?'light':'dark'} backgroundColor={colors.background} />
       <SecurityGate><AuthGate><MemoAppShell /></AuthGate></SecurityGate>
      </SQLiteProvider>
     </PaperProvider>
    </AppearanceContext.Provider>
  );
}

const PIN_STORAGE_KEY='hesab-ketab-security-pin-v1';
const PIN_ENABLED_KEY='hesab-ketab-security-enabled-v1';
const PIN_AUTO_LOCK_KEY='hesab-ketab-security-auto-lock-v1';
const PIN_ATTEMPTS_KEY='hesab-ketab-security-attempts-v1';
const PIN_LOCKOUT_KEY='hesab-ketab-security-lockout-v1';
const PIN_MAX_ATTEMPTS=5;
const PIN_LOCKOUT_MS=60_000;
type PinSettingsApi = { enabled:boolean; autoLock:boolean; changePin:(current:string,next:string,confirm:string)=>Promise<string>; disablePin:(current:string)=>Promise<string>; enablePin:(next:string,confirm:string)=>Promise<string>; setAutoLock:(value:boolean)=>Promise<void>; lockNow:()=>void };
const PinSettingsContext=createContext<PinSettingsApi|null>(null);
function usePinSettings(){const value=useContext(PinSettingsContext);if(!value)throw new Error('تنظیمات امنیتی در دسترس نیست');return value;}

function SecurityGate({children}:{children:React.ReactNode}) {
 const [storedPin,setStoredPin]=useState<string|null>(null);
 const [loading,setLoading]=useState(true);
 const [locked,setLocked]=useState(true);
 const [pinEnabled,setPinEnabled]=useState(true);
 const [autoLock,setAutoLockState]=useState(true);
 const [pin,setPin]=useState('');
 const [confirmPin,setConfirmPin]=useState('');
 const [error,setError]=useState('');
 const [biometric,setBiometric]=useState(false);
 const [failedAttempts,setFailedAttempts]=useState(0);
 const [lockedUntil,setLockedUntil]=useState(0);
 useEffect(()=>{
  let alive=true;
  Promise.all([SecureStore.getItemAsync(PIN_STORAGE_KEY),SecureStore.getItemAsync(PIN_ATTEMPTS_KEY),SecureStore.getItemAsync(PIN_LOCKOUT_KEY),SecureStore.getItemAsync(PIN_ENABLED_KEY),SecureStore.getItemAsync(PIN_AUTO_LOCK_KEY)]).then(([value,attempts,until,enabled,auto])=>{if(alive){const count=Math.max(0,Math.min(PIN_MAX_ATTEMPTS,Number(attempts)||0));const expiry=Math.max(0,Number(until)||0);setStoredPin(value);setPinEnabled(enabled!=='false');setAutoLockState(auto!=='false');setFailedAttempts(expiry>Date.now()?count:0);setLockedUntil(expiry>Date.now()?expiry:0);setLoading(false);}}).catch(()=>{if(alive){setError('خواندن تنظیمات قفل ممکن نشد.');setLoading(false);}});
  LocalAuthentication.hasHardwareAsync().then(async has=>{if(!has)return;const enrolled=await LocalAuthentication.isEnrolledAsync();if(alive)setBiometric(enrolled);}).catch(()=>{});
  const sub=AppState.addEventListener('change',state=>{if(state!=='active'&&autoLock&&pinEnabled)setLocked(true);});
  return()=>{alive=false;sub.remove();};
 },[autoLock,pinEnabled]);
 const unlockBiometric=async()=>{
  try{const result=await LocalAuthentication.authenticateAsync({promptMessage:'بازکردن قفل حساب کتاب',cancelLabel:'استفاده از رمز',disableDeviceFallback:true});if(result.success){setLocked(false);setPin('');setError('');}}
  catch{setError('اثر انگشت یا تشخیص چهره در دسترس نیست.');}
 };
 const validPin=(v:string)=>/^\d{4,8}$/.test(v);
 const changePin=async(current:string,next:string,confirm:string)=>{
  if(storedPin===null||current!==storedPin)return 'رمز فعلی درست نیست.';
  if(!validPin(next))return 'رمز جدید باید ۴ تا ۸ رقم باشد.';
  if(next!==confirm)return 'رمز جدید و تکرار آن یکسان نیست.';
  try{await SecureStore.setItemAsync(PIN_STORAGE_KEY,next,{keychainAccessible:SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY});setStoredPin(next);return 'رمز امنیتی تغییر کرد.';}catch{return 'ذخیره رمز جدید انجام نشد.';}
 };
 const disablePin=async(current:string)=>{
  if(storedPin===null||current!==storedPin)return 'رمز فعلی درست نیست.';
  try{await SecureStore.deleteItemAsync(PIN_STORAGE_KEY);await SecureStore.setItemAsync(PIN_ENABLED_KEY,'false');setStoredPin(null);setPinEnabled(false);setLocked(false);return 'قفل PIN خاموش شد.';}catch{return 'خاموش‌کردن قفل انجام نشد.';}
 };
 const enablePin=async(next:string,confirm:string)=>{
  if(!validPin(next))return 'رمز باید ۴ تا ۸ رقم باشد.';
  if(next!==confirm)return 'رمز و تکرار آن یکسان نیست.';
  try{await SecureStore.setItemAsync(PIN_STORAGE_KEY,next,{keychainAccessible:SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY});await SecureStore.setItemAsync(PIN_ENABLED_KEY,'true');setStoredPin(next);setPinEnabled(true);setLocked(false);return 'قفل PIN فعال شد.';}catch{return 'فعال‌سازی قفل انجام نشد.';}
 };
 const setAutoLock=async(value:boolean)=>{await SecureStore.setItemAsync(PIN_AUTO_LOCK_KEY,value?'true':'false');setAutoLockState(value);};
 const submit=async()=>{
  setError('');  if(lockedUntil>Date.now()){setError('به دلیل تلاش‌های ناموفق، قفل موقت فعال است. یک دقیقه بعد دوباره تلاش کن.');return;}
  if(!validPin(pin)){setError('رمز باید ۴ تا ۸ رقم باشد.');return;}
  try{
   if(storedPin===null){    if(pin!==confirmPin){setError('دو رمز یکسان نیستند.');return;}
    await SecureStore.setItemAsync(PIN_STORAGE_KEY,pin,{keychainAccessible:SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY});
    await SecureStore.setItemAsync(PIN_ENABLED_KEY,'true');
    await SecureStore.deleteItemAsync(PIN_ATTEMPTS_KEY);await SecureStore.deleteItemAsync(PIN_LOCKOUT_KEY);
    setStoredPin(pin);setPinEnabled(true);setFailedAttempts(0);setLockedUntil(0);setLocked(false);setPin('');setConfirmPin('');
   }else if(pin===storedPin){
    await SecureStore.deleteItemAsync(PIN_ATTEMPTS_KEY);await SecureStore.deleteItemAsync(PIN_LOCKOUT_KEY);
    setFailedAttempts(0);setLockedUntil(0);setLocked(false);setPin('');
   }else{
    const next=failedAttempts+1;
    if(next>=PIN_MAX_ATTEMPTS){
     const expiry=Date.now()+PIN_LOCKOUT_MS;
     await SecureStore.setItemAsync(PIN_ATTEMPTS_KEY,String(PIN_MAX_ATTEMPTS));
     await SecureStore.setItemAsync(PIN_LOCKOUT_KEY,String(expiry));
     setFailedAttempts(PIN_MAX_ATTEMPTS);setLockedUntil(expiry);setError('۵ بار رمز اشتباه وارد شد؛ قفل برای یک دقیقه فعال گردید.');
    }else{
     await SecureStore.setItemAsync(PIN_ATTEMPTS_KEY,String(next));
     setFailedAttempts(next);setError('رمز نادرست است. '+(PIN_MAX_ATTEMPTS-next)+' فرصت باقی مانده.');
    }
   }
  }catch{setError('ذخیره یا بررسی تنظیمات امنیتی انجام نشد. دوباره تلاش کن.');}
 };
 const api:PinSettingsApi={enabled:pinEnabled,autoLock,changePin,disablePin,enablePin,setAutoLock,lockNow:()=>setLocked(true)};
 if(loading)return <View style={[styles.root,{alignItems:'center',justifyContent:'center'}]}><Text style={{color:colors.text}}>در حال بررسی قفل امنیتی…</Text></View>;
 if(pinEnabled&&(storedPin===null||locked))return <View style={[styles.root,{justifyContent:'center',padding:24}]}>
  <Surface style={{backgroundColor:colors.surface,borderRadius:22,padding:22,borderWidth:1,borderColor:colors.outline,gap:14}}>
   <Avatar.Icon size={68} icon="shield-lock" style={{backgroundColor:colors.blue,alignSelf:'center'}} color="#FFFFFF"/>
   <Text variant="headlineSmall" style={{color:colors.text,textAlign:'center'}}>قفل امنیتی حساب کتاب</Text>
   <Text style={{color:colors.muted,textAlign:'center',lineHeight:24}}>{storedPin===null?'برای محافظت از اطلاعات مالی، یک رمز ۴ تا ۸ رقمی تعیین کن.':'برای ورود رمز امنیتی را وارد کن.'}</Text>
   <TextInput mode="outlined" label="رمز عددی" value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={8} textAlign="center"/>
   {storedPin===null&&<TextInput mode="outlined" label="تکرار رمز" value={confirmPin} onChangeText={setConfirmPin} keyboardType="number-pad" secureTextEntry maxLength={8} textAlign="center"/>}
   {!!error&&<Text style={{color:'#FF9B9B',textAlign:'center'}}>{error}</Text>}
   <Button mode="contained" onPress={submit}>{storedPin===null?'ثبت رمز و ورود':'بازکردن قفل'}</Button>
   {storedPin!==null&&biometric&&<Button mode="outlined" icon="fingerprint" onPress={unlockBiometric}>ورود با اثر انگشت</Button>}
  </Surface>
 </View>;
 return <PinSettingsContext.Provider value={api}>{children}</PinSettingsContext.Provider>;
}

function GroupScreen({title,items,onBack,onOpen}:{title:string;items:{key:ModuleKey;title:string;icon:string;description:string}[];onBack:()=>void;onOpen:(key:ModuleKey)=>void}) {
 return <View style={styles.screen}>
  <Appbar.Header style={[styles.appbar,{height:50}]}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title={title} titleStyle={styles.appbarTitle}/></Appbar.Header>
  <ScrollView contentContainerStyle={{paddingHorizontal:14,paddingTop:6,paddingBottom:14,gap:9}}>
   {items.map(item=><Card key={item.key} style={[styles.entryCard,{borderWidth:1,borderColor:colors.outline,marginBottom:0}]} onPress={()=>onOpen(item.key)}><Card.Content style={{flexDirection:I18nManager.isRTL?'row-reverse':'row',alignItems:'center',gap:12,paddingVertical:8}}>
    <Avatar.Icon size={44} icon={item.icon} style={{backgroundColor:colors.blue}} color="#FFFFFF"/>
    <View style={{flex:1,alignItems:'flex-end',gap:3}}><Text style={styles.customerName}>{item.title}</Text></View>
    <DescriptionInfoButton title={item.title} description={item.description}/>
    <Icon source="chevron-left" size={22} color={colors.muted}/>
   </Card.Content></Card>)}
  </ScrollView>
 </View>;
}
type ManagedProfile = {user_id:string;display_name:string;role:'admin'|'employee';active:boolean;broker_id:number|null;assigned_broker_uuid:string|null;allowed_modules:ModuleKey[]};
function EmployeeManagementScreen({onBack}:{onBack:()=>void}) {
 const syncNow=useContext(CloudSyncContext);
 const db=useSQLiteContext();
 const [profiles,setProfiles]=useState<ManagedProfile[]>([]);
 const [brokers,setBrokers]=useState<{id:number;name:string;broker_uuid:string|null}[]>([]);
 const [canonicalBrokers,setCanonicalBrokers]=useState<{id:string;name:string}[]>([]);
 const [sourceDeviceId,setSourceDeviceId]=useState('');
 const [linkingBrokerId,setLinkingBrokerId]=useState<number|null>(null);
 const [selectedBrokerId,setSelectedBrokerId]=useState<number|null>(null);
 const [drafts,setDrafts]=useState<Record<string,{display_name:string;broker_id:string;active:boolean;allowed_modules:ModuleKey[]}>>({});
 const profilesRef=useRef(profiles);profilesRef.current=profiles;
 const draftsRef=useRef(drafts);draftsRef.current=drafts;
 const [accountDrafts,setAccountDrafts]=useState<Record<string,{email:string;password:string}>>({});
 const [newAllowedModules,setNewAllowedModules]=useState<ModuleKey[]>(defaultEmployeeModules);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState<string|null>(null);
 const [message,setMessage]=useState('');
 const [newName,setNewName]=useState('');
 const [newEmail,setNewEmail]=useState('');
 const [newPassword,setNewPassword]=useState('');
 const [newBrokerId,setNewBrokerId]=useState('');
 const [creating,setCreating]=useState(false);
 const createEmployee=async()=>{
  const name=newName.trim(),email=newEmail.trim().toLowerCase(),password=newPassword;
  const selectedModules=normalizeEmployeeModules(newAllowedModules);
  if(!name||!email||password.length<8||!newBrokerId){setMessage('نام، ایمیل، رمز حداقل ۸ حرفی و صراف را کامل وارد کن.');return;}
  const brokerId=Number(newBrokerId);
  if(!Number.isInteger(brokerId)||!brokers.some(b=>b.id===brokerId)){setMessage('صراف انتخاب‌شده معتبر نیست.');return;}
  if(!supabase)return;
  setCreating(true);setMessage('');
  try{
   const selectedBroker=brokers.find(b=>b.id===brokerId);
   if(!selectedBroker?.broker_uuid)throw new Error('شناسه مرکزی صراف آماده نیست؛ فهرست را تازه‌سازی کن.');
   const {data,error}=await supabase.functions.invoke('create-employee',{body:{display_name:name,email,password,broker_id:brokerId,allowed_modules:selectedModules}});
   if(error)throw error;
   if(data?.error)throw new Error(data.error);
   const {error:assignError}=await supabase.rpc('admin_assign_employee_broker',{p_employee_user_id:data.user_id,p_broker_uuid:selectedBroker.broker_uuid});
   if(assignError)throw new Error('حساب ساخته شد، اما اختصاص شناسه مرکزی صراف انجام نشد: '+assignError.message);
   const {error:activateError}=await supabase.from('user_profiles').update({allowed_modules:selectedModules,active:true}).eq('user_id',data.user_id);
   if(activateError)throw new Error('حساب ساخته شد، اما فعال‌سازی پس از تعیین مجوزها انجام نشد: '+activateError.message);
   setMessage('حساب کارمند ساخته و به صراف مرکزی وصل شد: '+email+' — رمز را امن به کارمند بده.');
   setNewName('');setNewEmail('');setNewPassword('');setNewBrokerId('');setNewAllowedModules(defaultEmployeeModules);
   await load();
  }catch(e:any){
   let detail=e?.message||'خطای نامشخص';
   try{const response=e?.context;if(response&&typeof response.clone==='function'){const payload=await response.clone().json();detail=payload?.error||payload?.message||detail;}}catch{}
   setMessage('ساخت حساب ناموفق بود: '+detail);
  }
  finally{setCreating(false);}
 };
 const load=async()=>{
  if(!supabase){setMessage('اتصال سرور تنظیم نشده است.');setLoading(false);return;}
  setLoading(true);setMessage('');
  try{
   const [{data,error},localBrokers]=await Promise.all([
    supabase.from('user_profiles').select('user_id,display_name,email,role,active,broker_id,assigned_broker_uuid,allowed_modules').order('created_at',{ascending:true}),
    db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM brokers ORDER BY name COLLATE NOCASE')
   ]);
   if(error)throw error;
   const deviceKey='hesab-ketab-sync-device-v1';
   let sourceDeviceId=await SecureStore.getItemAsync(deviceKey);
   if(!sourceDeviceId){
    sourceDeviceId='xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&0x3|0x8)).toString(16);});
    await SecureStore.setItemAsync(deviceKey,sourceDeviceId,{keychainAccessible:SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY});
   }
   setSourceDeviceId(sourceDeviceId);
   const {data:canonicalRows,error:canonicalError}=await supabase.from('broker_accounts').select('id,name,source_device_id,source_local_id').eq('active',true).order('name');
   if(canonicalError)throw new Error('خواندن فهرست صراف‌های مرکزی ناموفق بود: '+canonicalError.message);
   const centralBrokers=[...(canonicalRows||[])];
   const mappedBrokers:{id:number;name:string;broker_uuid:string|null}[]=[];
   for(const broker of localBrokers){
    const normalizedName=broker.name.trim().replace(/\s+/g,' ').toLocaleLowerCase();
    const sameName=centralBrokers.filter((row:any)=>row.name.trim().replace(/\s+/g,' ').toLocaleLowerCase()===normalizedName);
    const exactSource=sameName.filter((row:any)=>row.source_device_id===sourceDeviceId&&String(row.source_local_id)===String(broker.id));
    const selectedCanonical=exactSource.length===1?exactSource[0]:(sameName.length===1?sameName[0]:null);
    let brokerUuid:string|null=null;
    if(selectedCanonical){
     const {error:linkError}=await supabase.rpc('admin_link_broker_source',{
      p_broker_uuid:selectedCanonical.id,p_source_device_id:sourceDeviceId,p_source_local_id:String(broker.id)
     });
     if(linkError)throw new Error('اتصال صراف «'+broker.name+'» به شناسه مرکزی موجود ناموفق بود: '+linkError.message);
     brokerUuid=String(selectedCanonical.id);
    }else if(sameName.length===0){
     const {data:registered,error:registerError}=await supabase.rpc('admin_register_broker_identity',{
      p_source_device_id:sourceDeviceId,p_source_local_id:String(broker.id),p_name:broker.name
     });
     if(registerError)throw new Error('ثبت شناسه مرکزی صراف «'+broker.name+'» ناموفق بود: '+registerError.message);
     if(!registered)throw new Error('سرور برای صراف «'+broker.name+'» شناسه مرکزی برنگرداند.');
     brokerUuid=String(registered);
     centralBrokers.push({id:brokerUuid,name:broker.name,source_device_id:sourceDeviceId,source_local_id:String(broker.id)});
    }
    // If several central accounts share this name, do not guess or create another duplicate.
    if(brokerUuid){
     await db.runAsync('INSERT OR REPLACE INTO canonical_broker_links(local_broker_id,broker_uuid,source_device_id,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)',broker.id,brokerUuid,sourceDeviceId);
    }
    mappedBrokers.push({...broker,broker_uuid:brokerUuid});
   }
   const rows=(data||[]) as ManagedProfile[];
   setProfiles(rows.filter(p=>p.role==='admin'||p.role==='employee'));setBrokers(mappedBrokers);setCanonicalBrokers(centralBrokers as {id:string;name:string}[]);
   const next:Record<string,{display_name:string;broker_id:string;active:boolean;allowed_modules:ModuleKey[]}>={};
   rows.forEach(p=>{next[p.user_id]={display_name:p.display_name||'',broker_id:p.broker_id==null?'':String(p.broker_id),active:!!p.active,allowed_modules:normalizeEmployeeModules((Array.isArray(p.allowed_modules)?p.allowed_modules:defaultEmployeeModules) as ModuleKey[])};});
   setDrafts(next);
   setAccountDrafts(Object.fromEntries(rows.filter(p=>p.role==='employee').map(p=>[p.user_id,{email:(p as any).email||'',password:''}])));
  }catch(e:any){setMessage('خواندن حساب‌ها ناموفق بود: '+(e?.message||'خطای نامشخص'));}
  finally{setLoading(false);}
 };
 useEffect(()=>{load();const refresh=setInterval(()=>{if(AppState.currentState!=='active')return;const hasUnsaved=profilesRef.current.some(p=>{const base={display_name:p.display_name||'',broker_id:p.broker_id==null?'':String(p.broker_id),active:!!p.active,allowed_modules:normalizeEmployeeModules(Array.isArray(p.allowed_modules)?p.allowed_modules:defaultEmployeeModules)};const draft=draftsRef.current[p.user_id];return !!draft&&(draft.display_name!==base.display_name||draft.broker_id!==base.broker_id||draft.active!==base.active||JSON.stringify(normalizeEmployeeModules(draft.allowed_modules))!==JSON.stringify(base.allowed_modules));});if(!hasUnsaved)void load();},60000);return()=>clearInterval(refresh);},[]);
 useEffect(()=>{const sub=BackHandler.addEventListener('hardwareBackPress',()=>{if(selectedBrokerId!==null){setSelectedBrokerId(null);setNewBrokerId('');return true;}return false;});return()=>sub.remove();},[selectedBrokerId]);
 const patch=(id:string,part:Partial<{display_name:string;broker_id:string;active:boolean;allowed_modules:ModuleKey[]}>)=>setDrafts(old=>({...old,[id]:{...old[id],...part}}));
 const toggleModule=(values:ModuleKey[],key:ModuleKey)=>{
  if(key==='balance')return normalizeEmployeeModules(values);
  const current=normalizeEmployeeModules(values);
  const group=employeeModuleGroups[key];
  if(group){
   const allSelected=group.every(child=>current.includes(child));
   return allSelected?current.filter(x=>x!==key&&!group.includes(x)):normalizeEmployeeModules([...current,key,...group]);
  }
  const next=current.includes(key)?current.filter(x=>x!==key):[...current,key];
  const parent=(Object.entries(employeeModuleGroups).find(([,children])=>children.includes(key))?.[0] as ModuleKey|undefined);
  if(parent){
   const siblings=employeeModuleGroups[parent]||[];
   if(!next.includes(key))return next.filter(x=>x!==parent);
   if(siblings.every(child=>next.includes(child)))return [...next,parent];
  }
  return next;
 };
 const linkLocalBroker=async(localBrokerId:number,canonicalId:string)=>{
  if(!supabase||!sourceDeviceId)return;
  setLinkingBrokerId(localBrokerId);setMessage('');
  try{
   const {error}=await supabase.rpc('admin_link_broker_source',{
    p_broker_uuid:canonicalId,p_source_device_id:sourceDeviceId,p_source_local_id:String(localBrokerId)
   });
   if(error)throw error;
   await db.runAsync('INSERT OR REPLACE INTO canonical_broker_links(local_broker_id,broker_uuid,source_device_id,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)',localBrokerId,canonicalId,sourceDeviceId);
   setBrokers(old=>old.map(b=>b.id===localBrokerId?{...b,broker_uuid:canonicalId}:b));
   setMessage('اتصال صراف این گوشی به شناسه مرکزی انتخاب‌شده ذخیره شد.');
  }catch(e:any){setMessage('اتصال صراف ناموفق بود: '+(e?.message||'خطای نامشخص'));}
  finally{setLinkingBrokerId(null);}
 };
 const deleteEmployee=(p:ManagedProfile)=>{
  if(p.role!=='employee'||busy||!supabase)return;
  Alert.alert('غیرفعال‌سازی کارمند', 'ورود این کارمند مسدود و دسترسی تمام گوشی‌هایش لغو می‌شود. سوابق مالی و نام ثبت‌کننده برای حفظ تاریخچه باقی می‌ماند.', [
   {text:'انصراف',style:'cancel'},
   {text:'غیرفعال‌سازی',style:'destructive',onPress:async()=>{
    setBusy(p.user_id);setMessage('');
    try{
     const {data,error}=await supabase!.functions.invoke('delete-employee',{body:{user_id:p.user_id}});
     if(error)throw error;
     if(data?.error)throw new Error(data.error);
     setProfiles(old=>old.filter(x=>x.user_id!==p.user_id));
     setDrafts(old=>{const next={...old};delete next[p.user_id];return next;});
     setMessage('دسترسی کارمند غیرفعال و حساب او بایگانی شد؛ سوابق مالی باقی ماند.');
     await load();
    }catch(e:any){
     let detail=e?.message||'خطای نامشخص';
     try{
      const response=e?.context;
      if(response&&typeof response.clone==='function'){
       const payload=await response.clone().json();
       if(payload?.error)detail=String(payload.error);
       else if(payload?.message)detail=String(payload.message);
       else detail=JSON.stringify(payload);
      }
     }catch{}
     setMessage('غیرفعال‌سازی کارمند کامل نشد: '+detail);
    }
    finally{setBusy(null);}
   }}
  ]);
 };
 const save=async(p:ManagedProfile)=>{
  if(p.role==='admin'){setMessage('تغییر حساب مدیر از این صفحه مجاز نیست.');return;}
  const d=drafts[p.user_id];if(!d)return;
  const raw=d.broker_id.trim();const brokerId=raw===''?null:Number(raw);
  if(brokerId!==null&&(!Number.isInteger(brokerId)||!brokers.some(b=>b.id===brokerId))){setMessage('شماره صراف معتبر نیست؛ یکی از صراف‌های همین گوشی را انتخاب کن.');return;}
  if(d.active&&brokerId===null){setMessage('برای فعال‌کردن کارمند، ابتدا یک صراف تعیین کن.');return;}
  const selectedBroker=brokerId===null?null:brokers.find(b=>b.id===brokerId);
  if(d.active&&(!selectedBroker?.broker_uuid)){setMessage('صراف انتخاب‌شده شناسه مرکزی ندارد؛ فهرست را تازه‌سازی کن.');return;}
  setBusy(p.user_id);setMessage('');
  try{
   const metadata={display_name:d.display_name.trim(),allowed_modules:normalizeEmployeeModules(d.allowed_modules),updated_at:new Date().toISOString()};
   if(p.active&&!d.active){
    const {error:metaError}=await supabase!.from('user_profiles').update(metadata).eq('user_id',p.user_id);
    if(metaError)throw metaError;
    const {data,error}=await supabase!.functions.invoke('delete-employee',{body:{user_id:p.user_id}});
    if(error)throw error;if(data?.error)throw new Error(data.error);
    setMessage('کارمند بایگانی شد؛ ورود و گوشی‌های قبلی مسدود شدند و سوابق مالی باقی ماند.');
   }else if(!p.active&&d.active){
    const {error:metaError}=await supabase!.from('user_profiles').update({...metadata,broker_id:brokerId}).eq('user_id',p.user_id);
    if(metaError)throw metaError;
    const {error:assignError}=await supabase!.rpc('admin_assign_employee_broker',{p_employee_user_id:p.user_id,p_broker_uuid:selectedBroker!.broker_uuid});
    if(assignError)throw assignError;
    const {data,error}=await supabase!.functions.invoke('update-employee-account',{body:{user_id:p.user_id,email:accountDrafts[p.user_id]?.email||'',display_name:d.display_name.trim(),active:true}});
    if(error)throw error;if(data?.error)throw new Error(data.error);
    setMessage('حساب کارمند دوباره فعال شد. گوشی قبلی همچنان لغوشده است؛ گوشی جدید باید درخواست بدهد و مدیر آن را تأیید کند.');
   }else{
    const {error}=await supabase!.from('user_profiles').update({...metadata,broker_id:p.active?brokerId:null,assigned_broker_uuid:p.active?undefined:null,active:!!p.active}).eq('user_id',p.user_id);
    if(error)throw error;
    if(p.active&&selectedBroker){
     const {error:assignError}=await supabase!.rpc('admin_assign_employee_broker',{p_employee_user_id:p.user_id,p_broker_uuid:selectedBroker.broker_uuid});
     if(assignError)throw assignError;
    }
    setMessage('تنظیمات کارمند ذخیره شد.');
   }
   await load();
  }catch(e:any){let detail=e?.message||'خطای نامشخص';try{const response=e?.context;if(response&&typeof response.clone==='function'){const payload=await response.clone().json();detail=payload?.error||payload?.message||detail;}}catch{}setMessage('ذخیره تغییرات ناموفق بود: '+detail);}
  finally{setBusy(null);}
 };
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={()=>selectedBrokerId!==null?(setSelectedBrokerId(null),setNewBrokerId('')):onBack()} iconColor={colors.text}/><Appbar.Content title={selectedBrokerId!==null?(brokers.find(b=>b.id===selectedBrokerId)?.name||'تنظیمات صراف'):'مدیریت کارمندان'} titleStyle={styles.appbarTitle}/><Appbar.Action icon="refresh" onPress={()=>refreshWithCloud(load,syncNow)} disabled={loading||!!busy}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:16,gap:12}}>
   {selectedBrokerId===null?<>
    <Text style={{color:colors.muted,textAlign:'right',lineHeight:23}}>برای مدیریت کارمندان هر صراف، نام صراف را انتخاب کنید.</Text>
    {loading?<Text style={{color:colors.muted,textAlign:'center'}}>در حال دریافت فهرست صراف‌ها…</Text>:brokers.length===0?<Text style={{color:colors.muted,textAlign:'center'}}>صرافی ثبت نشده است.</Text>:brokers.map(b=>{
     const count=profiles.filter(p=>p.role==='employee'&&(p.assigned_broker_uuid===b.broker_uuid||Number(p.broker_id)===b.id)).length;
     return <Surface key={b.id} style={{backgroundColor:colors.surface,borderRadius:14,borderWidth:1,borderColor:colors.outline}}>
      <Button mode="text" contentStyle={{height:64,flexDirection:'row-reverse',justifyContent:'space-between'}} icon="chevron-left" onPress={()=>{setSelectedBrokerId(b.id);setNewBrokerId(String(b.id));setMessage('');}}>
       <Text style={{color:colors.text,fontSize:16,fontWeight:'700'}}>{b.name}</Text>
       <Text style={{color:colors.muted,fontSize:12}}>{count} کارمند</Text>
      </Button>
     </Surface>;
    })}
   </>:<>
    <Button compact mode="text" icon="arrow-right" onPress={()=>{setSelectedBrokerId(null);setNewBrokerId('');}}>بازگشت به فهرست صراف‌ها</Button>
    <Surface style={{backgroundColor:colors.surface,borderRadius:16,padding:14,borderWidth:1,borderColor:colors.outline,gap:8}}>
     <Text style={{color:colors.text,textAlign:'right',fontSize:17,fontWeight:'700'}}>کارمندان صراف {brokers.find(b=>b.id===selectedBrokerId)?.name||''}</Text>
     <Text style={{color:colors.muted,textAlign:'right',fontSize:12}}>نام، ایمیل، رمز ورود، وضعیت حساب و بخش‌های قابل نمایش را از اینجا تنظیم کنید.</Text>
     {profiles.filter(p=>p.role==='employee'&&(p.assigned_broker_uuid===brokers.find(b=>b.id===selectedBrokerId)?.broker_uuid||Number(p.broker_id)===selectedBrokerId)).length===0?<Text style={{color:colors.muted,textAlign:'center'}}>برای این صراف هنوز کارمندی ثبت نشده است.</Text>:profiles.filter(p=>p.role==='employee'&&(p.assigned_broker_uuid===brokers.find(b=>b.id===selectedBrokerId)?.broker_uuid||Number(p.broker_id)===selectedBrokerId)).map(p=>{
      const d=drafts[p.user_id]||{display_name:p.display_name||'',broker_id:p.broker_id==null?'':String(p.broker_id),active:!!p.active,allowed_modules:defaultEmployeeModules};
      return <View key={p.user_id} style={{gap:9,borderTopWidth:1,borderTopColor:colors.outline,paddingTop:12}}>
       <Text style={{color:colors.text,textAlign:'right',fontSize:15,fontWeight:'700'}}>{p.display_name||'کارمند بدون نام'}</Text>
       <Text style={{color:p.active?colors.secondary:colors.orange,textAlign:'right',fontSize:12}}>{p.active?'حساب فعال':'حساب غیرفعال / بایگانی‌شده'}</Text>
       <TextInput mode="outlined" label="نام کارمند" value={d.display_name} onChangeText={v=>patch(p.user_id,{display_name:v})}/>
       <Text style={{color:colors.secondary,textAlign:'right',fontSize:14}}>تنظیمات حساب کاربر</Text>
       <TextInput mode="outlined" label="ایمیل ورود" value={accountDrafts[p.user_id]?.email||''} onChangeText={v=>setAccountDrafts(old=>({...old,[p.user_id]:{email:v,password:old[p.user_id]?.password||''}}))} autoCapitalize="none" keyboardType="email-address"/>
       <TextInput mode="outlined" label="رمز جدید (اختیاری؛ حداقل ۸ حرف)" value={accountDrafts[p.user_id]?.password||''} onChangeText={v=>setAccountDrafts(old=>({...old,[p.user_id]:{email:old[p.user_id]?.email||'',password:v}}))} secureTextEntry/>
       <Button compact mode="outlined" disabled={!!busy} onPress={async()=>{const a=accountDrafts[p.user_id]||{email:'',password:''};if(!a.email.trim()){setMessage('ایمیل کارمند را وارد کن.');return;}if(a.password&&a.password.length<8){setMessage('رمز جدید باید حداقل ۸ حرف باشد.');return;}setBusy(p.user_id);setMessage('');try{const {data,error}=await supabase!.functions.invoke('update-employee-account',{body:{user_id:p.user_id,email:a.email.trim().toLowerCase(),password:a.password||undefined,display_name:d.display_name.trim()}});if(error)throw error;if(data?.error)throw new Error(data.error);setAccountDrafts(old=>({...old,[p.user_id]:{email:a.email.trim().toLowerCase(),password:''}}));setMessage('تنظیمات حساب کارمند ذخیره شد.');await load();}catch(e:any){setMessage('تغییر ایمیل یا رمز ناموفق بود: '+(e?.message||'خطای نامشخص'));}finally{setBusy(null);}}}>ذخیره ایمیل و رمز حساب</Button>
       <Text style={{color:colors.text,textAlign:'right'}}>صراف تعیین‌شده: {brokers.find(b=>b.id===selectedBrokerId)?.name||''}</Text>
       <Button compact mode="outlined" onPress={()=>patch(p.user_id,{active:!d.active})} textColor={d.active?'#FF9B9B':colors.secondary}>{d.active?'غیرفعال‌کردن حساب':'فعال‌کردن حساب'}</Button>
       <Text style={{color:colors.text,textAlign:'right',fontSize:15}}>بخش‌های قابل نمایش برای کارمند:</Text>
       <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:7}}>
        {employeePermissionOptions.filter(item=>!['customers','brokers','parties','balance'].includes(item.key)).map(item=><Button key={item.key} compact mode={(d.allowed_modules||defaultEmployeeModules).includes(item.key)?'contained':'outlined'} disabled={!!busy} onPress={()=>patch(p.user_id,{allowed_modules:toggleModule(d.allowed_modules||defaultEmployeeModules,item.key)})}>{item.title}</Button>)}
       </View>
       <Text style={{color:colors.muted,textAlign:'right',fontSize:12,lineHeight:21}}>با خاموش‌کردن هر گزینه، آن بخش برای کارمند پنهان می‌شود؛ دسترسی داده‌ها و سوابق مالی سرور همچنان رعایت می‌شود.</Text>
       <Button mode="contained" loading={busy===p.user_id} disabled={!!busy} onPress={()=>save(p)}>ذخیره تغییرات</Button>
       <Button compact mode="outlined" icon="delete-outline" textColor="#FF9B9B" loading={busy===p.user_id} disabled={!!busy} onPress={()=>deleteEmployee(p)}>غیرفعال‌سازی کارمند</Button>
      </View>;
     })}
    </Surface>
    <Surface style={{backgroundColor:colors.surface,borderRadius:16,padding:14,borderWidth:1,borderColor:colors.outline,gap:8}}>
     <Text style={{color:colors.text,textAlign:'right',fontSize:17,fontWeight:'700'}}>ایجاد حساب کارمند برای این صراف</Text>
     <TextInput mode="outlined" label="نام کارمند" value={newName} onChangeText={setNewName}/>
     <TextInput mode="outlined" label="ایمیل ورود" value={newEmail} onChangeText={setNewEmail} autoCapitalize="none" keyboardType="email-address"/>
     <TextInput mode="outlined" label="رمز عبور (حداقل ۸ حرف یا عدد)" value={newPassword} onChangeText={setNewPassword} secureTextEntry/>
     <Text style={{color:colors.muted,textAlign:'right',fontSize:12}}>صراف انتخاب‌شده: {brokers.find(b=>b.id===selectedBrokerId)?.name||''}</Text>
     <Text style={{color:colors.text,textAlign:'right'}}>بخش‌هایی که معاملات مدیر در آن‌ها نمایش داده شود:</Text>
     <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:7}}>
      {employeePermissionOptions.filter(item=>!['customers','brokers','parties','balance'].includes(item.key)).map(item=><Button key={item.key} compact mode={newAllowedModules.includes(item.key)?'contained':'outlined'} disabled={creating} onPress={()=>setNewAllowedModules(old=>toggleModule(old,item.key))}>{item.title}</Button>)}
     </View>
     <Button mode="contained" loading={creating} disabled={creating||loading||!brokers.some(b=>b.id===selectedBrokerId)} onPress={createEmployee}>ایجاد حساب کارمند</Button>
    </Surface>
   </>}
   {!!message&&<Text style={{color:colors.secondary,textAlign:'right',lineHeight:24}}>{message}</Text>}
   <Text style={{color:colors.muted,textAlign:'right',lineHeight:23,fontSize:12}}>توجه: شماره صراف‌ها از بانک اطلاعاتی همین گوشی خوانده می‌شود. پیش از فعال‌کردن کارمند روی چند گوشی، باید شناسه ثابت صراف‌ها در همگام‌سازی مرکزی یکسان‌سازی شود.</Text>
  </ScrollView> </View>;
}

function DeviceManagementScreen({onBack}:{onBack:()=>void}) {
 const syncNow=useContext(CloudSyncContext);
 const [devices,setDevices]=useState<any[]>([]); const [limit,setLimit]=useState('5');
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const load=async()=>{
  if(!supabase){setMessage('اتصال سرور تنظیم نشده است.');setLoading(false);return;}
  setLoading(true);setMessage('');
  try{
   const [{data:settings,error:settingsError},{data:rows,error:rowsError}]=await Promise.all([
    supabase.from('device_access_settings').select('max_devices').eq('singleton',true).maybeSingle(),
    supabase.from('user_devices').select('id,user_id,device_fingerprint,device_label,status,requested_at,approved_at,last_seen_at').order('requested_at',{ascending:false})
   ]);
   if(settingsError)throw settingsError;if(rowsError)throw rowsError;
   if(settings?.max_devices!=null)setLimit(String(settings.max_devices));
   const ids=[...new Set((rows||[]).map((x:any)=>x.user_id))];
   let profiles:any[]=[];
   if(ids.length){const {data,error}=await supabase.from('user_profiles').select('user_id,display_name,email,role,broker_id').in('user_id',ids);if(error)throw error;profiles=data||[];}
   const map=new Map(profiles.map((p:any)=>[p.user_id,p]));
   setDevices((rows||[]).map((d:any)=>({...d,profile:map.get(d.user_id)})));
  }catch(e:any){setMessage('خواندن فهرست گوشی‌ها ناموفق بود: '+(e?.message||'خطای نامشخص'));}
  finally{setLoading(false);}
 };
 useEffect(()=>{load();const refresh=setInterval(()=>{if(AppState.currentState==='active')load();},10000);return()=>clearInterval(refresh);},[]);
 const deleteDevice=(id:string)=>{
  Alert.alert('حذف گوشی','این گوشی از فهرست دستگاه‌ها حذف و دسترسی آن قطع می‌شود. برای استفاده دوباره، باید درخواست تأیید تازه ثبت کند. ادامه می‌دهید؟',[{text:'انصراف',style:'cancel'},{text:'حذف گوشی',style:'destructive',onPress:async()=>{if(!supabase)return;setBusy(true);setMessage('');try{const {error}=await supabase.from('user_devices').delete().eq('id',id);if(error)throw error;setMessage('گوشی حذف شد و دسترسی آن قطع گردید.');await load();}catch(e:any){setMessage('حذف گوشی ناموفق بود: '+(e?.message||'خطای نامشخص'));}finally{setBusy(false);}}}]);
 };
 const changeStatus=async(id:string,status:'approved'|'revoked')=>{
  if(!supabase)return;setBusy(true);setMessage('');
  try{const {error}=await supabase.rpc('admin_set_device_status',{p_device_id:id,p_status:status});if(error)throw error;setMessage(status==='approved'?'گوشی تأیید شد.':'دسترسی گوشی لغو شد.');await load();}
  catch(e:any){setMessage('تغییر وضعیت انجام نشد: '+(e?.message||'خطای نامشخص'));}
  finally{setBusy(false);}
 };
 const saveLimit=async()=>{
  const n=Number(limit);if(!Number.isInteger(n)||n<1||n>100){setMessage('تعداد باید عدد صحیح بین ۱ تا ۱۰۰ باشد.');return;}
  if(!supabase)return;setBusy(true);setMessage('');
  try{const {error}=await supabase.rpc('admin_set_device_limit',{p_limit:n});if(error)throw error;setMessage('محدودیت تعداد گوشی‌ها ذخیره شد.');await load();}
  catch(e:any){setMessage('ذخیره محدودیت ناموفق بود: '+(e?.message||'خطای نامشخص'));}
  finally{setBusy(false);}
 };
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title="مدیریت گوشی‌ها" titleStyle={styles.appbarTitle}/><Appbar.Action icon="refresh" onPress={()=>refreshWithCloud(load,syncNow)} disabled={loading||busy}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:16,gap:12}}>
   <Surface style={{backgroundColor:colors.surface,borderRadius:16,padding:16,borderWidth:1,borderColor:colors.outline,gap:10}}>
    <Text style={{color:colors.text,textAlign:'right',fontSize:17}}>سقف گوشی‌های مدیر</Text>
    <TextInput mode="outlined" label="حداکثر تعداد گوشی‌های مدیر" value={limit} onChangeText={setLimit} keyboardType="number-pad"/>
    <Button mode="contained" loading={busy} disabled={busy||loading} onPress={saveLimit}>ذخیره محدودیت</Button>
    <Text style={{color:colors.muted,textAlign:'right'}}>این سقف فقط برای حساب مدیر است؛ هر حساب کارمند فقط یک گوشی فعال دارد. گوشی جدید کارمند تا لغو گوشی قبلی و تأیید مدیر در انتظار می‌ماند.</Text>
   </Surface>
   <Text style={{color:colors.text,textAlign:'right',fontSize:18}}>گزارش دستگاه‌ها</Text>
   <Text style={{color:colors.muted,textAlign:'right'}}>مجموع سوابق: {devices.length} • تأییدشده: {devices.filter(d=>d.status==='approved').length} • در انتظار: {devices.filter(d=>d.status==='pending').length} • لغوشده: {devices.filter(d=>d.status==='revoked').length}</Text>
   <Text style={{color:colors.text,textAlign:'right',fontSize:16}}>فهرست گوشی‌ها و درخواست‌ها</Text>
   {loading?<Text style={{color:colors.muted,textAlign:'center'}}>در حال دریافت اطلاعات…</Text>:devices.length===0?<Text style={{color:colors.muted,textAlign:'center'}}>هنوز گوشی ثبت نشده است.</Text>:devices.map(d=><Surface key={d.id} style={{backgroundColor:colors.surface,borderRadius:14,padding:14,borderWidth:1,borderColor:colors.outline,gap:7}}>
    <Text style={{color:colors.text,textAlign:'right',fontSize:16}}>{d.profile?.display_name||'کاربر بدون نام'} • {d.profile?.role==='admin'?'مدیر':'کارمند'}</Text>
    <Text style={{color:colors.muted,textAlign:'right'}}>ایمیل کارمند: {d.profile?.email||'ثبت نشده'}</Text>
    <Text style={{color:colors.muted,textAlign:'right'}}>دستگاه: {d.device_label||'نامشخص'} • شناسه: {String(d.device_fingerprint||'').slice(-8)||'—'}</Text>
    <Text style={{color:colors.muted,textAlign:'right'}}>وضعیت: {d.status==='approved'?'تأییدشده':d.status==='pending'?'در انتظار تأیید':'لغوشده'}</Text>
    <Text style={{color:colors.muted,textAlign:'right'}}>درخواست: {d.requested_at?new Date(d.requested_at).toLocaleString():'—'}</Text>
    <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:8}}>
     {d.status!=='approved'&&<Button compact mode="contained" disabled={busy} loading={busy} onPress={()=>changeStatus(d.id,'approved')}>تأیید گوشی</Button>}
     {d.status!=='revoked'&&<Button compact mode="outlined" textColor="#FF9B9B" disabled={busy} onPress={()=>changeStatus(d.id,'revoked')}>لغو دسترسی</Button>}
     <Button compact mode="outlined" textColor="#FF9B9B" disabled={busy} onPress={()=>deleteDevice(d.id)}>حذف گوشی</Button>
    </View>
   </Surface>)}
   {!!message&&<Text style={{color:colors.secondary,textAlign:'right',lineHeight:24}}>{message}</Text>}
  </ScrollView>
 </View>;
}

function AppShell() {
  const db=useSQLiteContext();
  const [floatingAssistantEnabled,setFloatingAssistantEnabled]=useState(false);
  const [floatingAssistantOpen,setFloatingAssistantOpen]=useState(false);
  const floatingPosition=useRef(new Animated.ValueXY({x:280,y:500})).current;
  const floatingOpacity=useRef(new Animated.Value(1)).current;
  const floatingDimTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const floatingLayout=useRef({width:360,height:760});
  const floatingPositionReady=useRef(false);
  const floatingDockSide=useRef<"left"|"right"|null>(null);
  useEffect(()=>{
   let alive=true;
   void SecureStore.getItemAsync('offline_ai_floating_enabled_v1').then(value=>{if(alive)setFloatingAssistantEnabled(value==='true');}).catch(()=>{});
   void SecureStore.getItemAsync('offline_ai_floating_position_v1').then(value=>{
    if(!alive||!value)return;
    try{
     const p=JSON.parse(value);
     if(Number.isFinite(p.x)&&Number.isFinite(p.y)){
      const z=floatingLayout.current;
      const n={x:Math.max(-28,Math.min(p.x,Math.max(-28,z.width-28))),y:Math.max(0,Math.min(p.y,Math.max(0,z.height-64)))};
      floatingPosition.setValue(n);
      floatingDockSide.current=p.x<=-20?"left":p.x>=z.width-44?"right":null;
      floatingPositionReady.current=true;
     }
    }catch{}
   }).catch(()=>{});
   return()=>{alive=false;};
  },[floatingPosition]);
  const toggleFloatingAssistant=async()=>{
   const next=!floatingAssistantEnabled;
   setFloatingAssistantEnabled(next);
   if(next){
    const z=floatingLayout.current;
    const position={x:Math.max(0,z.width-76),y:Math.max(0,z.height-190)};
    floatingPosition.setValue(position);
    floatingDockSide.current=null;
    floatingOpacity.setValue(1);
    if(floatingDimTimer.current)clearTimeout(floatingDimTimer.current);
    void SecureStore.setItemAsync('offline_ai_floating_position_v1',JSON.stringify(position)).catch(()=>{});
    setFloatingAssistantOpen(false);
   }else{
    setFloatingAssistantOpen(false);
   }
   try{await SecureStore.setItemAsync('offline_ai_floating_enabled_v1',next?'true':'false');}catch{}
  };
  const floatingPanResponder=useMemo(()=>PanResponder.create({
   onStartShouldSetPanResponder:()=>false,
   onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dx)>3||Math.abs(g.dy)>3,
   onPanResponderGrant:()=>{if(floatingDimTimer.current)clearTimeout(floatingDimTimer.current);floatingOpacity.setValue(1);floatingPosition.setOffset((floatingPosition as any).__getValue());floatingPosition.setValue({x:0,y:0});},
   onPanResponderMove:Animated.event([null,{dx:floatingPosition.x,dy:floatingPosition.y}],{useNativeDriver:false}),
   onPanResponderRelease:()=>{floatingPosition.flattenOffset();const p=(floatingPosition as any).__getValue(),z=floatingLayout.current;let x=Math.max(-28,Math.min(p.x,Math.max(-28,z.width-28)));floatingDockSide.current=null;if(x<=28){x=-28;floatingDockSide.current="left";}else if(x>=z.width-92){x=z.width-28;floatingDockSide.current="right";}const n={x,y:Math.max(0,Math.min(p.y,Math.max(0,z.height-64)))};floatingPosition.setValue(n);void SecureStore.setItemAsync('offline_ai_floating_position_v1',JSON.stringify(n)).catch(()=>{});if(floatingDimTimer.current)clearTimeout(floatingDimTimer.current);floatingDimTimer.current=setTimeout(()=>{Animated.timing(floatingOpacity,{toValue:0.38,duration:450,useNativeDriver:true}).start();},3000);},
   onPanResponderTerminate:()=>floatingPosition.flattenOffset(),
  }),[floatingPosition]);
  const syncNow=useContext(CloudSyncContext);
  const [screen,setScreenState]=useState<ModuleKey|null>(null);
  const screenHistory=useRef<ModuleKey[]>([]);
  const setScreen=(next:ModuleKey|null)=>{
   // The AI assistant is a manager-only feature, regardless of menu visibility.
   if(next==='assistant'&&!isAdmin)return;
   if(next===null){screenHistory.current=[];setScreenState(null);return;}
   if(next===screen)return;
   if(screen!==null)screenHistory.current.push(screen);
   setScreenState(next);
  };
  const goBack=()=>{
   const previous=screenHistory.current.pop()??null;
   setScreenState(previous);
  };
  const selectBottomTab=(key:'home'|'dashboard'|'remittances'|'exchange'|'parties'|'balance')=>{screenHistory.current=[];setScreenState(key==='home'?null:key);};
  // Hardware and header back actions use the same last-visited screen history.
  useEffect(()=>{
   const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{
    if(screen!==null){goBack();return true;}
    return false;
   });
   return()=>subscription.remove();
  },[screen]);
  const [isAdmin,setIsAdmin]=useState(false);
  const [employeeBrokerId,setEmployeeBrokerId]=useState<number|null>(null);
  const [employeeBrokerUuid,setEmployeeBrokerUuid]=useState<string|null>(null);
  const [currentUserId,setCurrentUserId]=useState<string|null>(null);
  const [currentUserName,setCurrentUserName]=useState('');
  const [currentUserEmail,setCurrentUserEmail]=useState('');


  // Push v2: a fresh Android channel avoids stale channel settings from older APKs.
  useEffect(()=>{
   if(Constants.executionEnvironment==='storeClient'||!supabase||!currentUserId||(!isAdmin&&!employeeBrokerUuid))return;
   let alive=true;
   let registering=false;
   let retryTimer: ReturnType<typeof setInterval>|undefined;
   const registerPushDevice=async()=>{
    if(!alive||registering)return;
    registering=true;
    try{
     let permission=await Notifications.getPermissionsAsync();
     if(!permission.granted)permission=await Notifications.requestPermissionsAsync();
     if(!permission.granted)return;
     if(Platform.OS==='android'){
      await Notifications.setNotificationChannelAsync('remittance-events-v2',{
       name:'اعلان‌های حواله',
       description:'اعلان ثبت و پرداخت حواله‌ها',
       importance:Notifications.AndroidImportance.MAX,
       sound:'default',
       vibrationPattern:[0,250,150,250],
       enableVibrate:true,
       showBadge:true,
      });
     }
     const deviceFingerprint=await SecureStore.getItemAsync('hesab-ketab-sync-device-v1');
     if(!deviceFingerprint)return;
     let approvedDevice:{id:string}|null=null;
     for(let attempt=0;attempt<4&&alive&&!approvedDevice;attempt++){
      const {data,error}=await supabase!.from('user_devices').select('id')
       .eq('user_id',currentUserId).eq('device_fingerprint',deviceFingerprint)
       .eq('status','approved').maybeSingle();
      if(error)throw error;
      approvedDevice=data;
      if(!approvedDevice&&attempt<3)await new Promise(resolve=>setTimeout(resolve,1500));
     }
     if(!approvedDevice)return;
     const projectId=Constants.expoConfig?.extra?.eas?.projectId||(Constants as any).easConfig?.projectId;
     if(!projectId)throw new Error('شناسه پروژه اعلان تنظیم نشده است.');
     const expoPushToken=(await Notifications.getExpoPushTokenAsync({projectId})).data;
     if(!alive)return;
     const {error:saveError}=await supabase!.from('push_devices').upsert({
      user_id:currentUserId,
      device_id:approvedDevice.id,
      broker_uuid:isAdmin?null:employeeBrokerUuid,
      expo_push_token:expoPushToken,
      platform:Platform.OS==='ios'?'ios':'android',
      active:true,
      updated_at:new Date().toISOString()
     },{onConflict:'expo_push_token'});
     if(saveError)throw saveError;
     console.info('Push v2 device registered',Platform.OS,isAdmin?'admin':'employee');
    }catch(error){console.warn('Push v2 registration failed',error);}
    finally{registering=false;}
   };
   void registerPushDevice();
   const appStateSubscription=AppState.addEventListener('change',state=>{
    if(state==='active')void registerPushDevice();
   });
   retryTimer=setInterval(()=>void registerPushDevice(),60000);
   return()=>{
    alive=false;
    appStateSubscription.remove();
    if(retryTimer)clearInterval(retryTimer);
   };
  },[currentUserId,employeeBrokerUuid,isAdmin]);
  useEffect(()=>{
   if(Constants.executionEnvironment==='storeClient')return;
   let handledResponse=false;
   const openFromNotification=()=>{
    if(handledResponse)return;
    handledResponse=true;
    setScreen('remittances');
    // Consume the launch response so an old notification cannot reopen
    // the remittances screen on every later app restart.
    void Notifications.clearLastNotificationResponseAsync().catch(()=>{});
   };
   const received=Notifications.addNotificationReceivedListener(notification=>{
    console.info('Push v2 received',notification.request.content.data?.eventType??'event');
   });
   const response=Notifications.addNotificationResponseReceivedListener(()=>{
    openFromNotification();
   });
   void Notifications.getLastNotificationResponseAsync().then(last=>{
    // Ignore a stale notification response when the user launches the app from its icon.
    // A cold-start notification tap is handled only while its launch response is fresh.
    const notificationDate=last?.notification?.date;
    const freshLaunchResponse=typeof notificationDate==='number'&&Date.now()-notificationDate<15000;
    if(freshLaunchResponse&&last?.notification?.request?.content?.data?.eventType){
     openFromNotification();
    }else if(last){
     void Notifications.clearLastNotificationResponseAsync().catch(()=>{});
    }
   }).catch(()=>{});
   return()=>{received.remove();response.remove();};
  },[]);

  const [allowedModules,setAllowedModules]=useState<ModuleKey[]>([]);
  useEffect(()=>{
   if(!supabase||!currentUserId){setServerOnline(false);setOnlineBrokerUuids([]);return;}
   let alive=true;
   const checkServer=async()=>{try{const {error}=await supabase!.from('user_profiles').select('user_id').eq('user_id',currentUserId).maybeSingle();if(alive)setServerOnline(!error);}catch{if(alive)setServerOnline(false);}};
   void checkServer();const timer=setInterval(checkServer,20000);
   return()=>{alive=false;clearInterval(timer);};
  },[currentUserId]);
  useEffect(()=>{
   if(!supabase||!currentUserId){setOnlineBrokerUuids([]);return;}
   let alive=true;
   const channel=supabase.channel('hesabketab-broker-presence',{config:{presence:{key:currentUserId}}});
   channel.on('presence',{event:'sync'},()=>{if(!alive)return;const state=channel.presenceState() as Record<string,Array<{broker_uuid?:string|null}>>;const ids=[...new Set(Object.values(state).flat().map(x=>x.broker_uuid).filter((x):x is string=>!!x))];setOnlineBrokerUuids(ids);});
   channel.subscribe(async status=>{if(status==='SUBSCRIBED'){try{await channel.track({user_id:currentUserId,broker_uuid:employeeBrokerUuid||null,online_at:new Date().toISOString()});}catch{}}});
   return()=>{alive=false;void supabase!.removeChannel(channel);};
  },[currentUserId,employeeBrokerUuid]);
  const [serverOnline,setServerOnline]=useState(false);
  const [onlineBrokerUuids,setOnlineBrokerUuids]=useState<string[]>([]);
  useEffect(()=>{
   let alive=true;
   let running=false;
   const refreshPermissions=async()=>{
    if(!alive||running)return;
    running=true;
    try{
     let userId:string|null=null;
     let userEmail='';
     let offline=false;
     if(supabase){
      try{
       const {data:{session}}=await supabase.auth.getSession();
       userId=session?.user?.id||null;
       userEmail=session?.user?.email||'';
      }catch{offline=true;}
     }else offline=true;
     if(!userId){
      const raw=await SecureStore.getItemAsync(CACHED_SESSION_KEY);
      const cached=raw?JSON.parse(raw):null;
      if(cached?.user?.id){userId=cached.user.id;userEmail=cached.user.email||'';offline=true;}
     }
     if(!userId){
      if(alive){setCurrentUserId(null);setCurrentUserEmail('');setCurrentUserName('');setIsAdmin(false);setEmployeeBrokerId(null);setEmployeeBrokerUuid(null);setAllowedModules([]);}
      return;
     }
     let data:AccountProfile|null=null;
     if(supabase&&!offline){
      try{
       const result=await supabase.from('user_profiles')
        .select('role,active,broker_id,assigned_broker_uuid,display_name,allowed_modules')
        .eq('user_id',userId).maybeSingle();
       if(result.error)throw result.error;
       if(!result.data?.active)throw new Error('حساب کاربری غیرفعال یا نامعتبر است.');
       data=result.data as AccountProfile;
       await SecureStore.setItemAsync(CACHED_PROFILE_KEY,JSON.stringify({user_id:userId,profile:data}));
      }catch(e:any){
       if(!isNetworkUnavailable(e))throw e;
       offline=true;
      }
     }
     if(!data){
      const raw=await SecureStore.getItemAsync(CACHED_PROFILE_KEY);
      const cached=raw?JSON.parse(raw):null;
      if(cached?.user_id===userId&&cached?.profile?.active)data=cached.profile as AccountProfile;
     }
     if(!data?.active)throw new Error('پروفایل تأییدشدهٔ ذخیره‌شده برای این حساب پیدا نشد.');
     let localAssignedBrokerId:number|null=null;
     if(data.role==='employee'&&data.assigned_broker_uuid){
      const linked=await db.getFirstAsync<{local_broker_id:number}>(
       'SELECT local_broker_id FROM canonical_broker_links WHERE broker_uuid=? ORDER BY updated_at DESC LIMIT 1',
       data.assigned_broker_uuid
      );
      localAssignedBrokerId=linked?.local_broker_id??(data.broker_id?Number(data.broker_id):null);
     }
     if(alive){
      setCurrentUserId(userId);setCurrentUserEmail(userEmail);
      setCurrentUserName(data.display_name||userEmail||'');
      setIsAdmin(data.role==='admin');
      setEmployeeBrokerId(localAssignedBrokerId);
      setEmployeeBrokerUuid(data.assigned_broker_uuid||null);
      setAllowedModules(data.role==='employee'&&Array.isArray(data.allowed_modules)?normalizeEmployeeModules(data.allowed_modules as ModuleKey[]):[]);
     }
    }catch(e){
     if(alive){setIsAdmin(false);setEmployeeBrokerId(null);setEmployeeBrokerUuid(null);setAllowedModules([]);setCurrentUserId(null);setCurrentUserEmail('');setCurrentUserName('');}
    }finally{running=false;}
   };
   refreshPermissions();
   const timer=setInterval(refreshPermissions,30000);
   const appStateSub=AppState.addEventListener('change',state=>{if(state==='active')refreshPermissions();});
   return()=>{alive=false;clearInterval(timer);appStateSub.remove();};
  },[]);
  const [dashboardScrollY,setDashboardScrollY]=useState(0);
  const screenOpacity=useRef(new Animated.Value(1)).current;
  const screenOffset=useRef(new Animated.Value(0)).current;
  useEffect(()=>{screenOpacity.stopAnimation();screenOffset.stopAnimation();screenOpacity.setValue(0.82);screenOffset.setValue(I18nManager.isRTL?7:-7);Animated.parallel([Animated.timing(screenOpacity,{toValue:1,duration:170,easing:Easing.out(Easing.cubic),useNativeDriver:true,isInteraction:false}),Animated.timing(screenOffset,{toValue:0,duration:190,easing:Easing.out(Easing.cubic),useNativeDriver:true,isInteraction:false})]).start();},[screen,screenOpacity,screenOffset]);
  const selected=useMemo(()=>menuItems.find(x=>x.key===screen),[screen]);
  const reports=[{key:'reports' as ModuleKey,title:'گزارش‌ها',icon:'chart-box-outline',description:'گزارش روزانه، ماهانه و سود و زیان'},{key:'reminders' as ModuleKey,title:'یادآوری سررسید',icon:'bell-alert-outline',description:'یادآوری بدهی مشتری و حواله‌های سررسیدشده'},{key:'activity' as ModuleKey,title:'تاریخچه فعالیت‌ها',icon:'history',description:'مشاهده ثبت، ویرایش و حذف اطلاعات'},...(isAdmin?[{key:'inbox' as ModuleKey,title:'صندوق بررسی اطلاعات دریافتی',icon:'tray-arrow-down',description:'بازبینی رکوردهای دریافت‌شده از سرور'}]:[])];
  const settings=[{key:'backup' as ModuleKey,title:'پشتیبان‌گیری و بازیابی',icon:'cloud-upload-outline',description:'ذخیره و بازیابی نسخه پشتیبان'},{key:'pinSettings' as ModuleKey,title:'قفل و رمز PIN',icon:'shield-lock-outline',description:'تغییر، فعال یا خاموش‌کردن رمز و قفل فوری'},{key:'support' as ModuleKey,title:'پشتیبانی',icon:'lifebuoy',description:'راهنمای استفاده و راه‌های دریافت کمک'},{key:'appearance' as ModuleKey,title:'ظاهر و زبان',icon:'theme-light-dark',description:'انتخاب حالت تاریک یا روشن و زبان برنامه'},{key:'about' as ModuleKey,title:'درباره برنامه',icon:'book-open-variant',description:'معرفی برنامه و سازنده'},...(isAdmin?[{key:'devices' as ModuleKey,title:'مدیریت گوشی‌ها',icon:'cellphone-cog',description:'تأیید، لغو دسترسی و حذف گوشی‌ها'},{key:'employees' as ModuleKey,title:'مدیریت کارمندان',icon:'account-cog-outline',description:'ساخت حساب، تعیین صراف و سطح دسترسی'}]:[])];
  const visibleReports=reports.filter(x=>isAdmin||allowedModules.includes(x.key));
  const visibleParties=[{key:'customers' as ModuleKey,title:'مشتریان',icon:'account-multiple-outline',description:'ثبت، جستجو و مشاهده حساب مشتریان'},{key:'brokers' as ModuleKey,title:'صراف‌ها',icon:'handshake-outline',description:'ثبت، جستجو و مشاهده دفتر حساب صراف‌ها'}].filter(x=>isAdmin||allowedModules.includes(x.key));
  const canSee=(key:ModuleKey)=>{
   if(isAdmin)return true;
   if(key==='dashboard'||key==='assistant')return true;
   if(['inbox','devices','employees'].includes(key))return false;
   if(key==='about')return true;
   if(key==='parties')return allowedModules.some(module=>['parties','customers','brokers'].includes(module));
   if(key==='reportCenter')return allowedModules.some(module=>['reportCenter','reports','activity','reminders'].includes(module));
   if(key==='settings')return allowedModules.some(module=>['settings','backup','pinSettings','support','appearance'].includes(module));
   return allowedModules.includes(key);
  };
  return <View style={styles.root} onLayout={(event: LayoutChangeEvent)=>{
   const {width,height}=event.nativeEvent.layout;
   floatingLayout.current={width,height};
   const current=(floatingPosition as any).__getValue();
   const next=floatingPositionReady.current
    ? {x:Math.max(-32,Math.min(current.x,Math.max(-32,width-32))),y:Math.max(0,Math.min(current.y,Math.max(0,height-64)))}
    : {x:Math.max(0,width-76),y:Math.max(0,height-190)};
   floatingPosition.setValue(next);
   floatingDockSide.current=next.x<=-20?"left":next.x>=width-44?"right":null;
   floatingPositionReady.current=true;
  }}>
   <Animated.View style={{flex:1,opacity:screenOpacity,transform:[{translateX:screenOffset}]}}>
   {!isAdmin && screen!==null && !canSee(screen) ? <View style={styles.screen}><Appbar.Header style={styles.appbar}><Appbar.Content title="دسترسی این بخش" titleStyle={styles.appbarTitle}/></Appbar.Header><View style={{padding:24,gap:12}}><Text style={{color:colors.text,textAlign:'right',fontSize:17,fontWeight:'bold'}}>این بخش فعلاً فقط برای مدیر قابل استفاده است.</Text><Text style={{color:colors.muted,textAlign:'right',lineHeight:25}}>فهرست بخش‌ها برای کارمند نمایش داده می‌شود؛ دسترسی مشاهده و ثبت عملیات مالی به‌صورت مرحله‌ای و پس از فعال‌شدن مجوزهای امن سرور باز خواهد شد. فعلاً فقط گزارش‌ها و بخش‌های مجاز قابل مشاهده‌اند.</Text><Button mode="contained" onPress={()=>setScreen(null)}>بازگشت به صفحه اصلی</Button></View></View> : screen==='assistant'?<OfflineAssistantScreen onBack={goBack} onToggleFloating={toggleFloatingAssistant} floatingEnabled={floatingAssistantEnabled} isAdmin={isAdmin} assignedBrokerId={employeeBrokerId} assignedBrokerUuid={employeeBrokerUuid} currentUserId={currentUserId} allowedModules={allowedModules}/> : screen==='dashboard'?<DashboardOverview onOpen={setScreen} isAdmin={isAdmin} currentUserId={currentUserId||''} assignedBrokerId={employeeBrokerId} assignedBrokerUuid={employeeBrokerUuid} allowedModules={allowedModules}/> :
    screen==='parties'?<GroupScreen title="مشتریان" items={visibleParties} onBack={goBack} onOpen={setScreen} />:
    screen==='customers'?<CustomersScreen onBack={goBack} isEmployee={!isAdmin} currentUserId={currentUserId} assignedBrokerId={employeeBrokerId} brokerUuid={isAdmin?null:employeeBrokerUuid} showManagerData={isAdmin||allowedModules.includes('customers')}/>:
    screen==='exchange'?<ExchangeScreen onBack={goBack} isEmployee={!isAdmin} currentUserId={currentUserId} assignedBrokerId={employeeBrokerId} showManagerData={isAdmin||allowedModules.includes('exchange')}/>:
    screen==='brokers'?<BrokersScreen onBack={goBack} isEmployee={!isAdmin} assignedBrokerId={employeeBrokerId} assignedBrokerUuid={isAdmin?null:employeeBrokerUuid} showManagerData={isAdmin||allowedModules.includes('brokers')} onlineBrokerUuids={onlineBrokerUuids}/>:
    screen==='remittances'?<RemittancesScreen onBack={goBack} isEmployee={!isAdmin} assignedBrokerId={employeeBrokerId} assignedBrokerUuid={employeeBrokerUuid} currentUserId={currentUserId} currentUserName={currentUserName} currentUserEmail={currentUserEmail} showManagerData={isAdmin||allowedModules.includes('remittances')} onRefreshFromCloud={syncNow||undefined}/>:
    screen==='payments'?<PaymentsScreen onBack={goBack} isEmployee={!isAdmin} currentUserId={currentUserId} assignedBrokerId={employeeBrokerId} assignedBrokerUuid={employeeBrokerUuid} showManagerData={isAdmin||allowedModules.includes('payments')}/>:
    screen==='expenses'?<ExpensesScreen onBack={goBack} isEmployee={!isAdmin} currentUserId={currentUserId} showManagerData={isAdmin||allowedModules.includes('expenses')}/>:
    screen==='reports'?<ReportsScreen onBack={goBack} isEmployee={!isAdmin} currentUserId={currentUserId} assignedBrokerId={employeeBrokerId} showManagerData={isAdmin||allowedModules.includes('reports')}/>:
    screen==='balance'?<BalanceScreen onBack={goBack} isEmployee={!isAdmin} currentUserId={currentUserId} assignedBrokerId={employeeBrokerId} showManagerData={isAdmin||allowedModules.includes('balance')}/>:
    screen==='reminders'?<DueRemindersScreen onBack={goBack} isEmployee={!isAdmin} currentUserId={currentUserId} assignedBrokerId={employeeBrokerId} showManagerData={isAdmin||allowedModules.includes('reminders')}/>:
    screen==='activity'?<ActivityScreen onBack={goBack} isEmployee={!isAdmin} currentUserId={currentUserId} assignedBrokerId={employeeBrokerId} showManagerData={isAdmin||allowedModules.includes('activity')}/>:
    screen==='backup'?<BackupScreen onBack={goBack}/>:
    screen==='inbox'?<CloudInboxScreen onBack={goBack}/>:
    screen==='reportCenter'?<GroupScreen title="گزارش" items={visibleReports} onBack={goBack} onOpen={setScreen}/>:
    screen==='settings'?<GroupScreen title="تنظیمات" items={isAdmin?settings:settings.filter(x=>x.key==='about'||(['pinSettings','support','appearance','backup'].includes(x.key)&&allowedModules.includes(x.key)))} onBack={goBack} onOpen={setScreen}/>:
    screen==='about'?<AboutScreen onBack={goBack}/>:
    screen==='appearance'?<AppearanceSettingsScreen onBack={goBack}/>:
    screen==='pinSettings'?<PinSettingsScreen onBack={goBack}/>:
    screen==='devices'?<DeviceManagementScreen onBack={goBack}/>:
    screen==='employees'?<EmployeeManagementScreen onBack={goBack}/>:
    screen==='support'?<SupportScreen onBack={goBack} isAdmin={isAdmin} currentUserName={currentUserName}/>:
    screen&&selected?<PlaceholderScreen item={selected} onBack={goBack}/>:<Dashboard onOpen={setScreen} scrollY={dashboardScrollY} onScrollYChange={setDashboardScrollY} isAdmin={isAdmin} allowedModules={allowedModules} userName={currentUserName} serverOnline={serverOnline}/>}
   </Animated.View>
    {screen!=='settings'&&screen!=='employees'&&screen!=='devices'&&<BottomNavigation current={screen??'home'} isAdmin={isAdmin} allowedModules={allowedModules} onSelect={selectBottomTab}/ >}
    {isAdmin&&<Animated.View {...floatingPanResponder.panHandlers} pointerEvents="box-none" style={{position:'absolute',left:0,top:0,width:64,height:64,transform:[{translateX:floatingPosition.x},{translateY:floatingPosition.y}],opacity:floatingOpacity,zIndex:99999,elevation:99999}}><Pressable hitSlop={12} onPress={()=>{if(floatingDimTimer.current)clearTimeout(floatingDimTimer.current);floatingOpacity.setValue(1);if(!floatingAssistantEnabled){void toggleFloatingAssistant();return;}if(floatingDockSide.current){const z=floatingLayout.current,p=(floatingPosition as any).__getValue();const x=floatingDockSide.current==="left"?8:Math.max(0,z.width-72);floatingDockSide.current=null;floatingPosition.setValue({x,y:p.y});void SecureStore.setItemAsync('offline_ai_floating_position_v1',JSON.stringify({x,y:p.y})).catch(()=>{});return;}setFloatingAssistantOpen(open=>!open);}} accessibilityRole="button" accessibilityLabel={floatingAssistantEnabled?'دستیار شناور فعال؛ بازکردن چت':'دستیار شناور خاموش؛ برای فعال‌سازی لمس کنید'} style={{width:56,height:56,borderRadius:28,backgroundColor:floatingAssistantEnabled?'#087E8B':'#64748B',alignItems:'center',justifyContent:'center',elevation:24,borderWidth:3,borderColor:floatingAssistantEnabled?'#8EF0D4':'#E2E8F0'}}><Icon source={floatingAssistantEnabled?'robot-happy-outline':'robot-outline'} size={29} color="#FFFFFF"/><View style={{position:'absolute',bottom:-5,right:-7,minWidth:34,height:19,borderRadius:10,backgroundColor:floatingAssistantEnabled?'#087E8B':'#475569',borderWidth:1,borderColor:'#FFFFFF',alignItems:'center',justifyContent:'center',paddingHorizontal:4}}><Text style={{fontSize:9,fontWeight:'bold',color:'#FFFFFF'}}>{floatingAssistantEnabled?'روشن':'خاموش'}</Text></View></Pressable></Animated.View>
    }
    <Modal visible={isAdmin&&floatingAssistantOpen} transparent animationType="fade" statusBarTranslucent onRequestClose={()=>setFloatingAssistantOpen(false)}><View style={{flex:1,backgroundColor:'rgba(5,15,30,0.48)',justifyContent:'center',alignItems:'center',padding:12}}><Pressable onPress={()=>setFloatingAssistantOpen(false)} style={{position:'absolute',top:0,left:0,right:0,bottom:0}}/><View style={{width:'94%',height:'78%',maxWidth:460,borderRadius:20,overflow:'hidden',backgroundColor:'#FFFFFF',elevation:20}}><OfflineAssistantScreen onBack={()=>setFloatingAssistantOpen(false)} floatingMode onToggleFloating={toggleFloatingAssistant} floatingEnabled={floatingAssistantEnabled} isAdmin={isAdmin} assignedBrokerId={employeeBrokerId} assignedBrokerUuid={employeeBrokerUuid} currentUserId={currentUserId} allowedModules={allowedModules}/></View></View></Modal>
  </View>;
}

function AboutScreen({onBack}:{onBack:()=>void}) {
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title="درباره برنامه" titleStyle={styles.appbarTitle}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:16,paddingBottom:36,gap:14}}>
   <Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:20,borderWidth:1,borderColor:colors.outline,gap:12}}>
    <Avatar.Icon size={68} icon="book-open-page-variant" style={{backgroundColor:colors.blue,alignSelf:'center'}} color="#FFFFFF"/>
    <Text variant="titleLarge" style={{color:colors.text,textAlign:'center'}}>حساب‌کتاب</Text>
    <Text style={{color:colors.muted,textAlign:'center',lineHeight:25}}>حساب‌کتاب یک برنامه برای مدیریت منظم و یک‌جای امور مالی صرافی و کسب‌وکار است. با این برنامه می‌توانید حواله‌ها، معاملات، حساب صراف‌ها، دریافت‌ها و پرداخت‌ها و بیلانس‌ها را ثبت و پیگیری کنید.</Text>
    <Divider />
    <Text style={{color:colors.text,textAlign:'right',fontWeight:'700'}}>امکانات و مزیت‌ها</Text>
    <Text style={{color:colors.muted,textAlign:'right',lineHeight:25}}>• ثبت و پیگیری حواله‌ها و وضعیت پرداخت آن‌ها</Text>
    <Text style={{color:colors.muted,textAlign:'right',lineHeight:25}}>• مدیریت حساب صراف‌ها، معاملات و کارمزدها</Text>
    <Text style={{color:colors.muted,textAlign:'right',lineHeight:25}}>• مشاهده بیلانس‌ها و گزارش‌های مالی برای بررسی دقیق‌تر حساب‌ها</Text>
    <Text style={{color:colors.muted,textAlign:'right',lineHeight:25}}>• همگام‌سازی اطلاعات با سرور برای دسترسی هماهنگ به اطلاعات</Text>
    <Divider />
    <Text style={{color:colors.text,textAlign:'right',fontWeight:'700'}}>اطلاعات برنامه</Text>
    <Text style={{color:colors.muted,textAlign:'right'}}>نسخه برنامه: {Constants.expoConfig?.version||'نامشخص'}</Text>
    <Text style={{color:colors.muted,textAlign:'right'}}>فناوری: React Native و Expo</Text>
    <Divider />
    <Text style={{color:colors.text,textAlign:'right',fontWeight:'700'}}>سازنده</Text>
    <Text style={{color:colors.muted,textAlign:'right',lineHeight:25}}>SAM BEK</Text>
   </Surface>
  </ScrollView>
 </View>;
}

function AppearanceSettingsScreen({onBack}:{onBack:()=>void}) {
 const {mode,language,setMode,setLanguage}=useAppearance();
 const [notice,setNotice]=useState('');
 const saveMode=async(value:'dark'|'light')=>{try{await setMode(value);setNotice(value==='light'?'Light appearance enabled.':'حالت تاریک فعال شد.');}catch{setNotice('ذخیره حالت نمایش ناموفق بود.');}};
 const saveLanguage=async(value:'fa'|'en')=>{try{await setLanguage(value);I18nManager.allowRTL(true);I18nManager.forceRTL(value==='fa');setNotice(value==='en'?'English selected. Restart the app to apply the left-to-right layout.':'زبان فارسی انتخاب شد؛ برای اعمال جهت راست‌به‌چپ برنامه را دوباره باز کنید.');}catch{setNotice('ذخیره زبان ناموفق بود.');}};
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title="ظاهر و زبان" titleStyle={styles.appbarTitle}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:16,gap:14}}>
   <Surface style={{backgroundColor:colors.surface,borderRadius:16,padding:16,borderWidth:1,borderColor:colors.outline,gap:12}}>
    <Text style={{color:colors.text,textAlign:'right',fontWeight:'700',fontSize:17}}>حالت نمایش</Text>
    <Text style={{color:colors.muted,textAlign:'right'}}>حالت تاریک یا روشن را انتخاب کنید.</Text>
    <View style={{flexDirection:'row-reverse',gap:8}}>
     <Button mode={mode==='dark'?'contained':'outlined'} icon="weather-night" onPress={()=>saveMode('dark')}>حالت تاریک</Button>
     <Button mode={mode==='light'?'contained':'outlined'} icon="white-balance-sunny" onPress={()=>saveMode('light')}>حالت روشن</Button>
    </View>
   </Surface>
   <Surface style={{backgroundColor:colors.surface,borderRadius:16,padding:16,borderWidth:1,borderColor:colors.outline,gap:12}}>
    <Text style={{color:colors.text,textAlign:'right',fontWeight:'700',fontSize:17}}>زبان برنامه</Text>
    <View style={{flexDirection:'row-reverse',gap:8}}>
     <Button mode={language==='fa'?'contained':'outlined'} onPress={()=>saveLanguage('fa')}>فارسی</Button>
     <Button mode={language==='en'?'contained':'outlined'} onPress={()=>saveLanguage('en')}>English</Button>
    </View>
   </Surface>
   {!!notice&&<Text style={{color:colors.secondary,textAlign:'right',lineHeight:24}}>{notice}</Text>}
  </ScrollView>
 </View>;
}

function PinSettingsScreen({onBack}:{onBack:()=>void}) {
 const security=usePinSettings();
 const [current,setCurrent]=useState('');const [next,setNext]=useState('');const [confirm,setConfirm]=useState('');const [message,setMessage]=useState('');
 const run=async(action:()=>Promise<string>)=>{const result=await action();setMessage(result);if(result.includes('موفق')||result.includes('تغییر کرد')||result.includes('فعال شد')||result.includes('خاموش شد')){setCurrent('');setNext('');setConfirm('');}};
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title="تنظیمات قفل و PIN" titleStyle={styles.appbarTitle}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:16,gap:12}}>
   <Surface style={{backgroundColor:colors.surface,borderRadius:16,padding:16,borderWidth:1,borderColor:colors.outline,gap:8}}>
    <Text style={{color:colors.text,textAlign:'right'}}>وضعیت قفل PIN: {security.enabled?'فعال':'خاموش'}</Text>
    <Text style={{color:colors.muted,textAlign:'right'}}>قفل خودکار هنگام خارج‌شدن از برنامه: {security.autoLock?'فعال':'خاموش'}</Text>
    <Button mode="outlined" onPress={()=>security.setAutoLock(!security.autoLock).then(()=>setMessage('تنظیم قفل خودکار ذخیره شد.'))}>{security.autoLock?'خاموش‌کردن قفل خودکار':'فعال‌کردن قفل خودکار'}</Button>
    {security.enabled?<>
     <TextInput mode="outlined" label="رمز فعلی" value={current} onChangeText={setCurrent} secureTextEntry keyboardType="number-pad" maxLength={8}/>
     <TextInput mode="outlined" label="رمز جدید (۴ تا ۸ رقم)" value={next} onChangeText={setNext} secureTextEntry keyboardType="number-pad" maxLength={8}/>
     <TextInput mode="outlined" label="تکرار رمز جدید" value={confirm} onChangeText={setConfirm} secureTextEntry keyboardType="number-pad" maxLength={8}/>
     <Button mode="contained" onPress={()=>run(()=>security.changePin(current,next,confirm))}>تغییر رمز PIN</Button>
     <Button mode="outlined" textColor="#FF9B9B" onPress={()=>run(()=>security.disablePin(current))}>خاموش‌کردن PIN</Button>
    </>:<>
     <TextInput mode="outlined" label="رمز جدید (۴ تا ۸ رقم)" value={next} onChangeText={setNext} secureTextEntry keyboardType="number-pad" maxLength={8}/>
     <TextInput mode="outlined" label="تکرار رمز جدید" value={confirm} onChangeText={setConfirm} secureTextEntry keyboardType="number-pad" maxLength={8}/>
     <Button mode="contained" onPress={()=>run(()=>security.enablePin(next,confirm))}>فعال‌کردن PIN</Button>
    </>}
    <Button mode="outlined" icon="lock" onPress={()=>{security.lockNow();setMessage('قفل برنامه فعال شد.')}}>قفل‌کردن فوری برنامه</Button>
    {!!message&&<Text style={{color:colors.secondary,textAlign:'right',lineHeight:24}}>{message}</Text>}
   </Surface>
   <Text style={{color:colors.muted,textAlign:'right',lineHeight:23}}>رمز PIN فقط روی همین گوشی ذخیره می‌شود و با رمز ورود حساب کاربری سرور فرق دارد.</Text>
  </ScrollView>
 </View>;
}
type SupportTicket = {id:string;created_by:string;created_by_name:string;subject:string;category:string;message:string;status:'open'|'answered'|'closed';admin_reply:string|null;created_at:string;replied_at:string|null};
function SupportScreen({onBack,isAdmin=false,currentUserName=''}:{onBack:()=>void;isAdmin?:boolean;currentUserName?:string}) {
 const syncNow=useContext(CloudSyncContext);
 const [tickets,setTickets]=useState<SupportTicket[]>([]);
 const [subject,setSubject]=useState('');
 const [message,setMessage]=useState('');
 const [category,setCategory]=useState<'general'|'bug'|'accounting'|'sync'|'other'>('general');
 const [replyDraft,setReplyDraft]=useState<Record<string,string>>({});
 const [loading,setLoading]=useState(false);
 const [sending,setSending]=useState(false);
 const [notice,setNotice]=useState('');
 const load=useCallback(async()=>{
  if(!supabase){setNotice('اتصال سرور تنظیم نشده است.');return;}
  setLoading(true);
  try{
   let query=supabase.from('support_tickets').select('id,created_by,created_by_name,subject,category,message,status,admin_reply,created_at,replied_at').order('created_at',{ascending:false}).limit(100);
   if(!isAdmin){const {data:{user}}=await supabase.auth.getUser();if(!user){setNotice('برای استفاده از پشتیبانی وارد حساب شوید.');return;}query=query.eq('created_by',user.id);}
   const {data,error}=await query;if(error)throw error;
   setTickets((data||[]) as SupportTicket[]);setNotice('');
  }catch(e:any){setNotice('دریافت درخواست‌ها ناموفق بود: '+(e?.message||'خطای نامشخص'));}
  finally{setLoading(false);}
 },[isAdmin]);
 useEffect(()=>{load();},[load]);
 const submit=async()=>{
  const title=subject.trim(),body=message.trim();
  if(!title||!body||sending||!supabase)return;
  setSending(true);setNotice('');
  try{
   const {data:{user},error:userError}=await supabase.auth.getUser();if(userError)throw userError;if(!user)throw new Error('نشست ورود معتبر نیست.');
   const {error}=await supabase.from('support_tickets').insert({created_by:user.id,created_by_name:currentUserName||user.email||'کاربر',subject:title,category,message:body});
   if(error)throw error;
   setSubject('');setMessage('');setCategory('general');setNotice('درخواست شما با موفقیت به پشتیبانی ارسال شد.');await load();
  }catch(e:any){setNotice('ارسال درخواست ناموفق بود: '+(e?.message||'خطای نامشخص'));}
  finally{setSending(false);}
 };
 const reply=async(ticket:SupportTicket)=>{
  const text=(replyDraft[ticket.id]||'').trim();if(!text||!supabase)return;
  setSending(true);setNotice('');
  try{
   const {data:{user},error:userError}=await supabase.auth.getUser();if(userError)throw userError;if(!user)throw new Error('نشست ورود معتبر نیست.');
   const {error}=await supabase.from('support_tickets').update({admin_reply:text,status:'answered',replied_by:user.id,replied_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',ticket.id);
   if(error)throw error;
   setReplyDraft(v=>({...v,[ticket.id]:''}));setNotice('پاسخ برای کاربر ثبت شد.');await load();
  }catch(e:any){setNotice('ثبت پاسخ ناموفق بود: '+(e?.message||'خطای نامشخص'));}
  finally{setSending(false);}
 };
 const categoryName=(v:string)=>({general:'پرسش عمومی',bug:'گزارش خطا',accounting:'مشکل حسابداری',sync:'مشکل همگام‌سازی',other:'سایر'} as Record<string,string>)[v]||v;
 const statusName=(v:string)=>v==='answered'?'پاسخ داده‌شده':v==='closed'?'بسته‌شده':'در انتظار پاسخ';
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title={isAdmin?'صندوق پشتیبانی':'پشتیبانی'} titleStyle={styles.appbarTitle}/><Appbar.Action icon="refresh" onPress={()=>refreshWithCloud(load,syncNow)} disabled={loading}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:16,paddingBottom:40,gap:12}}>
   {!isAdmin&&<Surface style={{backgroundColor:colors.surface,borderRadius:16,padding:16,borderWidth:1,borderColor:colors.outline,gap:10}}>
    <Avatar.Icon size={48} icon="lifebuoy" style={{backgroundColor:colors.blue,alignSelf:'center'}} color="#FFFFFF"/>
    <Text variant="titleLarge" style={{color:colors.text,textAlign:'center'}}>ارسال درخواست به پشتیبانی</Text>
    <Text style={{color:colors.muted,textAlign:'right',lineHeight:24}}>مشکل یا پرسش خود را بنویسید. پاسخ پشتیبانی در همین بخش نمایش داده می‌شود. رمز عبور و اطلاعات محرمانه مالی را ارسال نکنید.</Text>
    <Text style={{color:colors.muted,textAlign:'right'}}>موضوع درخواست</Text>
    <TextInput mode="outlined" value={subject} onChangeText={setSubject} placeholder="خلاصه مشکل یا پرسش" style={styles.formInput}/>
    <Text style={{color:colors.muted,textAlign:'right'}}>نوع درخواست</Text>
    <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6}}>{([{value:'general',label:'پرسش عمومی'},{value:'bug',label:'گزارش خطا'},{value:'accounting',label:'حسابداری'},{value:'sync',label:'همگام‌سازی'},{value:'other',label:'سایر'}] as const).map(x=><Chip key={x.value} selected={category===x.value} onPress={()=>setCategory(x.value)}>{x.label}</Chip>)}</View>
    <TextInput mode="outlined" value={message} onChangeText={setMessage} multiline numberOfLines={5} placeholder="شرح کامل مشکل یا درخواست..." style={styles.formInput}/>
    <Button mode="contained" icon="send" onPress={submit} loading={sending} disabled={sending||!subject.trim()||!message.trim()}>ارسال درخواست</Button>
   </Surface>}
   <Text variant="titleMedium" style={{color:colors.text,textAlign:'right'}}>{isAdmin?'درخواست‌های کاربران':'درخواست‌های من'}</Text>
   {loading?<Text style={{color:colors.muted,textAlign:'center'}}>در حال دریافت…</Text>:tickets.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>هنوز درخواستی ثبت نشده است.</Text></Surface>:tickets.map(ticket=><Surface key={ticket.id} style={{backgroundColor:colors.surface,borderRadius:14,padding:14,borderWidth:1,borderColor:colors.outline,gap:8}}>
    <View style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center',gap:8}}><Text style={{color:colors.text,fontSize:16,fontWeight:'700',flex:1,textAlign:'right'}}>{ticket.subject}</Text><Chip compact>{statusName(ticket.status)}</Chip></View>
    {isAdmin&&<Text style={{color:colors.secondary,textAlign:'right'}}>{ticket.created_by_name||'کاربر'} • {ticket.created_by.slice(0,8)}</Text>}
    <Text style={{color:colors.muted,textAlign:'right'}}>{categoryName(ticket.category)} • {new Date(ticket.created_at).toLocaleString()}</Text>
    <Text style={{color:colors.text,textAlign:'right',lineHeight:25}}>{ticket.message}</Text>
    {!!ticket.admin_reply&&<View style={{backgroundColor:colors.surface2,borderRadius:10,padding:12,gap:5}}><Text style={{color:colors.secondary,textAlign:'right',fontWeight:'700'}}>پاسخ پشتیبانی</Text><Text style={{color:colors.text,textAlign:'right',lineHeight:24}}>{ticket.admin_reply}</Text>{!!ticket.replied_at&&<Text style={{color:colors.muted,textAlign:'right',fontSize:11}}>{new Date(ticket.replied_at).toLocaleString()}</Text>}</View>}
    {isAdmin&&ticket.status!=='closed'&&<><TextInput mode="outlined" value={replyDraft[ticket.id]||''} onChangeText={v=>setReplyDraft(old=>({...old,[ticket.id]:v}))} multiline placeholder="پاسخ به کاربر..." style={styles.formInput}/><Button compact mode="contained" icon="reply" disabled={sending||!(replyDraft[ticket.id]||'').trim()} loading={sending} onPress={()=>reply(ticket)}>ثبت پاسخ</Button></>}
   </Surface>)}
   {!!notice&&<Text style={{color:colors.secondary,textAlign:'right',lineHeight:24}}>{notice}</Text>}
  </ScrollView>
 </View>;
}

function BottomNavigation({current,isAdmin,allowedModules,onSelect}:{current:ModuleKey|'home';isAdmin:boolean;allowedModules:ModuleKey[];onSelect:(key:'home'|'dashboard'|'remittances'|'exchange'|'parties'|'balance')=>void}) {
 const tabs=[
  {key:'home' as const,label:activeLanguage==='en'?'Home':'صفحه اصلی',icon:'home-variant-outline'},
  {key:'dashboard' as const,label:activeLanguage==='en'?'Dashboard':'داشبورد',icon:'view-dashboard-outline'}, 
  {key:'remittances' as const,label:activeLanguage==='en'?'Remittances':'حواله',icon:'send'},
  {key:'exchange' as const,label:activeLanguage==='en'?'Exchange':'خرید',icon:'swap-horizontal'},
  {key:'parties' as const,label:activeLanguage==='en'?'Customers':'مشتری',icon:'account-group-outline'},
  {key:'balance' as const,label:activeLanguage==='en'?'Balance':'بیلانس',icon:'scale-balance'}
 ].filter(tab=>tab.key==='home'||tab.key==='dashboard'||isAdmin||(tab.key==='parties'?allowedModules.some(k=>['parties','customers','brokers'].includes(k)):allowedModules.includes(tab.key)));
 return <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-around',backgroundColor:colors.surface,borderTopWidth:1,borderTopColor:colors.outline,paddingHorizontal:6,paddingTop:6,paddingBottom:Platform.OS==='ios'?18:7,minHeight:76,elevation:16}}>
  {tabs.map(tab=>{const active=current===tab.key;return <PaperButton key={tab.key} compact mode="text" accessibilityLabel={tab.label} onPress={()=>onSelect(tab.key)} textColor={active?colors.secondary:colors.muted} style={{flex:1,borderRadius:16,marginHorizontal:3,backgroundColor:active?colors.secondary+'20':'transparent'}} contentStyle={{height:60,flexDirection:'column',justifyContent:'center',alignItems:'center',gap:2}} icon={({size,color})=><Icon source={tab.icon} size={23} color={active?colors.secondary:colors.muted}/>}>{tab.label}</PaperButton>;})}
 </View>;
}

type DashboardSnapshot={
 trades:{count:number;buy:number;sell:number;volume:number};
 remittances:{count:number;incoming:number;outgoing:number;pending:number};
 payments:{received:number;paid:number};
 expenses:{amount:number;count:number};
 customers:number;brokers:number;
 rates:ExchangeRate[];
 recent:{id:string;title:string;detail:string;date:string;target:ModuleKey}[];
 weekly:{day:string;amount:number}[];
 fxProfit:{currency_code:string;counter_currency_code:string;profit:number;matchedAmount:number;unmatchedAmount:number}[];
 feeNet:{currency_code:string;income:number;expense:number;net:number}[];
 topAccounts:{id:number;name:string;volume:number;kind:string}[];
 cashBalances:{currency_code:string;amount:number}[];
 cashSourceError:string;
};
function DashboardOverview({onOpen,isAdmin,currentUserId,assignedBrokerId,assignedBrokerUuid,allowedModules}:{onOpen:(key:ModuleKey)=>void;isAdmin:boolean;currentUserId:string;assignedBrokerId:number|null;assignedBrokerUuid:string|null;allowedModules:ModuleKey[]}) {
 const db=useSQLiteContext();
 const [snapshot,setSnapshot]=useState<DashboardSnapshot>({trades:{count:0,buy:0,sell:0,volume:0},remittances:{count:0,incoming:0,outgoing:0,pending:0},payments:{received:0,paid:0},expenses:{amount:0,count:0},customers:0,brokers:0,rates:[],recent:[],weekly:[],fxProfit:[],feeNet:[],topAccounts:[],cashBalances:[],cashSourceError:''});
 const [loading,setLoading]=useState(true);
 const [loadError,setLoadError]=useState('');
 const [overviewCurrency,setOverviewCurrency]=useState('AFN');
 const todayKey=today();
 const money=(n:number)=>Number(n||0).toLocaleString('en-US',{maximumFractionDigits:2});
 
 const load=useCallback(async()=>{
  let grouped:Record<number,BrokerBalance[]>={};
  try{
   setLoadError('');
   const own=currentUserId||'';
   const broker=assignedBrokerId||0;
   const tradeScope=isAdmin?'':` AND (t.customer_id IN (SELECT id FROM customers WHERE owner_user_id=?) OR EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=t.id AND bl.broker_id=?)${allowedModules.includes('exchange')?" OR (t.customer_id IS NULL AND NOT EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=t.id))":''})`;
   const remScope=isAdmin?'':` AND (r.created_by_user_id=? OR r.broker_id=? OR r.forwarded_broker_id=?${allowedModules.includes('remittances')?" OR (r.broker_id IS NULL AND COALESCE(r.forwarded_broker_id,0)=0 AND r.sender_party_type='CENTER')":''})`;
   const payScope=isAdmin?'':` AND (p.customer_id IN (SELECT id FROM customers WHERE owner_user_id=?) OR p.broker_id=?${allowedModules.includes('payments')?" OR (p.customer_id IS NULL AND COALESCE(p.broker_id,0)=0)":''})`;
   const expenseScope=isAdmin?'':assignedBrokerUuid?' AND (e.broker_uuid=? OR e.owner_user_id=?)':' AND e.owner_user_id=?';
   const tradeParams:any[]=isAdmin?[]:[own,broker];
   const remParams:any[]=isAdmin?[]:[own,broker,broker];
   const payParams:any[]=isAdmin?[]:[own,broker];
   const expenseParams:any[]=isAdmin?[]:assignedBrokerUuid?[assignedBrokerUuid,own]:[own];
   const monthStart=todayKey.slice(0,7)+'-01';
   const [tradeRows,remRows,payRows,expenseRows,customerRow,brokerRow,rates,recentTrades,recentRemittances,recentPayments,recentExpenses,weekly,profitTrades,feeNet,topCustomers]=await Promise.all([
    db.getAllAsync<{direction:string;currency_code:string;count:number;amount:number}>(`SELECT t.direction,t.currency_code,COUNT(*) count,COALESCE(SUM(t.foreign_amount),0) amount FROM exchange_transactions t WHERE t.date=? AND t.currency_code=?${tradeScope} GROUP BY t.direction,t.currency_code`,todayKey,overviewCurrency,...tradeParams),
    db.getAllAsync<{direction:string;status:string;currency_code:string;count:number;amount:number}>(`SELECT r.direction,r.status,r.currency_code,COUNT(*) count,COALESCE(SUM(CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END),0) amount FROM remittances r WHERE r.date=? AND r.status<>'CANCELLED' AND r.currency_code=?${remScope} GROUP BY r.direction,r.status,r.currency_code`,todayKey,overviewCurrency,...remParams),
    db.getAllAsync<{type:string;currency_code:string;count:number;amount:number}>(`SELECT p.type,p.currency_code,COUNT(*) count,COALESCE(SUM(p.amount),0) amount FROM payments p WHERE p.date=? AND p.currency_code=?${payScope} GROUP BY p.type,p.currency_code`,todayKey,overviewCurrency,...payParams),
    db.getAllAsync<{currency_code:string;amount:number;count:number}>(`SELECT e.currency_code,COALESCE(SUM(e.amount),0) amount,COUNT(*) count FROM expenses e WHERE e.date=? AND e.currency_code=?${expenseScope} GROUP BY e.currency_code`,todayKey,overviewCurrency,...expenseParams),
    db.getFirstAsync<{count:number}>(`SELECT COUNT(*) count FROM customers c ${isAdmin?'':'WHERE c.owner_user_id=?'}`,...(isAdmin?[]:[own])),
    db.getFirstAsync<{count:number}>(`SELECT COUNT(*) count FROM brokers b ${isAdmin?'':'WHERE b.id=?'}`,...(isAdmin?[]:[broker])),
    db.getAllAsync<ExchangeRate>('SELECT currency_code,currency_name,buy_rate,sell_rate FROM exchange_rates ORDER BY currency_code'),
    db.getAllAsync<{id:number;direction:string;currency_code:string;foreign_amount:number;date:string}>(`SELECT t.id,t.direction,t.currency_code,t.foreign_amount,t.date FROM exchange_transactions t WHERE t.currency_code=?${tradeScope} ORDER BY t.date DESC,t.id DESC LIMIT 5`,overviewCurrency,...tradeParams),
    db.getAllAsync<{id:number;direction:string;sender_name:string;receiver_name:string;amount:number;currency_code:string;date:string;status:string}>(`SELECT r.id,r.direction,r.sender_name,r.receiver_name,r.amount,r.currency_code,r.date,r.status FROM remittances r WHERE r.status<>'CANCELLED' AND r.currency_code=?${remScope} ORDER BY r.date DESC,r.id DESC LIMIT 5`,overviewCurrency,...remParams),
    db.getAllAsync<{id:number;type:string;amount:number;currency_code:string;date:string}>(`SELECT p.id,p.type,p.amount,p.currency_code,p.date FROM payments p WHERE p.currency_code=?${payScope} ORDER BY p.date DESC,p.id DESC LIMIT 5`,overviewCurrency,...payParams),
    db.getAllAsync<{id:number;category:string;amount:number;currency_code:string;date:string}>('SELECT e.id,e.category,e.amount,e.currency_code,e.date FROM expenses e WHERE e.currency_code=?'+(isAdmin?'':expenseScope)+' ORDER BY e.date DESC,e.id DESC LIMIT 5',overviewCurrency,...expenseParams),
    db.getAllAsync<{day:string;amount:number}>(`SELECT t.date day,COALESCE(SUM(t.foreign_amount),0) amount FROM exchange_transactions t WHERE t.date>=date(?,'-6 day') AND t.date<=? AND t.currency_code=?${tradeScope} GROUP BY t.date ORDER BY t.date`,todayKey,todayKey,overviewCurrency,...tradeParams),
    db.getAllAsync<{id:number;direction:string;currency_code:string;counter_currency_code:string;foreign_amount:number;exchange_rate:number;date:string}>(`SELECT t.id,t.direction,t.currency_code,t.counter_currency_code,t.foreign_amount,t.exchange_rate,t.date FROM exchange_transactions t WHERE t.date<=? AND (?=1 OR t.customer_id IN (SELECT id FROM customers WHERE owner_user_id=?) OR EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=t.id AND bl.broker_id=?) OR (?=1 AND t.customer_id IS NULL AND NOT EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=t.id))) ORDER BY t.date ASC,t.id ASC`,todayKey,isAdmin?1:0,own,broker,allowedModules.includes('exchange')?1:0),
    db.getAllAsync<{currency_code:string;income:number;expense:number;net:number}>(`SELECT currency_code,SUM(income) income,SUM(expense) expense,SUM(income)-SUM(expense) net FROM (SELECT fee_currency_code currency_code,fee income,0 expense FROM remittances WHERE date>=? AND date<=? AND status='PAID' AND fee>0 ${isAdmin?'':"AND (created_by_user_id=? OR broker_id=? OR forwarded_broker_id=?)"} UNION ALL SELECT currency_code,0 income,amount expense FROM expenses WHERE date>=? AND date<=? ${isAdmin?'':assignedBrokerUuid?'AND (broker_uuid=? OR owner_user_id=?)':'AND owner_user_id=?'}) GROUP BY currency_code ORDER BY currency_code`,...(isAdmin?[monthStart,todayKey,monthStart,todayKey]:[monthStart,todayKey,own,broker,broker,monthStart,todayKey,...expenseParams])),
    db.getAllAsync<{id:number;name:string;volume:number}>(`SELECT c.id,c.name,COALESCE(SUM(x.volume),0) volume FROM customers c LEFT JOIN (SELECT customer_id,SUM(ABS(foreign_amount)) volume FROM exchange_transactions WHERE customer_id IS NOT NULL AND currency_code=? GROUP BY customer_id UNION ALL SELECT customer_id,SUM(ABS(amount)) volume FROM payments WHERE customer_id IS NOT NULL AND currency_code=? GROUP BY customer_id) x ON x.customer_id=c.id ${isAdmin?'':'WHERE c.owner_user_id=?'} GROUP BY c.id,c.name ORDER BY volume DESC LIMIT 5`,...(isAdmin?[overviewCurrency,overviewCurrency]:[overviewCurrency,overviewCurrency,own]))
   ]);
   const trades={count:tradeRows.reduce((a,x)=>a+x.count,0),buy:tradeRows.find(x=>x.direction==='BUY')?.amount||0,sell:tradeRows.find(x=>x.direction==='SELL')?.amount||0,volume:tradeRows.reduce((a,x)=>a+x.amount,0)};
   const remittances={count:remRows.reduce((a,x)=>a+x.count,0),incoming:remRows.filter(x=>x.direction==='INCOMING').reduce((a,x)=>a+x.count,0),outgoing:remRows.filter(x=>x.direction==='OUTGOING').reduce((a,x)=>a+x.count,0),pending:remRows.filter(x=>x.status==='PENDING').reduce((a,x)=>a+x.count,0)};
   const payments={received:payRows.filter(x=>x.type==='RECEIVE').reduce((s,x)=>s+x.amount,0),paid:payRows.filter(x=>x.type!=='RECEIVE').reduce((s,x)=>s+x.amount,0)};
   const expenses={amount:expenseRows.reduce((s,x)=>s+x.amount,0),count:expenseRows.reduce((s,x)=>s+x.count,0)};
   const recent=[
    ...recentTrades.map(x=>({id:'t'+x.id,title:x.direction==='BUY'?'خرید ارز':'فروش ارز',detail:money(x.foreign_amount)+' '+x.currency_code,date:x.date,target:'exchange' as ModuleKey})),
    ...recentRemittances.map(x=>({id:'r'+x.id,title:x.direction==='INCOMING'?'حواله دریافتی':'حواله ارسالی',detail:x.sender_name+' ← '+x.receiver_name+' • '+money(x.amount)+' '+x.currency_code+' • '+x.status,date:x.date,target:'remittances' as ModuleKey})),
    ...recentPayments.map(x=>({id:'p'+x.id,title:x.type==='RECEIVE'?'دریافت':'پرداخت',detail:money(x.amount)+' '+x.currency_code,date:x.date,target:'payments' as ModuleKey})),
    ...recentExpenses.map(x=>({id:'e'+x.id,title:'مصرف • '+x.category,detail:money(x.amount)+' '+x.currency_code,date:x.date,target:'expenses' as ModuleKey}))
   ].sort((a,b)=>b.date.localeCompare(a.date)||Number(b.id.slice(1))-Number(a.id.slice(1))||a.id.localeCompare(b.id)).slice(0,6);
   const fxProfit=calculateWeightedFxProfit(profitTrades,monthStart,todayKey);
   const topAccounts=topCustomers.map(x=>({id:x.id,name:x.name,volume:Number(x.volume)||0,kind:'مشتری'}));
   let cashBalances:{currency_code:string;amount:number}[]=[];let cashSourceError='';
   try{
    if(!supabase)throw new Error('برای دریافت موجودی نقد زنده، اتصال سرور لازم است.');
    if(isAdmin){const {data,error}=await supabase.rpc('get_center_cash_balance');if(error)throw error;cashBalances=(Array.isArray(data)?data:[]).map((x:any)=>({currency_code:String(x.currency_code),amount:Number(x.amount)||0}));const adjustments=await supabase.from('daily_cash_closings').select('currency_code,difference').eq('scope_type','center').is('broker_uuid',null).lte('close_date',todayKey);if(adjustments.error)throw adjustments.error;for(const adjustment of adjustments.data||[]){const target=cashBalances.find(x=>x.currency_code===adjustment.currency_code);if(target)target.amount+=Number(adjustment.difference)||0;}}
    else if(assignedBrokerUuid){const {data,error}=await supabase.rpc('get_broker_physical_cash_balances');if(error)throw error;cashBalances=(Array.isArray(data)?data:[]).filter((x:any)=>String(x.broker_uuid)===String(assignedBrokerUuid)).map((x:any)=>({currency_code:String(x.currency_code),amount:Number(x.amount)||0}));const adjustments=await supabase.from('daily_cash_closings').select('currency_code,difference').eq('scope_type','broker').eq('broker_uuid',assignedBrokerUuid).lte('close_date',todayKey);if(adjustments.error)throw adjustments.error;for(const adjustment of adjustments.data||[]){const target=cashBalances.find(x=>x.currency_code===adjustment.currency_code);if(target)target.amount+=Number(adjustment.difference)||0;}}
    else throw new Error('شناسهٔ صراف برای دریافت موجودی مشخص نیست.');
   }catch(e){cashSourceError=e instanceof Error?e.message:'موجودی نقد دریافت نشد.';}
   setSnapshot({trades,remittances,payments,expenses,customers:customerRow?.count||0,brokers:brokerRow?.count||0,rates,recent,weekly,fxProfit,feeNet,topAccounts,cashBalances,cashSourceError});
  }catch(e){setLoadError('بارگذاری داشبورد انجام نشد: '+(e instanceof Error?e.message:'خطای نامشخص'));}
  finally{setLoading(false);}
 },[db,todayKey,isAdmin,currentUserId,assignedBrokerId,assignedBrokerUuid,allowedModules,overviewCurrency]);
 useEffect(()=>{load();const timer=setInterval(()=>{if(AppState.currentState==='active')load();},30000);return()=>clearInterval(timer);},[load]);
 const maxWeekly=Math.max(1,...snapshot.weekly.map(x=>x.amount));
 const statCard=(title:string,value:string,sub:string,icon:string,color:string,target:ModuleKey)=><Card mode="contained" onPress={()=>onOpen(target)} style={{width:'48%',flexGrow:1,backgroundColor:colors.surface,borderRadius:16,borderWidth:1,borderColor:colors.outline}}><Card.Content style={{minHeight:120,padding:13,gap:8}}><View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}><View style={{width:36,height:36,borderRadius:12,backgroundColor:color+'30',alignItems:'center',justifyContent:'center'}}><Icon source={icon} size={22} color={color}/></View><Text style={{color:colors.muted,fontSize:12,textAlign:'right',flex:1,marginRight:8}}>{title}</Text></View><Text style={{color:color,fontSize:22,fontWeight:'800',textAlign:'right'}}>{value}</Text><Text style={{color:colors.muted,fontSize:10,textAlign:'right'}}>{sub}</Text></Card.Content></Card>;
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.Content title="داشبورد" titleStyle={styles.appbarTitle}/><Appbar.Action icon="refresh" onPress={load} iconColor={colors.text}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:12,paddingBottom:34,gap:14}}>
   <Surface style={{backgroundColor:'#0B1919',borderRadius:18,padding:15,borderWidth:1,borderColor:colors.outline,gap:9}}>
    <Text style={{color:colors.secondary,textAlign:'right',fontWeight:'800'}}>نمای کلی امروز • {dateBoth(todayKey)}</Text>
    <View style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center'}}><Text style={{color:colors.text,fontSize:25,fontWeight:'800'}}>{money(snapshot.trades.volume)+' '+overviewCurrency}</Text><Text style={{color:colors.muted,fontSize:11}}>حجم معاملات ارز</Text></View>
    <Text style={{color:colors.muted,textAlign:'right',fontSize:10}}>نمایش مبلغ به ارز:</Text>
    <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:7}}>
     <Chip selected={overviewCurrency==='AFN'} onPress={()=>setOverviewCurrency('AFN')}>AFN</Chip>
     {snapshot.rates.map(rate=><Chip key={rate.currency_code} selected={overviewCurrency===rate.currency_code} onPress={()=>setOverviewCurrency(rate.currency_code)}>{rate.currency_code}</Chip>)}
    </View>
    <Text style={{color:colors.muted,textAlign:'right',fontSize:10}}>فقط معاملات ثبت‌شده با ارز انتخاب‌شده در آمار نمایش داده می‌شوند؛ هیچ مبلغی تبدیل نمی‌شود.</Text>
    <Text style={{color:colors.muted,textAlign:'right',fontSize:11}}>{loading?'در حال دریافت اطلاعات…':'آمار از اطلاعات ثبت‌شده همین برنامه'}</Text>
   </Surface>
   {!!loadError&&<Text style={{color:'#FF9B9B',textAlign:'right'}}>{loadError}</Text>}
   <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:10}}>
    {statCard('مجموع خرید و فروش',String(snapshot.trades.count),'حجم: '+money(snapshot.trades.volume)+' '+overviewCurrency,'swap-horizontal',colors.cyan,'exchange')}
    {statCard('حواله‌های امروز',String(snapshot.remittances.count),'وارده: '+snapshot.remittances.incoming+' • صادره: '+snapshot.remittances.outgoing,'send',colors.violet,'remittances')}
    {statCard('دریافت و پرداخت',money(snapshot.payments.received+snapshot.payments.paid),'دریافت: '+money(snapshot.payments.received)+' • پرداخت: '+money(snapshot.payments.paid),'cash-multiple',colors.green,'payments')}
    {statCard('مصارف امروز',money(snapshot.expenses.amount),snapshot.expenses.count+' مصرف ثبت‌شده','receipt-text-outline',colors.orange,'expenses')}
    {statCard('مجموع مشتریان',String(snapshot.customers),'مشاهده فهرست مشتریان','account-group-outline',colors.teal,'customers')}
    {statCard('مجموع صراف‌ها',String(snapshot.brokers),'مشاهده حساب صراف‌ها','bank-outline',colors.blue,'brokers')}
   </View>
   <Surface style={{backgroundColor:'#0B1515',borderRadius:17,padding:15,borderWidth:1,borderColor:colors.outline,gap:12}}>
    <View style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center'}}><Text style={{color:colors.text,fontWeight:'800'}}>تحلیل معاملات هفته</Text><Text style={{color:colors.muted,fontSize:10}}>{'حجم معاملات به '+overviewCurrency}</Text></View>
    <View style={{height:150,flexDirection:'row-reverse',alignItems:'flex-end',justifyContent:'space-around',gap:7,paddingTop:12}}>
     {Array.from({length:7},(_,i)=>{const day=snapshot.weekly.find(x=>x.day===new Date(new Date(todayKey+'T12:00:00').getTime()-(6-i)*86400000).toISOString().slice(0,10));const amount=day?.amount||0;return <View key={i} style={{flex:1,alignItems:'center',justifyContent:'flex-end',height:'100%',gap:5}}><Text style={{color:colors.muted,fontSize:8}}>{amount?money(amount):''}</Text><View style={{height:Math.max(4,112*amount/maxWeekly),width:'78%',backgroundColor:colors.teal,borderTopLeftRadius:5,borderTopRightRadius:5}}/><Text style={{color:colors.muted,fontSize:9}}>{['ش','ی','د','س','چ','پ','ج'][i]}</Text></View>;})}
    </View>
    <Button compact mode="text" onPress={()=>onOpen('reports')} textColor={colors.secondary}>مشاهده گزارش کامل</Button>
   </Surface>
   <Surface style={{backgroundColor:'#0B1515',borderRadius:17,padding:15,borderWidth:1,borderColor:colors.outline,gap:10}}>
    <View style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center'}}><Text style={{color:colors.text,fontWeight:'800'}}>آخرین معاملات و فعالیت‌ها</Text><Button compact mode="text" onPress={()=>onOpen('activity')} textColor={colors.secondary}>مشاهده همه</Button></View>
    {snapshot.recent.length===0?<Text style={{color:colors.muted,textAlign:'center',padding:18}}>هنوز معامله یا فعالیتی ثبت نشده است.</Text>:snapshot.recent.map(item=><Card key={item.id} mode="contained" onPress={()=>onOpen(item.target)} style={{backgroundColor:colors.surface2,borderRadius:10}}><Card.Content style={{paddingVertical:10,gap:4}}><Text style={{color:colors.text,textAlign:'right',fontWeight:'700'}}>{item.title}</Text><Text style={{color:colors.muted,textAlign:'right',fontSize:11}}>{item.detail}</Text><Text style={{color:colors.muted,textAlign:'right',fontSize:10}}>{dateBoth(item.date)}</Text></Card.Content></Card>)}
   </Surface>
   <Surface style={{backgroundColor:'#0B1515',borderRadius:17,padding:15,borderWidth:1,borderColor:colors.outline,gap:10}}>
    <Text style={{color:colors.text,fontWeight:'800',textAlign:'right'}}>سود و زیان واقعی</Text>
    <Text style={{color:colors.muted,fontSize:10,textAlign:'right'}}>از آغاز ماه جاری تا امروز؛ سود معاملات ارز با روش میانگین موزون و جدا از کارمزد حواله محاسبه می‌شود.</Text>
    {snapshot.fxProfit.length===0&&snapshot.feeNet.length===0?<Text style={{color:colors.muted,textAlign:'center'}}>در این بازه سود یا کارمزد قابل محاسبه ثبت نشده است.</Text>:<>
     {snapshot.fxProfit.filter(x=>x.counter_currency_code===overviewCurrency).map(x=><View key={'fxp-'+x.currency_code+'-'+x.counter_currency_code} style={{flexDirection:'row-reverse',justifyContent:'space-between',paddingVertical:5}}><Text style={{color:colors.muted}}>{x.currency_code}/{x.counter_currency_code}</Text><Text style={{color:x.profit>=0?colors.green:'#FF9B9B',fontWeight:'700'}}>{x.profit<0?'زیان ':'سود '}{money(Math.abs(x.profit))} {x.counter_currency_code}</Text></View>)}
     {snapshot.feeNet.filter(x=>x.currency_code===overviewCurrency).map(x=><View key={'fee-'+x.currency_code} style={{flexDirection:'row-reverse',justifyContent:'space-between',paddingVertical:5}}><Text style={{color:colors.muted}}>کارمزد پس از مصرف • {x.currency_code}</Text><Text style={{color:x.net>=0?colors.green:'#FF9B9B',fontWeight:'700'}}>{money(x.net)} {x.currency_code}</Text></View>)}
    </>}
   </Surface>
   <Surface style={{backgroundColor:'#0B1515',borderRadius:17,padding:15,borderWidth:1,borderColor:colors.outline,gap:10}}>
    <View style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center'}}><Text style={{color:colors.text,fontWeight:'800'}}>بهترین حساب‌ها بر اساس حجم فعالیت</Text><Button compact mode="text" onPress={()=>onOpen('parties')} textColor={colors.secondary}>مشاهده همه</Button></View>
    {snapshot.topAccounts.length===0?<Text style={{color:colors.muted,textAlign:'center'}}>هنوز فعالیتی برای رتبه‌بندی حساب‌ها ثبت نشده است.</Text>:snapshot.topAccounts.map((x,i)=><View key={x.id} style={{flexDirection:'row-reverse',justifyContent:'space-between',paddingVertical:6,borderBottomWidth:1,borderBottomColor:colors.outline}}><Text style={{color:colors.text}}>{i+1}. {x.name}</Text><Text style={{color:colors.secondary,fontWeight:'700'}}>{money(x.volume)} {overviewCurrency}</Text></View>)}
    <Text style={{color:colors.muted,textAlign:'right',fontSize:10}}>رتبه‌بندی بر اساس حجم ثبت‌شدهٔ خرید و فروش و دریافت‌وپرداخت مشتریان است، نه میزان سود یا اعتبار حساب.</Text>
   </Surface>
   <Surface style={{backgroundColor:'#0B1515',borderRadius:17,padding:15,borderWidth:1,borderColor:colors.outline,gap:9}}>
    <View style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center'}}><Text style={{color:colors.text,textAlign:'right',fontWeight:'800'}}>بیلانس نقد واقعی</Text><Button compact mode="text" onPress={()=>onOpen('balance')} textColor={colors.secondary}>جزئیات بیلانس</Button></View>
    {snapshot.cashBalances.length===0?<Text style={{color:colors.muted,textAlign:'right',fontSize:11}}>{snapshot.cashSourceError||'موجودی نقد دریافت نشد.'}</Text>:snapshot.cashBalances.slice().sort((a,b)=>a.currency_code.localeCompare(b.currency_code)).map(item=><View key={item.currency_code} style={{flexDirection:'row-reverse',justifyContent:'space-between',paddingVertical:5}}><Text style={{color:colors.muted}}>{item.currency_code}</Text><Text style={{color:colors.text,fontWeight:'700'}}>{money(item.amount)} {item.currency_code}</Text></View>)}
   </Surface>
   <Text style={{color:colors.muted,textAlign:'center',fontSize:10}}>آخرین تازه‌سازی: {timeOnly(new Date().toISOString())}</Text>
  </ScrollView>
 </View>;
}

function Dashboard({ onOpen, scrollY, onScrollYChange, isAdmin, allowedModules, userName, serverOnline }: { onOpen: (key: ModuleKey) => void; scrollY: number; onScrollYChange: (y: number) => void; isAdmin: boolean; allowedModules: ModuleKey[]; userName:string; serverOnline:boolean }) {
  const scrollRef=useRef<React.ElementRef<typeof RNScrollView>|null>(null);
  const signOut=useContext(AuthActionsContext);
  useEffect(()=>{const frame=requestAnimationFrame(()=>scrollRef.current?.scrollTo({y:scrollY,animated:false}));return()=>cancelAnimationFrame(frame);},[]);
  return (
    <ScrollView ref={scrollRef} onScroll={(event:{nativeEvent:{contentOffset:{y:number}}})=>onScrollYChange(event.nativeEvent.contentOffset.y)} scrollEventThrottle={100} contentContainerStyle={styles.dashboard}>
      <Surface style={styles.hero} elevation={2}>
        <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',gap:10}}>
          <View style={{flex:1,alignItems:'flex-end',gap:5}}>
            <View style={{flexDirection:'row-reverse',alignItems:'center',gap:8}}>
              <Avatar.Text size={42} label={(userName.trim().slice(0,1)||'؟').toLocaleUpperCase()} style={{backgroundColor:colors.primary}} color="#FFFFFF"/>
              <View style={{flex:1,alignItems:'flex-end'}}>
                <Text variant="titleMedium" style={{color:colors.text,fontWeight:'700'}}>{userName||'کاربر'}</Text>
                <Text style={{color:colors.muted,fontSize:11}}>{isAdmin?'مدیر اصلی':'کارمند'}</Text>
              </View>
            </View>
            <Chip compact icon={serverOnline?'cloud-check':'cloud-off-outline'} style={{backgroundColor:serverOnline?'#145B49':'#654B20'}} textStyle={{color:'#FFFFFF'}}>{serverOnline?'متصل به سرور':'بدون اتصال به سرور'}</Chip>
          </View>
          <View style={{alignItems:'center',gap:2}}>
            <IconButton icon="cog" mode="contained" containerColor={colors.surface2} size={23} iconColor={colors.text} onPress={()=>onOpen('settings')} accessibilityLabel={activeLanguage==='en'?'Settings':'تنظیمات'}/>
            <Text style={{fontSize:10,color:colors.muted}}>تنظیمات</Text>
          </View>
          <View style={{alignItems:'center',gap:2}}>
            <IconButton icon="bell-badge-outline" mode="contained" containerColor={colors.surface2} size={23} iconColor={colors.secondary} onPress={()=>onOpen('reminders')} accessibilityLabel="اعلان‌ها"/>
            <Text style={{fontSize:10,color:colors.muted}}>اعلان‌ها</Text>
          </View>
          <View style={{alignItems:'center',gap:2}}>
            <IconButton icon="logout" mode="contained" containerColor={colors.surface2} size={23} iconColor={colors.orange} onPress={()=>Alert.alert('خروج از حساب','آیا می‌خواهید از حساب کاربری خارج شوید؟',[{text:'انصراف',style:'cancel'},{text:'خروج',style:'destructive',onPress:()=>signOut?.()}])} accessibilityLabel="خروج"/>
            <Text style={{fontSize:10,color:colors.muted}}>خروج</Text>
          </View>
        </View>
      </Surface>

      <View style={styles.grid}>
        {(isAdmin?menuItems.filter(item=>item.key!=='settings'):[...menuItems.filter(item=>{
          if(item.key==='assistant')return false;
          if(['inbox','devices','employees','settings'].includes(item.key))return false;
          if(item.key==='parties')return allowedModules.some(key=>['parties','customers','brokers'].includes(key));
          if(item.key==='reportCenter')return allowedModules.some(key=>['reportCenter','reports','activity','reminders'].includes(key));
          if(item.key==='settings')return allowedModules.some(key=>['settings','backup','pinSettings','support','appearance'].includes(key));
          return allowedModules.includes(item.key);
        }),...(allowedModules.includes('pinSettings')?[{key:'pinSettings' as ModuleKey,title:'قفل و رمز PIN',icon:'shield-lock-outline',color:colors.blue,description:'تغییر رمز و قفل برنامه'}]:[]),...(allowedModules.includes('support')?[{key:'support' as ModuleKey,title:'پشتیبانی',icon:'lifebuoy',color:colors.green,description:'راهنما و دریافت کمک'}]:[])]).map(item => (
          <Card key={item.key} mode="contained" style={[styles.menuCard, { backgroundColor: item.color }]} onPress={() => onOpen(item.key)}>
            <Card.Content style={styles.menuContent}>
              <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',width:'100%',gap:6}}>
                <View style={{flex:1,alignItems:'flex-end',minWidth:0}}><PaperText variant="titleMedium" style={{color:'#FFFFFF',textAlign:'right',flexShrink:1,fontWeight:'800'}}>{item.title}</PaperText></View>
                <View style={styles.iconBubble}><Icon source={item.icon} size={32} color="#FFFFFF" /></View>
              </View>
            </Card.Content>
          </Card>
        ))}
      </View>

      
    </ScrollView>
  );
}

function DateField({label,value,onChange,optional=false}:{label:string;value:string;onChange:(value:string)=>void;optional?:boolean}) {
 const [open,setOpen]=useState(false);
 const parsed=useMemo(()=>{
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value||'');
  if(m){const d=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]),12);if(d.getFullYear()===Number(m[1])&&d.getMonth()===Number(m[2])-1&&d.getDate()===Number(m[3]))return d;}
  const now=new Date();return new Date(now.getFullYear(),now.getMonth(),now.getDate(),12);
 },[value]);
 const format=(d:Date)=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 return <View style={{marginBottom:10,gap:6}}>
  <Text style={{color:colors.muted,textAlign:'right'}}>{label}</Text>
  <View style={{flexDirection:'row-reverse',alignItems:'center',gap:8}}>
   <Button mode="outlined" icon="calendar-month" onPress={()=>setOpen(true)} style={{flex:1}}>{value||'انتخاب تاریخ'}</Button>
   {optional&&!!value&&<Button compact mode="text" onPress={()=>onChange('')}>پاک‌کردن تاریخ</Button>}
  </View>
  {open&&<DateTimePicker value={parsed} mode="date" display={Platform.OS==='ios'?'spinner':'default'} onChange={(event:any,date?:Date)=>{if(Platform.OS!=='ios')setOpen(false);if(event?.type==='set'&&date)onChange(format(date));}} />}
  {open&&Platform.OS==='ios'&&<Button mode="contained" onPress={()=>setOpen(false)}>تأیید تاریخ</Button>}
 </View>;
}

type CustomerBalance = { currency_code: string; balance: number };
type CustomerEntry = { id: number; currency_code: string; amount: number; description: string | null; date: string; tracking_number: string; source: string; extra:string|null; balance_after:number };
type AggregateBalanceRow = { id:number; name:string; amount:number };
type AggregateTransactionRow = { id:number; accountName:string; date:string; description:string|null; amount:number; currency_code:string; source:string };
function AggregateBalanceDialog({visible,title,currency,rows,transactions,onDismiss,onSelect}:{visible:boolean;title:string;currency:string;rows:AggregateBalanceRow[];transactions:AggregateTransactionRow[];onDismiss:()=>void;onSelect:(id:number)=>void}) {
 const money=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2});
 return <Portal><Dialog visible={visible} onDismiss={onDismiss} style={{borderRadius:18}}>
  <Dialog.Title style={{textAlign:'right'}}>{title} • {currencyFa(currency)}</Dialog.Title>
  <Dialog.Content><Text style={{textAlign:'right',color:'#9CA3AF',marginBottom:8}}>مانده خالص هر حساب در بالا آمده و ریز تمام گردش‌های همان حساب در ادامه نمایش داده می‌شود.</Text>
   <ScrollView style={{maxHeight:420}}>{rows.length===0?<Text style={{textAlign:'center',padding:18,color:'#9CA3AF'}}>موردی برای نمایش نیست.</Text>:rows.map(row=><Pressable key={row.id} onPress={()=>onSelect(row.id)} style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',paddingVertical:12,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'#64748B'}}>
    <View style={{flex:1,alignItems:'flex-end',marginLeft:12}}><Text style={{color:'#F3F4F6',fontWeight:'700'}}>{row.name}</Text><Text style={{color:'#9CA3AF',fontSize:11}}>مشاهده گردش‌های حساب</Text></View><Text style={{color:'#70DDB6',fontWeight:'800'}}>{money(row.amount)} {currency}</Text>
   </Pressable>)}</ScrollView><Divider style={{marginVertical:10}}/><Text style={{textAlign:'right',fontWeight:'800',marginBottom:6}}>ریز تمام گردش‌ها ({transactions.length})</Text><ScrollView style={{maxHeight:300}}>{transactions.length===0?<Text style={{textAlign:'center',padding:12,color:'#9CA3AF'}}>گردشی برای نمایش نیست.</Text>:transactions.map((tx,index)=><View key={tx.source+'-'+tx.id+'-'+index} style={{paddingVertical:8,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'#64748B'}}><Text style={{textAlign:'right',fontWeight:'700',color:'#F3F4F6'}}>{tx.accountName} • {tx.description||tx.source||'گردش حساب'}</Text><Text style={{textAlign:'right',fontSize:11,color:'#9CA3AF'}}>{tx.date} • {tx.source} • {tx.currency_code}</Text><Text style={{textAlign:'right',fontWeight:'800',color:tx.amount<0?'#FF9B9B':'#70DDB6'}}>{tx.amount<0?'−':'+'}{money(Math.abs(tx.amount))} {tx.currency_code}</Text></View>)}</ScrollView><Text style={{textAlign:'right',marginTop:10,fontWeight:'700'}}>جمع مانده خالص حساب‌ها: {money(rows.reduce((sum,row)=>sum+row.amount,0))} {currency} • تعداد حساب‌ها: {rows.length}</Text>
  </Dialog.Content><Dialog.Actions><Button onPress={onDismiss}>بستن</Button></Dialog.Actions>
 </Dialog></Portal>;
}
function CustomersScreen({ onBack,isEmployee=false,currentUserId=null,ownerFilterUserId=null,ownerFilterResolved=true,brokerUuid=null,localBrokerId=null,assignedBrokerId=null,showManagerData=true }: { onBack: () => void; isEmployee?:boolean; currentUserId?:string|null; ownerFilterUserId?:string|null; ownerFilterResolved?:boolean; brokerUuid?:string|null; localBrokerId?:number|null; assignedBrokerId?:number|null; showManagerData?:boolean }) {
 const db=useSQLiteContext();
 const syncNow=useContext(CloudSyncContext);
 const legacyPhotoMigration=useRef(false);
 const [customers,setCustomers]=useState<Customer[]>([]);
 const [balances,setBalances]=useState<Record<number,CustomerBalance[]>>({});
 const [query,setQuery]=useState(''); const [searchOpen,setSearchOpen]=useState(false); const [balancesExpanded,setBalancesVisible]=useState(true); const [selected,setSelected]=useState<Customer|null>(null); const [shareFormatOpen,setShareFormatOpen]=useState(false); const [aggregateSelection,setAggregateSelection]=useState<{kind:'claim'|'debt';currency:string}|null>(null); const [aggregateTransactions,setAggregateTransactions]=useState<AggregateTransactionRow[]>([]); const [customerScope,setCustomerScope]=useState<'mine'|'center'|'all'|'employees'>(isEmployee?'mine':'all');
 const [addOpen,setAddOpen]=useState(false); const [entryOpen,setEntryOpen]=useState(false);
 const [editOpen,setEditOpen]=useState(false); const [editName,setEditName]=useState(''); const [editPhone,setEditPhone]=useState(''); const [editAddress,setEditAddress]=useState(''); const [editDueDate,setEditDueDate]=useState('');
 const [name,setName]=useState(''); const [phone,setPhone]=useState(''); const [address,setAddress]=useState(''); const [dueDate,setDueDate]=useState('');
 const [currency,setCurrency]=useState('AFN'); const [amount,setAmount]=useState(''); const [kind,setKind]=useState<'OWES_US'|'WE_OWE'>('OWES_US'); const [note,setNote]=useState('');
 const [entries,setEntries]=useState<CustomerEntry[]>([]);
 const [transferOpen,setTransferOpen]=useState(false);
 const [transferFrom,setTransferFrom]=useState(0); const [transferTo,setTransferTo]=useState(0); const [transferAmount,setTransferAmount]=useState(''); const [transferCurrency,setTransferCurrency]=useState('AFN'); const [transferNote,setTransferNote]=useState(''); const [transferSaving,setTransferSaving]=useState(false);
 const saveCustomerTransfer=async()=>{if(isEmployee)return;const n=Number(transferAmount.replace(/,/g,''));const from=customers.find(x=>x.id===transferFrom),to=customers.find(x=>x.id===transferTo);if(!from||!to||from.id===to.id||!Number.isFinite(n)||n<=0){Alert.alert('اطلاعات ناقص','مبدأ، مقصد متفاوت و مبلغ معتبر را انتخاب کنید.');return;}setTransferSaving(true);try{const d=today();await db.withTransactionAsync(async()=>{await db.runAsync('INSERT INTO customer_manual_ledger(customer_id,currency_code,amount,description,date) VALUES(?,?,?,?,?)',from.id,transferCurrency,-n,'انتقال به '+to.name+(transferNote.trim()?' • '+transferNote.trim():''),d);await db.runAsync('INSERT INTO customer_manual_ledger(customer_id,currency_code,amount,description,date) VALUES(?,?,?,?,?)',to.id,transferCurrency,n,'انتقال از '+from.name+(transferNote.trim()?' • '+transferNote.trim():''),d);});setTransferOpen(false);setTransferAmount('');setTransferNote('');await load();Alert.alert('انجام شد','انتقال مشتری به مشتری ثبت شد.');}catch(e){Alert.alert('خطا','انتقال ثبت نشد: '+(e instanceof Error?e.message:'خطای ناشناخته'));}finally{setTransferSaving(false);}};
 const [selectedEntry,setSelectedEntry]=useState<CustomerEntry|null>(null); const [saving,setSaving]=useState(false);
 const [customerPaymentEdit,setCustomerPaymentEdit]=useState<{id:number;type:'RECEIVE'|'PAY';amount:string;currency_code:string;date:string;note:string}|null>(null);
 const [customerPaymentSaving,setCustomerPaymentSaving]=useState(false);
 const [editingManualEntryId,setEditingManualEntryId]=useState<number|null>(null);
 const [editingManualCashPaymentId,setEditingManualCashPaymentId]=useState<number|null>(null);
 const [entryDate,setEntryDate]=useState(today());


 useEffect(()=>{const sub=BackHandler.addEventListener('hardwareBackPress',()=>{if(selected){setSelected(null);return true;}return false;});return()=>sub.remove();},[selected]);
 const uploadCustomerPhoto=async(customerId:number,uri:string,ext:string)=>{if(!supabase)throw new Error('اتصال سرور برقرار نیست.');const link=await db.getFirstAsync<{remote_id:string}>('SELECT remote_id FROM cloud_sync_links WHERE source_table=\'customers\' AND local_id=?',String(customerId));if(!link?.remote_id)throw new Error('شناسه مرکزی مشتری پیدا نشد؛ یک بار همگام‌سازی را اجرا کنید.');const response=await fetch(uri);if(!response.ok)throw new Error('خواندن فایل عکس ناموفق بود.');const body=await response.arrayBuffer();const cleanExt=ext.toLowerCase()==='jpeg'?'jpg':ext.toLowerCase();const mime=cleanExt==='png'?'image/png':cleanExt==='webp'?'image/webp':'image/jpeg';const path='customers/'+link.remote_id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+cleanExt;const {error}=await supabase.storage.from('customer-photos').upload(path,body,{contentType:mime,upsert:false});if(error)throw error;return path;};
 const setCustomerPhoto=async()=>{if(!selected||(isEmployee&&selected.owner_user_id!==currentUserId))return;try{const p=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:0.85});if(p.canceled||!p.assets?.[0])return;const asset=p.assets[0];const ext=(asset.fileName?.split('.').pop()||asset.uri.split('?')[0].split('.').pop()||'jpg').replace(/[^a-zA-Z0-9]/g,'')||'jpg';if(syncNow)await syncNow();const path=await uploadCustomerPhoto(selected.id,asset.uri,ext);await db.runAsync('UPDATE customers SET image_path=? WHERE id=?'+(isEmployee?' AND owner_user_id=?':''),...(isEmployee?[path,selected.id,currentUserId]:[path,selected.id]));await syncNow?.();const {data,error}=await supabase!.storage.from('customer-photos').createSignedUrl(path,3600);if(error)throw error;setSelected({...selected,image_path:data.signedUrl});await load();Alert.alert('ثبت شد','عکس پروفایل مشتری در سرور ذخیره شد و با دستگاه‌های مجاز همگام می‌شود.');}catch(e){Alert.alert('خطا','عکس پروفایل ذخیره نشد: '+(e instanceof Error?e.message:'خطای نامشخص'));}};
 const load=useCallback(async()=>{
  // Keep this duplicate-source exclusion consistent across every customer balance/history projection.
  // اصلاح مانده حواله‌های ورودی قدیمی: مشتری گیرنده باید مبلغ و ارز پرداختی مقصد را بگیرد.
  await db.runAsync(`UPDATE customer_ledger SET currency_code=(SELECT payment_currency_code FROM remittances r WHERE r.id=customer_ledger.remittance_id), amount=(SELECT payment_amount FROM remittances r WHERE r.id=customer_ledger.remittance_id), description='مبلغ حواله دریافتی (مقصد)' WHERE description LIKE 'مبلغ حواله دریافتی%' AND remittance_id IN (SELECT id FROM remittances WHERE direction='INCOMING' AND payment_amount>0) AND customer_id IN (SELECT receiver_customer_id FROM remittances WHERE id=customer_ledger.remittance_id) AND (?=0 OR customer_id IN (SELECT id FROM customers WHERE owner_user_id=?)) AND (currency_code IS NOT (SELECT payment_currency_code FROM remittances r WHERE r.id=customer_ledger.remittance_id) OR amount IS NOT (SELECT payment_amount FROM remittances r WHERE r.id=customer_ledger.remittance_id) OR description IS NOT 'مبلغ حواله دریافتی (مقصد)')`,isEmployee?1:0,currentUserId||'');
  let customerSql='SELECT id,name,phone,address,image_path,owner_user_id,broker_uuid,local_broker_id,due_date FROM customers';let customerParams:(string|number)[]=[];if(brokerUuid||localBrokerId){const clauses:string[]=[];if(brokerUuid){clauses.push('broker_uuid=?');customerParams.push(brokerUuid);}if(localBrokerId){clauses.push('local_broker_id=?');customerParams.push(localBrokerId);}customerSql+=' WHERE ('+clauses.join(' OR ')+')';}else if(ownerFilterUserId){customerSql+=' WHERE owner_user_id=?';customerParams=[ownerFilterUserId];}else if(isEmployee){customerSql+=showManagerData?' WHERE owner_user_id=? OR (owner_user_id IS NULL AND broker_uuid IS NULL AND local_broker_id IS NULL)':' WHERE owner_user_id=?';customerParams=[currentUserId||''];}let customerRows=await db.getAllAsync<Customer>(customerSql+' ORDER BY id DESC',...customerParams);if(brokerUuid){const directoryBroker=await db.getFirstAsync<{name:string}>('SELECT name FROM broker_directory_cache WHERE broker_uuid=?',brokerUuid);const brokerName=String(directoryBroker?.name||'').trim().replace(/\s+/g,' ').toLocaleLowerCase();if(brokerName)customerRows=customerRows.map(row=>String(row.name||'').trim().replace(/\s+/g,' ').toLocaleLowerCase()===brokerName?{...row,name:'مرکز'}:row);}if(isEmployee&&assignedBrokerId){const assigned=await db.getFirstAsync<{name:string;phone:string|null}>('SELECT name,phone FROM brokers WHERE id=?',assignedBrokerId);const brokerName=String(assigned?.name||'').trim().replace(/\s+/g,' ').toLocaleLowerCase();const brokerPhone=String(assigned?.phone||'').replace(/\D/g,'');if(brokerName)customerRows=customerRows.map(row=>{const sameName=String(row.name||'').trim().replace(/\s+/g,' ').toLocaleLowerCase()===brokerName;const rowPhone=String(row.phone||'').replace(/\D/g,'');return sameName&&(!brokerPhone||!rowPhone||rowPhone===brokerPhone)?{...row,name:'مرکز'}:row;});}
  if(!isEmployee&&!legacyPhotoMigration.current){
   legacyPhotoMigration.current=true;await syncNow?.();
   // Re-read the broker-scoped customer list after sync: the first query may run before cloud customers are pulled into SQLite.
   customerRows=await db.getAllAsync<Customer>(customerSql+' ORDER BY id DESC',...customerParams);let migrated=false;
   for(const row of customerRows){if(!row.image_path||row.image_path.startsWith('customers/'))continue;try{const info=await FileSystem.getInfoAsync(row.image_path);if(!info.exists)continue;const ext=row.image_path.split('?')[0].split('.').pop()||'jpg';const remotePath=await uploadCustomerPhoto(row.id,row.image_path,ext);await db.runAsync('UPDATE customers SET image_path=? WHERE id=?',remotePath,row.id);migrated=true;}catch(e){console.warn('customer photo migration',row.id,e);}}
   if(migrated)await syncNow?.();
  }
  const visibleCustomers=await Promise.all(customerRows.map(async row=>{if(!row.image_path)return row;if(!row.image_path.startsWith('customers/'))return isEmployee?{...row,image_path:null}:row;if(!supabase)return {...row,image_path:null};try{const {data,error}=await supabase.storage.from('customer-photos').createSignedUrl(row.image_path,3600);return error?{...row,image_path:null}:{...row,image_path:data.signedUrl};}catch{return {...row,image_path:null};}}));
  setCustomers(visibleCustomers);setSelected(previous=>previous?visibleCustomers.find(x=>x.id===previous.id)||previous:previous);
  const rows=await db.getAllAsync<CustomerBalance & {customer_id:number}>(`SELECT customer_id,currency_code,SUM(amount) balance FROM (
   SELECT customer_id,currency_code,amount FROM customer_manual_ledger
   UNION ALL SELECT customer_id,currency_code,amount FROM customer_ledger
   UNION ALL SELECT customer_id,COALESCE(counter_currency_code,'AFN'),CASE WHEN direction='BUY' THEN afn_amount ELSE -afn_amount END FROM exchange_transactions WHERE customer_id IS NOT NULL
   UNION ALL SELECT p.customer_id,p.currency_code,CASE WHEN p.type='RECEIVE' THEN p.amount ELSE -p.amount END FROM payments p WHERE p.customer_id IS NOT NULL AND NOT (p.type='RECEIVE' AND EXISTS (SELECT 1 FROM exchange_transactions t WHERE t.customer_id=p.customer_id AND t.direction='BUY' AND t.currency_code=p.currency_code AND ABS(t.foreign_amount-p.amount)<0.000001 AND date(t.date) BETWEEN date(p.date,'-1 day') AND date(p.date,'+1 day')))
   UNION ALL SELECT CASE WHEN direction='OUTGOING' THEN sender_customer_id ELSE receiver_customer_id END,CASE WHEN direction='OUTGOING' THEN currency_code ELSE payment_currency_code END,CASE WHEN direction='OUTGOING' THEN -amount ELSE payment_amount END FROM remittances r WHERE r.status<>'CANCELLED' AND ((direction='OUTGOING' AND sender_customer_id>0) OR (direction='INCOMING' AND receiver_customer_id>0)) AND NOT EXISTS(SELECT 1 FROM customer_ledger l WHERE l.remittance_id=r.id AND l.customer_id=CASE WHEN r.direction='OUTGOING' THEN r.sender_customer_id ELSE r.receiver_customer_id END AND l.description LIKE 'مبلغ حواله%')
   UNION ALL SELECT sender_customer_id,fee_currency_code,-fee FROM remittances r WHERE r.status<>'CANCELLED' AND direction='OUTGOING' AND sender_customer_id>0 AND fee>0 AND NOT EXISTS(SELECT 1 FROM customer_ledger l WHERE l.remittance_id=r.id AND l.customer_id=r.sender_customer_id AND l.description LIKE 'کارمزد%')
  ) GROUP BY customer_id,currency_code`);
  const g:Record<number,CustomerBalance[]>={}; rows.forEach(x=>{(g[x.customer_id]??=[]).push({currency_code:x.currency_code,balance:x.balance});}); setBalances(g);
 },[db,isEmployee,currentUserId,ownerFilterUserId,brokerUuid,localBrokerId,assignedBrokerId,showManagerData]);
 const loadEntries=useCallback(async(id:number)=>db.getAllAsync<CustomerEntry>(`SELECT *,SUM(amount) OVER(PARTITION BY currency_code ORDER BY date,id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) balance_after FROM (
  SELECT id,currency_code,amount,description,date,'' tracking_number,'دستی' source,COALESCE(description,'') extra FROM customer_manual_ledger WHERE customer_id=?
  UNION ALL SELECT l.id+100000000,l.currency_code,l.amount,l.description,l.date,COALESCE(r.tracking_number,'') tracking_number,'حواله' source,COALESCE(r.sender_name,'')||' ← '||COALESCE(r.receiver_name,'')||' • شهر مبدا: '||COALESCE(r.source_city,'')||' • شهر مقصد: '||COALESCE(r.destination_city,'')||' • مبلغ مقصد: '||COALESCE(r.payment_amount,0)||' '||COALESCE(r.payment_currency_code,'')||' • کارمزد: '||COALESCE(r.fee,0)||' '||COALESCE(r.fee_currency_code,'')||' • وضعیت: '||COALESCE(r.status,'')||' • یادداشت: '||COALESCE(r.note,'') extra FROM customer_ledger l LEFT JOIN remittances r ON r.id=l.remittance_id WHERE l.customer_id=?
  UNION ALL SELECT t.id+250000000,COALESCE(t.counter_currency_code,'AFN'),CASE WHEN t.direction='BUY' THEN t.afn_amount ELSE -t.afn_amount END,CASE WHEN t.direction='BUY' THEN 'مبلغ دریافت‌شده در معامله' ELSE 'مبلغ پرداخت‌شده در معامله' END||' • '||COALESCE(t.note,''),t.date,'','معامله ارز',t.foreign_amount||' '||t.currency_code||' • نرخ '||t.exchange_rate||' • مبلغ مقابل: '||t.afn_amount||' '||COALESCE(t.counter_currency_code,'AFN') FROM exchange_transactions t WHERE t.customer_id=?
  UNION ALL SELECT p.id+300000000,p.currency_code,CASE WHEN p.type='RECEIVE' THEN p.amount ELSE -p.amount END,CASE WHEN p.type='RECEIVE' THEN 'دریافت از مشتری' ELSE 'پرداخت به مشتری' END||' • '||COALESCE(p.note,''),p.date,'','دریافت/پرداخت',CASE WHEN p.type='RECEIVE' THEN 'دریافت پول از مشتری' ELSE 'پرداخت پول به مشتری' END||' • مبلغ: '||p.amount||' '||p.currency_code||' • شماره معامله: '||COALESCE(p.transaction_id,'')||' • یادداشت: '||COALESCE(p.note,'') FROM payments p WHERE p.customer_id=? AND NOT (p.type='RECEIVE' AND EXISTS (SELECT 1 FROM exchange_transactions t WHERE t.customer_id=p.customer_id AND t.direction='BUY' AND t.currency_code=p.currency_code AND ABS(t.foreign_amount-p.amount)<0.000001 AND date(t.date) BETWEEN date(p.date,'-1 day') AND date(p.date,'+1 day')))
  UNION ALL SELECT r.id+400000000,CASE WHEN r.direction='OUTGOING' THEN r.currency_code ELSE r.payment_currency_code END,CASE WHEN r.direction='OUTGOING' THEN -r.amount ELSE r.payment_amount END,CASE WHEN r.direction='OUTGOING' THEN 'مبلغ حواله ارسالی (مبدأ)' ELSE 'مبلغ حواله دریافتی (مقصد)' END||' • '||COALESCE(r.sender_name,'')||' ← '||COALESCE(r.receiver_name,''),r.date,r.tracking_number,'حواله قدیمی',COALESCE(r.sender_name,'')||' ← '||COALESCE(r.receiver_name,'')||' • شهر مبدا: '||COALESCE(r.source_city,'')||' • شهر مقصد: '||COALESCE(r.destination_city,'')||' • مبلغ مقصد: '||COALESCE(r.payment_amount,0)||' '||COALESCE(r.payment_currency_code,'')||' • کارمزد: '||COALESCE(r.fee,0)||' '||COALESCE(r.fee_currency_code,'')||' • وضعیت: '||COALESCE(r.status,'')||' • یادداشت: '||COALESCE(r.note,'') FROM remittances r WHERE r.status<>'CANCELLED' AND ((r.direction='OUTGOING' AND r.sender_customer_id=?) OR (r.direction='INCOMING' AND r.receiver_customer_id=?)) AND NOT EXISTS(SELECT 1 FROM customer_ledger l WHERE l.remittance_id=r.id AND l.customer_id=? AND l.description LIKE 'مبلغ حواله%')
  UNION ALL SELECT r.id+500000000,r.fee_currency_code,-r.fee,'کارمزد حواله ارسالی',r.date,r.tracking_number,'کارمزد حواله قدیمی','کارمزد حواله: '||r.fee||' '||r.fee_currency_code||' • شماره حواله: '||r.tracking_number||' • یادداشت: '||COALESCE(r.note,'') FROM remittances r WHERE r.status<>'CANCELLED' AND r.direction='OUTGOING' AND r.sender_customer_id=? AND r.fee>0 AND NOT EXISTS(SELECT 1 FROM customer_ledger l WHERE l.remittance_id=r.id AND l.customer_id=? AND l.description LIKE 'کارمزد%')
 ) ORDER BY date DESC,id DESC`,id,id,id,id,id,id,id,id,id),[db]);
 useEffect(()=>{let active=true;const refreshData=async()=>{try{if(syncNow)await syncNow();}catch(e){console.warn('Broker screen cloud refresh failed',e);}if(active)await load();};void refreshData();const refresh=setInterval(()=>{if(AppState.currentState==='active')void load();},10000);return()=>{active=false;clearInterval(refresh);};},[load,syncNow]);

 useEffect(()=>{if(selected)void loadEntries(selected.id).then(setEntries);},[selected,loadEntries]);
 const openCustomerAggregate=async(kind:'claim'|'debt',code:string)=>{setAggregateSelection({kind,currency:code});setAggregateTransactions([]);const targets=scopedCustomers.filter(c=>{const v=(balances[c.id]||[]).find(x=>x.currency_code===code)?.balance||0;return kind==='claim'?v<0:v>0;});const allRows=await Promise.all(targets.map(async c=>(await loadEntries(c.id)).filter(e=>e.currency_code===code).map(e=>({...e,accountName:c.name}))));setAggregateTransactions(allRows.flat().sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id));};
 const money=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2});


 const openManualCustomerEntryEdit=async(entry:CustomerEntry)=>{
  if(isEmployee||!selected||entry.source!=='دستی')return;
  const oldCashNote='گردش نقدی مشتری «'+selected.name+'»: '+(entry.description||'');
  const cash=await db.getFirstAsync<{id:number}>('SELECT id FROM payments WHERE customer_id IS NULL AND note=? AND amount=? AND currency_code=? AND date=? ORDER BY id DESC LIMIT 1',oldCashNote,Math.abs(entry.amount),entry.currency_code,entry.date);
  setEditingManualEntryId(entry.id);
  setEditingManualCashPaymentId(cash?.id??null);
  setCurrency(entry.currency_code);
  setAmount(String(Math.abs(entry.amount)));
  setKind(entry.amount<0?'OWES_US':'WE_OWE');
  setNote(entry.description||'');
  setEntryDate(entry.date);
  setSelectedEntry(null);
  setEntryOpen(true);
 };
 const deleteManualCustomerEntry=(entry:CustomerEntry)=>{
  if(isEmployee||!selected||entry.source!=='دستی')return;
  Alert.alert('حذف گردش دستی','آیا این گردش دستی از حساب مشتری و گردش نقدی مربوط به آن حذف شود؟ این عمل قابل برگشت نیست.',[
   {text:'انصراف',style:'cancel'},
   {text:'حذف',style:'destructive',onPress:async()=>{
    setCustomerPaymentSaving(true);
    try{
     const manual=await db.getFirstAsync<{id:number}>('SELECT id FROM customer_manual_ledger WHERE id=? AND customer_id=?',entry.id,selected.id);
     if(!manual){Alert.alert('رکورد پیدا نشد','این گردش دستی قبلاً حذف شده است.');return;}
     const cashNote='گردش نقدی مشتری «'+selected.name+'»: '+(entry.description||'');
     const cash=await db.getFirstAsync<{id:number}>('SELECT id FROM payments WHERE customer_id IS NULL AND note=? AND amount=? AND currency_code=? AND date=? ORDER BY id DESC LIMIT 1',cashNote,Math.abs(entry.amount),entry.currency_code,entry.date);
     await db.withTransactionAsync(async()=>{
      await db.runAsync('DELETE FROM customer_manual_ledger WHERE id=? AND customer_id=?',entry.id,selected.id);
      if(cash)await db.runAsync('DELETE FROM payments WHERE id=? AND customer_id IS NULL',cash.id);
     });
     setSelectedEntry(null);
     await load();
     await loadEntries(selected.id);
     if(syncNow){try{const synced=await syncNow();if(!synced)Alert.alert('حذف در گوشی انجام شد','ارسال حذف به سرور کامل نشد؛ پس از اتصال اینترنت دوباره همگام‌سازی کنید.');}catch(e:any){Alert.alert('حذف در گوشی انجام شد','ارسال حذف به سرور انجام نشد؛ با اتصال اینترنت همگام‌سازی کنید. '+(e?.message||''));}}
    }catch(e:any){Alert.alert('خطا','حذف گردش دستی ناموفق بود: '+(e?.message||'خطای نامشخص'));}
    finally{setCustomerPaymentSaving(false);}
   }}
  ]);
 };
 const openCustomerPaymentEdit=async(entry:CustomerEntry)=>{
  if(isEmployee||!selected||entry.source!=='دریافت/پرداخت')return;
  const paymentId=entry.id-300000000;
  const p=await db.getFirstAsync<{id:number;type:'RECEIVE'|'PAY';amount:number;currency_code:string;date:string;note:string|null}>('SELECT id,type,amount,currency_code,date,note FROM payments WHERE id=? AND customer_id=?',paymentId,selected.id);
  if(!p){Alert.alert('رکورد پیدا نشد','این دریافت یا پرداخت دیگر در حساب مشتری موجود نیست.');return;}
  setCustomerPaymentEdit({id:p.id,type:p.type,amount:String(p.amount),currency_code:p.currency_code,date:p.date,note:p.note||''});
  setSelectedEntry(null);
 };
 const deleteCustomerPayment=(entry:CustomerEntry)=>{
  if(isEmployee||!selected||entry.source!=='دریافت/پرداخت')return;
  const paymentId=entry.id-300000000;
  Alert.alert('حذف دریافت/پرداخت','آیا این دریافت یا پرداخت از حساب همین مشتری حذف شود؟ این عمل قابل برگشت نیست.',[
   {text:'انصراف',style:'cancel'},
   {text:'حذف',style:'destructive',onPress:async()=>{
    setCustomerPaymentSaving(true);
    try{
     const payment=await db.getFirstAsync<{id:number}>('SELECT id FROM payments WHERE id=? AND customer_id=?',paymentId,selected.id);
     if(!payment){Alert.alert('رکورد پیدا نشد','این دریافت یا پرداخت قبلاً حذف شده است.');return;}
     await db.withTransactionAsync(async()=>{
      await db.runAsync('DELETE FROM broker_payment_ledger WHERE payment_id=?',paymentId);
      await db.runAsync('DELETE FROM payments WHERE id=? AND customer_id=?',paymentId,selected.id);
     });
     setSelectedEntry(null);
     await load();
     await loadEntries(selected.id);
     if(syncNow){try{const synced=await syncNow();if(!synced)Alert.alert('حذف در گوشی انجام شد','ارسال حذف به سرور کامل نشد؛ پس از اتصال اینترنت دوباره همگام‌سازی کنید.');}catch(e:any){Alert.alert('حذف در گوشی انجام شد','ارسال حذف به سرور انجام نشد؛ با اتصال اینترنت همگام‌سازی کنید. '+(e?.message||''));}}
    }catch(e:any){Alert.alert('خطا','حذف دریافت/پرداخت ناموفق بود: '+(e?.message||'خطای نامشخص'));}
    finally{setCustomerPaymentSaving(false);}
   }}
  ]);
 };
 const saveCustomerPaymentEdit=async()=>{
  if(isEmployee||!selected||!customerPaymentEdit||customerPaymentSaving)return;
  const n=Number(customerPaymentEdit.amount.replace(/,/g,''));
  if(!Number.isFinite(n)||n<=0||!isValidLocalDate(customerPaymentEdit.date)){Alert.alert('اطلاعات نامعتبر','مبلغ و تاریخ را بررسی کنید.');return;}
  setCustomerPaymentSaving(true);
  try{
   await db.runAsync('UPDATE payments SET type=?,amount=?,currency_code=?,date=?,note=? WHERE id=? AND customer_id=?',customerPaymentEdit.type,n,customerPaymentEdit.currency_code,customerPaymentEdit.date,customerPaymentEdit.note.trim()||null,customerPaymentEdit.id,selected.id);
   setCustomerPaymentEdit(null);await load();await loadEntries(selected.id);
  }catch(e:any){Alert.alert('خطا','ویرایش دریافت/پرداخت مشتری ناموفق بود: '+(e?.message||'خطای نامشخص'));}
  finally{setCustomerPaymentSaving(false);}
 };
 const saveCustomer=async()=>{if((brokerUuid||localBrokerId)&&!isEmployee){if(!ownerFilterResolved){Alert.alert('در حال بررسی صراف','لطفاً چند لحظه صبر کنید تا حساب کارمند متصل به این صراف بررسی شود.');return;}if(!ownerFilterUserId){Alert.alert('کارمند متصل پیدا نشد','برای این صراف حساب کارمند فعال و متصل پیدا نشد؛ مشتری ثبت نشد تا به اشتباه به مرکز اختصاص داده نشود. ابتدا اتصال حساب کارمند این صراف را بررسی کنید.');return;}}if(!name.trim()||saving||(!currentUserId&&!ownerFilterUserId&&!brokerUuid&&!localBrokerId&&!assignedBrokerId))return;setSaving(true);try{const customerBrokerLocalId=localBrokerId??(isEmployee?assignedBrokerId:null);let customerBrokerUuid=brokerUuid;if(!customerBrokerUuid&&customerBrokerLocalId){const linked=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',customerBrokerLocalId);customerBrokerUuid=linked?.broker_uuid||null;}await db.runAsync('INSERT INTO customers(name,phone,address,owner_user_id,due_date,broker_uuid,local_broker_id) VALUES(?,?,?,?,?,?,?)',name.trim(),phone.trim()||null,address.trim()||null,ownerFilterUserId||(isEmployee?currentUserId:null),dueDate.trim()||null,customerBrokerUuid,customerBrokerLocalId);setName('');setPhone('');setAddress('');setDueDate('');setAddOpen(false);await load();if(syncNow){try{await syncNow();await load();}catch(e:any){Alert.alert('مشتری ثبت شد؛ همگام‌سازی انجام نشد','مشتری روی همین گوشی ذخیره شد، اما ارسال آن به سرور کامل نشد. پس از بررسی اتصال دوباره همگام‌سازی کنید. '+(e?.message||''));}}}catch(e:any){Alert.alert('ثبت مشتری ناموفق بود',e?.message||'خطای نامشخص');}finally{setSaving(false);}};
 const openCustomerEdit=()=>{if(!selected||(isEmployee&&selected.owner_user_id!==currentUserId))return;setEditName(selected.name);setEditPhone(selected.phone||'');setEditAddress(selected.address||'');setEditDueDate(selected.due_date||'');setEditOpen(true);};
 const saveCustomerEdit=async()=>{if(!selected||!editName.trim()||saving||(isEmployee&&selected.owner_user_id!==currentUserId))return;setSaving(true);try{if(editName.trim().toLocaleLowerCase()!==selected.name.trim().toLocaleLowerCase()){const duplicate=await db.getFirstAsync<{id:number}>('SELECT id FROM customers WHERE name=? COLLATE NOCASE AND id<>?',editName.trim(),selected.id);if(duplicate){Alert.alert('نام تکراری','مشتری دیگری با این نام وجود دارد.');return;}}await db.runAsync('UPDATE customers SET name=?,phone=?,address=?,due_date=? WHERE id=?'+(isEmployee?' AND owner_user_id=?':''),...(isEmployee?[editName.trim(),editPhone.trim()||null,editAddress.trim()||null,editDueDate.trim()||null,selected.id,currentUserId]:[editName.trim(),editPhone.trim()||null,editAddress.trim()||null,editDueDate.trim()||null,selected.id]));setSelected({...selected,name:editName.trim(),phone:editPhone.trim()||null,address:editAddress.trim()||null,due_date:editDueDate.trim()||null});setEditOpen(false);await load();}finally{setSaving(false);}};
 const deleteCustomer=()=>{if(!selected||(isEmployee&&selected.owner_user_id!==currentUserId))return;Alert.alert('حذف مشتری','آیا مشتری «'+selected.name+'» حذف شود؟ این کار فقط برای مشتری بدون سابقه مالی انجام می‌شود.',[{text:'انصراف',style:'cancel'},{text:'حذف',style:'destructive',onPress:async()=>{try{const used=await db.getFirstAsync<{n:number}>(`SELECT (SELECT COUNT(*) FROM customer_ledger WHERE customer_id=?)+(SELECT COUNT(*) FROM customer_manual_ledger WHERE customer_id=?)+(SELECT COUNT(*) FROM payments WHERE customer_id=?)+(SELECT COUNT(*) FROM exchange_transactions WHERE customer_id=?)+(SELECT COUNT(*) FROM account_transactions WHERE customer_id=?)+(SELECT COUNT(*) FROM remittances WHERE sender_customer_id=? OR receiver_customer_id=?) n`,selected.id,selected.id,selected.id,selected.id,selected.id,selected.id,selected.id);if((used?.n||0)>0){Alert.alert('حذف ممکن نیست','این مشتری سابقه مالی یا حواله دارد. برای حفظ تاریخچه، نام او را ویرایش کنید.');return;}await db.withTransactionAsync(async()=>{if(isEmployee)await db.runAsync(`INSERT OR REPLACE INTO cloud_sync_outbox(source_table,local_id,operation,broker_id,changed_at) VALUES('customers',?,'delete',?,CURRENT_TIMESTAMP)`,String(selected.id),Number(assignedBrokerId||selected.local_broker_id||0)||null);await db.runAsync('DELETE FROM customers WHERE id=?'+(isEmployee?' AND owner_user_id=?':''),...(isEmployee?[selected.id,currentUserId]:[selected.id]));});setSelected(null);await load();if(syncNow){try{const synced=await syncNow();if(!synced)Alert.alert('حذف در گوشی انجام شد','ارسال حذف به سرور کامل نشد؛ پس از اتصال اینترنت دوباره همگام‌سازی کنید.');}catch(e:any){Alert.alert('حذف در گوشی انجام شد','ارسال حذف به سرور انجام نشد؛ با اتصال اینترنت همگام‌سازی کنید. '+(e?.message||''));}}}catch(e:any){Alert.alert('خطا','حذف مشتری انجام نشد: '+(e?.message||'خطای نامشخص'));}}}]);};
 const saveEntry=async()=>{
  const n=Number(amount.replace(/,/g,''));
  if(!selected||(isEmployee&&selected.owner_user_id!==currentUserId)||!Number.isFinite(n)||n<=0||saving)return;
  setSaving(true);
  try{
   const d=editingManualEntryId!==null?entryDate:today();
   if(!isValidLocalDate(d)){Alert.alert('تاریخ نامعتبر','تاریخ را به شکل YYYY-MM-DD وارد کنید.');return;}
   const v=kind==='OWES_US'?-n:n;
   const description=note.trim()||(kind==='OWES_US'?'مشتری به ما بدهکار شد':'ما به مشتری بدهکار شدیم');
   let cashBrokerId=0;
   if(isEmployee)cashBrokerId=Number(assignedBrokerId)||0;
   else{
    const linkedUuid=selected.broker_uuid||brokerUuid||null;
    if(linkedUuid){
     const linked=await db.getFirstAsync<{local_broker_id:number|null}>('SELECT local_broker_id FROM broker_directory_cache WHERE broker_uuid=?',linkedUuid);
     const canonical=await db.getFirstAsync<{local_broker_id:number}>('SELECT local_broker_id FROM canonical_broker_links WHERE broker_uuid=?',linkedUuid);
     cashBrokerId=Number(canonical?.local_broker_id||linked?.local_broker_id||localBrokerId||0);
    }else if(localBrokerId){cashBrokerId=localBrokerId;}
   }
   await db.withTransactionAsync(async()=>{
    const cashType:'PAY'|'RECEIVE'=kind==='OWES_US'?'PAY':'RECEIVE';
    const cashNote='گردش نقدی مشتری «'+selected.name+'»: '+description;
    if(editingManualEntryId!==null){
     await db.runAsync('UPDATE customer_manual_ledger SET currency_code=?,amount=?,description=?,date=? WHERE id=? AND customer_id=?',currency,v,description,d,editingManualEntryId,selected.id);
     if(editingManualCashPaymentId!==null){
      await db.runAsync('UPDATE payments SET type=?,amount=?,currency_code=?,date=?,note=? WHERE id=?',cashType,n,currency,d,cashNote,editingManualCashPaymentId);
     }
    }else{
     await db.runAsync('INSERT INTO customer_manual_ledger(customer_id,currency_code,amount,description,date) VALUES(?,?,?,?,?)',selected.id,currency,v,description,d);
     // Mirror the actual cash movement separately. Keep customer_id NULL so
     // this cash entry does not get counted a second time in the customer's balance.
     await db.runAsync('INSERT INTO payments(customer_id,transaction_id,type,amount,currency_code,broker_id,date,note) VALUES(NULL,NULL,?,?,?,?,?,?)',cashType,n,currency,cashBrokerId,d,cashNote);
    }
   });
   setAmount('');setNote('');setEntryOpen(false);setEditingManualEntryId(null);setEditingManualCashPaymentId(null);setEntryDate(today());await load();await loadEntries(selected.id);
  }catch(e:any){
   Alert.alert('خطا در ثبت گردش',e?.message||'ثبت گردش حساب مشتری و تغییر بیلانس نقد ناموفق بود.');
  }finally{setSaving(false);}
 };
 const scopedCustomers=isEmployee?customers.filter(c=>customerScope==='mine'?c.owner_user_id===currentUserId:c.owner_user_id===null&&!c.broker_uuid&&!c.local_broker_id):ownerFilterUserId?customers:customerScope==='center'?customers.filter(c=>c.owner_user_id===null&&!c.broker_uuid&&!c.local_broker_id):customerScope==='employees'?customers.filter(c=>!!c.owner_user_id):customers;
 const filtered=scopedCustomers.filter(c=>(c.name+' '+(c.phone||'')+' '+(c.address||'')).toLowerCase().includes(query.toLowerCase().trim()));
 const customerTotals=['AFN','USD','PKR','IRR','SAR','TRY'].map(code=>({code,owed:scopedCustomers.reduce((sum,c)=>sum+Math.max(0,-((balances[c.id]||[]).find(x=>x.currency_code===code)?.balance||0)),0),due:scopedCustomers.reduce((sum,c)=>sum+Math.max(0,((balances[c.id]||[]).find(x=>x.currency_code===code)?.balance||0)),0)}));
 const shareCustomerBalance=async(format:'text'|'pdf'|'excel')=>{
  if(!selected)return;
  const title='بیلانس مشتری '+selected.name;
  const shareDate=dateBoth(today());
  const currencyRows=['AFN','USD','PKR','IRR','SAR','TRY'].map(code=>{const value=(balances[selected.id]||[]).find(x=>x.currency_code===code)?.balance||0;return [code,String(value),value>0?'بدهی ما':value<0?'طلب ما':'تسویه'];});
  const rows:string[][]=[['تاریخ اشتراک',shareDate],[],['ارز','بیلانس','وضعیت'],...currencyRows.map(x=>[x[0],x[1],x[2]])];
  const lines=[title,'تاریخ اشتراک: '+shareDate,'',...currencyRows.map(x=>currencyFa(x[0])+': '+money(Math.abs(Number(x[1])))+' ('+x[2]+')')];
  try{if(format==='text')await Share.share({title,message:lines.join('\n')});else if(format==='pdf')await exportPdf(title,rows,'customer-balance-'+safeExportName(selected.name));else await exportExcel(title,rows,'customer-balance-'+safeExportName(selected.name));}catch(e:any){Alert.alert('خطا در اشتراک بیلانس',e?.message||'گزارش آماده نشد.');}
 };
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.Content title={selected?selected.name:isEmployee?(customerScope==='mine'?'مشتریان من':'مشتریان مرکز'):'مشتریان'} titleStyle={styles.appbarTitle}/>{selected?<><ExportMenu title="دفتر حساب مشتری" fileBase={'دفتر-حساب-مشتری-'+selected.name} rows={ [['تاریخ','شرح','ارز','مبلغ','بیلانس'],...entries.slice().reverse().map(e=>[dateBoth(e.date),e.description||'',e.currency_code,String(e.amount),String(e.balance_after)])] }/> {(!isEmployee||selected.owner_user_id===currentUserId)&&<Appbar.Action icon="cash-plus" onPress={()=>setEntryOpen(true)} iconColor={colors.text}/>}</>:<><Appbar.Action icon={searchOpen?'close':'magnify'} onPress={()=>setSearchOpen(v=>!v)} iconColor={colors.text}/>{(!isEmployee||customerScope==='mine')&&<Appbar.Action icon="account-plus-outline" onPress={()=>setAddOpen(true)} iconColor={colors.text}/>}{!isEmployee&&<Appbar.Action icon="account-switch" onPress={()=>{setTransferFrom(0);setTransferTo(0);setTransferAmount('');setTransferNote('');setTransferOpen(true);}} iconColor={colors.text}/>}</>}</Appbar.Header>
  {selected?<ScrollView contentContainerStyle={styles.customerDetail}>
   <Surface style={styles.detailHero}>{selected.image_path?<Avatar.Image size={88} source={{uri:selected.image_path}}/>:<Avatar.Text size={88} label={selected.name.slice(0,1)} style={styles.customerAvatar}/>}{(!isEmployee||selected.owner_user_id===currentUserId)&&<Button compact icon="camera" onPress={setCustomerPhoto}>{selected.image_path?'تغییر عکس پروفایل':'افزودن عکس پروفایل'}</Button>}{(!isEmployee||selected.owner_user_id===currentUserId)&&<View style={{flexDirection:'row-reverse',gap:8,flexWrap:'wrap',justifyContent:'center'}}><Button compact icon="pencil" onPress={openCustomerEdit}>ویرایش مشتری</Button>{(!isEmployee||selected.owner_user_id===currentUserId)&&<Button compact icon="delete" textColor="#FF9B9B" onPress={deleteCustomer}>حذف مشتری</Button>}</View>}<Text variant="titleLarge" style={styles.detailName}>{selected.name}</Text>{!!selected.phone&&<Text style={styles.customerMeta}>{selected.phone}</Text>}{!!selected.address&&<Text style={styles.customerMeta}>{selected.address}</Text>}<Divider style={styles.detailDivider}/><View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}><View style={{flexDirection:'row-reverse',alignItems:'center'}}><Text style={styles.detailSectionTitle}>ماندهٔ حساب به تفکیک ارز</Text><DescriptionInfoButton title="ماندهٔ حساب مشتری" description="مانده هر ارز جداگانه نشان داده می‌شود. عدد مثبت یعنی ما به مشتری بدهکار هستیم و عدد منفی یعنی مشتری به ما بدهکار است؛ تسویه یعنی مانده صفر است."/></View><View style={{flexDirection:'row-reverse',alignItems:'center'}}>{!isEmployee&&<Button compact mode="text" onPress={()=>setShareFormatOpen(true)}><Text style={{color:colors.text,fontSize:22,fontWeight:"700"}}>↗</Text></Button>}<Appbar.Action icon={balancesExpanded?'chevron-up':'chevron-down'} onPress={()=>setBalancesVisible(v=>!v)} iconColor={colors.text}/></View></View>
    {balancesExpanded&&<View style={styles.balanceGrid}>{['AFN','USD','PKR','IRR','SAR','TRY'].map(code=>{const v=(balances[selected.id]||[]).find(x=>x.currency_code===code)?.balance||0;return <Surface key={code} style={styles.balanceTile}><Text style={styles.balanceCurrency}>{currencyFa(code)}</Text><Text style={[styles.balanceValue,{color:v<0?'#FF9B9B':v>0?'#70DDB6':colors.text}]}>{money(Math.abs(v))}</Text><Text style={styles.balanceMeaning}>{v<0?'مشتری بدهکار است':v>0?'ما بدهکار هستیم':'تسویه'}</Text></Surface>;})}</View>}
    {(!isEmployee||selected.owner_user_id===currentUserId)&&<Button mode="contained" icon="plus" style={styles.addEntryButton} onPress={()=>setEntryOpen(true)}>ثبت دریافت یا پرداخت</Button>}</Surface>
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>دفتر حساب و تمام گردش‌ها</Text><Chip compact>{entries.length} مورد</Chip></View>
   {entries.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>گردشی ثبت نشده است.</Text></Surface>:entries.map(e=><Card key={e.source+'-'+e.id} style={styles.entryCard} onPress={()=>setSelectedEntry(e)}><Card.Content style={styles.entryRow}><View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{e.description||'ثبت حساب'}</Text><Text style={styles.customerMeta}>{dateBoth(e.date)} • {e.currency_code} • مانده: {money(e.balance_after)}{e.tracking_number?' • حواله '+((e.tracking_number.match(/(\d+)$/)||[])[1]||e.tracking_number):''} • {e.source}</Text></View><Text style={[styles.entryAmount,{color:e.amount<0?'#FF9B9B':'#70DDB6'}]}>{e.amount<0?'−':'+'}{money(Math.abs(e.amount))} {e.currency_code}</Text></Card.Content></Card>)}
  </ScrollView>:<View style={styles.customerBody}>{searchOpen&&<Searchbar placeholder="جستجوی نام، شماره یا آدرس" value={query} onChangeText={setQuery} style={styles.search} inputStyle={styles.searchInput}/>}<Surface style={[styles.detailHero,{marginTop:12,alignItems:'stretch'}]}><View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}><View style={{flexDirection:'row-reverse',alignItems:'center'}}><Text style={styles.detailSectionTitle}>بیلانس مجموعی همه مشتریان</Text><DescriptionInfoButton title="بیلانس مجموعی مشتریان" description="مجموع بدهی ما به مشتریان و مجموع بدهی مشتریان به ما، به تفکیک ارز محاسبه می‌شود. این ارقام از گردش حساب مشتریان، حواله‌ها، معاملات و دریافت‌وپرداخت‌ها به دست می‌آید."/></View><Appbar.Action icon={balancesExpanded?'chevron-up':'chevron-down'} onPress={()=>setBalancesVisible(v=>!v)} iconColor={colors.text}/></View>{balancesExpanded&&<View style={styles.balanceGrid}>{customerTotals.map(x=><Surface key={x.code} style={styles.balanceTile}><Text style={styles.balanceCurrency}>{currencyFa(x.code)}</Text><View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',width:'100%',marginTop:5}}><Pressable onPress={()=>void openCustomerAggregate('claim',x.code)}><Text style={styles.balanceMeaning}>طلب ما</Text><Text style={[styles.balanceValue,{color:x.owed>0?'#70DDB6':colors.text}]}>{money(x.owed)}</Text></Pressable></View><View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',width:'100%',marginTop:3}}><Pressable onPress={()=>void openCustomerAggregate('debt',x.code)}><Text style={styles.balanceMeaning}>طلب مشتری</Text><Text style={[styles.balanceValue,{color:x.due>0?'#FF9B9B':colors.text}]}>{money(x.due)}</Text></Pressable></View></Surface>)}</View>}</Surface>{(isEmployee||!ownerFilterUserId)&&<View style={{flexDirection:'row-reverse',gap:8,marginTop:10,marginBottom:8,flexWrap:'wrap'}}>{isEmployee?<><Button mode={customerScope==='mine'?'contained':'outlined'} onPress={()=>setCustomerScope('mine')}>مشتریان من ({customers.filter(c=>c.owner_user_id===currentUserId).length})</Button>{showManagerData&&<Button mode={customerScope==='center'?'contained':'outlined'} onPress={()=>setCustomerScope('center')}>مشتریان مرکز ({customers.filter(c=>c.owner_user_id===null).length})</Button>}</>:<><Button mode={customerScope==='all'?'contained':'outlined'} onPress={()=>setCustomerScope('all')}>همه ({customers.length})</Button><Button mode={customerScope==='center'?'contained':'outlined'} onPress={()=>setCustomerScope('center')}>مرکز ({customers.filter(c=>c.owner_user_id===null).length})</Button><Button mode={customerScope==='employees'?'contained':'outlined'} onPress={()=>setCustomerScope('employees')}>کارمندان ({customers.filter(c=>!!c.owner_user_id).length})</Button></>}</View>}{(()=>{const limit=new Date(Date.now()+7*86400000).toISOString().slice(0,10);const due=customers.filter(x=>x.due_date&&x.due_date<=limit&&(balances[x.id]||[]).some(v=>Math.abs(v.balance)>0.000001));return due.length?<Surface style={{backgroundColor:colors.surface2,borderRadius:14,padding:12,marginBottom:12,borderWidth:1,borderColor:colors.outline}}><Text style={{color:colors.text,textAlign:'right',fontWeight:'700'}}>یادآوری بدهی‌های سررسید گذشته و نزدیک ({due.length})</Text>{due.slice(0,8).map(x=><Text key={x.id} style={{color:x.due_date!<today()?'#FF9B9B':'#FFB45C',textAlign:'right',marginTop:6}}>{x.name} • {dateBoth(x.due_date||'')} • {(balances[x.id]||[]).filter(v=>Math.abs(v.balance)>0.000001).map(v=>money(Math.abs(v.balance))+' '+v.currency_code).join('، ')}</Text>)}</Surface>:null;})()}
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>فهرست مشتریان</Text><Chip compact>{customers.length} مشتری</Chip></View><ScrollView contentContainerStyle={styles.customerList}>
   {filtered.length===0?<Surface style={styles.empty}><Text style={styles.emptyTitle}>مشتری پیدا نشد</Text>{(!isEmployee||customerScope==='mine')&&<Button onPress={()=>setAddOpen(true)}>افزودن مشتری</Button>}</Surface>:filtered.map(c=><Card key={c.id} style={styles.customerCard} onPress={()=>setSelected(c)}><Card.Content style={styles.customerRow}>{c.image_path?<Avatar.Image size={44} source={{uri:c.image_path}}/>:<Avatar.Text size={44} label={c.name.slice(0,1)} style={styles.customerAvatar}/> }<View style={styles.customerInfo}><Text style={styles.customerName}>{c.name}</Text>{!!c.phone&&<Text style={styles.customerMeta}>{c.phone}</Text>}{!!c.due_date&&<Text style={[styles.customerMeta,{color:c.due_date<today()?'#FF9B9B':'#FFB45C'}]}>سررسید بدهی: {dateBoth(c.due_date)}</Text>}<Text style={styles.customerMeta}>{(['AFN','USD','PKR','IRR','SAR','TRY'] as const).map(code=>{const v=(balances[c.id]||[]).find(x=>x.currency_code===code)?.balance||0;return v!==0?code+': '+money(v):'';}).filter(Boolean).join(' | ')||'حساب تسویه'}</Text></View><Icon source="chevron-left" size={22} color={colors.muted}/></Card.Content></Card>)}
  </ScrollView></View>}
  {!selected&&(!isEmployee||customerScope==='mine')&&<FAB icon="plus" label="مشتری جدید" style={styles.fab} color="#fff" onPress={()=>setAddOpen(true)}/>} 
  <Portal>
   <Dialog visible={transferOpen&&!isEmployee} onDismiss={()=>!transferSaving&&setTransferOpen(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>انتقال بین دو مشتری</Dialog.Title><Dialog.Content><Text style={styles.customerMeta}>حساب مبدأ</Text><View style={styles.currencyChoices}>{customers.map(x=><Chip key={'cf'+x.id} selected={transferFrom===x.id} onPress={()=>setTransferFrom(x.id)}>{x.name}</Chip>)}</View><Text style={styles.customerMeta}>حساب مقصد</Text><View style={styles.currencyChoices}>{customers.filter(x=>x.id!==transferFrom).map(x=><Chip key={'ct'+x.id} selected={transferTo===x.id} onPress={()=>setTransferTo(x.id)}>{x.name}</Chip>)}</View><Text style={styles.customerMeta}>ارز</Text><View style={styles.currencyChoices}>{['AFN','USD','PKR','IRR','SAR','TRY'].map(x=><Chip key={x} selected={transferCurrency===x} onPress={()=>setTransferCurrency(x)}>{x}</Chip>)}</View><TextInput mode="outlined" label="مبلغ انتقال" value={transferAmount} onChangeText={setTransferAmount} keyboardType="decimal-pad" style={styles.formInput}/><TextInput mode="outlined" label="یادداشت (اختیاری)" value={transferNote} onChangeText={setTransferNote} style={styles.formInput}/></Dialog.Content><Dialog.Actions><Button onPress={()=>setTransferOpen(false)} disabled={transferSaving}>انصراف</Button><Button mode="contained" onPress={saveCustomerTransfer} loading={transferSaving} disabled={transferSaving}>ثبت انتقال</Button></Dialog.Actions></Dialog>
   <Dialog visible={selectedEntry!==null} onDismiss={()=>setSelectedEntry(null)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>جزئیات گردش مشتری</Dialog.Title><Dialog.Content><Text style={styles.customerName}>{selectedEntry?.source}</Text><Text style={styles.customerMeta}>تاریخ: {selectedEntry?dateBoth(selectedEntry.date):''}</Text><Text style={styles.customerMeta}>شرح: {selectedEntry?.description||'—'}</Text><Text style={styles.customerMeta}>مبلغ: {selectedEntry?money(Math.abs(selectedEntry.amount))+' '+selectedEntry.currency_code:'—'}</Text><Text style={styles.customerMeta}>مانده پس از گردش: {selectedEntry?money(selectedEntry.balance_after)+' '+selectedEntry.currency_code:'—'}</Text><Text style={styles.customerMeta}>وضعیت: {selectedEntry?(selectedEntry.amount<0?'مشتری بدهکار است':'ما بدهکار هستیم'):''}</Text>{!!selectedEntry?.tracking_number&&<Text style={styles.customerMeta}>شماره حواله: {selectedEntry.tracking_number}</Text>}{!!selectedEntry?.extra&&<Text style={styles.customerMeta}>جزئیات: {selectedEntry.extra}</Text>}</Dialog.Content><Dialog.Actions>{!isEmployee&&selectedEntry?.source==='دستی'&&<><Button textColor="#D9534F" onPress={()=>selectedEntry&&deleteManualCustomerEntry(selectedEntry)} disabled={customerPaymentSaving}>حذف</Button><Button onPress={()=>selectedEntry&&openManualCustomerEntryEdit(selectedEntry)}>ویرایش</Button></>}{!isEmployee&&selectedEntry?.source==='دریافت/پرداخت'&&<><Button textColor="#D9534F" onPress={()=>selectedEntry&&deleteCustomerPayment(selectedEntry)} disabled={customerPaymentSaving}>حذف</Button><Button onPress={()=>selectedEntry&&openCustomerPaymentEdit(selectedEntry)}>ویرایش</Button></>}<Button onPress={()=>setSelectedEntry(null)}>بستن</Button></Dialog.Actions></Dialog>

   <Dialog visible={customerPaymentEdit!==null} onDismiss={()=>!customerPaymentSaving&&setCustomerPaymentEdit(null)} style={styles.dialog}>
    <Dialog.Title style={styles.dialogTitle}>ویرایش دریافت/پرداخت مشتری</Dialog.Title>
    <Dialog.Content>
     <View style={{flexDirection:"row-reverse",gap:8,marginBottom:10}}>
      <Button mode={customerPaymentEdit?.type==='RECEIVE'?'contained':'outlined'} onPress={()=>setCustomerPaymentEdit(v=>v?{...v,type:'RECEIVE'}:v)}>دریافت</Button>
      <Button mode={customerPaymentEdit?.type==='PAY'?'contained':'outlined'} onPress={()=>setCustomerPaymentEdit(v=>v?{...v,type:'PAY'}:v)}>پرداخت</Button>
     </View>
     <TextInput mode="outlined" label="مبلغ" value={customerPaymentEdit?.amount||''} onChangeText={v=>setCustomerPaymentEdit(x=>x?{...x,amount:v}:x)} keyboardType="decimal-pad" style={styles.formInput}/>
     <Text style={styles.customerMeta}>ارز</Text>
     <View style={styles.currencyChoices}>{['AFN','USD','PKR','IRR','SAR','TRY'].map(x=><Chip key={x} selected={customerPaymentEdit?.currency_code===x} onPress={()=>setCustomerPaymentEdit(v=>v?{...v,currency_code:x}:v)}>{x}</Chip>)}</View>
     <TextInput mode="outlined" label="تاریخ (YYYY-MM-DD)" value={customerPaymentEdit?.date||''} onChangeText={v=>setCustomerPaymentEdit(x=>x?{...x,date:v}:x)} style={styles.formInput}/>
     <TextInput mode="outlined" label="یادداشت" value={customerPaymentEdit?.note||''} onChangeText={v=>setCustomerPaymentEdit(x=>x?{...x,note:v}:x)} style={styles.formInput}/>
    </Dialog.Content>
    <Dialog.Actions><Button onPress={()=>setCustomerPaymentEdit(null)} disabled={customerPaymentSaving}>انصراف</Button><Button mode="contained" onPress={saveCustomerPaymentEdit} loading={customerPaymentSaving} disabled={customerPaymentSaving}>ذخیره تغییرات</Button></Dialog.Actions>
   </Dialog>
   <Dialog visible={editOpen} onDismiss={()=>setEditOpen(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>ویرایش اطلاعات مشتری</Dialog.Title><Dialog.Content><TextInput mode="outlined" label="نام مشتری *" value={editName} onChangeText={setEditName} style={styles.formInput}/><TextInput mode="outlined" label="شماره تماس" value={editPhone} onChangeText={setEditPhone} keyboardType="phone-pad" style={styles.formInput}/><TextInput mode="outlined" label="آدرس" value={editAddress} onChangeText={setEditAddress} style={styles.formInput}/><DateField label="سررسید بدهی" value={editDueDate} onChange={setEditDueDate} optional/></Dialog.Content><Dialog.Actions><Button onPress={()=>setEditOpen(false)}>انصراف</Button><Button mode="contained" onPress={saveCustomerEdit} loading={saving} disabled={!editName.trim()||saving}>ذخیره تغییرات</Button></Dialog.Actions></Dialog>
   <Dialog visible={addOpen} onDismiss={()=>setAddOpen(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>ثبت مشتری جدید</Dialog.Title><Dialog.Content><TextInput mode="outlined" label="نام مشتری *" value={name} onChangeText={setName} style={styles.formInput}/><TextInput mode="outlined" label="شماره تماس" value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.formInput}/><TextInput mode="outlined" label="آدرس" value={address} onChangeText={setAddress} style={styles.formInput}/><DateField label="سررسید بدهی" value={dueDate} onChange={setDueDate} optional/></Dialog.Content><Dialog.Actions><Button onPress={()=>setAddOpen(false)}>انصراف</Button><Button mode="contained" onPress={saveCustomer} loading={saving} disabled={!name.trim()||saving}>ذخیره</Button></Dialog.Actions></Dialog>
   <Dialog visible={entryOpen&&(!isEmployee||selected?.owner_user_id===currentUserId)} onDismiss={()=>setEntryOpen(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>{editingManualEntryId!==null?'ویرایش گردش حساب':'ثبت گردش حساب'}</Dialog.Title><Dialog.Content><View style={styles.entryKinds}><Button compact mode={kind==='OWES_US'?'contained':'outlined'} onPress={()=>setKind('OWES_US')}>مشتری بدهکار شد</Button><Button compact mode={kind==='WE_OWE'?'contained':'outlined'} onPress={()=>setKind('WE_OWE')}>ما بدهکار شدیم</Button></View><Text style={{color:colors.muted,textAlign:'right',fontSize:12,marginBottom:8}}>{kind==='OWES_US'?'اگر مشتری از پول نقد ما قرض یا پیش‌پرداخت می‌گیرد و باید پس بدهد، این گزینه را انتخاب کن؛ طلب ما از مشتری زیاد و بیلانس نقد کم می‌شود.':'اگر ما به مشتری بدهکار هستیم، این گزینه را انتخاب کن؛ بدهی ما به مشتری زیاد می‌شود.'}</Text><TextInput mode="outlined" label="تاریخ (YYYY-MM-DD)" value={entryDate} onChangeText={setEntryDate} style={styles.formInput}/><Text style={styles.customerMeta}>انتخاب ارز</Text><View style={styles.currencyChoices}>{['AFN','USD','PKR','IRR','SAR','TRY'].map(c=><Chip key={c} selected={currency===c} onPress={()=>setCurrency(c)}>{c}</Chip>)}</View><TextInput mode="outlined" label="مبلغ" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={styles.formInput}/><TextInput mode="outlined" label="شرح / یادداشت" value={note} onChangeText={setNote} style={styles.formInput}/></Dialog.Content><Dialog.Actions><Button onPress={()=>{setEntryOpen(false);setEditingManualEntryId(null);setEditingManualCashPaymentId(null);setEntryDate(today());}} disabled={saving}>انصراف</Button><Button mode="contained" onPress={saveEntry} loading={saving} disabled={!amount.trim()||saving}>{editingManualEntryId!==null?'ذخیره تغییرات':'ثبت گردش'}</Button></Dialog.Actions></Dialog>
  <Dialog visible={shareFormatOpen} onDismiss={()=>setShareFormatOpen(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>اشتراک بیلانس مشتری</Dialog.Title><Dialog.Content><Text style={styles.customerMeta}>فرمت گزارش را انتخاب کنید.</Text></Dialog.Content><Dialog.Actions><View style={{width:'100%',flexDirection:'row-reverse',flexWrap:'wrap',justifyContent:'space-between',gap:6}}><Button compact mode="outlined" onPress={()=>{setShareFormatOpen(false);void shareCustomerBalance('excel');}}>اکسل</Button><Button compact mode="outlined" onPress={()=>{setShareFormatOpen(false);void shareCustomerBalance('text');}}>متنی</Button><Button compact mode="outlined" onPress={()=>{setShareFormatOpen(false);void shareCustomerBalance('pdf');}}>PDF</Button><Button compact mode="contained" onPress={()=>setShareFormatOpen(false)}>برگشت</Button></View></Dialog.Actions></Dialog></Portal><AggregateBalanceDialog visible={!!aggregateSelection} title={aggregateSelection?.kind==='claim'?'تمام طلب‌های ما از مشتریان':'تمام بدهی‌های ما به مشتریان'}  currency={aggregateSelection?.currency||'USD'} rows={aggregateSelection?scopedCustomers.map(c=>({id:c.id,name:c.name,amount:Math.abs((balances[c.id]||[]).find(x=>x.currency_code===aggregateSelection.currency)?.balance||0)})).filter(row=>{const v=(balances[row.id]||[]).find(x=>x.currency_code===aggregateSelection.currency)?.balance||0;return aggregateSelection.kind==='claim'?v<0:v>0;}).sort((a,b)=>b.amount-a.amount):[]} transactions={aggregateTransactions} onDismiss={()=>{setAggregateSelection(null);setAggregateTransactions([]);}} onSelect={id=>{const customer=scopedCustomers.find(c=>c.id===id);setAggregateSelection(null);if(customer)setSelected(customer);}}/></View>;}
type Broker = { id:number; name:string; phone:string|null; address:string|null; image_path?:string|null };
type BrokerBalance = { currency_code:string; balance:number };
type BrokerEntry = { id:number; currency_code:string; amount:number; description:string|null; date:string; tracking_number:string; kind:string; extra:string|null; balance_after:number };
// Broker cash balance is separate from the broker's settlement balance with the center.
function BrokerCashBalanceCard({brokerUuid}:{brokerUuid:string}) {
 const [lines,setLines]=useState<BalanceLine[]>([]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [expanded,setExpanded]=useState(false);
 const currencies=['AFN','USD','PKR','IRR','SAR','TRY'];
 const money=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2});
 useEffect(()=>{let active=true;const run=async()=>{setLoading(true);setError('');try{if(!supabase)throw new Error('اتصال سرور در دسترس نیست.');const {data,error:rpcError}=await supabase.rpc('get_broker_physical_cash_balances');if(rpcError)throw rpcError;const rows=Array.isArray(data)?data.filter((x:any)=>String(x.broker_uuid)===String(brokerUuid)):[];const result=currencies.map(code=>({currency_code:code,amount:Number(rows.find((x:any)=>x.currency_code===code)?.amount)||0}));const adjustments=await supabase.from('daily_cash_closings').select('currency_code,difference').eq('scope_type','broker').eq('broker_uuid',brokerUuid).lte('close_date',today());if(adjustments.error)throw adjustments.error;for(const adjustment of adjustments.data||[]){const target=result.find(x=>x.currency_code===adjustment.currency_code);if(target)target.amount+=Number(adjustment.difference)||0;}if(active)setLines(result);}catch(e:any){if(active)setError(e?.message||'دریافت بیلانس نقد ناموفق بود.');}finally{if(active)setLoading(false);}};run();return()=>{active=false;};},[brokerUuid]);
 return <Surface style={{backgroundColor:colors.surface2,borderRadius:14,padding:12,marginTop:12,borderWidth:1,borderColor:colors.outline}}><View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}><View style={{flexDirection:'row-reverse',alignItems:'center',flex:1}}><Text style={{color:colors.text,textAlign:'right',fontWeight:'700'}}>بیلانس نقد</Text><DescriptionInfoButton title="بیلانس نقد صراف" description="موجودی نقد واقعی صراف را به تفکیک ارز نشان می‌دهد؛ این مقدار با بیلانس حساب صراف نزد مرکز متفاوت است."/></View><IconButton icon={expanded?'chevron-up':'chevron-down'} size={20} iconColor={colors.text} onPress={()=>setExpanded(v=>!v)} accessibilityLabel={expanded?'جمع‌کردن بیلانس نقد':'نمایش بیلانس نقد'}/></View>{expanded&&(loading?<Text style={{color:colors.muted,textAlign:'right'}}>در حال محاسبه…</Text>:error?<Text style={{color:'#FF9B9B',textAlign:'right'}}>{error}</Text>:<View style={styles.balanceGrid}>{lines.map(x=><View key={x.currency_code} style={styles.balanceTile}><Text style={styles.balanceCurrency}>{currencyFa(x.currency_code)}</Text><Text style={[styles.balanceValue,{color:x.amount<0?'#FF9B9B':x.amount>0?'#70DDB6':colors.text}]}>{money(x.amount)}</Text><Text style={styles.balanceMeaning}>نقد واقعی</Text></View>)}</View>)}</Surface>;
}
function BrokersScreen({onBack,isEmployee=false,assignedBrokerId=null,assignedBrokerUuid=null,showManagerData=true,onlineBrokerUuids=[]}:{onBack:()=>void;isEmployee?:boolean;assignedBrokerId?:number|null;assignedBrokerUuid?:string|null;showManagerData?:boolean;onlineBrokerUuids?:string[]}) {
 const db=useSQLiteContext(); const syncNow=useContext(CloudSyncContext); const [brokers,setBrokers]=useState<Broker[]>([]);
 const [balances,setBalances]=useState<Record<number,BrokerBalance[]>>({});
 const [balanceError,setBalanceError]=useState('');
 const [selected,setSelected]=useState<Broker|null>(null); const [shareFormatOpen,setShareFormatOpen]=useState(false); const [aggregateSelection,setAggregateSelection]=useState<{kind:'claim'|'debt';currency:string}|null>(null); const [aggregateTransactions,setAggregateTransactions]=useState<AggregateTransactionRow[]>([]);
 const [brokerPage,setBrokerPage]=useState<'customers'|'expenses'|null>(null);
 const [brokerOwnerUserId,setBrokerOwnerUserId]=useState<string|null>(null);
 const [brokerOwnerResolved,setBrokerOwnerResolved]=useState(false);
 const [selectedBrokerUuid,setSelectedBrokerUuid]=useState<string|null>(null);
 const [brokerCustomers,setBrokerCustomers]=useState<Customer[]>([]);
 const [brokerExpenses,setBrokerExpenses]=useState<ExpenseRow[]>([]);
 const [brokerDataDialog,setBrokerDataDialog]=useState(false);
 const [brokerDataTab,setBrokerDataTab]=useState<'customers'|'expenses'>('customers');
 const [entries,setEntries]=useState<BrokerEntry[]>([]);
 const [transferOpen,setTransferOpen]=useState(false);
 const [transferFrom,setTransferFrom]=useState(0); const [transferTo,setTransferTo]=useState(0); const [transferAmount,setTransferAmount]=useState(''); const [transferCurrency,setTransferCurrency]=useState('AFN'); const [transferNote,setTransferNote]=useState(''); const [transferSaving,setTransferSaving]=useState(false);
 const saveBrokerTransfer=async()=>{if(isEmployee)return;const n=Number(transferAmount.replace(/,/g,''));const from=brokers.find(x=>x.id===transferFrom),to=brokers.find(x=>x.id===transferTo);if(!from||!to||from.id===to.id||!Number.isFinite(n)||n<=0){Alert.alert('اطلاعات ناقص','مبدأ، مقصد متفاوت و مبلغ معتبر را انتخاب کنید.');return;}setTransferSaving(true);try{const d=today();await db.withTransactionAsync(async()=>{await db.runAsync('INSERT INTO broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,0,?,?,?,?)',from.id,transferCurrency,-n,'انتقال به صراف '+to.name+(transferNote.trim()?' • '+transferNote.trim():''),d);await db.runAsync('INSERT INTO broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,0,?,?,?,?)',to.id,transferCurrency,n,'انتقال از صراف '+from.name+(transferNote.trim()?' • '+transferNote.trim():''),d);});setTransferOpen(false);setTransferAmount('');setTransferNote('');await load();Alert.alert('انجام شد','انتقال صراف به صراف ثبت شد.');}catch(e){Alert.alert('خطا','انتقال ثبت نشد: '+(e instanceof Error?e.message:'خطای ناشناخته'));}finally{setTransferSaving(false);}};

 const [selectedEntry,setSelectedEntry]=useState<BrokerEntry|null>(null);
 const [brokerPaymentEdit,setBrokerPaymentEdit]=useState<{id:number;type:'RECEIVE'|'PAY';amount:string;currency_code:string;date:string;note:string}|null>(null);
 const [brokerPaymentSaving,setBrokerPaymentSaving]=useState(false);

 useEffect(()=>{const sub=BackHandler.addEventListener('hardwareBackPress',()=>{if(brokerPage){setBrokerPage(null);return true;}if(selected){setSelected(null);return true;}return false;});return()=>sub.remove();},[brokerPage,selected]);
 const [query,setQuery]=useState(''); const [searchOpen,setSearchOpen]=useState(false); const [balancesExpanded,setBalancesVisible]=useState(true);
 const [dialog,setDialog]=useState(false);
 const [editOpen,setEditOpen]=useState(false); const [editName,setEditName]=useState(''); const [editPhone,setEditPhone]=useState(''); const [editAddress,setEditAddress]=useState('');
 const [name,setName]=useState(''); const [phone,setPhone]=useState(''); const [address,setAddress]=useState(''); const [saving,setSaving]=useState(false); const setBrokerPhoto=async()=>{if(isEmployee)return;if(!selected)return;try{const p=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:0.85});if(p.canceled||!p.assets?.[0])return;const asset=p.assets[0];const ext=(asset.fileName?.split('.').pop()||'jpg').replace(/[^a-zA-Z0-9]/g,'')||'jpg';const uri=(FileSystem.documentDirectory||'')+'broker-profile-'+selected.id+'-'+Date.now()+'.'+ext;await FileSystem.copyAsync({from:asset.uri,to:uri});await db.runAsync('UPDATE brokers SET image_path=? WHERE id=?',uri,selected.id);setSelected({...selected,image_path:uri});await load();}catch(e){Alert.alert('خطا','عکس پروفایل ذخیره نشد.');}}; const currencies=['USD','AFN','PKR','IRR','SAR','TRY']; const money=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2});
 useEffect(()=>{let alive=true;const run=async()=>{setBrokerOwnerUserId(null);setBrokerOwnerResolved(!selected||isEmployee);setSelectedBrokerUuid(null);setBrokerCustomers([]);setBrokerExpenses([]);if(!selected||isEmployee)return;try{let ownerId:string|null=null;let brokerUuid:string|null=null;const alias=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',selected.id);brokerUuid=alias?.broker_uuid||null;if(!brokerUuid){const cached=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM broker_directory_cache WHERE local_broker_id=?',selected.id);brokerUuid=cached?.broker_uuid||null;}if(brokerUuid&&supabase){const r=await supabase.from('user_profiles').select('user_id').eq('assigned_broker_uuid',brokerUuid).eq('role','employee').eq('active',true).maybeSingle();ownerId=r.data?.user_id||null;}if(!ownerId&&supabase){const r=await supabase.from('user_profiles').select('user_id').eq('broker_id',selected.id).eq('role','employee').eq('active',true).maybeSingle();ownerId=r.data?.user_id||null;}if(!alive)return;setBrokerOwnerUserId(ownerId);setBrokerOwnerResolved(true);setSelectedBrokerUuid(brokerUuid);const [cs,es]=await Promise.all([brokerUuid?db.getAllAsync<Customer>('SELECT id,name,phone,address,image_path,owner_user_id,broker_uuid,local_broker_id FROM customers WHERE broker_uuid=? OR local_broker_id=?'+(ownerId?' OR owner_user_id=?':'')+' ORDER BY name',...(ownerId?[brokerUuid,selected.id,ownerId]:[brokerUuid,selected.id])):db.getAllAsync<Customer>('SELECT id,name,phone,address,image_path,owner_user_id,broker_uuid,local_broker_id FROM customers WHERE local_broker_id=?'+(ownerId?' OR owner_user_id=?':'')+' ORDER BY name',...(ownerId?[selected.id,ownerId]:[selected.id])),brokerUuid?db.getAllAsync<ExpenseRow>('SELECT * FROM expenses WHERE broker_uuid=?'+(ownerId?' OR owner_user_id=?':'')+' ORDER BY date DESC,id DESC',...(ownerId?[brokerUuid,ownerId]:[brokerUuid])):ownerId?db.getAllAsync<ExpenseRow>('SELECT * FROM expenses WHERE owner_user_id=? ORDER BY date DESC,id DESC',ownerId):Promise.resolve([])]);if(alive){setBrokerCustomers(cs);setBrokerExpenses(es);}}catch(e){console.warn(e);if(alive)setBrokerOwnerResolved(true);}};run();return()=>{alive=false;};},[db,selected,isEmployee]);
 const load=useCallback(async()=>{
  let grouped:Record<number,BrokerBalance[]>={};
  try{
   let nextBrokers:Broker[];
   if(isEmployee&&showManagerData){
    const directory=await db.getAllAsync<{broker_uuid:string;name:string;local_broker_id:number|null}>('SELECT broker_uuid,name,local_broker_id FROM broker_directory_cache ORDER BY name COLLATE NOCASE');
    nextBrokers=directory.map((item,index)=>({id:item.broker_uuid===assignedBrokerUuid&&assignedBrokerId!==null?assignedBrokerId:(item.local_broker_id??-(index+1)),name:item.name,phone:null,address:null,image_path:null}));
   }else{
    nextBrokers=await db.getAllAsync<Broker>('SELECT id,name,phone,address,image_path FROM brokers '+(isEmployee?'WHERE id=? ':'')+'ORDER BY name COLLATE NOCASE',...(isEmployee?[assignedBrokerId||0]:[]));
   }
   setBrokers(nextBrokers);
   const localBrokerFilter=isEmployee&&!showManagerData?(assignedBrokerId||-1):0;
   const rows=await db.getAllAsync<BrokerBalance & {broker_id:number}>(`SELECT broker_id,currency_code,SUM(amount) balance FROM (
    -- Match public.get_broker_cash_balances(): linked ledger rows are counted only
    -- for PAID remittances; retain their original currency and signed amount.
    SELECT bl.broker_id,bl.currency_code,bl.amount
    FROM broker_ledger bl
    WHERE bl.broker_id>0 AND COALESCE(bl.currency_code,'')<>''
      AND COALESCE(bl.description,'') NOT LIKE 'حواله پاس‌شده به صراف%'
      AND COALESCE(bl.description,'') NOT LIKE 'پرداخت حواله ارسالی به گیرنده%'
      AND (COALESCE(bl.remittance_id,0)=0 OR EXISTS(
        SELECT 1 FROM remittances r WHERE r.id=bl.remittance_id AND r.status='PAID'
      ))
      AND NOT EXISTS(
        SELECT 1 FROM remittances r WHERE r.id=bl.remittance_id AND r.status IN ('PENDING','CANCELLED')
      )
    UNION ALL
    -- Exchange rows use the same normalized sign as the online screen's
    -- exchangeCorrections adjustment to the server RPC result.
    SELECT l.broker_id,l.currency_code,
      CASE WHEN t.id IS NULL THEN l.amount
           WHEN l.currency_code=COALESCE(t.counter_currency_code,'AFN') AND t.direction='BUY' THEN ABS(t.afn_amount)
           WHEN l.currency_code=COALESCE(t.counter_currency_code,'AFN') THEN -ABS(t.afn_amount)
           ELSE 0 END
    FROM broker_exchange_ledger l LEFT JOIN exchange_transactions t ON t.id=l.exchange_transaction_id
    UNION ALL
    SELECT l.broker_id,l.currency_code,
      CASE WHEN COALESCE(p.type,CASE WHEN l.description LIKE 'پرداخت پول%' THEN 'PAY' ELSE 'RECEIVE' END)='RECEIVE'
           THEN ABS(l.amount) ELSE -ABS(l.amount) END
    FROM broker_payment_ledger l LEFT JOIN payments p ON p.id=l.payment_id
    UNION ALL
    -- Source/paying broker fallback when no corresponding broker_ledger row exists.
    SELECT COALESCE(NULLIF(r.forwarded_broker_id,0),r.broker_id),
      CASE WHEN r.amount>0 THEN r.currency_code ELSE r.payment_currency_code END,
      CASE WHEN r.direction='OUTGOING'
           THEN CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END
           ELSE -CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END END
    FROM remittances r
    WHERE r.status='PAID' AND COALESCE(NULLIF(r.forwarded_broker_id,0),r.broker_id)>0
      AND COALESCE(NULLIF(r.forwarded_broker_id,0),0)=0
      AND NOT EXISTS(
        SELECT 1 FROM broker_ledger l
        WHERE l.remittance_id=r.id AND l.broker_id=r.broker_id
          AND COALESCE(l.description,'') NOT LIKE 'حواله پاس‌شده به صراف%'
          AND COALESCE(l.description,'') NOT LIKE 'کارمزد صراف حواله پاس‌شده%'
      )
    UNION ALL
    -- A forwarded broker is a separate account and receives/pays payment_amount.
    SELECT r.forwarded_broker_id,r.payment_currency_code,
      CASE WHEN ?=1 THEN -ABS(r.payment_amount) ELSE ABS(r.payment_amount) END
    FROM remittances r
    WHERE r.forwarded_broker_id>0 AND r.status IN ('PENDING','PAID')
      AND COALESCE(r.payment_currency_code,'')<>'' AND COALESCE(r.payment_amount,0)>0
    UNION ALL
    -- Outgoing remittance paid by a broker: include the payer amount only if
    -- no broker-ledger entry already represents this remittance.
    SELECT r.broker_id,r.payment_currency_code,
      CASE WHEN ?=1 THEN -ABS(r.payment_amount) ELSE ABS(r.payment_amount) END
    FROM remittances r
    WHERE COALESCE(r.forwarded_broker_id,0)=0 AND r.direction='OUTGOING'
      AND r.payer_party_type='BROKER' AND r.status IN ('PENDING','PAID')
      AND COALESCE(r.payment_currency_code,'')<>'' AND COALESCE(r.payment_amount,0)>0
      AND NOT EXISTS(
        SELECT 1 FROM broker_ledger l
        WHERE l.remittance_id=r.id AND l.broker_id=r.broker_id
          AND COALESCE(l.description,'') NOT LIKE 'حواله پاس‌شده به صراف%'
          AND COALESCE(l.description,'') NOT LIKE 'کارمزد صراف حواله پاس‌شده%'
      )
    UNION ALL
    SELECT p.broker_id,p.currency_code,
      CASE WHEN p.type='RECEIVE' THEN ABS(p.amount) ELSE -ABS(p.amount) END
    FROM payments p
    WHERE p.broker_id>0 AND NOT EXISTS(
      SELECT 1 FROM broker_payment_ledger l WHERE l.payment_id=p.id AND l.broker_id=p.broker_id
    )
    UNION ALL
    -- Broker expenses are part of the online calculation as well.
    SELECT c.local_broker_id,e.currency_code,e.amount
    FROM expenses e JOIN canonical_broker_links c ON c.broker_uuid=e.broker_uuid
    WHERE COALESCE(e.currency_code,'')<>''
   ) WHERE (?=0 OR broker_id=?) GROUP BY broker_id,currency_code`,isEmployee?1:0,isEmployee?1:0,localBrokerFilter,localBrokerFilter);
   grouped={};
   rows.forEach(r=>{(grouped[r.broker_id]??=[]).push({currency_code:r.currency_code,balance:Number(r.balance)||0});});
   if(isEmployee){
    if(!supabase)throw new Error('اتصال سرور برای دریافت بیلانس صراف‌ها برقرار نیست.');
    const {data,error}=await supabase.rpc('get_broker_cash_balances');
    if(error)throw new Error(error.message||'دریافت بیلانس صراف‌ها از سرور ناموفق بود.');
    const links=await db.getAllAsync<{local_broker_id:number;broker_uuid:string}>(`SELECT local_broker_id,broker_uuid FROM broker_directory_cache WHERE local_broker_id IS NOT NULL
      UNION SELECT local_broker_id,broker_uuid FROM canonical_broker_links`);
    const localIdByUuid:Record<string,number>={};
    links.forEach(link=>{localIdByUuid[String(link.broker_uuid)]=Number(link.local_broker_id);});
    // Include directory-only brokers too: they use the same stable negative
    // display IDs as nextBrokers when no local broker row exists.
    const directoryLinks=await db.getAllAsync<{broker_uuid:string;local_broker_id:number|null}>('SELECT broker_uuid,local_broker_id FROM broker_directory_cache ORDER BY name COLLATE NOCASE');
    directoryLinks.forEach((item,index)=>{localIdByUuid[String(item.broker_uuid)]=item.local_broker_id===null?-(index+1):Number(item.local_broker_id);});
    // The RPC is scoped to this employee's assigned broker. Use the profile's
    // stable assignment as the local display key even if this phone's alias cache
    // was cleared or has not yet been rebuilt.
    if(assignedBrokerUuid&&assignedBrokerId!==null)localIdByUuid[String(assignedBrokerUuid)]=Number(assignedBrokerId);
    const unresolved=nextBrokers.filter(b=>Number(b.id)===Number(assignedBrokerId)).filter(b=>!Object.values(localIdByUuid).includes(Number(b.id)));
    if(unresolved.length)throw new Error('شناسه مرکزی بعضی صراف‌ها در این گوشی وصل نیست؛ ابتدا همگام‌سازی سرور را اجرا کنید.');
    const employeeGrouped:Record<number,BrokerBalance[]>={};
    (data||[]).forEach((row:any)=>{
     const localId=localIdByUuid[String(row.broker_uuid)];
     if(localId===undefined)return;
     (employeeGrouped[localId]??=[]).push({currency_code:String(row.currency_code),balance:Number(row.amount)||0});
    });
    const adjustments=await supabase.from('daily_cash_closings').select('broker_uuid,currency_code,difference').eq('scope_type','broker').lte('close_date',today());
    if(adjustments.error)throw adjustments.error;
    for(const adjustment of adjustments.data||[]){
     const localId=localIdByUuid[String(adjustment.broker_uuid)];
     if(localId===undefined)continue;
     const row=(employeeGrouped[localId]||[]).find(x=>x.currency_code===adjustment.currency_code);
     if(row)row.balance+=Number(adjustment.difference)||0;
     else (employeeGrouped[localId]??=[]).push({currency_code:String(adjustment.currency_code),balance:Number(adjustment.difference)||0});
    }
    setBalances(employeeGrouped);
    setBalanceError('');
    return;
   }
   if(!supabase)throw new Error('اتصال سرور برای یکسان‌سازی بیلانس صراف‌ها برقرار نیست.');
   const {data:serverRows,error:serverError}=await supabase.rpc('get_broker_cash_balances');
   if(serverError)throw new Error('دریافت بیلانس صراف‌ها از سرور ناموفق بود: '+serverError.message);
   const links=await db.getAllAsync<{local_broker_id:number;broker_uuid:string}>(`SELECT local_broker_id,broker_uuid FROM broker_directory_cache WHERE local_broker_id IS NOT NULL
     UNION SELECT local_broker_id,broker_uuid FROM canonical_broker_links`);
   const serverBalances:Record<number,BrokerBalance[]>={};
   for(const row of (serverRows||[]) as any[]){
    const link=links.find(item=>String(item.broker_uuid)===String(row.broker_uuid));
    if(!link)continue;
    (serverBalances[Number(link.local_broker_id)]??=[]).push({currency_code:String(row.currency_code),balance:Number(row.amount)||0});
   }
   const exchangeCorrections=await db.getAllAsync<{broker_id:number;currency_code:string;delta:number}>(`SELECT l.broker_id,l.currency_code,SUM(CASE WHEN t.id IS NULL THEN 0 WHEN l.currency_code=COALESCE(t.counter_currency_code,'AFN') AND t.direction='BUY' THEN ABS(t.afn_amount)-l.amount WHEN l.currency_code=COALESCE(t.counter_currency_code,'AFN') THEN -ABS(t.afn_amount)-l.amount ELSE -l.amount END) delta FROM broker_exchange_ledger l LEFT JOIN exchange_transactions t ON t.id=l.exchange_transaction_id GROUP BY l.broker_id,l.currency_code`);
   for(const correction of exchangeCorrections){
    const list=serverBalances[correction.broker_id]??(serverBalances[correction.broker_id]=[]);
    const row=list.find(x=>x.currency_code===correction.currency_code);
    if(row)row.balance+=Number(correction.delta)||0;
    else if(Math.abs(Number(correction.delta)||0)>0.000001)list.push({currency_code:correction.currency_code,balance:Number(correction.delta)||0});
   }
   const adjustments=await supabase.from('daily_cash_closings').select('broker_uuid,currency_code,difference').eq('scope_type','broker').lte('close_date',today());
   if(adjustments.error)throw adjustments.error;
   for(const adjustment of adjustments.data||[]){
    const link=links.find(item=>String(item.broker_uuid)===String(adjustment.broker_uuid));
    if(!link)continue;
    const list=serverBalances[Number(link.local_broker_id)]??(serverBalances[Number(link.local_broker_id)]=[]);
    const row=list.find(x=>x.currency_code===adjustment.currency_code);
    if(row)row.balance+=Number(adjustment.difference)||0;
    else list.push({currency_code:String(adjustment.currency_code),balance:Number(adjustment.difference)||0});
   }
   setBalances({...grouped,...serverBalances});
   setBalanceError('');
  }catch(e:any){
   // Keep the locally calculated ledger balances visible when the server is offline.
   setBalances(grouped);
   setBalanceError('');
   console.warn('Broker balance load failed',e);
  }
 },[db,isEmployee,assignedBrokerId,assignedBrokerUuid,showManagerData]);
 const loadEntries=useCallback(async(id:number)=>{
  return db.getAllAsync<BrokerEntry>(`SELECT *,SUM(amount) OVER(PARTITION BY currency_code ORDER BY date,id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) balance_after FROM (
   SELECT l.id,CASE WHEN r.direction='OUTGOING' AND r.payer_party_type='BROKER' AND l.description NOT LIKE 'کارمزد صراف حواله%' THEN COALESCE(r.payment_currency_code,l.currency_code) ELSE l.currency_code END currency_code,CASE WHEN r.direction='OUTGOING' AND r.payer_party_type='BROKER' AND l.description NOT LIKE 'کارمزد صراف حواله%' THEN COALESCE(NULLIF(r.payment_amount,0),l.amount) ELSE l.amount END amount,CASE WHEN l.description LIKE 'پرداخت حواله دریافتی به گیرنده%' THEN 'حواله دریافتی' ELSE l.description END description,l.date,COALESCE(r.tracking_number,'') tracking_number,'حواله' kind,COALESCE(r.sender_name,'')||' ← '||COALESCE(r.receiver_name,'')||' • مقصد: '||COALESCE(r.payment_amount,0)||' '||COALESCE(r.payment_currency_code,'') extra FROM broker_ledger l LEFT JOIN remittances r ON r.id=l.remittance_id WHERE l.broker_id=? AND l.description NOT LIKE 'حواله پاس‌شده به صراف%' AND l.description NOT LIKE 'پرداخت حواله ارسالی به گیرنده%' AND NOT EXISTS(SELECT 1 FROM remittances pr WHERE pr.id=l.remittance_id AND pr.status='CANCELLED') AND (l.description='حواله ارسالی به صراف' OR NOT EXISTS(SELECT 1 FROM remittances pr WHERE pr.id=l.remittance_id AND pr.status='PENDING'))
   UNION ALL SELECT l.id+100000000,CASE WHEN t.id IS NULL THEN l.currency_code ELSE COALESCE(t.counter_currency_code,'AFN') END currency_code,CASE WHEN t.id IS NULL THEN l.amount WHEN t.direction='BUY' THEN ABS(t.afn_amount) ELSE -ABS(t.afn_amount) END amount,l.description,l.date,'' tracking_number,'معامله ارز' kind,CASE WHEN t.id IS NULL THEN '' ELSE (CASE WHEN t.direction='BUY' THEN 'خرید ' ELSE 'فروش ' END)||t.foreign_amount||' '||t.currency_code||' • نرخ '||t.exchange_rate||' • مجموع '||t.afn_amount||' '||COALESCE(t.counter_currency_code,'AFN') END extra FROM broker_exchange_ledger l LEFT JOIN exchange_transactions t ON t.id=l.exchange_transaction_id WHERE l.broker_id=? AND (t.id IS NULL OR l.currency_code=COALESCE(t.counter_currency_code,'AFN'))
   UNION ALL SELECT l.id+200000000,l.currency_code,CASE WHEN p.type='RECEIVE' THEN ABS(l.amount) ELSE -ABS(l.amount) END,l.description,l.date,'' tracking_number,'دریافت/پرداخت' kind,CASE WHEN p.type='RECEIVE' THEN 'دریافت پول' ELSE 'پرداخت پول' END||' • '||p.amount||' '||p.currency_code||' • '||COALESCE(p.note,'') extra FROM broker_payment_ledger l LEFT JOIN payments p ON p.id=l.payment_id WHERE l.broker_id=?
   UNION ALL SELECT r.id+300000000,CASE WHEN r.amount>0 THEN r.currency_code ELSE r.payment_currency_code END,CASE WHEN r.direction='OUTGOING' THEN CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END ELSE -CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END END,CASE WHEN r.direction='OUTGOING' THEN 'حواله ارسالی' ELSE 'حواله دریافتی' END,r.date,r.tracking_number,'حواله قدیمی',COALESCE(r.sender_name,'')||' ← '||COALESCE(r.receiver_name,'')||' • مقصد: '||COALESCE(r.payment_amount,0)||' '||COALESCE(r.payment_currency_code,'') FROM remittances r WHERE r.status='PAID' AND r.broker_id=? AND NOT EXISTS(SELECT 1 FROM broker_ledger l WHERE l.remittance_id=r.id AND l.broker_id=?)
   UNION ALL SELECT p.id+400000000,p.currency_code,CASE WHEN p.type='RECEIVE' THEN ABS(p.amount) ELSE -ABS(p.amount) END,CASE WHEN p.type='RECEIVE' THEN 'دریافت پول' ELSE 'پرداخت پول' END,p.date,'','پرداخت قدیمی',COALESCE(p.note,'') FROM payments p WHERE p.broker_id=? AND NOT EXISTS(SELECT 1 FROM broker_payment_ledger l WHERE l.payment_id=p.id AND l.broker_id=?)
  ) ORDER BY date DESC,id DESC`,id,id,id,id,id,id,id);
 },[db,isEmployee]);
 useEffect(()=>{let active=true;const refreshData=async()=>{try{if(syncNow)await syncNow();}catch(e){console.warn('Broker screen cloud refresh failed',e);}if(active)await load();};void refreshData();const refresh=setInterval(()=>{if(AppState.currentState==='active')void load();},10000);return()=>{active=false;clearInterval(refresh);};},[load,syncNow]);
 useEffect(()=>{if(selected&&(!isEmployee||showManagerData||selected.id===assignedBrokerId))void loadEntries(selected.id).then(setEntries);else setEntries([]);},[selected,loadEntries,isEmployee,assignedBrokerId,showManagerData]);
 const openBrokerAggregate=async(kind:'claim'|'debt',code:string)=>{setAggregateSelection({kind,currency:code});setAggregateTransactions([]);const targets=brokers.filter(b=>{const v=(balances[b.id]||[]).find(x=>x.currency_code===code)?.balance||0;return kind==='claim'?v<0:v>0;});const allRows=await Promise.all(targets.map(async b=>(await loadEntries(b.id)).filter(e=>e.currency_code===code).map(e=>({...e,accountName:b.name,source:e.kind}))));setAggregateTransactions(allRows.flat().sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id));};
 if(selected&&brokerPage==='customers')return <CustomersScreen onBack={()=>setBrokerPage(null)} ownerFilterUserId={brokerOwnerUserId} ownerFilterResolved={brokerOwnerResolved} brokerUuid={selectedBrokerUuid} localBrokerId={selected.id}/>;
 if(selected&&brokerPage==='expenses'&&(selectedBrokerUuid||brokerOwnerUserId))return <ExpensesScreen onBack={()=>setBrokerPage(null)} ownerFilterUserId={brokerOwnerUserId} brokerUuid={selectedBrokerUuid}/>;

 const openBrokerPaymentEdit=async(entry:BrokerEntry)=>{
  if(isEmployee||!selected||!['دریافت/پرداخت','پرداخت قدیمی'].includes(entry.kind))return;
  const paymentId=entry.id-(entry.kind==='دریافت/پرداخت'?200000000:400000000);
  const p=await db.getFirstAsync<{id:number;type:'RECEIVE'|'PAY';amount:number;currency_code:string;date:string;note:string|null}>('SELECT id,type,amount,currency_code,date,note FROM payments WHERE id=? AND broker_id=?',paymentId,selected.id);
  if(!p){Alert.alert('رکورد پیدا نشد','این دریافت یا پرداخت دیگر در حساب صراف موجود نیست.');return;}
  setBrokerPaymentEdit({id:p.id,type:p.type,amount:String(p.amount),currency_code:p.currency_code,date:p.date,note:p.note||''});
  setSelectedEntry(null);
 };
 const saveBrokerPaymentEdit=async()=>{
  if(isEmployee||!selected||!brokerPaymentEdit||brokerPaymentSaving)return;
  const n=Number(brokerPaymentEdit.amount.replace(/,/g,''));
  if(!Number.isFinite(n)||n<=0||!isValidLocalDate(brokerPaymentEdit.date)){Alert.alert('اطلاعات نامعتبر','مبلغ و تاریخ را بررسی کنید.');return;}
  setBrokerPaymentSaving(true);
  try{
   await db.withTransactionAsync(async()=>{
    await db.runAsync('UPDATE payments SET type=?,amount=?,currency_code=?,date=?,note=? WHERE id=? AND broker_id=?',brokerPaymentEdit.type,n,brokerPaymentEdit.currency_code,brokerPaymentEdit.date,brokerPaymentEdit.note.trim()||null,brokerPaymentEdit.id,selected.id);
    await db.runAsync('DELETE FROM broker_payment_ledger WHERE payment_id=?',brokerPaymentEdit.id);
    await db.runAsync('INSERT INTO broker_payment_ledger(broker_id,payment_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',selected.id,brokerPaymentEdit.id,brokerPaymentEdit.currency_code,n,brokerPaymentEdit.type==='RECEIVE'?'دریافت پول از صراف':'پرداخت پول به صراف',brokerPaymentEdit.date);
   });
   setBrokerPaymentEdit(null);await load();await loadEntries(selected.id);
  }catch(e:any){Alert.alert('خطا','ویرایش دریافت/پرداخت صراف ناموفق بود: '+(e?.message||'خطای نامشخص'));}
  finally{setBrokerPaymentSaving(false);}
 };
 const deleteBrokerPayment=(entry:BrokerEntry)=>{
  if(isEmployee||!selected||!['دریافت/پرداخت','پرداخت قدیمی'].includes(entry.kind))return;
  const paymentId=entry.id-(entry.kind==='دریافت/پرداخت'?200000000:400000000);
  Alert.alert('حذف دریافت/پرداخت صراف','آیا این گردش از حساب صراف حذف شود؟ این عمل قابل برگشت نیست.',[
   {text:'انصراف',style:'cancel'},
   {text:'حذف',style:'destructive',onPress:async()=>{
    setBrokerPaymentSaving(true);
    try{
     const payment=await db.getFirstAsync<{id:number}>('SELECT id FROM payments WHERE id=? AND broker_id=?',paymentId,selected.id);
     if(!payment){Alert.alert('رکورد پیدا نشد','این دریافت یا پرداخت دیگر در حساب صراف موجود نیست.');return;}
     await db.withTransactionAsync(async()=>{
      await db.runAsync('DELETE FROM broker_payment_ledger WHERE payment_id=? AND broker_id=?',paymentId,selected.id);
      await db.runAsync('DELETE FROM payments WHERE id=? AND broker_id=?',paymentId,selected.id);
     });
     setSelectedEntry(null);
     await load();
     await loadEntries(selected.id);
     if(syncNow){const synced=await syncNow();if(!synced)Alert.alert('حذف در گوشی انجام شد','ارسال حذف به سرور کامل نشد؛ پس از اتصال اینترنت دوباره همگام‌سازی کنید.');}
    }catch(e:any){Alert.alert('خطا','حذف دریافت/پرداخت صراف ناموفق بود: '+(e?.message||'خطای نامشخص'));}
    finally{setBrokerPaymentSaving(false);}
   }}
  ]);
 };
 const save=async()=>{
  if(isEmployee)return;
  if(!name.trim()||saving)return;
  setSaving(true);
  try{
   const exists=await db.getFirstAsync<{id:number}>('SELECT id FROM brokers WHERE name=? COLLATE NOCASE',name.trim());
   if(exists){return;}
   await db.runAsync('INSERT INTO brokers(name,phone,address) VALUES(?,?,?)',name.trim(),phone.trim(),address.trim());
   setName('');setPhone('');setAddress('');setDialog(false);await load();
  }finally{setSaving(false);}
 };
 const openBrokerEdit=()=>{if(!selected)return;setEditName(selected.name);setEditPhone(selected.phone||'');setEditAddress(selected.address||'');setEditOpen(true);};
 const saveBrokerEdit=async()=>{if(isEmployee)return;if(!selected||!editName.trim()||saving)return;setSaving(true);try{const duplicate=await db.getFirstAsync<{id:number}>('SELECT id FROM brokers WHERE name=? COLLATE NOCASE AND id<>?',editName.trim(),selected.id);if(duplicate){Alert.alert('نام تکراری','صراف دیگری با این نام وجود دارد.');return;}await db.runAsync('UPDATE brokers SET name=?,phone=?,address=? WHERE id=?',editName.trim(),editPhone.trim()||null,editAddress.trim()||null,selected.id);setSelected({...selected,name:editName.trim(),phone:editPhone.trim()||null,address:editAddress.trim()||null});setEditOpen(false);await load();if(selected)await loadEntries(selected.id);}finally{setSaving(false);}};
 const deleteBroker=()=>{if(isEmployee)return;if(!selected)return;Alert.alert('حذف صراف','آیا این صراف حذف شود؟',[{text:'انصراف',style:'cancel'},{text:'حذف',style:'destructive',onPress:async()=>{const used=await db.getFirstAsync<{n:number}>(`SELECT (SELECT COUNT(*) FROM broker_ledger WHERE broker_id=?)+(SELECT COUNT(*) FROM broker_exchange_ledger WHERE broker_id=?)+(SELECT COUNT(*) FROM broker_payment_ledger WHERE broker_id=?)+(SELECT COUNT(*) FROM payments WHERE broker_id=?)+(SELECT COUNT(*) FROM remittances WHERE broker_id=?) n`,selected.id,selected.id,selected.id,selected.id,selected.id);if((used?.n||0)>0){Alert.alert('حذف ممکن نیست','این صراف سابقه مالی یا حواله دارد. برای حفظ تاریخچه، نام او را ویرایش کنید.');return;}await db.runAsync('DELETE FROM brokers WHERE id=?',selected.id);setSelected(null);await load();}}]);};
 const filtered=brokers.filter(b=>(b.name+' '+(b.phone||'')+' '+(b.address||'')).toLowerCase().includes(query.toLowerCase().trim()));
 const all=currencies.map(c=>({code:c,owed:brokers.reduce((sum,b)=>sum+Math.max(0,(balances[b.id]||[]).find(x=>x.currency_code===c)?.balance||0),0),due:brokers.reduce((sum,b)=>sum+Math.max(0,-((balances[b.id]||[]).find(x=>x.currency_code===c)?.balance||0)),0)}));
 const shareBrokerBalance=async(format:'text'|'pdf'|'excel')=>{
  if(!selected)return;
  const title='بیلانس صراف '+selected.name;
  const shareDate=dateBoth(today());
  const currencyRows=currencies.map(code=>{const value=(balances[selected.id]||[]).find(x=>x.currency_code===code)?.balance||0;return [code,String(value),value>0?'بدهی ما':value<0?'طلب ما':'تسویه'];});
  const rows:string[][]=[['تاریخ اشتراک',shareDate],[],['ارز','بیلانس','وضعیت'],...currencyRows.map(x=>[x[0],x[1],x[2]])];
  const lines=[title,'تاریخ اشتراک: '+shareDate,'',...currencyRows.map(x=>currencyFa(x[0])+': '+money(Math.abs(Number(x[1])))+' ('+x[2]+')')];
  try{if(format==='text')await Share.share({title,message:lines.join('\n')});else if(format==='pdf')await exportPdf(title,rows,'broker-balance-'+safeExportName(selected.name));else await exportExcel(title,rows,'broker-balance-'+safeExportName(selected.name));}catch(e:any){Alert.alert('خطا در اشتراک بیلانس',e?.message||'گزارش آماده نشد.');}
 };
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.Content title={selected?selected.name:'صراف‌ها'} titleStyle={styles.appbarTitle}/>{selected?((!isEmployee||showManagerData||selected.id===assignedBrokerId)?<ExportMenu title="دفتر حساب صراف" fileBase={'دفتر-حساب-صراف-'+selected.name} rows={ [['تاریخ','شرح','ارز','مبلغ','بیلانس','توضیحات'],...entries.slice().reverse().map(e=>[dateBoth(e.date),e.description||'',e.currency_code,String(e.amount),String(e.balance_after),e.extra||''])] }/>:null):<><Appbar.Action icon={searchOpen?'close':'magnify'} onPress={()=>setSearchOpen(v=>!v)} iconColor={colors.text}/>{!isEmployee&&<><Appbar.Action icon="handshake-outline" onPress={()=>{setTransferFrom(0);setTransferTo(0);setTransferAmount('');setTransferNote('');setTransferCurrency('AFN');setTransferOpen(true);}} iconColor={colors.text}/><Appbar.Action icon="account-plus-outline" onPress={()=>setDialog(true)} iconColor={colors.text}/></>}</>}</Appbar.Header>
  {selected ? (
   <ScrollView contentContainerStyle={styles.customerDetail}>
    <Surface style={[styles.detailHero,{padding:12,borderRadius:18}]}>
     <View style={{width:'100%',flexDirection:'row-reverse',alignItems:'center',gap:9}}>
      {selected.image_path?<Avatar.Image size={54} source={{uri:selected.image_path}}/>:<Avatar.Text size={54} label={selected.name.slice(0,1)} style={styles.customerAvatar}/>}
      <View style={{flex:1,alignItems:'flex-end',gap:2}}>
       <Text variant="titleMedium" style={[styles.detailName,{marginTop:0,fontWeight:'800'}]}>{selected.name}</Text>
       {!!selected.phone&&<Text style={styles.customerMeta}>{selected.phone}</Text>}
       <View style={{flexDirection:'row-reverse',alignItems:'center',gap:5}}><View style={{width:8,height:8,borderRadius:4,backgroundColor:selectedBrokerUuid&&onlineBrokerUuids.includes(selectedBrokerUuid)?'#22C55E':'#64748B'}}/><Text style={styles.customerMeta}>{selectedBrokerUuid&&onlineBrokerUuids.includes(selectedBrokerUuid)?'آنلاین':'آفلاین'}</Text></View>
      </View>
      {!isEmployee&&<View style={{flexDirection:'row',alignItems:'center',gap:0}}>
       <IconButton icon="camera" size={19} onPress={setBrokerPhoto} accessibilityLabel="تغییر عکس صراف"/>
       <IconButton icon="pencil" size={19} onPress={openBrokerEdit} accessibilityLabel="ویرایش صراف"/>
       <IconButton icon="delete-outline" size={19} iconColor="#FF7777" onPress={deleteBroker} accessibilityLabel="حذف صراف"/>
      </View>}
     </View>
     {!!selected.address&&<Text style={[styles.customerMeta,{alignSelf:'stretch',marginTop:5}]}>{selected.address}</Text>}
     {(!isEmployee||showManagerData||selected.id===assignedBrokerId)&&<>
      <Divider style={styles.detailDivider}/>
      <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}>
       <View style={{flexDirection:'row-reverse',alignItems:'center'}}><Text style={styles.detailSectionTitle}>بیلانس</Text><DescriptionInfoButton title="بیلانس حساب صراف" description="این بیلانس گردش‌ها و معاملات حساب صراف با مرکز را نشان می‌دهد. پول نقد موجود در دست صراف در بخش بیلانس نقد جداگانه محاسبه می‌شود."/></View>
       <View style={{flexDirection:'row-reverse',alignItems:'center'}}>{!isEmployee&&<Button compact mode="text" onPress={()=>setShareFormatOpen(true)}><Text style={{color:colors.text,fontSize:22,fontWeight:"700"}}>↗</Text></Button>}<Appbar.Action icon={balancesExpanded?'chevron-up':'chevron-down'} onPress={()=>setBalancesVisible(v=>!v)} iconColor={colors.text}/></View>
      </View>
      {balancesExpanded&&(balanceError?<Text style={styles.customerMeta}>{balanceError}</Text>:<View style={styles.balanceGrid}>{['USD','AFN','PKR','IRR','TRY','SAR'].map(code=>{const v=(balances[selected.id]||[]).find(x=>x.currency_code===code)?.balance||0;const ourDebt=Math.max(0,v);const ourClaim=Math.max(0,-v);return <Surface key={code} style={styles.balanceTile}><Text style={styles.balanceCurrency}>{currencyFa(code)}</Text><View style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center',marginTop:6}}><Text style={styles.balanceMeaning}>بدهی ما</Text><Text style={[styles.balanceValue,{color:ourDebt>0?'#FF9B9B':colors.text}]}>{money(ourDebt)}</Text></View><View style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center',marginTop:4}}><Text style={styles.balanceMeaning}>طلب ما</Text><Text style={[styles.balanceValue,{color:ourClaim>0?'#70DDB6':colors.text}]}>{money(ourClaim)}</Text></View></Surface>;})}</View>)}
      
     </>}
    </Surface>
    {!isEmployee&&<View style={{flexDirection:'row-reverse',gap:8,marginTop:12,flexWrap:'wrap'}}>
     <Button mode="outlined" icon="account-group" onPress={()=>setBrokerPage('customers')}>مشتریان صراف</Button>
     <Button mode="outlined" icon="cash-minus" onPress={()=>setBrokerPage('expenses')}>مصارف صراف</Button>
    </View>}
    {!isEmployee&&!!selectedBrokerUuid&&<BrokerCashBalanceCard brokerUuid={selectedBrokerUuid}/>}
    {(!isEmployee||showManagerData||selected.id===assignedBrokerId)?<>
     <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>{isEmployee?'مرکز':'دفتر حساب صراف'}</Text><Chip compact>{entries.length} گردش</Chip></View>{isEmployee&&<Text style={styles.customerMeta}>گردش‌های حساب بین صراف و مرکز.</Text>}
     {entries.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>هنوز گردش حسابی ثبت نشده است.</Text></Surface>:entries.map(e=><Card key={e.kind+'-'+e.id} style={styles.entryCard} onPress={()=>setSelectedEntry(e)}><Card.Content style={styles.entryRow}><View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{e.description||'گردش حساب'}</Text><Text style={styles.customerMeta}>{dateBoth(e.date)}{e.tracking_number?' • حواله '+e.tracking_number:''} • {e.currency_code} • مانده: {money(e.balance_after)}</Text></View><Text style={[styles.entryAmount,{color:e.amount<0?'#FF9B9B':'#70DDB6'}]}>{e.amount<0?'−':'+'}{money(Math.abs(e.amount))} {e.currency_code}</Text></Card.Content></Card>)}
    </>:<Surface style={styles.empty}><Text style={styles.emptyText}>نام و مشخصات این صراف در فهرست مدیر قابل مشاهده است؛ بیلانس و گردش مالی فقط برای صراف تعیین‌شده به کارمند نمایش داده می‌شود.</Text></Surface>}
   </ScrollView>
  ) : (
   <View style={styles.customerBody}>
    {searchOpen&&<Searchbar placeholder="جستجوی نام، شماره یا آدرس صراف" value={query} onChangeText={setQuery} style={styles.search} inputStyle={styles.searchInput}/>}
    {!isEmployee&&<Surface style={[styles.detailHero,{marginTop:14,alignItems:'stretch'}]}>
     <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}><Text style={styles.detailSectionTitle}>بیلانس مجموعی همه صراف‌ها</Text><Appbar.Action icon={balancesExpanded?'chevron-up':'chevron-down'} onPress={()=>setBalancesVisible(v=>!v)} iconColor={colors.text}/></View>
     {balancesExpanded&&<View style={styles.balanceGrid}>{all.map(x=><Surface key={x.code} style={styles.balanceTile}><Text style={styles.balanceCurrency}>{currencyFa(x.code)}</Text><View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',width:'100%',marginTop:5}}><Pressable onPress={()=>void openBrokerAggregate('debt',x.code)}><Text style={styles.balanceMeaning}>بدهی ما</Text><Text style={[styles.balanceValue,{color:x.owed>0?'#FF9B9B':colors.text}]}>{money(x.owed)}</Text></Pressable></View><View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',width:'100%',marginTop:3}}><Pressable onPress={()=>void openBrokerAggregate('claim',x.code)}><Text style={styles.balanceMeaning}>طلب ما</Text><Text style={[styles.balanceValue,{color:x.due>0?'#70DDB6':colors.text}]}>{money(x.due)}</Text></Pressable></View></Surface>)}</View>}
    </Surface>}
    <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>فهرست صراف‌ها</Text><Chip compact>{brokers.length} صراف</Chip></View>
    <ScrollView contentContainerStyle={styles.customerList}>
     {filtered.length===0?<Surface style={styles.empty}><Text style={styles.emptyTitle}>صرافی پیدا نشد</Text>{!isEmployee&&<Button onPress={()=>setDialog(true)}>ثبت صراف</Button>}</Surface>:filtered.map(b=><Card key={b.id} style={styles.customerCard} onPress={()=>setSelected(b)}>
      <Card.Content style={styles.customerRow}>
       {b.image_path?<Avatar.Image size={44} source={{uri:b.image_path}}/>:<Avatar.Text size={44} label={b.name.slice(0,1)} style={styles.customerAvatar}/>}
       <View style={styles.customerInfo}>
        <Text style={styles.customerName}>{b.name}</Text>
        {!!b.phone&&<Text style={styles.customerMeta}>{b.phone}</Text>}
        {(!isEmployee||b.id===assignedBrokerId)&&<Text style={styles.customerMeta}>{balanceError?'دریافت بیلانس ناموفق':(currencies.map(c=>{const v=(balances[b.id]||[]).find(x=>x.currency_code===c)?.balance||0;return Math.abs(v)>0.000001?c+': '+money(v):'';}).filter(Boolean).join(' | ')||'حساب تسویه')}</Text>}
       </View>
       <Icon source="chevron-left" size={22} color={colors.muted}/>
      </Card.Content>
     </Card>)}
    </ScrollView>
   </View>
  )}
  <Portal><Dialog visible={shareFormatOpen} onDismiss={()=>setShareFormatOpen(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>اشتراک بیلانس صراف</Dialog.Title><Dialog.Content><Text style={styles.customerMeta}>فرمت گزارش را انتخاب کنید.</Text></Dialog.Content><Dialog.Actions><View style={{width:'100%',flexDirection:'row-reverse',flexWrap:'wrap',justifyContent:'space-between',gap:6}}><Button compact mode="outlined" onPress={()=>{setShareFormatOpen(false);void shareBrokerBalance('excel');}}>اکسل</Button><Button compact mode="outlined" onPress={()=>{setShareFormatOpen(false);void shareBrokerBalance('text');}}>متنی</Button><Button compact mode="outlined" onPress={()=>{setShareFormatOpen(false);void shareBrokerBalance('pdf');}}>PDF</Button><Button compact mode="contained" onPress={()=>setShareFormatOpen(false)}>برگشت</Button></View></Dialog.Actions></Dialog><Dialog visible={brokerDataDialog} onDismiss={()=>setBrokerDataDialog(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>{brokerDataTab==='customers'?'مشتریان صراف':'مصارف صراف'} • {selected?.name||''}</Dialog.Title><Dialog.Content><View style={{flexDirection:'row-reverse',gap:8,marginBottom:10}}><Button mode={brokerDataTab==='customers'?'contained':'outlined'} onPress={()=>setBrokerDataTab('customers')}>مشتریان</Button><Button mode={brokerDataTab==='expenses'?'contained':'outlined'} onPress={()=>setBrokerDataTab('expenses')}>مصارف</Button></View>{!brokerOwnerUserId?<Text style={styles.customerMeta}>برای این صراف کارمند متصل و فعال پیدا نشد.</Text>:brokerDataTab==='customers'?(brokerCustomers.length?brokerCustomers.map(c=><Text key={c.id} style={[styles.customerMeta,{paddingVertical:5}]}>{c.name}{c.phone?' • '+c.phone:''}</Text>):<Text style={styles.customerMeta}>برای این صراف مشتری ثبت نشده است.</Text>):(brokerExpenses.length?brokerExpenses.map(e=><Text key={e.id} style={[styles.customerMeta,{paddingVertical:5}]}>{e.date} • {e.category} • {money(e.amount)} {e.currency_code}</Text>):<Text style={styles.customerMeta}>برای این صراف مصرف ثبت نشده است.</Text>)}</Dialog.Content><Dialog.Actions><Button onPress={()=>setBrokerDataDialog(false)}>بستن</Button></Dialog.Actions></Dialog><Dialog visible={transferOpen&&!isEmployee} onDismiss={()=>!transferSaving&&setTransferOpen(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>انتقال بین دو صراف</Dialog.Title><Dialog.Content><Text style={styles.customerMeta}>صراف مبدأ</Text><View style={styles.currencyChoices}>{brokers.map(x=><Chip key={'bf'+x.id} selected={transferFrom===x.id} onPress={()=>setTransferFrom(x.id)}>{x.name}</Chip>)}</View><Text style={styles.customerMeta}>صراف مقصد</Text><View style={styles.currencyChoices}>{brokers.filter(x=>x.id!==transferFrom).map(x=><Chip key={'bt'+x.id} selected={transferTo===x.id} onPress={()=>setTransferTo(x.id)}>{x.name}</Chip>)}</View><Text style={styles.customerMeta}>ارز</Text><View style={styles.currencyChoices}>{currencies.map(x=><Chip key={x} selected={transferCurrency===x} onPress={()=>setTransferCurrency(x)}>{x}</Chip>)}</View><TextInput mode="outlined" label="مبلغ انتقال" value={transferAmount} onChangeText={setTransferAmount} keyboardType="decimal-pad" style={styles.formInput}/><TextInput mode="outlined" label="یادداشت (اختیاری)" value={transferNote} onChangeText={setTransferNote} style={styles.formInput}/></Dialog.Content><Dialog.Actions><Button onPress={()=>setTransferOpen(false)} disabled={transferSaving}>انصراف</Button><Button mode="contained" onPress={saveBrokerTransfer} loading={transferSaving} disabled={transferSaving}>ثبت انتقال</Button></Dialog.Actions></Dialog><Dialog visible={selectedEntry!==null} onDismiss={()=>setSelectedEntry(null)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>جزئیات گردش صراف</Dialog.Title><Dialog.Content><Text style={styles.customerName}>{selectedEntry?.kind}</Text><Text style={styles.customerMeta}>تاریخ: {selectedEntry?dateBoth(selectedEntry.date):''}</Text><Text style={styles.customerMeta}>شرح: {selectedEntry?.description||'—'}</Text><Text style={styles.customerMeta}>مبلغ: {selectedEntry?money(Math.abs(selectedEntry.amount))+' '+selectedEntry.currency_code:'—'}</Text><Text style={styles.customerMeta}>وضعیت حساب: {selectedEntry?(selectedEntry.amount<0?'طلب ما':selectedEntry.amount>0?'بدهی ما':'تسویه'):''}</Text>{!!selectedEntry?.tracking_number&&<Text style={styles.customerMeta}>شماره حواله: {selectedEntry.tracking_number}</Text>}{!!selectedEntry?.extra&&<Text style={styles.customerMeta}>جزئیات: {selectedEntry.extra}</Text>}</Dialog.Content><Dialog.Actions>{!isEmployee&&selectedEntry&&['دریافت/پرداخت','پرداخت قدیمی'].includes(selectedEntry.kind)&&<><Button textColor="#D9534F" onPress={()=>selectedEntry&&deleteBrokerPayment(selectedEntry)} disabled={brokerPaymentSaving}>حذف</Button><Button onPress={()=>selectedEntry&&openBrokerPaymentEdit(selectedEntry)}>ویرایش</Button></>}<Button onPress={()=>setSelectedEntry(null)}>بستن</Button></Dialog.Actions></Dialog><Dialog visible={brokerPaymentEdit!==null} onDismiss={()=>!brokerPaymentSaving&&setBrokerPaymentEdit(null)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>ویرایش دریافت/پرداخت صراف</Dialog.Title><Dialog.Content><View style={{flexDirection:"row-reverse",gap:8,marginBottom:10}}><Button mode={brokerPaymentEdit?.type==='RECEIVE'?'contained':'outlined'} onPress={()=>setBrokerPaymentEdit(v=>v?{...v,type:'RECEIVE'}:v)}>دریافت</Button><Button mode={brokerPaymentEdit?.type==='PAY'?'contained':'outlined'} onPress={()=>setBrokerPaymentEdit(v=>v?{...v,type:'PAY'}:v)}>پرداخت</Button></View><TextInput mode="outlined" label="مبلغ" value={brokerPaymentEdit?.amount||''} onChangeText={v=>setBrokerPaymentEdit(x=>x?{...x,amount:v}:x)} keyboardType="decimal-pad" style={styles.formInput}/><Text style={styles.customerMeta}>ارز</Text><View style={styles.currencyChoices}>{['AFN','USD','PKR','IRR','SAR','TRY'].map(x=><Chip key={x} selected={brokerPaymentEdit?.currency_code===x} onPress={()=>setBrokerPaymentEdit(v=>v?{...v,currency_code:x}:v)}>{x}</Chip>)}</View><TextInput mode="outlined" label="تاریخ (YYYY-MM-DD)" value={brokerPaymentEdit?.date||''} onChangeText={v=>setBrokerPaymentEdit(x=>x?{...x,date:v}:x)} style={styles.formInput}/><TextInput mode="outlined" label="یادداشت" value={brokerPaymentEdit?.note||''} onChangeText={v=>setBrokerPaymentEdit(x=>x?{...x,note:v}:x)} style={styles.formInput}/></Dialog.Content><Dialog.Actions><Button onPress={()=>setBrokerPaymentEdit(null)} disabled={brokerPaymentSaving}>انصراف</Button><Button mode="contained" onPress={saveBrokerPaymentEdit} loading={brokerPaymentSaving} disabled={brokerPaymentSaving}>ذخیره تغییرات</Button></Dialog.Actions></Dialog><Dialog visible={editOpen&&!isEmployee} onDismiss={()=>setEditOpen(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>ویرایش اطلاعات صراف</Dialog.Title><Dialog.Content><TextInput mode="outlined" label="نام صراف *" value={editName} onChangeText={setEditName} style={styles.formInput}/><TextInput mode="outlined" label="شماره تماس" value={editPhone} onChangeText={setEditPhone} keyboardType="phone-pad" style={styles.formInput}/><TextInput mode="outlined" label="آدرس" value={editAddress} onChangeText={setEditAddress} style={styles.formInput}/></Dialog.Content><Dialog.Actions><Button onPress={()=>setEditOpen(false)}>انصراف</Button><Button mode="contained" onPress={saveBrokerEdit} loading={saving} disabled={!editName.trim()||saving}>ذخیره تغییرات</Button></Dialog.Actions></Dialog><Dialog visible={dialog&&!isEmployee} onDismiss={()=>setDialog(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>ثبت صراف جدید</Dialog.Title><Dialog.Content><TextInput mode="outlined" label="نام صراف *" value={name} onChangeText={setName} style={styles.formInput}/><TextInput mode="outlined" label="شماره تماس" value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.formInput}/><TextInput mode="outlined" label="آدرس" value={address} onChangeText={setAddress} style={styles.formInput}/></Dialog.Content><Dialog.Actions><Button onPress={()=>setDialog(false)}>انصراف</Button><Button mode="contained" onPress={save} loading={saving} disabled={!name.trim()||saving}>ذخیره</Button></Dialog.Actions></Dialog></Portal>
 <AggregateBalanceDialog visible={!!aggregateSelection} title={aggregateSelection?.kind==='claim'?'تمام طلب‌های ما از صراف‌ها':'تمام بدهی‌های ما به صراف‌ها'} currency={aggregateSelection?.currency||'USD'} rows={aggregateSelection?brokers.map(b=>({id:b.id,name:b.name,amount:Math.abs((balances[b.id]||[]).find(x=>x.currency_code===aggregateSelection.currency)?.balance||0)})).filter(row=>{const v=(balances[row.id]||[]).find(x=>x.currency_code===aggregateSelection.currency)?.balance||0;return aggregateSelection.kind==='claim'?v<0:v>0;}).sort((a,b)=>b.amount-a.amount):[]} transactions={aggregateTransactions} onDismiss={()=>{setAggregateSelection(null);setAggregateTransactions([]);}} onSelect={id=>{const broker=brokers.find(b=>b.id===id);setAggregateSelection(null);if(broker)setSelected(broker);}}/>
 </View>;
}


type Remittance = { id:number; manager_payer_broker_id?:number|null; manager_payer_name?:string|null; tracking_number:string; direction:string; sender_party_type:string|null; sender_party_name:string|null; payer_party_type:string|null; payer_party_name:string|null; sender_name:string; receiver_name:string; destination_country:string|null; destination_city:string|null; source_city:string|null; amount:number; currency_code:string; payment_amount:number; payment_currency_code:string; exchange_rate:number; fee:number; fee_currency_code:string; broker_fee:number; broker_fee_currency_code:string; sender_customer_id:number; receiver_customer_id:number; broker_id:number; forwarded_broker_id:number; status:string; date:string; due_date:string|null; note:string|null; image_path:string|null; receiver_id_image_path:string|null; created_by_user_id:string|null; created_by_name:string|null; paid_by_user_id:string|null; paid_by_name:string|null; paid_by_email:string|null; cancelled_by_user_id:string|null; cancelled_by_name:string|null; cancelled_by_email:string|null; cancelled_by_role:string|null; created_at:string|null; paid_at:string|null; delivered_at:string|null; read_at:string|null };
function RemittancesScreen({onBack,isEmployee=false,assignedBrokerId=null,assignedBrokerUuid=null,currentUserId=null,currentUserName='',currentUserEmail='',showManagerData=true,onRefreshFromCloud}:{onBack:()=>void;isEmployee?:boolean;assignedBrokerId?:number|null;assignedBrokerUuid?:string|null;currentUserId?:string|null;currentUserName?:string;currentUserEmail?:string;showManagerData?:boolean;onRefreshFromCloud?:()=>Promise<boolean>}) {
 const db=useSQLiteContext();
 const [rows,setRows]=useState<Remittance[]>([]);
 const [syncedRemittanceIds,setSyncedRemittanceIds]=useState<Record<string,boolean>>({});
 const [customers,setCustomers]=useState<{id:number;name:string;owner_user_id:string|null}[]>([]);
 const [customerOwnerUserId,setCustomerOwnerUserId]=useState<string|null>(null);
 const [customerOwnerResolved,setCustomerOwnerResolved]=useState(false);
 const [brokers,setBrokers]=useState<{id:number;name:string}[]>([]);
 const [employeeAssignedBrokerId,setEmployeeAssignedBrokerId]=useState<number|null>(assignedBrokerId??null);
 const [query,setQuery]=useState('');
 const [statusFilter,setStatusFilter]=useState<'ALL'|'PENDING'|'PAID'>('ALL');
 const [selectedRemittance,setSelectedRemittance]=useState<Remittance|null>(null);
 const [forwardOpen,setForwardOpen]=useState(false);
 const [forwardTarget,setForwardTarget]=useState(0);
 const [forwardNote,setForwardNote]=useState('');
 const [forwardFee,setForwardFee]=useState('0');
 const [forwardFeeCurrency,setForwardFeeCurrency]=useState('');
 const [forwardSaving,setForwardSaving]=useState(false);
 const [paymentReceiptTarget,setPaymentReceiptTarget]=useState<Remittance|null>(null);
 const [paymentReceiptBusy,setPaymentReceiptBusy]=useState(false);
 const [deleteRemittanceBusy,setDeleteRemittanceBusy]=useState(false);
 const [dialog,setDialog]=useState(false);
 const [direction,setDirection]=useState<'OUTGOING'|'INCOMING'>('OUTGOING');
 const [tracking,setTracking]=useState(''); const [sender,setSender]=useState(''); const [receiver,setReceiver]=useState('');
 const [sourceCity,setSourceCity]=useState(''); const [destinationCity,setDestinationCity]=useState('');
 const [amount,setAmount]=useState(''); const [currency,setCurrency]=useState('');
 const [paymentAmount,setPaymentAmount]=useState(''); const [paymentCurrency,setPaymentCurrency]=useState('');
 const [fee,setFee]=useState('0'); const [feeCurrency,setFeeCurrency]=useState('');
 const [date,setDate]=useState(today()); const [dueDate,setDueDate]=useState(''); const [note,setNote]=useState('');
 const [senderId,setSenderId]=useState(0); const [receiverId,setReceiverId]=useState(0); const [brokerId,setBrokerId]=useState(0);
 const [brokerPickerOpen,setBrokerPickerOpen]=useState(false);
 const [customerPickerOpen,setCustomerPickerOpen]=useState(false);
 const [customerPickerSide,setCustomerPickerSide]=useState<'sender'|'receiver'>('sender');
 const [customerPickerScope,setCustomerPickerScope]=useState<'center'|'broker'>('center');
 const [saving,setSaving]=useState(false);
 const saveLock=useRef(false);
 const [refreshingCloud,setRefreshingCloud]=useState(false);
 const [initialCloudLoadDone,setInitialCloudLoadDone]=useState(false);
 const [editId,setEditId]=useState<number|null>(null);
 const [addBrokerOpen,setAddBrokerOpen]=useState(false);
 const [brokerFee,setBrokerFee]=useState('0');
 const [brokerFeeCurrency,setBrokerFeeCurrency]=useState('');
 const [newBrokerName,setNewBrokerName]=useState('');
 const [newBrokerPhone,setNewBrokerPhone]=useState('');
 const [newBrokerAddress,setNewBrokerAddress]=useState('');
 const [addingBroker,setAddingBroker]=useState(false);
 const currencies=['USD','AFN','PKR','IRR','SAR','TRY'];
 const money=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2});
 const load=useCallback(async()=>{
  let brokerRows=await db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM brokers ORDER BY name');
  let effectiveAssignedId:number|null=null;
  if(isEmployee){
   if(assignedBrokerUuid){
    const directory=await db.getFirstAsync<{local_broker_id:number;name:string}>('SELECT local_broker_id,name FROM broker_directory_cache WHERE broker_uuid=? AND local_broker_id IS NOT NULL LIMIT 1',assignedBrokerUuid);
    const link=await db.getFirstAsync<{local_broker_id:number}>('SELECT local_broker_id FROM canonical_broker_links WHERE broker_uuid=? ORDER BY updated_at DESC LIMIT 1',assignedBrokerUuid);
    const profileLocalId=Number(assignedBrokerId||0);
    // The employee profile's assigned broker_id is the canonical local row ID
    // used when importing this broker. Prefer it over any stale directory alias.
    const localId=profileLocalId>0?profileLocalId:(link?.local_broker_id??directory?.local_broker_id??null);
    if(localId!==null){
     effectiveAssignedId=Number(localId);
     brokerRows=[{id:effectiveAssignedId,name:directory?.name||brokerRows.find(b=>Number(b.id)===effectiveAssignedId)?.name||'صراف اختصاص‌یافته'}];
    }
   }
   if(effectiveAssignedId===null&&assignedBrokerId!==null&&assignedBrokerId!==undefined&&brokerRows.some(b=>Number(b.id)===Number(assignedBrokerId)))effectiveAssignedId=Number(assignedBrokerId);
   if(effectiveAssignedId===null)brokerRows=[];
  }
  setBrokers(brokerRows);
  setEmployeeAssignedBrokerId(effectiveAssignedId);
  const loadedRemittances=await db.getAllAsync<Remittance>('SELECT * FROM remittances '+(isEmployee?'WHERE created_by_user_id=? OR broker_id=? OR forwarded_broker_id=?':'')+' ORDER BY COALESCE(created_at,date || \' 00:00:00\') DESC,id DESC',...(isEmployee?[currentUserId||'',effectiveAssignedId||0,effectiveAssignedId||0]:[]));
  // WhatsApp-style read receipts: opening the remittance inbox marks eligible
  // incoming remittances as read. The server validates the actual recipient.
  if(supabase&&currentUserId){
   for(let i=0;i<loadedRemittances.length;i++){
    const item=loadedRemittances[i];
    if(item.read_at||item.created_by_user_id===currentUserId)continue;
    // The server is the authority for recipient identity. Do not gate employee
    // receipts on local broker IDs: manager-created rows can use a different
    // local alias even when their canonical broker UUID belongs to this employee.
    const centerRecipient=!isEmployee&&(item.payer_party_type==='CENTER'||item.sender_party_type==='BROKER');
    if(!isEmployee&&!centerRecipient)continue;
    try{
     const link=await db.getFirstAsync<{remote_id:string}>("SELECT remote_id FROM cloud_sync_links WHERE source_table='remittances' AND local_id=? AND remote_id IS NOT NULL ORDER BY remote_updated_at DESC LIMIT 1",String(item.id));
     if(!link?.remote_id)continue;
     const {data,error}=await supabase.rpc('mark_remittance_receipt',{p_record_id:link.remote_id,p_seen:true});
     if(error||!data?.read_at)continue;
     item.delivered_at=data.delivered_at?String(data.delivered_at):item.delivered_at;
     item.read_at=String(data.read_at);
     await db.runAsync('UPDATE remittances SET delivered_at=?,read_at=? WHERE id=?',item.delivered_at,item.read_at,item.id);
    }catch(error){console.warn('Remittance read receipt failed',error);}
   }
  }
  setRows(loadedRemittances);
  const syncedLinks=await db.getAllAsync<{local_id:string}>("SELECT local_id FROM cloud_sync_links WHERE source_table='remittances' AND remote_id IS NOT NULL");
  const syncedMap:Record<string,boolean>={};syncedLinks.forEach(link=>{syncedMap[String(link.local_id)]=true;});setSyncedRemittanceIds(syncedMap);
  setCustomers(await db.getAllAsync<{id:number;name:string;owner_user_id:string|null}>('SELECT id,name,owner_user_id FROM customers '+(isEmployee&&!showManagerData?'WHERE owner_user_id=? ':'')+'ORDER BY name',...(isEmployee&&!showManagerData?[currentUserId||'']:[])));
 },[db,isEmployee,currentUserId,assignedBrokerId,assignedBrokerUuid,showManagerData]);
 const openRemittanceDetails=async(r:Remittance)=>{
  let detailRow=r;
  // Let the server validate employee recipient identity by canonical broker UUID.
  // Local numeric broker IDs are not reliable across manager/employee devices.
  const isReceiptRecipient=r.created_by_user_id!==currentUserId&&(
   isEmployee||(r.payer_party_type==='CENTER'||r.sender_party_type==='BROKER')
  );
  if(isReceiptRecipient&&supabase){
   try{
    const link=await db.getFirstAsync<{remote_id:string}>("SELECT remote_id FROM cloud_sync_links WHERE source_table='remittances' AND local_id=? AND remote_id IS NOT NULL ORDER BY remote_updated_at DESC LIMIT 1",String(r.id));
    if(link?.remote_id){
     const {data,error}=await supabase.rpc('mark_remittance_receipt',{p_record_id:link.remote_id,p_seen:true});
     if(!error&&data?.delivered_at){
      detailRow={...r,delivered_at:String(data.delivered_at),read_at:data.read_at?String(data.read_at):r.read_at};
      await db.runAsync('UPDATE remittances SET delivered_at=?,read_at=? WHERE id=?',detailRow.delivered_at,detailRow.read_at,r.id);
      setRows(prev=>prev.map(item=>Number(item.id)===Number(r.id)?{...item,delivered_at:detailRow.delivered_at,read_at:detailRow.read_at}:item));
     }
    }
   }catch(e){console.warn('Remittance read receipt failed',e);}
  }
  const signPath=async(path:string|null|undefined)=>{
   if(!path||! /^(receipts|receiver-ids)\//.test(path)||!supabase)return path||null;
   try{const {data,error}=await supabase.storage.from('remittance-receipts').createSignedUrl(path,3600);return error?null:data.signedUrl;}catch{return null;}
  };
  const managerOverride=!isEmployee?await db.getFirstAsync<{payer_broker_id:number;payer_broker_name:string}>('SELECT payer_broker_id,payer_broker_name FROM manager_remittance_overrides WHERE remittance_id=?',r.id):null;
  setSelectedRemittance({...detailRow,manager_payer_broker_id:managerOverride?.payer_broker_id??null,manager_payer_name:managerOverride?.payer_broker_name??null,image_path:await signPath(detailRow.image_path),receiver_id_image_path:await signPath(detailRow.receiver_id_image_path)});
 };
 const uploadRemittanceMedia=async(r:Remittance,uri:string,ext:string,folder:'receipts'|'receiver-ids')=>{
  if(!supabase)throw new Error('اتصال سرور برقرار نیست.');
  const linkQuery=()=>db.getFirstAsync<{remote_id:string}>("SELECT remote_id FROM cloud_sync_links WHERE source_table='remittances' AND local_id=? AND remote_id IS NOT NULL ORDER BY remote_updated_at DESC LIMIT 1",String(r.id));
  // Reuse the stable server ID when the remittance is already synced. An unrelated
  // running outbox pass must not block uploading a receipt for this remittance.
  let link=await linkQuery();
  if(!link?.remote_id){
   if(!onRefreshFromCloud)throw new Error('اتصال همگام‌سازی سرور در دسترس نیست.');
   const preSync=await onRefreshFromCloud();
   link=await linkQuery();
   if(!link?.remote_id)throw new Error(preSync?'شناسه مرکزی حواله پیدا نشد؛ حواله هنوز در سرور ثبت نشده است.':'همگام‌سازی حواله با سرور کامل نشد؛ اتصال و صف همگام‌سازی را بررسی کنید.');
  }
  const info=await FileSystem.getInfoAsync(uri);
  if(info.exists&&typeof info.size==='number'&&info.size>5*1024*1024)throw new Error('حجم عکس بیشتر از ۵ مگابایت است؛ لطفاً عکس کم‌حجم‌تری انتخاب کنید.');
  const base64=await FileSystem.readAsStringAsync(uri,{encoding:FileSystem.EncodingType.Base64});
  const body=decodeBase64(base64);
  const cleanExt=ext.toLowerCase()==='jpeg'?'jpg':ext.toLowerCase();
  if(!['jpg','png','webp'].includes(cleanExt))throw new Error('فرمت عکس پشتیبانی نمی‌شود؛ لطفاً عکس JPG، PNG یا WEBP انتخاب کنید.');
  const mime=cleanExt==='png'?'image/png':cleanExt==='webp'?'image/webp':'image/jpeg';
  const path=folder+'/'+link.remote_id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+cleanExt;
  const {error}=await supabase.storage.from('remittance-receipts').upload(path,body,{contentType:mime,upsert:false});
  if(error)throw new Error('آپلود عکس در سرور ناموفق بود: '+error.message);
  return path;
 };
 const deleteRemittance=async(r:Remittance)=>{
  if(isEmployee||deleteRemittanceBusy||!['PAID','CANCELLED'].includes(r.status))return;
  if(!supabase||!currentUserId){Alert.alert('اتصال لازم است','برای حذف کامل حواله، ورود مدیر و اتصال به سرور ضروری است.');return;}
  setDeleteRemittanceBusy(true);
  let storageWarning='';
  try{
   const link=await db.getFirstAsync<{remote_id:string}>(
    "SELECT remote_id FROM cloud_sync_links WHERE source_table='remittances' AND local_id=? AND remote_id IS NOT NULL ORDER BY remote_updated_at DESC LIMIT 1",
    String(r.id)
   );
   if(!link?.remote_id)throw new Error('شناسهٔ مرکزی حواله پیدا نشد؛ ابتدا همگام‌سازی را انجام دهید.');
   const deleteRpc=r.status==='CANCELLED'?'admin_delete_cancelled_remittance':'admin_delete_paid_remittance';
   const {data:deleted,error:deleteError}=await supabase.rpc(deleteRpc,{p_record_id:link.remote_id});
   if(deleteError)throw new Error(deleteError.message||'حذف در سرور ناموفق بود.');
   if(!deleted?.deleted)throw new Error('سرور حذف حواله را تأیید نکرد.');

   // The admin RPC returns every object path for this remittance. Remove files via Storage API.
   const allPaths=Array.from(new Set<string>(Array.isArray(deleted.storage_paths)?deleted.storage_paths.filter((x:any)=>typeof x==='string'&&x.trim()):[]));
   for(let i=0;i<allPaths.length;i+=1000){
    const {error:storageError}=await supabase.storage.from('remittance-receipts').remove(allPaths.slice(i,i+1000));
    if(storageError)storageWarning=storageError.message;
   }

   const customerRows=await db.getAllAsync<{id:number}>('SELECT id FROM customer_ledger WHERE remittance_id=?',r.id);
   const brokerRows=await db.getAllAsync<{id:number}>('SELECT id FROM broker_ledger WHERE remittance_id=?',r.id);
   const linkedRemoteIds:string[]=[];
   const linkedRows=[{table:'remittances',id:String(r.id)},...customerRows.map(x=>({table:'customer_ledger',id:String(x.id)})),...brokerRows.map(x=>({table:'broker_ledger',id:String(x.id)}))];
   for(const item of linkedRows){
    const links=await db.getAllAsync<{remote_id:string}>('SELECT remote_id FROM cloud_sync_links WHERE source_table=? AND local_id=? AND remote_id IS NOT NULL',item.table,item.id);
    for(const itemLink of links)linkedRemoteIds.push(itemLink.remote_id);
   }
   await db.withTransactionAsync(async()=>{
    await db.runAsync('DELETE FROM customer_ledger WHERE remittance_id=?',r.id);
    await db.runAsync('DELETE FROM broker_ledger WHERE remittance_id=?',r.id);
    await db.runAsync('DELETE FROM manager_remittance_overrides WHERE remittance_id=?',r.id);
    await db.runAsync('DELETE FROM remittances WHERE id=?',r.id);
    await db.runAsync("DELETE FROM cloud_sync_outbox WHERE source_table='remittances' AND local_id=?",String(r.id));
    for(const child of customerRows){
     await db.runAsync("DELETE FROM cloud_sync_outbox WHERE source_table='customer_ledger' AND local_id=?",String(child.id));
     await db.runAsync("DELETE FROM audit_logs WHERE table_name='customer_ledger' AND record_id=?",String(child.id));
    }
    for(const child of brokerRows){
     await db.runAsync("DELETE FROM cloud_sync_outbox WHERE source_table='broker_ledger' AND local_id=?",String(child.id));
     await db.runAsync("DELETE FROM audit_logs WHERE table_name='broker_ledger' AND record_id=?",String(child.id));
    }
    await db.runAsync("DELETE FROM audit_logs WHERE table_name='remittances' AND record_id=?",String(r.id));
    for(const remoteId of linkedRemoteIds)await db.runAsync('DELETE FROM cloud_sync_inbox WHERE remote_id=?',remoteId);
   });
   setRows(prev=>prev.filter(x=>x.id!==r.id));
   setSelectedRemittance(null);
   if(onRefreshFromCloud)await onRefreshFromCloud();
   await load();
   Alert.alert('حواله حذف شد',storageWarning?'حواله و گردش‌های مالی از سرور حذف شد؛ پاک‌سازی عکس‌ها کامل نشد: '+storageWarning:'حواله و گردش‌های مالی وابسته حذف شد. فقط شناسهٔ فنی حذف برای همگام‌سازی دستگاه‌ها باقی می‌ماند.');
  }catch(e:any){
   Alert.alert('حذف حواله ناموفق بود',e?.message||'حذف کامل انجام نشد.');
   try{await load();}catch{}
  }finally{setDeleteRemittanceBusy(false);}
 };
 const confirmDeleteRemittance=(r:Remittance)=>{
  if(isEmployee||!['PAID','CANCELLED'].includes(r.status)||deleteRemittanceBusy)return;
  const statusName=r.status==='CANCELLED'?'لغوشده':'پرداخت‌شده';
  Alert.alert('حذف کامل حواله '+statusName,'این کار حواله، گردش مشتری و صراف، تاریخچهٔ مرتبط و عکس‌های آن را حذف می‌کند. فقط شناسهٔ فنی همگام‌سازی باقی می‌ماند. ادامه می‌دهید؟',[ 
   {text:'انصراف',style:'cancel'},
   {text:'حذف کامل',style:'destructive',onPress:()=>void deleteRemittance(r)}
  ]);
 };
 const refreshFromServer=async()=>{
  if(refreshingCloud)return;
  setRefreshingCloud(true);
  try{
   if(!onRefreshFromCloud)throw new Error('اتصال همگام‌سازی سرور در دسترس نیست.');
   const synced=await onRefreshFromCloud();
   if(!synced)throw new Error('همگام‌سازی با سرور کامل نشد. پیام خطای همگام‌سازی را بررسی کنید.');
   await load();
  }catch(e:any){Alert.alert('به‌روزرسانی ناموفق',e?.message||'دریافت اطلاعات از سرور انجام نشد.');}
  finally{setRefreshingCloud(false);setInitialCloudLoadDone(true);}
 };
 // After app data is cleared, unpaid items may still be visible from the server RPC
 // while the main remittance list is empty locally. Pull and merge cloud records
 // when this screen opens, then refresh the local list.
 useEffect(()=>{let active=true;
  // Render the SQLite cache immediately; cloud sync runs independently and must never block opening this screen.
  void load().then(()=>{if(!active)return;setInitialCloudLoadDone(true);if(onRefreshFromCloud)void onRefreshFromCloud().then(ok=>{if(active&&ok)void load();}).catch(e=>console.warn('Background remittance sync failed',e));}).catch(e=>console.warn('Local remittance load failed',e));
  const refresh=setInterval(()=>{if(active&&AppState.currentState==='active')void load();},10000);
  return()=>{active=false;clearInterval(refresh);};
 },[load,onRefreshFromCloud]);
 useEffect(()=>{let active=true;const resolveOwner=async()=>{setCustomerOwnerUserId(null);setCustomerOwnerResolved(false);if(isEmployee){setCustomerOwnerUserId(currentUserId);setCustomerOwnerResolved(true);return;}if(!brokerId){setCustomerOwnerUserId(null);setCustomerOwnerResolved(false);return;}try{const alias=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',brokerId);if(!alias?.broker_uuid||!supabase){if(active){setCustomerOwnerUserId(null);setCustomerOwnerResolved(true);}return;}let data:{user_id:string}|null=null;const assigned=await supabase.from('user_profiles').select('user_id').eq('assigned_broker_uuid',alias.broker_uuid).eq('role','employee').eq('active',true).maybeSingle();if(assigned.error)throw assigned.error;data=assigned.data;if(!data){const legacy=await supabase.from('user_profiles').select('user_id').eq('broker_id',brokerId).eq('role','employee').eq('active',true).maybeSingle();if(legacy.error)throw legacy.error;data=legacy.data;}if(active){setCustomerOwnerUserId(data?.user_id||null);setCustomerOwnerResolved(true);}}catch{if(active){setCustomerOwnerUserId(null);setCustomerOwnerResolved(true);}}};resolveOwner();return()=>{active=false;};},[db,brokerId,isEmployee,currentUserId]);
 const remittanceCustomers=customers.filter(c=>c.owner_user_id===null||(isEmployee?c.owner_user_id===currentUserId:!!customerOwnerUserId&&c.owner_user_id===customerOwnerUserId));
 const reset=()=>{setEditId(null);setTracking('');setSender('');setReceiver('');setSourceCity('');setDestinationCity('');setAmount('');setCurrency('');setPaymentAmount('');setPaymentCurrency('');setFee('0');setFeeCurrency('');setBrokerFee('0');setBrokerFeeCurrency('');setDate(today());setNote('');setSenderId(0);setReceiverId(0);setBrokerId(isEmployee?(employeeAssignedBrokerId||0):0);setDirection('OUTGOING');setDueDate('');};
 const save=async()=>{
  if(isEmployee&&(!employeeAssignedBrokerId||Number(brokerId)!==Number(employeeAssignedBrokerId))){Alert.alert('صراف تعیین نشده','صراف اختصاص‌یافته به حساب شما در این دستگاه پیدا نشد. از مدیر بخواهید صراف حساب شما را بررسی و همگام‌سازی کند.');return;}
  if(!Number.isInteger(Number(brokerId))||(isEmployee?Number(brokerId)===0:Number(brokerId)<=0)||!brokers.some(b=>Number(b.id)===Number(brokerId))){Alert.alert('انتخاب صراف ضروری است','برای ثبت حواله، ابتدا یک صراف معتبر انتخاب کنید. حوالهٔ عمومی قابل ثبت نیست.');return;}
  if(editId!==null){const current=await db.getFirstAsync<{status:string;direction:string;broker_id:number;created_by_user_id:string|null}>('SELECT status,direction,broker_id,created_by_user_id FROM remittances WHERE id=?',editId);if(!current||current.status!=='PENDING'){Alert.alert('امکان ویرایش نیست','حوالهٔ پرداخت‌شده یا لغوشده قابل ویرایش نیست.');setDialog(false);reset();return;}if(isEmployee&&current.created_by_user_id!==currentUserId){Alert.alert('امکان ویرایش نیست','حوالهٔ دریافتی از مرکز قابل ویرایش توسط صراف نیست.');setDialog(false);reset();return;}if(isEmployee&&Number(current.broker_id)!==Number(employeeAssignedBrokerId)){Alert.alert('دسترسی محدود','فقط حوالهٔ مربوط به صراف تعیین‌شدهٔ شما قابل ویرایش است.');setDialog(false);reset();return;}}
  if(saveLock.current)return;
  saveLock.current=true;
  const enteredSource=amount.trim()?Number(amount.replace(/,/g,'')):0, payout=Number(paymentAmount.replace(/,/g,'')), f=Number(fee.replace(/,/g,''));
  const n=enteredSource>0?enteredSource:payout;
  const sourceCurrency=enteredSource>0?currency:paymentCurrency;
  const brokerFeeValue=Number(brokerFee.replace(/,/g,''));
  if(!sender.trim()||!receiver.trim()||!Number.isFinite(n)||n<=0||!Number.isFinite(payout)||payout<=0||!paymentCurrency||!Number.isFinite(f)||f<0||(f>0&&!feeCurrency)||!Number.isFinite(brokerFeeValue)||brokerFeeValue<0||(brokerFeeValue>0&&!brokerFeeCurrency)||!date.trim()||saving||(enteredSource>0&&!currency)){saveLock.current=false;if(enteredSource>0&&!currency)Alert.alert('انتخاب ارز ضروری است','برای مبلغ مبدأ، لطفاً ارز را انتخاب کنید.');else if(!paymentCurrency)Alert.alert('انتخاب ارز ضروری است','برای مبلغ پرداختی مقصد، ارز را انتخاب کنید.');else if(f>0&&!feeCurrency)Alert.alert('انتخاب ارز ضروری است','برای کارمزد، ارز را انتخاب کنید.');else if(brokerFeeValue>0&&!brokerFeeCurrency)Alert.alert('انتخاب ارز ضروری است','برای کارمزد صراف، ارز را انتخاب کنید.');return;}
  setSaving(true);
  try{
   // An empty tracking number is intentional while offline. The authoritative
   // server number is assigned during the next successful sync, not before local save.
   const code=tracking.trim();
   if(editId===null&&code){
    const duplicate=await db.getFirstAsync<{id:number}>('SELECT id FROM remittances WHERE COALESCE(broker_id,0)=? AND lower(trim(tracking_number))=lower(trim(?)) LIMIT 1',Number(brokerId)||0,code);
    if(duplicate)throw new Error('این شماره قبلاً برای همین صراف ثبت شده است؛ حوالهٔ موجود را بررسی کنید.');
   }
   await db.withExclusiveTransactionAsync(async(tx)=>{
    let id:number;
    if(editId!==null){
     const current=await db.getFirstAsync<{status:string;direction:string;broker_id:number;created_by_user_id:string|null}>('SELECT status,direction,broker_id,created_by_user_id FROM remittances WHERE id=?',editId);if(!current||current.status!=='PENDING')throw new Error('این حواله دیگر قابل ویرایش نیست.');if(isEmployee&&Number(current.broker_id)!==Number(employeeAssignedBrokerId))throw new Error('کارمند فقط می‌تواند حوالهٔ مربوط به صراف تعیین‌شده را ویرایش کند.');
     const currentParties=await tx.getFirstAsync<{direction:string;created_by_user_id:string|null;sender_party_type:string|null;payer_party_type:string|null;forwarded_broker_id:number}>('SELECT direction,created_by_user_id,sender_party_type,payer_party_type,forwarded_broker_id FROM remittances WHERE id=?',editId);
      const legacyBrokerSender=direction==='INCOMING'||isEmployee||(currentParties?.created_by_user_id&&currentParties.created_by_user_id!==currentUserId);
      const senderPartyType=(currentParties?.direction===direction&&currentParties.sender_party_type)?currentParties.sender_party_type:(legacyBrokerSender?'BROKER':'CENTER');
      const payerPartyType=(currentParties?.direction===direction&&currentParties.payer_party_type)?currentParties.payer_party_type:(senderPartyType==='BROKER'?'CENTER':'BROKER');
      const selectedBrokerName=brokers.find(b=>Number(b.id)===Number(brokerId))?.name||'صراف ثبت‌شده';
      const senderPartyName=senderPartyType==='BROKER'?selectedBrokerName:'مرکز';
      const payerBrokerId=Number(currentParties?.forwarded_broker_id||0)||Number(brokerId);
      const payerBrokerName=brokers.find(b=>Number(b.id)===payerBrokerId)?.name||selectedBrokerName;
      const payerPartyName=payerPartyType==='BROKER'?payerBrokerName:'مرکز';
      await tx.runAsync('UPDATE remittances SET tracking_number=?,direction=?,sender_party_type=?,sender_party_name=?,payer_party_type=?,payer_party_name=?,sender_name=?,receiver_name=?,destination_city=?,source_city=?,amount=?,currency_code=?,payment_currency_code=?,payment_amount=?,exchange_rate=1,fee=?,fee_currency_code=?,broker_fee=?,broker_fee_currency_code=?,sender_customer_id=?,receiver_customer_id=?,broker_id=?,date=?,note=?,due_date=? WHERE id=?',code,direction,senderPartyType,senderPartyName,payerPartyType,payerPartyName,sender.trim(),receiver.trim(),destinationCity.trim(),sourceCity.trim(),n,sourceCurrency,paymentCurrency,payout,f,feeCurrency,direction==='OUTGOING'?brokerFeeValue:0,direction==='OUTGOING'?brokerFeeCurrency:null,senderId,receiverId,brokerId,date,note.trim(),dueDate.trim()||null,editId);
     id=editId;
     await tx.runAsync('DELETE FROM customer_ledger WHERE remittance_id=?',id);
     await tx.runAsync('DELETE FROM broker_ledger WHERE remittance_id=?',id);
    }else{
     const senderPartyType=(direction==='INCOMING'||isEmployee)?'BROKER':'CENTER';
      const payerPartyType=senderPartyType==='BROKER'?'CENTER':'BROKER';
      const selectedBrokerName=brokers.find(b=>Number(b.id)===Number(brokerId))?.name||'صراف ثبت‌شده';
      const senderPartyName=senderPartyType==='BROKER'?selectedBrokerName:'مرکز';
      const payerPartyName=payerPartyType==='BROKER'?selectedBrokerName:'مرکز';
      const result=await tx.runAsync('INSERT INTO remittances(tracking_number,direction,sender_party_type,sender_party_name,payer_party_type,payer_party_name,sender_name,receiver_name,destination_country,destination_city,source_city,amount,currency_code,payment_currency_code,payment_amount,exchange_rate,fee,fee_currency_code,broker_fee,broker_fee_currency_code,sender_customer_id,receiver_customer_id,broker_id,status,date,note,due_date,created_by_user_id,created_by_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',code,direction,senderPartyType,senderPartyName,payerPartyType,payerPartyName,sender.trim(),receiver.trim(),'',destinationCity.trim(),sourceCity.trim(),n,sourceCurrency,paymentCurrency,payout,1,f,feeCurrency,direction==='OUTGOING'?brokerFeeValue:0,direction==='OUTGOING'?brokerFeeCurrency:null,senderId,receiverId,brokerId,'PENDING',date,note.trim(),dueDate.trim()||null,currentUserId,currentUserName);
     id=result.lastInsertRowId;
    }
    if(direction==='OUTGOING'&&senderId>0&&n>0){
     // مشتری فرستنده در مبدأ با مبلغ و ارز مبدأ حساب می‌شود.
     await tx.runAsync('INSERT INTO customer_ledger(customer_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',senderId,id,sourceCurrency,-n,'مبلغ حواله ارسالی (مبدأ)',date);
     if(f>0) await tx.runAsync('INSERT INTO customer_ledger(customer_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',senderId,id,feeCurrency,-f,'کارمزد حواله ارسالی',date);
    } else if(direction==='INCOMING'&&receiverId>0&&payout>0) {
     // مشتری گیرنده در مقصد با مبلغ پرداختی مقصد حساب می‌شود.
     await tx.runAsync('INSERT INTO customer_ledger(customer_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',receiverId,id,paymentCurrency,payout,'مبلغ حواله دریافتی (مقصد)',date);
    }
    if(direction==='OUTGOING'&&brokerId>0&&n>0){const ledgerParty=await tx.getFirstAsync<{sender_party_type:string|null}>('SELECT sender_party_type FROM remittances WHERE id=?',id);const brokerIsPayer=ledgerParty?.sender_party_type!=='BROKER';const brokerLedgerAmount=brokerIsPayer?(payout>0?payout:n):-n;const brokerLedgerCurrency=brokerIsPayer?paymentCurrency:sourceCurrency;await tx.runAsync('INSERT INTO broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',brokerId,id,brokerLedgerCurrency,brokerLedgerAmount,'حواله ارسالی به صراف',date);}
    

   });
   setDialog(false);setSelectedRemittance(null);reset();await load();
  }catch(e){Alert.alert('ثبت حواله ناموفق بود',e instanceof Error?e.message:'خطای ناشناخته');}finally{saveLock.current=false;setSaving(false);}
 };
 const changeStatus=async(r:Remittance,status:'PENDING'|'PAID'|'CANCELLED')=>{
  try {
  let actorEmail:string|null=null;
  if(isEmployee){
   actorEmail=currentUserEmail.trim().toLowerCase()||null;
   if(!actorEmail&&supabase){try{const {data:{session}}=await supabase.auth.getSession();actorEmail=session?.user?.email?.trim().toLowerCase()||null;}catch{}}
   if(!actorEmail){Alert.alert('شناسایی کارمند ناموفق بود','ایمیل ذخیره‌شدهٔ حساب کارمند پیدا نشد؛ برای پرداخت دوباره با اینترنت وارد شوید.');return;}
  }
  if(isEmployee&&!((status==='PAID'&&employeeCanPay(r))||(status==='CANCELLED'&&Number(r.broker_id)===Number(employeeAssignedBrokerId)&&r.status==='PENDING'))){Alert.alert('دسترسی محدود','کارمند فقط می‌تواند حوالهٔ مربوط به صراف تعیین‌شده را پرداخت یا لغو کند.');return;}
  if(r.status===status)return;
  const current=await db.getFirstAsync<{status:string;direction:string;broker_id:number;created_by_user_id:string|null}>('SELECT status,direction,broker_id,created_by_user_id FROM remittances WHERE id=?',r.id);
  if(!current||current.status==='PAID'){Alert.alert('حواله پرداخت شده','وضعیت حوالهٔ پرداخت‌شده قابل تغییر یا لغو نیست.');await load();return;}
  let serverPayload:Record<string,any>|null=null;
  let serverRemoteId:string|null=null;
  // Check the authoritative server state before changing local status or ledger rows.
  if(status==='PAID'||status==='CANCELLED'){
   if(!supabase)throw new Error('برای پرداخت یا لغو حواله، اتصال مستقیم به سرور ضروری است.');
   let serverLink=await db.getFirstAsync<{remote_id:string}>("SELECT remote_id FROM cloud_sync_links WHERE source_table='remittances' AND local_id=? AND remote_id IS NOT NULL ORDER BY remote_updated_at DESC LIMIT 1",String(r.id));
   if(!serverLink?.remote_id){
    if(!onRefreshFromCloud)throw new Error('حواله هنوز در سرور ثبت نشده است؛ ابتدا همگام‌سازی انجام شود.');
    const synced=await onRefreshFromCloud();
    if(!synced)throw new Error('دریافت وضعیت حواله از سرور ناموفق بود؛ عملیات انجام نشد.');
    serverLink=await db.getFirstAsync<{remote_id:string}>("SELECT remote_id FROM cloud_sync_links WHERE source_table='remittances' AND local_id=? AND remote_id IS NOT NULL ORDER BY remote_updated_at DESC LIMIT 1",String(r.id));
   }
   if(!serverLink?.remote_id)throw new Error('شناسهٔ حواله در سرور پیدا نشد؛ عملیات انجام نشد.');
   const {data:serverRow,error:serverError}=await supabase.from('financial_records').select('payload').eq('id',serverLink.remote_id).maybeSingle();
   if(serverError)throw new Error('بررسی وضعیت حواله در سرور ناموفق بود: '+serverError.message);
   if(serverRow?.payload&&typeof serverRow.payload==='object')serverPayload=serverRow.payload as Record<string,any>;
   serverRemoteId=serverLink.remote_id;
   const serverStatus=String(serverRow?.payload?.status||'').toUpperCase();
   if(serverStatus!=='PENDING'){
    await load();
    Alert.alert('عملیات انجام نشد',serverStatus==='PAID'?'این حواله قبلاً در سرور پرداخت شده است؛ لغو یا پرداخت دوباره مجاز نیست.':serverStatus==='CANCELLED'?'این حواله قبلاً در سرور لغو شده است؛ پرداخت انجام نمی‌شود.':'وضعیت حواله در سرور قابل تأیید نیست.');
    return;
   }
   const localAfterCheck=await db.getFirstAsync<{status:string}>('SELECT status FROM remittances WHERE id=?',r.id);
   if(!localAfterCheck||localAfterCheck.status!=='PENDING'){await load();Alert.alert('اطلاعات تازه شد','وضعیت حواله در گوشی تغییر کرده است؛ دوباره بررسی کن.');return;}
  }

  if(isEmployee){
   if(status==='PAID'){
    const assignedUuid=assignedBrokerUuid?String(assignedBrokerUuid):null;
    const payerBrokerId=Number(r.forwarded_broker_id||current.broker_id||0);
    const linkedBroker=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=? ORDER BY updated_at DESC LIMIT 1',payerBrokerId);
    const sameBroker=assignedUuid&&linkedBroker?.broker_uuid?String(linkedBroker.broker_uuid)===assignedUuid:(!!employeeAssignedBrokerId&&payerBrokerId===Number(employeeAssignedBrokerId));
    const employeeMayPay=employeeIsPayer(r);if(!employeeMayPay||!sameBroker){Alert.alert('دسترسی محدود','این حواله به صراف تعیین‌شده در حساب شما وصل نیست یا پرداخت آن برای این حساب مجاز نیست. فهرست حواله‌ها را تازه‌سازی کنید و اگر ادامه داشت، اتصال صراف بررسی شود.');await load();return;}
   }else if(!(status==='CANCELLED'&&current.status==='PENDING'&&Number(current.broker_id)===Number(employeeAssignedBrokerId))){Alert.alert('دسترسی محدود','این عملیات برای این حواله مجاز نیست.');await load();return;}
  }
    // Commit the terminal transition on the server first. The database trigger serializes
     // concurrent pay/cancel requests so only the first PENDING -> terminal update succeeds.
     if(!supabase||!currentUserId||!serverRemoteId||!serverPayload)throw new Error('وضعیت حواله در سرور قابل تأیید نیست؛ عملیات انجام نشد.');
     let transitionEmail=actorEmail;
     let transitionName=currentUserName||actorEmail||'کاربر نامشخص';
     if(isEmployee){
      const {data:refreshedAuth,error:refreshError}=await supabase.auth.refreshSession();
      if(refreshError)throw new Error('تازه‌سازی نشست کارمند ناموفق بود: '+refreshError.message);
      const refreshedUser=refreshedAuth.user||refreshedAuth.session?.user;
      if(!refreshedUser||refreshedUser.id!==currentUserId||!refreshedUser.email)throw new Error('هویت تازه‌شده کارمند با حساب واردشده مطابقت ندارد.');
      const {data:actorProfile,error:actorProfileError}=await supabase.from('user_profiles').select('display_name,email,role,active').eq('user_id',refreshedUser.id).maybeSingle();
      if(actorProfileError)throw new Error('خواندن هویت کارمند از سرور ناموفق بود: '+actorProfileError.message);
      if(!actorProfile||!actorProfile.active||actorProfile.role!=='employee'||String(actorProfile.email||'').trim().toLowerCase()!==refreshedUser.email.trim().toLowerCase())throw new Error('ایمیل نشست و پروفایل کارمند در سرور یکسان نیست؛ عملیات انجام نشد.');
      transitionEmail=refreshedUser.email.trim().toLowerCase();
      transitionName=actorProfile.display_name||transitionEmail||'کارمند';
     }
     const nowIso=new Date().toISOString();
     const nextServerPayload:Record<string,any>={
      ...serverPayload,
      status,
      ...(typeof r.image_path==='string'&&r.image_path.startsWith('receipts/')?{image_path:r.image_path}:{}),
      ...(status==='PAID'?{
       paid_by_user_id:currentUserId,paid_by_name:transitionName,paid_by_email:isEmployee?transitionEmail:null,paid_at:nowIso,
       cancelled_by_user_id:null,cancelled_by_name:null,cancelled_by_email:null,cancelled_by_role:null
      }:{
       cancelled_by_user_id:currentUserId,cancelled_by_name:isEmployee?transitionName:'مرکز',cancelled_by_email:isEmployee?transitionEmail:null,cancelled_by_role:isEmployee?'employee':'admin',
       paid_by_user_id:null,paid_by_name:null,paid_by_email:null,paid_at:null
      })
     };
     const {data:serverTransition,error:transitionError}=await supabase.from('financial_records')
      .update({payload:nextServerPayload,updated_by:currentUserId})
      .eq('id',serverRemoteId)
      .select('id,updated_at,payload')
      .maybeSingle();
     if(transitionError){
      const message=String(transitionError.message||'');
      if(message.includes('REMITTANCE_ALREADY_PAID'))throw new Error('این حواله پیش از این پرداخت شده است؛ لغو یا پرداخت دوباره انجام نمی‌شود.');
      if(message.includes('REMITTANCE_ALREADY_CANCELLED'))throw new Error('این حواله پیش از این لغو شده است؛ پرداخت انجام نمی‌شود.');
      throw new Error('ثبت تغییر در سرور ناموفق بود: '+message);
     }
     if(!serverTransition){
      const {data:latest,error:latestError}=await supabase.from('financial_records').select('payload').eq('id',serverRemoteId).maybeSingle();
      if(latestError)throw new Error('بررسی دوباره وضعیت حواله در سرور ناموفق بود: '+latestError.message);
      const latestStatus=String(latest?.payload?.status||'').toUpperCase();
      throw new Error(latestStatus==='PAID'?'حواله پیش از این پرداخت شده است؛ لغو یا پرداخت دوباره انجام نمی‌شود.':latestStatus==='CANCELLED'?'حواله پیش از این لغو شده است؛ پرداخت انجام نمی‌شود.':'وضعیت حواله در سرور تغییر کرده است؛ فهرست تازه شد و عملیات انجام نشد.');
     }
     await db.withTransactionAsync(async()=>{
   await db.runAsync('UPDATE remittances SET status=?,paid_by_user_id=?,paid_by_name=?,paid_by_email=?,paid_at=?,cancelled_by_user_id=?,cancelled_by_name=?,cancelled_by_email=?,cancelled_by_role=? WHERE id=?',status,status==='PAID'?currentUserId:null,status==='PAID'?(currentUserName||actorEmail||'کاربر نامشخص'):null,status==='PAID'?actorEmail:null,status==='PAID'?new Date().toISOString():null,status==='CANCELLED'?currentUserId:null,status==='CANCELLED'?(isEmployee?(currentUserName||actorEmail||'کارمند'):'مرکز'):null,status==='CANCELLED'?actorEmail:null,status==='CANCELLED'?(isEmployee?'employee':'admin'):null,r.id);
   if(status==='PAID'&&r.direction==='OUTGOING'&&Number(r.broker_fee||0)>0){
    const commissionBrokerId=Number(r.forwarded_broker_id||r.broker_id||0);
    const alreadyCredited=await db.getFirstAsync<{id:number}>("SELECT id FROM broker_ledger WHERE remittance_id=? AND description='کارمزد صراف حواله ارسالی' LIMIT 1",r.id);
    if(commissionBrokerId>0&&!alreadyCredited)await db.runAsync('INSERT INTO broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',commissionBrokerId,r.id,r.broker_fee_currency_code||r.currency_code,Number(r.broker_fee),'کارمزد صراف حواله ارسالی',r.date);
   }
   if(status==='PAID'&&r.direction==='INCOMING'){
    // Incoming remittance rule: the sender broker owes the manager the source
    // principal and sender fee; a forwarded paying broker is owed the payout.
    const senderBrokerId=Number(r.broker_id||0);
    const payerBrokerId=Number(r.forwarded_broker_id||0);
    const sourceAmount=Math.abs(Number(r.amount||0));
    const sourceCurrency=r.currency_code;
    const senderFee=Math.abs(Number(r.fee||0));
    const senderFeeCurrency=r.fee_currency_code||r.currency_code;
    const payoutAmount=Math.abs(Number(r.payment_amount||0));
    const payoutCurrency=r.payment_currency_code||r.currency_code;
    if(senderBrokerId>0&&sourceAmount>0){
     const principal=await db.getFirstAsync<{id:number}>("SELECT id FROM broker_ledger WHERE remittance_id=? AND broker_id=? AND description='بدهی اصل حواله ارسالی' LIMIT 1",r.id,senderBrokerId);
     if(!principal){
      const legacyPrincipal=await db.getFirstAsync<{id:number}>("SELECT id FROM broker_ledger WHERE remittance_id=? AND broker_id=? AND description='حواله دریافتی از صراف' LIMIT 1",r.id,senderBrokerId);
      if(legacyPrincipal)await db.runAsync("UPDATE broker_ledger SET amount=?,currency_code=?,description='بدهی اصل حواله ارسالی' WHERE id=?",-sourceAmount,sourceCurrency,legacyPrincipal.id);
      else await db.runAsync('INSERT INTO broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',senderBrokerId,r.id,sourceCurrency,-sourceAmount,'بدهی اصل حواله ارسالی',r.date);
     }
    }
    if(senderBrokerId>0&&senderFee>0){
     const feeEntry=await db.getFirstAsync<{id:number}>("SELECT id FROM broker_ledger WHERE remittance_id=? AND broker_id=? AND description='بدهی کارمزد حواله ارسالی' LIMIT 1",r.id,senderBrokerId);
     if(!feeEntry){
      const legacyFee=await db.getFirstAsync<{id:number}>("SELECT id FROM broker_ledger WHERE remittance_id=? AND broker_id=? AND description='کارمزد حواله دریافتی' LIMIT 1",r.id,senderBrokerId);
      if(legacyFee)await db.runAsync("UPDATE broker_ledger SET amount=?,currency_code=?,description='بدهی کارمزد حواله ارسالی' WHERE id=?",-senderFee,senderFeeCurrency,legacyFee.id);
      else await db.runAsync('INSERT INTO broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',senderBrokerId,r.id,senderFeeCurrency,-senderFee,'بدهی کارمزد حواله ارسالی',r.date);
     }
    }
    if(payerBrokerId>0&&payoutAmount>0){
     const payerEntry=await db.getFirstAsync<{id:number}>("SELECT id FROM broker_ledger WHERE remittance_id=? AND broker_id=? AND description='پرداخت حواله توسط صراف' LIMIT 1",r.id,payerBrokerId);
     if(!payerEntry){
      const legacyForwardEntry=await db.getFirstAsync<{id:number}>("SELECT id FROM broker_ledger WHERE remittance_id=? AND broker_id=? AND description='حواله ارسالی به صراف' LIMIT 1",r.id,payerBrokerId);
      if(legacyForwardEntry)await db.runAsync("UPDATE broker_ledger SET amount=?,currency_code=?,description='پرداخت حواله توسط صراف' WHERE id=?",payoutAmount,payoutCurrency,legacyForwardEntry.id);
      else await db.runAsync('INSERT INTO broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',payerBrokerId,r.id,payoutCurrency,payoutAmount,'پرداخت حواله توسط صراف',r.date);
     }
    }
   }
   if(status==='CANCELLED'){
    await db.runAsync('DELETE FROM customer_ledger WHERE remittance_id=?',r.id);
    await db.runAsync('DELETE FROM broker_ledger WHERE remittance_id=?',r.id);
   }else if(r.status==='CANCELLED'){
    if(r.direction==='OUTGOING'&&r.sender_customer_id>0){
     await db.runAsync('INSERT INTO customer_ledger(customer_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',r.sender_customer_id,r.id,r.currency_code,-r.amount,'مبلغ حواله ارسالی',r.date);
     if(r.fee>0)await db.runAsync('INSERT INTO customer_ledger(customer_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',r.sender_customer_id,r.id,r.fee_currency_code,-r.fee,'کارمزد حواله ارسالی',r.date);
    }else if(r.direction==='INCOMING'&&r.receiver_customer_id>0) await db.runAsync('INSERT INTO customer_ledger(customer_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',r.receiver_customer_id,r.id,r.payment_currency_code||r.currency_code,r.payment_amount>0?r.payment_amount:r.amount,'مبلغ حواله دریافتی (مقصد)',r.date);
    if(r.direction==='OUTGOING'&&r.broker_id>0&&(r.payment_amount||r.amount)>0){const brokerLedgerAmount=r.sender_party_type==='CENTER'?(r.payment_amount||r.amount):-(r.amount||r.payment_amount);const brokerLedgerCurrency=r.sender_party_type==='CENTER'?(r.payment_currency_code||r.currency_code):r.currency_code;await db.runAsync('INSERT INTO broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',r.broker_id,r.id,brokerLedgerCurrency,brokerLedgerAmount,'حواله ارسالی به صراف',r.date);}

   }
  });
  await db.runAsync("DELETE FROM cloud_sync_outbox WHERE source_table='remittances' AND local_id=?",String(r.id));
  await db.runAsync("UPDATE cloud_sync_links SET remote_updated_at=? WHERE source_table='remittances' AND local_id=? AND remote_id=?",serverTransition.updated_at,String(r.id),serverTransition.id);
  await load();
  if(selectedRemittance?.id===r.id)setSelectedRemittance(null);
  if(status==='PAID'||status==='CANCELLED'){
   if(onRefreshFromCloud)await onRefreshFromCloud();
   const {data:remoteRecord,error:remoteError}=await supabase!.from('financial_records').select('payload').eq('id',serverTransition.id).maybeSingle();
   if(remoteError)throw new Error('بررسی نهایی حواله در سرور ناموفق بود: '+remoteError.message);
   if(String(remoteRecord?.payload?.status||'').toUpperCase()!==status)throw new Error('وضعیت حواله در سرور تغییر غیرمنتظره کرده است؛ فهرست را تازه‌سازی کن.');
   if(status==='PAID'&&r.image_path&&remoteRecord?.payload?.image_path!==r.image_path)throw new Error('مسیر عکس رسید هنوز در سرور ثبت نشده است؛ دوباره تلاش کنید.');
  }
  if(selectedRemittance?.id===r.id)setSelectedRemittance(null);
  }catch(e:any){try{await load();}catch{}Alert.alert('پرداخت/تغییر وضعیت ناموفق بود',e?.message||'ثبت پرداخت در گوشی یا سرور ناموفق شد. اتصال اینترنت و دسترسی کارمند را بررسی کنید.');console.warn('Remittance status update failed',e);}
 };
 const requestPayment=(r:Remittance)=>{
  if(r.status!=='PENDING')return;
  setPaymentReceiptTarget(r);
 };
 const selectPaymentReceipt=async(r:Remittance,source:'camera'|'gallery')=>{
  setPaymentReceiptBusy(true);
  try{
   if(source==='camera'){
    const permission=await ImagePicker.requestCameraPermissionsAsync();
    if(!permission.granted)throw new Error('دسترسی کمره داده نشد؛ از تنظیمات گوشی اجازهٔ کمره را فعال کنید.');
   }
   const result=source==='camera'?await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:0.65}):await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:0.65});
   if(result.canceled||!result.assets?.[0])return;
   const asset=result.assets[0];
   const mimeExt=asset.mimeType?.toLowerCase()==='image/png'?'png':asset.mimeType?.toLowerCase()==='image/webp'?'webp':asset.mimeType?.toLowerCase()==='image/jpeg'?'jpg':null;
   const namedExt=asset.fileName?.split('.').pop()?.replace(/[^a-zA-Z0-9]/g,'').toLowerCase();
   const ext=mimeExt||namedExt||'jpg';
   const remotePath=await uploadRemittanceMedia(r,asset.uri,ext,'receipts');
   await db.runAsync('UPDATE remittances SET image_path=? WHERE id=?',remotePath,r.id);
   const savedPath=await db.getFirstAsync<{image_path:string|null}>('SELECT image_path FROM remittances WHERE id=?',r.id);
   if(savedPath?.image_path!==remotePath)throw new Error('مسیر عکس در حوالهٔ گوشی ذخیره نشد؛ پرداخت انجام نشد.');
   await changeStatus({...r,image_path:remotePath},'PAID');
  }catch(e:any){Alert.alert('ثبت عکس ناموفق بود',e?.message||'عکس ذخیره نشد؛ حواله پرداخت نشد.');}
  finally{setPaymentReceiptBusy(false);}
 };
 const startEdit=async(r:Remittance)=>{if(employeeReceivedRemittance(r)){Alert.alert('امکان ویرایش نیست','حوالهٔ دریافتی از مرکز قابل ویرایش توسط صراف نیست.');return;}if(isEmployee&&Number(r.broker_id)!==Number(employeeAssignedBrokerId)){Alert.alert('دسترسی محدود','فقط حوالهٔ مربوط به صراف تعیین‌شدهٔ شما قابل ویرایش است.');return;}if(r.status!=='PENDING'){Alert.alert('امکان ویرایش نیست','فقط حواله‌های در انتظار قابل ویرایش هستند.');return;}const bf=await db.getFirstAsync<{amount:number;currency_code:string}>("SELECT amount,currency_code FROM broker_ledger WHERE remittance_id=? AND description LIKE 'کارمزد صراف حواله%' LIMIT 1",r.id);setEditId(r.id);setTracking(r.tracking_number);setDirection(r.direction as 'OUTGOING'|'INCOMING');setSender(r.sender_name);setReceiver(r.receiver_name);setSourceCity(r.source_city||'');setDestinationCity(r.destination_city||'');setAmount(r.amount?String(r.amount):'');setCurrency(r.currency_code||'USD');setPaymentAmount(String(r.payment_amount||''));setPaymentCurrency(r.payment_currency_code||'AFN');setFee(String(r.fee||0));setFeeCurrency(r.fee_currency_code||'AFN');setBrokerFee(String(bf?.amount?Math.abs(bf.amount):0));setBrokerFeeCurrency(bf?.currency_code||r.currency_code||'AFN');setDate(r.date);setDueDate(r.due_date||'');setNote(r.note||'');setSenderId(r.sender_customer_id||0);setReceiverId(r.receiver_customer_id||0);setBrokerId(r.broker_id||0);setSelectedRemittance(null);setDialog(true);};
 const forwardRemittance=async()=>{
  if(isEmployee){Alert.alert('دسترسی محدود','کارمند اجازه پاس‌دادن حواله را ندارد.');return;}
  const r=selectedRemittance;
  if(!r||!canManagerForward(r)||forwardTarget<=0||forwardTarget===r.broker_id||forwardSaving)return;
  const target=brokers.find(b=>b.id===forwardTarget);
  const commission=Number(forwardFee.replace(/,/g,''));
  if(!target||!Number.isFinite(commission)||commission<0||(commission>0&&!forwardFeeCurrency)){Alert.alert('اطلاعات کارمزد',commission>0&&!forwardFeeCurrency?'ارز کارمزد را انتخاب کنید.':'مبلغ کارمزد باید معتبر و غیرمنفی باشد.');return;}
  setForwardSaving(true);
  try{
   await db.withTransactionAsync(async()=>{
    const current=await db.getFirstAsync<{status:string;direction:string;forwarded_broker_id:number;sender_party_type:string|null;sender_customer_id:number|null}>('SELECT status,direction,forwarded_broker_id,sender_party_type,sender_customer_id FROM remittances WHERE id=?',r.id);
    const currentCanForward=!!current&&(current.direction==='INCOMING'||(current.direction==='OUTGOING'&&(current.sender_party_type==='CENTER'||!current.sender_party_type)&&Number(current.sender_customer_id||0)<=0));
    if(!current||current.status!=='PENDING'||!currentCanForward)throw new Error('فقط حوالهٔ در انتظارِ قابل واگذاری را می‌توان پاس کرد.');
    await db.runAsync("DELETE FROM broker_ledger WHERE remittance_id=? AND description LIKE 'حواله پاس‌شده به صراف%'",r.id);
    await db.runAsync("DELETE FROM broker_ledger WHERE remittance_id=? AND description LIKE 'کارمزد صراف حواله پاس‌شده%'",r.id);
    // Keep shared party snapshots unchanged so the employee app retains its original payer.
    await db.runAsync('UPDATE remittances SET forwarded_broker_id=? WHERE id=?',forwardTarget,r.id);
    await db.runAsync('INSERT OR REPLACE INTO manager_remittance_overrides(remittance_id,payer_broker_id,payer_broker_name,updated_at) VALUES(?,?,?,?)',r.id,forwardTarget,target.name,new Date().toISOString());
    // Forwarding posts the payable to the manager's broker account immediately.
    // The server balance RPC reverses the sign for the broker's own cash view.
    const destinationAmount=Number(r.payment_amount||r.amount||0);
    const destinationCurrency=r.payment_currency_code||r.currency_code;
    if(destinationAmount>0)await db.runAsync('INSERT INTO broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',forwardTarget,r.id,destinationCurrency,destinationAmount,'پرداخت حواله توسط صراف',r.date);
    // Forwarding commission remains separate and is counted only after payment.
    // Commission on a forwarded remittance belongs to the paying broker, so it increases the amount owed to that broker.
    if(commission>0)await db.runAsync('INSERT INTO broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',forwardTarget,r.id,forwardFeeCurrency,commission,'کارمزد صراف حواله پاس‌شده به '+target.name,r.date);

   });
   setForwardOpen(false);setForwardNote('');setForwardTarget(0);setForwardFee('0');setForwardFeeCurrency('');setSelectedRemittance(null);await load();
   Alert.alert('موفق','حواله به '+target.name+' پاس شد.');
  }catch(e){Alert.alert('خطا',e instanceof Error?e.message:'پاس‌کردن حواله انجام نشد.');}finally{setForwardSaving(false);}
 };
 const statusLabel=(s:string)=>s==='PAID'?'پرداخت‌شده':s==='CANCELLED'?'لغوشده':s==='PENDING'?'در انتظار پرداخت':s;
 const attachReceipt=async(r:Remittance,source:'camera'|'gallery')=>{
  try{
   const result=source==='camera'
    ?await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:0.85})
    :await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:0.85});
   if(result.canceled||!result.assets?.[0])return;
   const asset=result.assets[0];
   const ext=(asset.fileName?.split('.').pop()||'jpg').replace(/[^a-zA-Z0-9]/g,'')||'jpg';
   const remotePath=await uploadRemittanceMedia(r,asset.uri,ext,'receipts');
   await db.runAsync('UPDATE remittances SET image_path=? WHERE id=?',remotePath,r.id);
   if(!onRefreshFromCloud||!(await onRefreshFromCloud()))throw new Error('عکس ذخیره شد، اما ثبت مسیر عکس در سرور کامل نشد؛ دوباره تازه‌سازی کن.');
   await load();
  }catch(e){Alert.alert('خطا در ضمیمه‌کردن عکس',e instanceof Error?e.message:'دسترسی به کمره یا گالری ممکن نشد.');}
 };
 const attachReceiverIdPhoto=async(r:Remittance,source:'camera'|'gallery')=>{
  try{
   const result=source==='camera'?await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:0.85}):await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:0.85});
   if(result.canceled||!result.assets?.[0])return;
   const asset=result.assets[0];const ext=(asset.fileName?.split('.').pop()||'jpg').replace(/[^a-zA-Z0-9]/g,'')||'jpg';
   const remotePath=await uploadRemittanceMedia(r,asset.uri,ext,'receiver-ids');
   await db.runAsync('UPDATE remittances SET receiver_id_image_path=? WHERE id=?',remotePath,r.id);
   if(!onRefreshFromCloud||!(await onRefreshFromCloud()))throw new Error('عکس تذکره آپلود شد، اما همگام‌سازی آن با سرور کامل نشد.');
   await load();const updated=await db.getFirstAsync<Remittance>('SELECT * FROM remittances WHERE id=?',r.id);if(updated)await openRemittanceDetails(updated);
  }catch(e){Alert.alert('خطا در ثبت عکس تذکره',e instanceof Error?e.message:'عکس ذخیره نشد.');}
 };
 const shareRemittance=async(r:Remittance)=>{
  const shareAmount=r.payment_amount>0?r.payment_amount:r.amount;
  const shareCurrency=r.payment_currency_code||r.currency_code;
  const legacyBrokerSender=r.direction==='INCOMING'||(r.direction==='OUTGOING'&&((isEmployee&&r.created_by_user_id===currentUserId)||(!isEmployee&&!!r.created_by_user_id&&r.created_by_user_id!==currentUserId)));
  const senderType=r.sender_party_type||(legacyBrokerSender?'BROKER':'CENTER');
  const payerType=r.payer_party_type||(senderType==='BROKER'?'CENTER':'BROKER');
  const payerIsCenter=payerType==='CENTER'&&!( !isEmployee&&r.manager_payer_broker_id );
  const contactLine=payerIsCenter?(activeLanguage==='en'?'\n📞 Center contact: 0731066648':'\n📞 تماس مرکز: 0731066648'):'';
  const text=`📅 ${activeLanguage==='en'?'Date':'تاریخ'}: ${dateBoth(r.date)}
🔐 ${activeLanguage==='en'?'Remittance No.':'نمبر حواله'}: ${r.tracking_number.trim()?((r.tracking_number.match(/^[A-Z]\d+-(\d+)$/i)||[])[1]||r.tracking_number):(activeLanguage==='en'?'Pending server number':'در انتظار دریافت نمبر')}
🧑‍💼 ${activeLanguage==='en'?'Sender':'فرستنده'}: ${r.sender_name}
👨‍💼 ${activeLanguage==='en'?'Receiver':'گیرنده'}: ${r.receiver_name}
🧭 ${activeLanguage==='en'?'Destination':'هدف'}: ${r.destination_city||'—'}${contactLine}

💸 ${activeLanguage==='en'?'Amount':'مبلغ'}: *${money(shareAmount)} ${currencyInWords(shareCurrency)}*
📜 ${activeLanguage==='en'?'In words':'به حروف'}: *${amountWords(shareAmount)} ${currencyInWords(shareCurrency)}*`;
  await Share.share({message:text,title:activeLanguage==='en'?'Remittance details':'مشخصات حواله'});
 };
 const filtered=rows.filter(r=>(statusFilter==='ALL'||r.status===statusFilter)&&(r.tracking_number+' '+r.sender_name+' '+r.receiver_name+' '+(r.destination_city||'')+' '+r.date+' '+r.amount).toLowerCase().includes(query.toLowerCase().trim())).sort((a,b)=>(b.created_at||b.date||'').localeCompare(a.created_at||a.date||'')||b.id-a.id);
 const detailBrokerName=(id:number|null|undefined)=>id?brokers.find(b=>Number(b.id)===Number(id))?.name||'صراف ثبت‌شده':'مرکز';
 // Employee-created outgoing remittances are incoming from the manager/center perspective.
 const viewDirection=(r:Remittance):'OUTGOING'|'INCOMING'=>!isEmployee&&r.direction==='OUTGOING'&&!!r.created_by_user_id&&r.created_by_user_id!==currentUserId?'INCOMING':(r.direction==='INCOMING'?'INCOMING':'OUTGOING');
 const canManagerForward=(r:Remittance)=>!isEmployee&&r.status==='PENDING'&&(viewDirection(r)==='INCOMING'||(r.direction==='OUTGOING'&&(r.sender_party_type==='CENTER'||!r.sender_party_type)&&Number(r.sender_customer_id||0)<=0));
 // Employees may pay only when their assigned broker is the recorded payer, never when it is the sender.
 const employeePayerBrokerId=(r:Remittance)=>Number(r.forwarded_broker_id||r.broker_id||0);
 const employeeIsPayer=(r:Remittance)=>Number(r.forwarded_broker_id||0)>0||(r.payer_party_type?r.payer_party_type==='BROKER':(r.created_by_user_id!==currentUserId&&r.direction==='OUTGOING'));
 const employeeCanPay=(r:Remittance)=>isEmployee&&r.status==='PENDING'&&employeeIsPayer(r)&&employeePayerBrokerId(r)===Number(employeeAssignedBrokerId);
 const employeeReceivedRemittance=(r:Remittance)=>isEmployee&&r.created_by_user_id!==currentUserId&&employeeIsPayer(r)&&employeePayerBrokerId(r)===Number(employeeAssignedBrokerId);
 const detailParties=selectedRemittance?(()=>{
  const r=selectedRemittance;
  // Persisted party snapshots are authoritative; infer only for pre-upgrade records.
  const legacyBrokerSender=r.direction==='INCOMING'||(r.direction==='OUTGOING'&&((isEmployee&&r.created_by_user_id===currentUserId)||(!isEmployee&&!!r.created_by_user_id&&r.created_by_user_id!==currentUserId)));
  const senderType=r.sender_party_type||(legacyBrokerSender?'BROKER':'CENTER');
  const payerType=Number(r.forwarded_broker_id||0)>0?'BROKER':(r.payer_party_type||(senderType==='BROKER'?'CENTER':'BROKER'));
  const sender=r.sender_party_name||(senderType==='BROKER'?detailBrokerName(r.broker_id):'مرکز');
  const payer=!isEmployee&&r.manager_payer_name?r.manager_payer_name:(Number(r.forwarded_broker_id||0)>0?detailBrokerName(r.forwarded_broker_id):r.payer_party_name||(payerType==='BROKER'?detailBrokerName(r.broker_id):'مرکز'));
  return {sender,payer};
 })():null;
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title="حواله‌ها" titleStyle={styles.appbarTitle}/><Appbar.Action icon="refresh" onPress={refreshFromServer} disabled={refreshingCloud} color={refreshingCloud?colors.muted:colors.secondary}/>{(!isEmployee||!!employeeAssignedBrokerId)&&<Appbar.Action icon="plus" onPress={()=>{reset();setDialog(true);}} iconColor={colors.text}/>}</Appbar.Header>
  <View style={styles.customerBody}><Searchbar placeholder="جستجوی نمبر، نام، مبلغ یا تاریخ" value={query} onChangeText={setQuery} style={styles.search} inputStyle={styles.searchInput}/>
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>فهرست حواله‌ها</Text><Chip compact>{filtered.length} حواله</Chip></View><View style={styles.currencyChoices}><Chip selected={statusFilter==='ALL'} onPress={()=>setStatusFilter('ALL')}>همه</Chip><Chip selected={statusFilter==='PENDING'} onPress={()=>setStatusFilter('PENDING')}>پرداخت‌نشده</Chip><Chip selected={statusFilter==='PAID'} onPress={()=>setStatusFilter('PAID')}>پرداخت‌شده</Chip></View>
   <ScrollView contentContainerStyle={styles.customerList}>{filtered.length===0?(!initialCloudLoadDone?<Surface style={styles.empty}><Text style={styles.emptyText}>در حال دریافت حواله‌ها از سرور...</Text></Surface>:<Surface style={styles.empty}><Text style={styles.emptyText}>حواله‌ای ثبت نشده است.</Text><Button onPress={()=>setDialog(true)}>ثبت حواله جدید</Button></Surface>):filtered.map(r=><Card key={r.id} style={styles.customerCard} onPress={()=>openRemittanceDetails(r)}><Card.Content style={{gap:8}}>
    <View style={styles.entryRow}><View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{r.tracking_number.trim()?'حواله '+((r.tracking_number.match(/(\d+)$/)||[])[1]||r.tracking_number):'حواله • در انتظار دریافت نمبر'}{r.created_by_user_id===currentUserId&&syncedRemittanceIds[String(r.id)]?<Text style={{color:r.read_at?'#34B7F1':'#8B929A',fontWeight:'800'}}> {r.read_at?'✓✓':r.delivered_at?'✓✓':'✓'}</Text>:null}</Text><Text style={styles.customerMeta}>{dateBoth(r.date)} • {timeOnly(r.created_at)} • {viewDirection(r)==='OUTGOING'?'ارسالی':'دریافتی'}</Text></View><Chip compact icon={r.status==='PAID'?'check-circle':r.status==='CANCELLED'?'close-circle':Number(r.forwarded_broker_id||0)>0?'send':undefined} style={{backgroundColor:r.status==='PAID'?'#087A55':r.status==='CANCELLED'?'#63343A':Number(r.forwarded_broker_id||0)>0?'#24527A':'#654B20'}} textStyle={{color:'#fff',fontWeight:'700'}}>{r.status==='PAID'?'✓ پرداخت شد':r.status==='CANCELLED'?'لغو شده توسط '+(r.cancelled_by_role==='admin'?'مرکز':r.cancelled_by_name||'صراف'):Number(r.forwarded_broker_id||0)>0?'پاس شد':'در انتظار پرداخت'}</Chip></View>
    <Text style={styles.customerMeta}>فرستنده: {r.sender_name}  ←  گیرنده: {r.receiver_name}</Text>
    <Text style={styles.entryAmount}>مبدأ: {money(r.amount)} {r.currency_code}  •  مقصد: {money(r.payment_amount||r.amount)} {r.payment_currency_code||r.currency_code}</Text>
     <Text style={styles.customerMeta}>کارمزد حواله: {money(r.fee||0)} {r.fee_currency_code}</Text>
     <Text style={styles.customerMeta}>کارمزد صراف: {money(r.broker_fee||0)} {r.broker_fee_currency_code||r.currency_code}</Text>
    
    {!!(r.destination_city||r.source_city)&&<Text style={styles.customerMeta}>مبدأ: {r.source_city||'—'}  |  شهر مقصد: {r.destination_city||'—'}</Text>}
    {!!r.note&&<Text style={styles.customerMeta}>{r.note}</Text>}
    {!!r.image_path&&<Text style={styles.customerMeta}>عکس رسید ضمیمه شده است</Text>}
    <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6}}>
     {viewDirection(r)==='INCOMING'&&r.status==='PENDING'&&<><Button compact icon="camera" onPress={()=>attachReceipt(r,'camera')}>عکس با کمره</Button><Button compact icon="image-plus" onPress={()=>attachReceipt(r,'gallery')}>انتخاب از گالری</Button></>}
     <Button compact icon="share-variant" onPress={()=>shareRemittance(r)}>اشتراک حواله</Button>
     {canManagerForward(r)&&<Button compact icon="send" onPress={()=>{setSelectedRemittance(r);setForwardTarget(r.forwarded_broker_id||0);setForwardNote('');setForwardFee('0');setForwardFeeCurrency(r.currency_code||r.payment_currency_code||'AFN');setForwardOpen(true);}}>پاس به صراف</Button>}
     {r.status==='PENDING'&&(!isEmployee||employeeCanPay(r))?<Button compact onPress={()=>requestPayment(r)} mode="contained">پرداخت شد</Button>:<Text style={styles.customerMeta}>{r.status==='PAID'?'این حواله پرداخت شده است.':isEmployee?'فقط حواله‌های مربوط به صراف تعیین‌شده قابل پرداخت است.':'این حواله قابل تغییر نیست.'}</Text>}{r.status==='PENDING'&&(!isEmployee||Number(r.broker_id)===Number(employeeAssignedBrokerId))&&<Button compact textColor="#FF9B9B" onPress={()=>changeStatus(r,'CANCELLED')}>لغو حواله</Button>}{r.status==='PENDING'&&(!isEmployee||(!employeeReceivedRemittance(r)&&Number(r.broker_id)===Number(employeeAssignedBrokerId)))&&<Button compact icon="pencil" onPress={()=>startEdit(r)}>ویرایش حواله</Button>}
    </View>
   </Card.Content></Card>)}</ScrollView>
  </View>
  {(!isEmployee||!!employeeAssignedBrokerId)&&<FAB icon="plus" label="ثبت حواله ارسالی" style={styles.fab} color="#fff" onPress={()=>{reset();setDialog(true);}}/>}
  <Portal>
   <Dialog visible={selectedRemittance!==null} onDismiss={()=>setSelectedRemittance(null)} style={styles.dialog}>
    <Dialog.Title style={styles.dialogTitle}>جزئیات حواله</Dialog.Title>
    <Dialog.Content>
     <Text style={styles.customerName}>نمبر: {selectedRemittance?.tracking_number?.trim()||'در انتظار دریافت نمبر پس از همگام‌سازی'}</Text>
     <Text style={styles.customerMeta}>نوع حواله: {selectedRemittance?(viewDirection(selectedRemittance)==='INCOMING'?'دریافتی':'ارسالی'):''}</Text>
      <Text style={styles.customerMeta}>وضعیت: {selectedRemittance?(selectedRemittance.status==='CANCELLED'?'لغو شده توسط '+(selectedRemittance.cancelled_by_role==='admin'?'مرکز':selectedRemittance.cancelled_by_name||'صراف'):selectedRemittance.status==='PENDING'&&Number(selectedRemittance.forwarded_broker_id||0)>0?'پاس شد':statusLabel(selectedRemittance.status)):''}</Text>
     {!!selectedRemittance&&<Text style={styles.customerMeta}>ثبت‌کننده حواله: {selectedRemittance.created_by_name||'نامشخص'} • {isEmployee||selectedRemittance.created_by_user_id!==currentUserId?'صراف: '+detailBrokerName(selectedRemittance.broker_id):'مرکز'} • ساعت ثبت: {timeOnly(selectedRemittance.created_at)}</Text>}
     {!!detailParties&&<Text style={styles.customerMeta}>ارسال‌کننده: {detailParties.sender}</Text>}
     {!!detailParties&&<Text style={styles.customerMeta}>پرداخت‌کننده: {detailParties.payer}</Text>}
     {selectedRemittance?.status==='PAID'&&<Text style={styles.customerMeta}>پرداخت را ثبت کرده: {selectedRemittance.paid_by_name||'در نسخه قبلی ثبت نشده'} • ساعت پرداخت: {timeOnly(selectedRemittance.paid_at)}</Text>}
     
     <Text style={styles.customerMeta}>فرستنده: {selectedRemittance?.sender_name}</Text>
     <Text style={styles.customerMeta}>گیرنده: {selectedRemittance?.receiver_name}</Text>
     <Text style={styles.customerMeta}>مبلغ مبدأ: {selectedRemittance?money(selectedRemittance.amount)+' '+selectedRemittance.currency_code:''}</Text>
      <Text style={styles.customerMeta}>مبلغ پرداختی مقصد: {selectedRemittance?money(selectedRemittance.payment_amount||selectedRemittance.amount)+' '+(selectedRemittance.payment_currency_code||selectedRemittance.currency_code):''}</Text>
      <Text style={styles.customerMeta}>کارمزد: {selectedRemittance?money(selectedRemittance.fee||0)+' '+selectedRemittance.fee_currency_code:''}</Text>
      <Text style={styles.customerMeta}>کارمزد صراف: {selectedRemittance?money(selectedRemittance.broker_fee||0)+' '+(selectedRemittance.broker_fee_currency_code||selectedRemittance.currency_code):''}</Text>
     <Text style={styles.customerMeta}>تاریخ: {selectedRemittance?dateBoth(selectedRemittance.date):''}</Text>
     <Text style={styles.customerMeta}>یادداشت: {selectedRemittance?.note||'ندارد'}</Text>
     <Text style={styles.customerMeta}>عکس رسید: {selectedRemittance?.image_path?'ضمیمه شده':'ندارد'}</Text>
     <Text style={styles.customerMeta}>عکس تذکره گیرنده: {selectedRemittance?.receiver_id_image_path?'ضمیمه شده':'ندارد'}</Text>
     {!!selectedRemittance?.receiver_id_image_path&&<Image source={{uri:selectedRemittance.receiver_id_image_path}} style={{width:'100%',height:220,marginTop:8,borderRadius:12,backgroundColor:'#fff'}} resizeMode="contain"/>}
     {selectedRemittance&&viewDirection(selectedRemittance)==='INCOMING'&&selectedRemittance?.status==='PENDING'&&<View style={{flexDirection:'row-reverse',gap:6,flexWrap:'wrap',marginTop:8}}><Button compact icon="camera" onPress={()=>selectedRemittance&&attachReceiverIdPhoto(selectedRemittance,'camera')}>عکس تذکره با کمره</Button><Button compact icon="image-plus" onPress={()=>selectedRemittance&&attachReceiverIdPhoto(selectedRemittance,'gallery')}>انتخاب عکس تذکره</Button></View>}
      {!!selectedRemittance?.image_path&&<Image source={{uri:selectedRemittance.image_path}} style={{width:'100%',height:240,marginTop:12,borderRadius:12,backgroundColor:'#fff'}} resizeMode="contain"/>}
    </Dialog.Content>
    <Dialog.Actions><Button onPress={()=>setSelectedRemittance(null)}>بستن</Button>{selectedRemittance&&!isEmployee&&['PAID','CANCELLED'].includes(selectedRemittance.status)&&<Button textColor="#FF8A80" disabled={deleteRemittanceBusy} loading={deleteRemittanceBusy} onPress={()=>confirmDeleteRemittance(selectedRemittance)} icon="delete">حذف کامل</Button>}{selectedRemittance&&employeeCanPay(selectedRemittance)&&<Button mode="contained" onPress={()=>{const target=selectedRemittance;if(!target)return;Alert.alert('تأیید پرداخت حواله','آیا حواله شماره '+target.tracking_number+' را پرداخت می‌کنید؟',[{text:'انصراف',style:'cancel'},{text:'تأیید پرداخت',onPress:()=>requestPayment(target)}]);}}>پرداخت حواله</Button>}{selectedRemittance&&canManagerForward(selectedRemittance)&&<Button icon="send" onPress={()=>{setForwardTarget(selectedRemittance.forwarded_broker_id||0);setForwardNote('');setForwardFee('0');setForwardFeeCurrency(selectedRemittance.currency_code||selectedRemittance.payment_currency_code||'AFN');setForwardOpen(true);}}>پاس به صراف</Button>}{selectedRemittance?.status==='PENDING'&&(!isEmployee||(!employeeReceivedRemittance(selectedRemittance)&&Number(selectedRemittance.broker_id)===Number(employeeAssignedBrokerId)))&&<Button onPress={()=>startEdit(selectedRemittance)} icon="pencil">ویرایش حواله</Button>}{selectedRemittance&&<Button mode="contained" onPress={()=>shareRemittance(selectedRemittance)}>اشتراک</Button>}</Dialog.Actions>
   </Dialog>
   <Dialog visible={paymentReceiptTarget!==null} onDismiss={()=>!paymentReceiptBusy&&setPaymentReceiptTarget(null)} style={styles.dialog}>
    <Dialog.Title style={styles.dialogTitle}>عکس رسید پرداخت</Dialog.Title>
    <Dialog.Content><Text style={styles.customerMeta}>ضمیمه‌کردن عکس رسید اختیاری است. روش موردنظر را انتخاب کنید.</Text></Dialog.Content>
    <Dialog.Actions style={{flexWrap:'wrap'}}>
     <Button disabled={paymentReceiptBusy} onPress={()=>setPaymentReceiptTarget(null)}>انصراف</Button>
     <Button disabled={paymentReceiptBusy} onPress={()=>{const target=paymentReceiptTarget;setPaymentReceiptTarget(null);if(target)void changeStatus(target,'PAID');}}>بدون عکس؛ پرداخت</Button>
     {<><Button icon="camera" disabled={paymentReceiptBusy} onPress={()=>{const target=paymentReceiptTarget;setPaymentReceiptTarget(null);if(target)void selectPaymentReceipt(target,'camera');}}>دوربین</Button>
     <Button icon="image-plus" disabled={paymentReceiptBusy} onPress={()=>{const target=paymentReceiptTarget;setPaymentReceiptTarget(null);if(target)void selectPaymentReceipt(target,'gallery');}}>انتخاب از گالری</Button></>}
    </Dialog.Actions>
   </Dialog>
   <Dialog visible={forwardOpen} onDismiss={()=>!forwardSaving&&setForwardOpen(false)} style={styles.dialog}>
    <Dialog.Title style={styles.dialogTitle}>پاس‌کردن حواله به صراف دیگر</Dialog.Title>
    <Dialog.Content>
     <Text style={styles.customerMeta}>حواله نمبر: {selectedRemittance?.tracking_number}</Text>
     <Text style={styles.customerMeta}>مبلغ قابل اجرا: {selectedRemittance?money(selectedRemittance.amount>0?selectedRemittance.amount:selectedRemittance.payment_amount)+' '+(selectedRemittance.amount>0?selectedRemittance.currency_code:selectedRemittance.payment_currency_code):''}</Text>
     <Text style={styles.customerMeta}>صراف فرستنده: {brokers.find(b=>b.id===selectedRemittance?.broker_id)?.name||'—'}</Text>
     <Text style={styles.customerMeta}>صراف اجراکننده را انتخاب کنید:</Text>
     <View style={styles.currencyChoices}>{brokers.filter(b=>b.id!==selectedRemittance?.broker_id).map(b=><Chip key={b.id} selected={forwardTarget===b.id} onPress={()=>setForwardTarget(b.id)}>{b.name}</Chip>)}</View>
     <TextInput mode="outlined" label="مبلغ کارمزد صراف" value={forwardFee} onChangeText={setForwardFee} keyboardType="decimal-pad" style={styles.formInput}/>
     {Number(forwardFee.replace(/,/g,''))>0?<><Text style={styles.customerMeta}>ارز کارمزد (اجباری)</Text><View style={styles.currencyChoices}>{currencies.map(c=><Chip key={c} selected={forwardFeeCurrency===c} onPress={()=>setForwardFeeCurrency(c)}>{c}</Chip>)}</View></>:null}
     <TextInput mode="outlined" label="یادداشت (اختیاری)" value={forwardNote} onChangeText={setForwardNote} style={styles.formInput}/>
     <Text style={styles.customerMeta}>مبلغ حواله و کارمزد جداگانه در حساب همین صراف ثبت می‌شود. این کار به‌تنهایی وضعیت حواله را پرداخت‌شده نمی‌کند؛ اطلاعات پرداخت‌کنندهٔ برنامه کارمند تغییر نمی‌کند.</Text>
    </Dialog.Content>
    <Dialog.Actions><Button onPress={()=>setForwardOpen(false)} disabled={forwardSaving}>انصراف</Button><Button mode="contained" onPress={forwardRemittance} loading={forwardSaving} disabled={!forwardTarget||forwardTarget===selectedRemittance?.broker_id||forwardSaving}>تأیید و پاس‌کردن</Button></Dialog.Actions>
   </Dialog>
   <Dialog visible={brokerPickerOpen} onDismiss={()=>setBrokerPickerOpen(false)} style={styles.dialog}>
    <Dialog.Title style={styles.dialogTitle}>{isEmployee?'صراف مربوط':direction==='OUTGOING'?'انتخاب پرداخت‌کننده':'انتخاب ارسال‌کننده'}</Dialog.Title>
    <Dialog.Content>
     <Text style={styles.customerMeta}>یک صراف را انتخاب کنید تا فرم حواله باز شود.</Text>
     <ScrollView style={{maxHeight:320}}>{(isEmployee?brokers.filter(b=>b.id===employeeAssignedBrokerId):brokers).map(b=><Button key={b.id} mode={brokerId===b.id?'contained':'outlined'} onPress={()=>{setBrokerId(b.id);setSenderId(0);setReceiverId(0);setSender('');setReceiver('');setBrokerPickerOpen(false);}} style={{marginVertical:4}}>{b.name}</Button>)}</ScrollView>
     {!isEmployee&&<Button icon="plus" onPress={()=>{setBrokerPickerOpen(false);setNewBrokerName('');setNewBrokerPhone('');setNewBrokerAddress('');setAddBrokerOpen(true);}}>افزودن صراف جدید</Button>}
    </Dialog.Content><Dialog.Actions><Button onPress={()=>setBrokerPickerOpen(false)}>بستن</Button></Dialog.Actions>
   </Dialog>
   <Dialog visible={customerPickerOpen} onDismiss={()=>setCustomerPickerOpen(false)} style={styles.dialog}>
    <Dialog.Title style={styles.dialogTitle}>{customerPickerSide==='sender'?'انتخاب مشتری فرستنده':'انتخاب مشتری گیرنده'}</Dialog.Title>
    <Dialog.Content>
     <ScrollView style={{maxHeight:360}}>
      <Button mode="outlined" onPress={()=>{if(customerPickerSide==='sender')setSenderId(0);else setReceiverId(0);setCustomerPickerOpen(false);}}>بدون حساب مشتری</Button>
      <View style={{flexDirection:'row-reverse',gap:8,marginTop:10,marginBottom:8}}>
       <Button mode={customerPickerScope==='center'?'contained':'outlined'} onPress={()=>setCustomerPickerScope('center')} style={{flex:1}}>مشتریان مرکز</Button>
       <Button mode={customerPickerScope==='broker'?'contained':'outlined'} onPress={()=>setCustomerPickerScope('broker')} style={{flex:1}}>{isEmployee?'مشتریان من':'مشتریان صراف'}</Button>
      </View>
      {customerPickerScope==='center'&&<>
       {remittanceCustomers.filter(c=>c.owner_user_id===null).map(c=><Button key={c.id} mode={(customerPickerSide==='sender'?senderId:receiverId)===c.id?'contained':'outlined'} onPress={()=>{if(customerPickerSide==='sender'){setSenderId(c.id);setSender(c.name);}else{setReceiverId(c.id);setReceiver(c.name);}setCustomerPickerOpen(false);}} style={{marginTop:6}}>{c.name}</Button>)}
       {remittanceCustomers.filter(c=>c.owner_user_id===null).length===0&&<Text style={styles.customerMeta}>مشتری مرکز ثبت نشده است.</Text>}
      </>}
      {customerPickerScope==='broker'&&<>
       {remittanceCustomers.filter(c=>c.owner_user_id===(isEmployee?currentUserId:customerOwnerUserId)&&c.owner_user_id!==null).map(c=><Button key={c.id} mode={(customerPickerSide==='sender'?senderId:receiverId)===c.id?'contained':'outlined'} onPress={()=>{if(customerPickerSide==='sender'){setSenderId(c.id);setSender(c.name);}else{setReceiverId(c.id);setReceiver(c.name);}setCustomerPickerOpen(false);}} style={{marginTop:6}}>{c.name}</Button>)}
       {!customerOwnerResolved&&!isEmployee&&<Text style={styles.customerMeta}>در حال دریافت فهرست مشتریان صراف...</Text>}
       {customerOwnerResolved&&remittanceCustomers.filter(c=>c.owner_user_id===(isEmployee?currentUserId:customerOwnerUserId)&&c.owner_user_id!==null).length===0&&<Text style={styles.customerMeta}>مشتری این صراف پیدا نشد. اتصال صراف به حساب مرکزی را در مدیریت صراف‌ها بررسی کنید.</Text>}
      </>}
     </ScrollView>
    </Dialog.Content><Dialog.Actions><Button onPress={()=>setCustomerPickerOpen(false)}>بستن</Button></Dialog.Actions>
   </Dialog>
   <Dialog visible={dialog&&!brokerPickerOpen&&!customerPickerOpen&&!addBrokerOpen} onDismiss={()=>!saving&&setDialog(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>{editId!==null?'ویرایش حواله':'ثبت حواله جدید'}</Dialog.Title><Dialog.ScrollArea style={{maxHeight:520,paddingHorizontal:0}}><ScrollView contentContainerStyle={{paddingHorizontal:22,paddingBottom:12}}>
   <View style={styles.entryKinds}><Button compact mode={direction==='OUTGOING'?'contained':'outlined'} onPress={()=>{setDirection('OUTGOING');setBrokerId(isEmployee?(employeeAssignedBrokerId||0):0);setSenderId(0);setReceiverId(0);setSender('');setReceiver('');}}>حواله ارسالی</Button>{!isEmployee&&<Button compact mode={direction==='INCOMING'?'contained':'outlined'} onPress={()=>{setDirection('INCOMING');setBrokerId(0);setSenderId(0);setReceiverId(0);setSender('');setReceiver('');}}>حواله دریافتی</Button>}</View>
   {!isEmployee?<Button mode={brokerId>0?'contained':'outlined'} icon="account-switch" onPress={()=>setBrokerPickerOpen(true)} style={{marginBottom:10}}>{direction==='OUTGOING'?'پرداخت‌کننده':'ارسال‌کننده'}: {brokers.find(b=>b.id===brokerId)?.name||'انتخاب صراف'}</Button>:<Surface style={{backgroundColor:colors.surface2,borderRadius:10,padding:12,marginBottom:10}}><Text style={{color:colors.text,textAlign:'right',fontWeight:'700'}}>پرداخت‌کننده: مرکز (خودکار)</Text><Text style={[styles.customerMeta,{marginTop:4}]}>حوالهٔ ارسالی کارمند مستقیماً به مرکز ارسال می‌شود.</Text></Surface>}
   {isEmployee&&(!employeeAssignedBrokerId||!brokers.some(b=>Number(b.id)===Number(employeeAssignedBrokerId)))?<Text style={[styles.customerMeta,{marginBottom:12}]}>صراف اختصاص‌یافته به حساب شما هنوز در این دستگاه همگام‌سازی نشده است؛ ابتدا فهرست را از سرور تازه‌سازی کنید.</Text>:<>
   <TextInput mode="outlined" label="نمبر حواله (خالی = خودکار)" value={tracking} onChangeText={setTracking} style={styles.formInput}/>
   <TextInput mode="outlined" label="نام فرستنده *" value={sender} onChangeText={setSender} style={styles.formInput}/>
   <Text style={styles.customerMeta}>حساب مشتری فرستنده</Text><Button mode="outlined" icon="account-search" onPress={()=>{setCustomerPickerSide('sender');setCustomerPickerOpen(true);}} style={styles.formInput}>{customers.find(c=>c.id===senderId)?.name||'انتخاب مشتری فرستنده'}</Button>
   <TextInput mode="outlined" label="نام گیرنده *" value={receiver} onChangeText={setReceiver} style={styles.formInput}/>
   <Text style={styles.customerMeta}>حساب مشتری گیرنده</Text><Button mode="outlined" icon="account-search" onPress={()=>{setCustomerPickerSide('receiver');setCustomerPickerOpen(true);}} style={styles.formInput}>{customers.find(c=>c.id===receiverId)?.name||'انتخاب مشتری گیرنده'}</Button>
   <TextInput mode="outlined" label="شهر مبدأ" value={sourceCity} onChangeText={setSourceCity} style={styles.formInput}/>
   
   <TextInput mode="outlined" label="شهر مقصد" value={destinationCity} onChangeText={setDestinationCity} style={styles.formInput}/>
   <TextInput mode="outlined" label="مبلغ مبدأ (اختیاری)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={styles.formInput}/>
   {amount.trim()&&Number(amount.replace(/,/g,''))>0?<><Text style={styles.customerMeta}>ارز مبدأ (اجباری)</Text><View style={styles.currencyChoices}>{currencies.map(c=><Chip key={c} selected={currency===c} onPress={()=>setCurrency(c)}>{c}</Chip>)}</View>{!currency?<Text style={[styles.customerMeta,{color:'#FFBE91'}]}>برای ادامه، ارز مبلغ مبدأ را انتخاب کنید.</Text>:null}</>:null}
    <TextInput mode="outlined" label="مبلغ پرداختی در مقصد *" value={paymentAmount} onChangeText={setPaymentAmount} keyboardType="decimal-pad" style={styles.formInput}/>
    {paymentAmount.trim()&&Number(paymentAmount.replace(/,/g,''))>0?<><Text style={styles.customerMeta}>ارز مقصد (اجباری)</Text><View style={styles.currencyChoices}>{currencies.map(c=><Chip key={c} selected={paymentCurrency===c} onPress={()=>setPaymentCurrency(c)}>{c}</Chip>)}</View>{!paymentCurrency&&<Text style={[styles.customerMeta,{color:'#FFBE91'}]}>ارز مبلغ مقصد را انتخاب کنید.</Text>}</>:null}
   <TextInput mode="outlined" label="کارمزد" value={fee} onChangeText={setFee} keyboardType="decimal-pad" style={styles.formInput}/>
   {Number(fee.replace(/,/g,''))>0?<><Text style={styles.customerMeta}>ارز کارمزد (اجباری)</Text><View style={styles.currencyChoices}>{currencies.map(c=><Chip key={c} selected={feeCurrency===c} onPress={()=>setFeeCurrency(c)}>{c}</Chip>)}</View></>:null}
   {!amount.trim()||Number(amount.replace(/,/g,''))<=0?<Text style={styles.customerMeta}>مبلغ مبدأ صفر/خالی است؛ مبلغ {paymentAmount||'۰'} {paymentCurrency} به حساب صراف ثبت می‌شود.</Text>:null}{direction==='OUTGOING'?<><TextInput mode="outlined" label="کارمزد صراف (اختیاری)" value={brokerFee} onChangeText={setBrokerFee} keyboardType="decimal-pad" style={styles.formInput}/>{Number(brokerFee.replace(/,/g,''))>0?<><Text style={styles.customerMeta}>ارز کارمزد صراف (اجباری)</Text><View style={styles.currencyChoices}>{currencies.map(c=><Chip key={c} selected={brokerFeeCurrency===c} onPress={()=>setBrokerFeeCurrency(c)}>{c}</Chip>)}</View></>:null}</>:null}
   <TextInput mode="outlined" label="تاریخ (YYYY-MM-DD)" value={date} onChangeText={setDate} style={styles.formInput}/><DateField label="سررسید پرداخت (اختیاری)" value={dueDate} onChange={setDueDate} optional/>
   <TextInput mode="outlined" label="یادداشت" value={note} onChangeText={setNote} multiline style={styles.formInput}/>
   </>}
  </ScrollView></Dialog.ScrollArea><Dialog.Actions><Button onPress={()=>{setDialog(false);reset();}} disabled={saving}>انصراف</Button><Button mode="contained" onPress={save} loading={saving} disabled={!sender.trim()||!receiver.trim()||!paymentAmount.trim()||(isEmployee?(!employeeAssignedBrokerId||Number(brokerId)!==Number(employeeAssignedBrokerId)):brokerId<=0)||!paymentCurrency||(!!amount.trim()&&Number(amount.replace(/,/g,''))>0&&!currency)||(Number(fee.replace(/,/g,''))>0&&!feeCurrency)||(Number(brokerFee.replace(/,/g,''))>0&&!brokerFeeCurrency)||saving}>{editId!==null?'ذخیره تغییرات':'ثبت حواله'}</Button></Dialog.Actions></Dialog>
  <Dialog visible={!isEmployee&&addBrokerOpen} onDismiss={()=>setAddBrokerOpen(false)}><Dialog.Title>افزودن صراف</Dialog.Title><Dialog.Content><TextInput mode="outlined" label="نام صراف *" value={newBrokerName} onChangeText={setNewBrokerName} style={styles.formInput}/><TextInput mode="outlined" label="شماره تماس" value={newBrokerPhone} onChangeText={setNewBrokerPhone} style={styles.formInput}/><TextInput mode="outlined" label="آدرس" value={newBrokerAddress} onChangeText={setNewBrokerAddress} style={styles.formInput}/></Dialog.Content><Dialog.Actions><Button onPress={()=>setAddBrokerOpen(false)} disabled={addingBroker}>انصراف</Button><Button mode="contained" loading={addingBroker} disabled={!newBrokerName.trim()||addingBroker} onPress={async()=>{if(!newBrokerName.trim()||addingBroker)return;setAddingBroker(true);try{const exists=await db.getFirstAsync<{id:number}>('SELECT id FROM brokers WHERE name=? COLLATE NOCASE',newBrokerName.trim());if(exists){setBrokers(await db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM brokers ORDER BY name'));setBrokerId(exists.id);setAddBrokerOpen(false);return;}const result=await db.runAsync('INSERT INTO brokers(name,phone,address) VALUES(?,?,?)',newBrokerName.trim(),newBrokerPhone.trim(),newBrokerAddress.trim());const id=Number(result.lastInsertRowId);setBrokers(await db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM brokers ORDER BY name'));setBrokerId(id);setAddBrokerOpen(false);setNewBrokerName('');setNewBrokerPhone('');setNewBrokerAddress('');}catch(e){Alert.alert('خطا','صراف جدید ثبت نشد.');}finally{setAddingBroker(false);}}}>ثبت و اتصال صراف</Button></Dialog.Actions></Dialog></Portal>
 </View>;
}

type ExchangeRate = { currency_code: string; currency_name: string; buy_rate: number; sell_rate: number };
type ExchangeTrade = { id: number; direction: string; currency_code: string; counter_currency_code:string; foreign_amount: number; exchange_rate: number; afn_amount: number; customer_id: number | null; date: string; note: string | null; customer_name?: string|null; broker_name?: string|null };
type ExchangeParty = { id: number; name: string };

function ExchangeScreen({ onBack,isEmployee=false,currentUserId=null,assignedBrokerId=null,showManagerData=true }: { onBack: () => void; isEmployee?:boolean;currentUserId?:string|null;assignedBrokerId?:number|null;showManagerData?:boolean }) {
  const db = useSQLiteContext();
  const syncNow = useContext(CloudSyncContext);
  const [rates, setRates] = useState<ExchangeRate[]>([]);
  const [trades, setTrades] = useState<ExchangeTrade[]>([]);
  const [selectedTrade, setSelectedTrade] = useState<ExchangeTrade|null>(null);
  const [tradeQuery,setTradeQuery]=useState('');
  const [tradeFilter,setTradeFilter]=useState<'ALL'|'BUY'|'SELL'>('ALL');
  const [employeeScope,setEmployeeScope]=useState<'mine'|'center'>('mine');
  const [customers, setCustomers] = useState<ExchangeParty[]>([]);
  const [brokers, setBrokers] = useState<ExchangeParty[]>([]);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const [direction, setDirection] = useState<'BUY' | 'SELL'>('BUY');
  const [currency, setCurrency] = useState('USD');
  const [counterCurrency, setCounterCurrency] = useState('AFN');
  const [foreignAmount, setForeignAmount] = useState('');
  const [exchangeRate, setExchangeRate] = useState('');
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [brokerId, setBrokerId] = useState<number | null>(null);
  const [editTradeId, setEditTradeId] = useState<number | null>(null);
  const [editTradeDate,setEditTradeDate]=useState<string|null>(null);
  const [note, setNote] = useState('');
  const [rateCode, setRateCode] = useState('USD');
  const [rateName, setRateName] = useState('دالر آمریکا');
  const [buyRate, setBuyRate] = useState('');
  const [sellRate, setSellRate] = useState('');
  const [saving, setSaving] = useState(false);
  const [customerListOpen,setCustomerListOpen]=useState(false);
  const [brokerListOpen,setBrokerListOpen]=useState(false);

  const load = useCallback(async () => {
    setRates(await db.getAllAsync<ExchangeRate>('SELECT currency_code,currency_name,buy_rate,sell_rate FROM exchange_rates ORDER BY currency_code'));
    const scopeWhere=!isEmployee?'':employeeScope==='mine'?'WHERE (t.customer_id IN (SELECT id FROM customers WHERE owner_user_id=?) OR EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=t.id AND bl.broker_id=?))':'WHERE (t.customer_id IN (SELECT id FROM customers WHERE owner_user_id IS NULL) OR (t.customer_id IS NULL AND NOT EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=t.id)))';
    setTrades(await db.getAllAsync<ExchangeTrade>(`SELECT t.id,t.direction,t.currency_code,COALESCE(t.counter_currency_code,'AFN') counter_currency_code,t.foreign_amount,t.exchange_rate,t.afn_amount,t.customer_id,t.date,t.note,(SELECT name FROM customers WHERE id=t.customer_id) customer_name,(SELECT b.name FROM broker_exchange_ledger l JOIN brokers b ON b.id=l.broker_id WHERE l.exchange_transaction_id=t.id ORDER BY l.id DESC LIMIT 1) broker_name FROM exchange_transactions t ${scopeWhere} ORDER BY t.id DESC`,...(isEmployee&&employeeScope==='mine'?[currentUserId||'',assignedBrokerId||0]:[])));
    setCustomers(await db.getAllAsync<ExchangeParty>('SELECT id,name FROM customers '+(isEmployee?'WHERE owner_user_id=? ':'')+'ORDER BY name',...(isEmployee?[currentUserId||'']:[])));
    setBrokers(await db.getAllAsync<ExchangeParty>('SELECT id,name FROM brokers '+(isEmployee?'WHERE id=? ':'')+'ORDER BY name',...(isEmployee?[assignedBrokerId||0]:[])));
  }, [db,isEmployee,currentUserId,assignedBrokerId,showManagerData,employeeScope]);
  useEffect(() => { load();const refresh=setInterval(()=>{if(AppState.currentState==='active')load();},10000);return()=>clearInterval(refresh); }, [load]);

  const filteredTrades=trades.filter(t=>(tradeFilter==='ALL'||t.direction===tradeFilter)&&[t.currency_code,t.counter_currency_code||'AFN',t.customer_name||'',t.broker_name||'',t.note||'',t.date,String(t.foreign_amount),String(t.afn_amount)].join(' ').toLowerCase().includes(tradeQuery.trim().toLowerCase()));
  const money = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
  const chooseCurrency = (code: string) => {
    const nextCounter=code===counterCurrency?(code==='AFN'?'USD':'AFN'):counterCurrency;
    setCurrency(code);setCounterCurrency(nextCounter);
    const rateCodeForTrade=code==='AFN'?nextCounter:code;
    const found = rates.find(x => x.currency_code === rateCodeForTrade);
    if ((nextCounter==='AFN'||code==='AFN')&&found) setExchangeRate(String(direction === 'BUY' ? found.buy_rate : found.sell_rate));
  };
  const chooseCounterCurrency = (code:string) => {
    setCounterCurrency(code);
    const rateCodeForTrade=currency==='AFN'?code:currency;
    const found=rates.find(x=>x.currency_code===rateCodeForTrade);
    if((code==='AFN'||currency==='AFN')&&found)setExchangeRate(String(direction==='BUY'?found.buy_rate:found.sell_rate));
    else setExchangeRate('');
  };
  const chooseDirection = (next: 'BUY' | 'SELL') => {
    setDirection(next);
    const rateCodeForTrade=currency==='AFN'?counterCurrency:currency;
    const found = rates.find(x => x.currency_code === rateCodeForTrade);
    if ((counterCurrency==='AFN'||currency==='AFN')&&found) setExchangeRate(String(next === 'BUY' ? found.buy_rate : found.sell_rate));
  };
  const openTrade = () => {
    setEditTradeId(null);setEditTradeDate(null);
    setDirection('BUY'); setCurrency(rates[0]?.currency_code || 'USD'); setCounterCurrency('AFN');
    setForeignAmount(''); setNote(''); setCustomerId(null); setBrokerId(isEmployee ? assignedBrokerId : null);
    const r = rates[0]; setExchangeRate(r ? String(r.buy_rate) : '');
    setTradeOpen(true);
  };
  const saveRate = async () => {
    if(isEmployee)return;
    const code = rateCode.trim().toUpperCase();
    const b = Number(buyRate.replace(/,/g,'')), s = Number(sellRate.replace(/,/g,''));
    if (!code || !rateName.trim() || !Number.isFinite(b) || !Number.isFinite(s) || b <= 0 || s <= 0 || saving) return;
    setSaving(true);
    try {
      await db.withTransactionAsync(async () => {
        await db.runAsync('INSERT INTO exchange_rates(currency_code,currency_name,buy_rate,sell_rate,updated_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(currency_code) DO UPDATE SET currency_name=excluded.currency_name,buy_rate=excluded.buy_rate,sell_rate=excluded.sell_rate,updated_at=CURRENT_TIMESTAMP', code, rateName.trim(), b, s);
        await db.runAsync('INSERT INTO rate_history(currency_code,buy_rate,sell_rate) VALUES(?,?,?)', code, b, s);
      });
      setRateOpen(false); setRateCode(''); setRateName(''); setBuyRate(''); setSellRate('');
      await load();
    } catch(e:any) { Alert.alert('خطا در ذخیره نرخ',e?.message||'ذخیره نرخ ارز ناموفق بود.'); }
    finally { setSaving(false); }
  };
  const startEditTrade = async (t: ExchangeTrade) => {
    const linkedBroker = await db.getFirstAsync<{broker_id:number}>('SELECT broker_id FROM broker_exchange_ledger WHERE exchange_transaction_id=? ORDER BY id DESC LIMIT 1',t.id);
    setEditTradeId(t.id);setEditTradeDate(t.date||null); setDirection(t.direction as 'BUY'|'SELL'); setCurrency(t.currency_code); setCounterCurrency(t.counter_currency_code||'AFN'); setForeignAmount(String(t.foreign_amount)); setExchangeRate(String(t.exchange_rate)); setCustomerId(linkedBroker ? null : t.customer_id); setBrokerId(linkedBroker?.broker_id ?? null); setNote(t.note||''); setTradeOpen(true);
  };
  const deleteTrade = (trade:ExchangeTrade) => {
    if(isEmployee||saving)return;
    Alert.alert('حذف کامل معامله','آیا این '+(trade.direction==='BUY'?'خرید':'فروش')+' ارز به‌طور کامل حذف شود؟ موجودی‌ها و گردش صراف مرتبط نیز اصلاح می‌شوند. این عمل قابل برگشت نیست.',[
      {text:'انصراف',style:'cancel'},
      {text:'حذف کامل',style:'destructive',onPress:async()=>{
        setSaving(true);
        try{
          await db.withTransactionAsync(async()=>{
            await db.runAsync('DELETE FROM broker_exchange_ledger WHERE exchange_transaction_id=?',trade.id);
            await db.runAsync('DELETE FROM exchange_transactions WHERE id=?',trade.id);
          });
          setSelectedTrade(null);
          await load();
          if(syncNow){
            try{const synced=await syncNow();if(!synced)Alert.alert('حذف در گوشی انجام شد','ارسال حذف به سرور کامل نشد؛ پس از اتصال اینترنت دوباره همگام‌سازی کنید.');}
            catch(e:any){Alert.alert('حذف در گوشی انجام شد','ارسال حذف به سرور انجام نشد؛ پس از اتصال دوباره همگام‌سازی کنید. '+(e?.message||''));}
          }
        }catch(e:any){Alert.alert('خطا','حذف کامل معامله انجام نشد: '+(e?.message||'خطای نامشخص'));}
        finally{setSaving(false);}
      }}
    ]);
  };
  const saveTrade = async () => {
    if(isEmployee && (!assignedBrokerId || (brokerId!==null&&brokerId!==assignedBrokerId) || (brokerId===null&&customerId===null))) { Alert.alert('حساب معامله مشخص نیست','برای ثبت معامله، مشتری خودتان یا صراف تعیین‌شده را انتخاب کنید.'); return; }
    if(customerId!==null&&brokerId!==null){Alert.alert('حساب نامعتبر','یک معامله را فقط به یک مشتری یا یک صراف وصل کنید.');return;}
    if(!currency||!counterCurrency||currency===counterCurrency){Alert.alert('ارز نامعتبر','ارز مبدأ و مقصد باید متفاوت باشند.');return;}
    const amount = Number(foreignAmount.replace(/,/g,'')), rate = Number(exchangeRate.replace(/,/g,''));
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(rate) || rate <= 0 || saving) return;
    const counterAmount = calculateCounterAmount(amount, rate, currency, counterCurrency);
    const tradeDate=editTradeDate||today();
    setSaving(true);
    try {
      await db.withTransactionAsync(async () => {
        let tradeId = editTradeId;
        if (tradeId !== null) {
          await db.runAsync('UPDATE exchange_transactions SET direction=?,currency_code=?,foreign_amount=?,exchange_rate=?,afn_amount=?,customer_id=?,date=?,note=?,counter_currency_code=? WHERE id=?',direction,currency,amount,rate,counterAmount,customerId,tradeDate,note.trim()||null,counterCurrency,tradeId);
          await db.runAsync('DELETE FROM broker_exchange_ledger WHERE exchange_transaction_id=?',tradeId);
        } else {
          const result = await db.runAsync('INSERT INTO exchange_transactions(direction,currency_code,foreign_amount,exchange_rate,afn_amount,customer_id,date,note,counter_currency_code) VALUES(?,?,?,?,?,?,?,?,?)', direction, currency, amount, rate, counterAmount, customerId, today(), note.trim() || null,counterCurrency);
          tradeId = result.lastInsertRowId;
        }
        if (brokerId !== null && tradeId !== null) {
          await db.runAsync('INSERT INTO broker_exchange_ledger(broker_id,exchange_transaction_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)', brokerId, tradeId, counterCurrency, direction === 'BUY' ? counterAmount : -counterAmount, direction === 'BUY' ? 'مبلغ مقصد معامله به حساب صراف' : 'کسر مبلغ مقصد معامله از حساب صراف', tradeDate);
        }
      });
      setTradeOpen(false); setEditTradeId(null);setEditTradeDate(null); setForeignAmount(''); setExchangeRate(''); setNote('');
      await load();
    } catch(e:any) { Alert.alert('خطا در ذخیره معامله',e?.message||'ثبت یا ویرایش معامله ارز ناموفق بود.'); }
    finally { setSaving(false); }
  };

  return <View style={styles.screen}>
    <Appbar.Header style={styles.appbar}>
      <Appbar.BackAction onPress={onBack} iconColor={colors.text}/>
      <Appbar.Content title="خرید و فروش ارز" titleStyle={styles.appbarTitle}/>
      <ExportMenu title="خرید و فروش ارز" fileBase="خرید-و-فروش-ارز" rows={ [['تاریخ','نوع معامله','ارز','مقدار','نرخ','مبلغ مقصد','یادداشت'],...trades.slice().reverse().map(t=>[dateBoth(t.date),t.direction==='BUY'?'خرید':'فروش',t.currency_code,String(t.foreign_amount),String(t.exchange_rate),String(t.afn_amount)+' '+(t.counter_currency_code||'AFN'),t.note||''])] }/>
      {!isEmployee&&<Appbar.Action icon="chart-line" onPress={() => setRateOpen(true)} iconColor={colors.text}/>}
    </Appbar.Header>
    <ScrollView contentContainerStyle={{padding:16,paddingBottom:100}}>
   
      <Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:16,borderWidth:1,borderColor:colors.outline}}>
        <Text variant="titleMedium" style={{color:colors.text,textAlign:'right'}}>نرخ‌های ارز در برابر افغانی</Text>
        <Text style={{color:colors.muted,textAlign:'right',marginTop:4}}>{isEmployee?'مشاهده نرخ‌های ثبت‌شده خرید و فروش.':'نرخ خرید و فروش را ثبت و به‌روزرسانی کنید.'}</Text>
        {rates.length === 0 ? <Text style={{color:colors.muted,textAlign:'center',marginVertical:18}}>هنوز نرخی ثبت نشده است.</Text> : rates.map(r=><View key={r.currency_code} style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',paddingVertical:11,borderBottomWidth:1,borderBottomColor:colors.outline}}>
          <View style={{alignItems:'flex-end',flex:1}}><Text style={{color:colors.text,fontWeight:'700'}}>{r.currency_code} • {r.currency_name}</Text><Text style={{color:colors.muted,fontSize:12,marginTop:3}}>خرید: {money(r.buy_rate)} افغانی  |  فروش: {money(r.sell_rate)} افغانی</Text></View>
          <View style={{flexDirection:'row-reverse',gap:4}}>{!isEmployee&&<><Button compact onPress={()=>{setRateCode(r.currency_code);setRateName(r.currency_name);setBuyRate(String(r.buy_rate));setSellRate(String(r.sell_rate));setRateOpen(true);}}>ویرایش</Button><Button compact textColor="#FF9B9B" onPress={()=>Alert.alert('حذف ارز', 'آیا ارز '+r.currency_code+' از فهرست نرخ‌ها حذف شود؟',[{text:'انصراف',style:'cancel'},{text:'حذف',style:'destructive',onPress:async()=>{await db.runAsync('DELETE FROM exchange_rates WHERE currency_code=?',r.currency_code);await db.runAsync('DELETE FROM rate_history WHERE currency_code=?',r.currency_code);await load();}}])}>حذف</Button></>}</View>
        </View>)}
        {!isEmployee&&<Button mode="outlined" icon="plus" onPress={()=>{setRateCode('');setRateName('');setBuyRate('');setSellRate('');setRateOpen(true);}} style={{marginTop:12}}>ثبت نرخ جدید</Button>}
      </Surface>
      {isEmployee&&showManagerData&&<View style={[styles.currencyChoices,{marginTop:12}]}><Chip selected={employeeScope==='mine'} onPress={()=>setEmployeeScope('mine')}>معاملات خودم</Chip><Chip selected={employeeScope==='center'} onPress={()=>setEmployeeScope('center')}>معاملات مرکز</Chip></View>}
      <View style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center',marginTop:22,marginBottom:12}}>        <Text variant="titleMedium" style={{color:colors.text}}>آخرین معاملات</Text>
        <Chip compact>{filteredTrades.length} از {trades.length} معامله</Chip>
      </View>
      <Searchbar placeholder="جستجو: ارز، مشتری، صراف، مبلغ یا تاریخ" value={tradeQuery} onChangeText={setTradeQuery} style={styles.search} inputStyle={styles.searchInput}/>
      <View style={[styles.currencyChoices,{marginTop:10,marginBottom:8}]}>{([{value:'ALL',label:'همه'},{value:'BUY',label:'خرید'},{value:'SELL',label:'فروش'}] as const).map(x=><Chip key={x.value} selected={tradeFilter===x.value} onPress={()=>setTradeFilter(x.value)}>{x.label}</Chip>)}</View>
      {filteredTrades.length===0 ? <Surface style={styles.empty}><Text style={styles.emptyText}>{trades.length===0?'هنوز معامله‌ای ثبت نشده است.':'معامله‌ای با این فیلتر پیدا نشد.'}</Text></Surface> : filteredTrades.map(t=><Card key={t.id} style={styles.entryCard} onPress={()=>setSelectedTrade(t)}><Card.Content style={styles.entryRow}>
        <View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{t.direction==='BUY'?'خرید ارز':'فروش ارز'} • {t.currency_code}</Text><Text style={styles.customerMeta}>{dateBoth(t.date)} • نرخ {money(t.exchange_rate)} • {t.note||'بدون یادداشت'} • برای جزئیات لمس کنید</Text></View>
        <View style={{alignItems:'flex-start'}}><Text style={{color:t.direction==='BUY'?'#70DDB6':'#FFB0A0',fontWeight:'700'}}>{money(t.foreign_amount)} {t.currency_code}</Text><Text style={{color:colors.muted,fontSize:11}}>{money(t.afn_amount)} {t.counter_currency_code||'AFN'}</Text></View>
      </Card.Content></Card>)}
    </ScrollView>
    <FAB icon="plus" label="ثبت معامله" style={styles.fab} color="#fff" onPress={openTrade}/>
    <Portal>
      <Dialog visible={selectedTrade!==null} onDismiss={()=>setSelectedTrade(null)} style={styles.dialog}>
        <Dialog.Title style={styles.dialogTitle}>جزئیات معامله ارز</Dialog.Title>
        <Dialog.Content>
          <Text style={styles.customerName}>{selectedTrade?.direction==='BUY'?'خرید ارز':'فروش ارز'} • {selectedTrade?.currency_code}</Text>
          <Text style={styles.customerMeta}>تاریخ: {selectedTrade?dateBoth(selectedTrade.date):''}</Text>
          <Text style={styles.customerMeta}>مبلغ ارز: {selectedTrade?money(selectedTrade.foreign_amount)+' '+selectedTrade.currency_code:''}</Text>
          <Text style={styles.customerMeta}>نرخ تبدیل: {selectedTrade?money(selectedTrade.exchange_rate)+' '+(selectedTrade.counter_currency_code||'AFN')+' برای هر '+selectedTrade.currency_code:''}</Text>
          <Text style={styles.customerMeta}>مجموع مقصد: {selectedTrade?money(selectedTrade.afn_amount)+' '+(selectedTrade.counter_currency_code||'AFN'):''}</Text>
          {!!selectedTrade?.customer_name&&<Text style={styles.customerMeta}>مشتری: {selectedTrade.customer_name}</Text>}
          {!!selectedTrade?.broker_name&&<Text style={styles.customerMeta}>صراف: {selectedTrade.broker_name}</Text>}
          <Text style={styles.customerMeta}>یادداشت: {selectedTrade?.note||'ندارد'}</Text>
        </Dialog.Content>
        <Dialog.Actions><Button onPress={()=>setSelectedTrade(null)}>بستن</Button>{!isEmployee&&<><Button textColor="#FF9B9B" onPress={()=>selectedTrade&&deleteTrade(selectedTrade)} disabled={saving}>حذف کامل</Button><Button mode="contained" onPress={()=>{const t=selectedTrade;if(t){setSelectedTrade(null);startEditTrade(t);}}}>ویرایش</Button></>}</Dialog.Actions>
      </Dialog>
      <Dialog visible={rateOpen&&!isEmployee} onDismiss={()=>setRateOpen(false)} style={styles.dialog}>
        <Dialog.Title style={styles.dialogTitle}>ثبت یا ویرایش نرخ ارز</Dialog.Title>
        <Dialog.Content>
          <TextInput mode="outlined" label="کد ارز (مانند USD)" value={rateCode} onChangeText={setRateCode} autoCapitalize="characters" style={styles.formInput}/>
          <TextInput mode="outlined" label="نام ارز" value={rateName} onChangeText={setRateName} style={styles.formInput}/>
          <TextInput mode="outlined" label="نرخ خرید به افغانی" value={buyRate} onChangeText={setBuyRate} keyboardType="decimal-pad" style={styles.formInput}/>          <TextInput mode="outlined" label="نرخ فروش به افغانی" value={sellRate} onChangeText={setSellRate} keyboardType="decimal-pad" style={styles.formInput}/>
        </Dialog.Content>
        <Dialog.Actions><Button onPress={()=>setRateOpen(false)}>انصراف</Button><Button mode="contained" onPress={saveRate} loading={saving} disabled={!rateCode.trim()||!rateName.trim()||!buyRate||!sellRate||saving}>ذخیره نرخ</Button></Dialog.Actions>
      </Dialog>
      <Dialog visible={tradeOpen} onDismiss={()=>setTradeOpen(false)} style={styles.dialog}>
        <Dialog.Title style={styles.dialogTitle}>{editTradeId!==null?'ویرایش معامله ارز':'ثبت معامله ارز'}</Dialog.Title>
        <Dialog.Content>
          <View style={{flexDirection:'row-reverse',gap:8,marginBottom:10}}>
            <Button compact mode={direction==='BUY'?'contained':'outlined'} onPress={()=>chooseDirection('BUY')}>خرید ارز</Button>
            <Button compact mode={direction==='SELL'?'contained':'outlined'} onPress={()=>chooseDirection('SELL')}>فروش ارز</Button>
          </View>
          <Text style={{color:colors.muted,textAlign:'right'}}>ارز مبدأ معامله</Text>
          <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6,marginVertical:8}}>
            {['AFN','USD','PKR','IRR','SAR','TRY'].map(c=><Chip key={c} selected={currency===c} onPress={()=>chooseCurrency(c)}>{c}</Chip>)}
          </View>
          <Text style={{color:colors.muted,textAlign:'right'}}>ارز مقصد معامله</Text>
          <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6,marginVertical:8}}>
            {['AFN','USD','PKR','IRR','SAR','TRY'].filter(c=>c!==currency).map(c=><Chip key={c} selected={counterCurrency===c} onPress={()=>chooseCounterCurrency(c)}>{c}</Chip>)}
          </View>
          <TextInput mode="outlined" label={activeLanguage==='en'?`Amount (${currency})`:`مقدار ${currency}`} value={foreignAmount} onChangeText={setForeignAmount} keyboardType="decimal-pad" style={styles.formInput}/>
          <TextInput mode="outlined" label={activeLanguage==='en'?(counterCurrency==='AFN'?`Rate: AFN per 1 ${currency}`:`Rate: ${currency} per 1 ${counterCurrency}`):(counterCurrency==='AFN'?`نرخ: چند افغانی برای ۱ ${currency}`:`نرخ: چند ${currency} برای ۱ ${counterCurrency}`)} value={exchangeRate} onChangeText={setExchangeRate} keyboardType="decimal-pad" style={styles.formInput}/>
          <Text style={{color:colors.secondary,textAlign:'right',marginBottom:10}}>مبلغ مقصد: {money(calculateCounterAmount(Number(foreignAmount.replace(/,/g,''))||0,Number(exchangeRate.replace(/,/g,''))||0,currency,counterCurrency))} {counterCurrency}</Text>
          <Surface style={{backgroundColor:colors.surface2,borderRadius:12,padding:10,marginTop:8}}>
           <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}>
            <Text style={{color:colors.text,textAlign:'right',fontWeight:'700'}}>مشتری: {customers.find(x=>x.id===customerId)?.name||'انتخاب نشده'}</Text>
            <Button compact disabled={brokerId!==null} onPress={()=>{setBrokerListOpen(false);setCustomerListOpen(v=>!v);}}>{customerListOpen?'بستن فهرست':'انتخاب مشتری'}</Button>
           </View>
           {customerListOpen&&<ScrollView style={{maxHeight:145,marginTop:8}} nestedScrollEnabled><View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6}}>
            <Chip selected={customerId===null} onPress={()=>{setCustomerId(null);setCustomerListOpen(false);}}>بدون مشتری</Chip>
            {customers.map(x=><Chip key={x.id} selected={customerId===x.id} onPress={()=>{setCustomerId(x.id);setBrokerId(null);setCustomerListOpen(false);}}>{x.name}</Chip>)}
           </View></ScrollView>}
          </Surface>
          <Surface style={{backgroundColor:colors.surface2,borderRadius:12,padding:10,marginTop:8}}>
           <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}>
            <Text style={{color:colors.text,textAlign:'right',fontWeight:'700'}}>صراف: {brokers.find(x=>x.id===brokerId)?.name||'انتخاب نشده'}</Text>
            <Button compact disabled={customerId!==null} onPress={()=>{setCustomerListOpen(false);setBrokerListOpen(v=>!v);}}>{brokerListOpen?'بستن فهرست':'انتخاب صراف'}</Button>
           </View>
           {brokerListOpen&&<ScrollView style={{maxHeight:145,marginTop:8}} nestedScrollEnabled><View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6}}>
            <Chip selected={brokerId===null} onPress={()=>{setBrokerId(null);setBrokerListOpen(false);}}>بدون صراف</Chip>
            {brokers.map(x=><Chip key={x.id} selected={brokerId===x.id} onPress={()=>{setBrokerId(x.id);setCustomerId(null);setBrokerListOpen(false);}}>{x.name}</Chip>)}
           </View></ScrollView>}
          </Surface>
          {isEmployee&&<Text style={{color:colors.muted,textAlign:'right',marginTop:8}}>ثبت فقط برای مشتریان متعلق به شما یا حساب صراف تعیین‌شده مجاز است. ویرایش و حذف گردش‌های قبلی در دسترس کارمند نیست.</Text>}
        <TextInput mode="outlined" label="یادداشت" value={note} onChangeText={setNote} style={styles.formInput}/>
        </Dialog.Content>
        <Dialog.Actions><Button onPress={()=>setTradeOpen(false)}>انصراف</Button><Button mode="contained" onPress={saveTrade} loading={saving} disabled={!foreignAmount||!exchangeRate||saving}>ثبت معامله</Button></Dialog.Actions>
      </Dialog>
    </Portal>
  </View>;
}


type PaymentRow = { id: number; customer_id: number | null; broker_id: number; type: string; amount: number; currency_code: string; date: string; note: string | null; customer_name: string | null; broker_name: string | null };
function PaymentsScreen({ onBack,isEmployee=false,currentUserId=null,assignedBrokerId=null,assignedBrokerUuid=null,showManagerData=true }: { onBack: () => void; isEmployee?:boolean;currentUserId?:string|null;assignedBrokerId?:number|null;assignedBrokerUuid?:string|null;showManagerData?:boolean }) {
  const db = useSQLiteContext();
  const syncNow=useContext(CloudSyncContext);
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [customers, setCustomers] = useState<ExchangeParty[]>([]);
  const [brokers, setBrokers] = useState<ExchangeParty[]>([]);
  const [open, setOpen] = useState(false);
  const [selectedPayment,setSelectedPayment]=useState<PaymentRow|null>(null);
  const [paymentQuery,setPaymentQuery]=useState('');
  const [paymentTypeFilter,setPaymentTypeFilter]=useState<'ALL'|'RECEIVE'|'PAY'>('ALL');
  const [employeeScope,setEmployeeScope]=useState<'mine'|'center'>('mine');
  const [kind, setKind] = useState<'RECEIVE' | 'PAY'>('RECEIVE');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('AFN');
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [brokerId, setBrokerId] = useState(0);
  const [partySearch,setPartySearch]=useState('');
  const [partyListExpanded,setPartyListExpanded]=useState(false);
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const currencies = ['AFN','USD','PKR','IRR','SAR','TRY'];
  const load = useCallback(async () => {
    const scopeWhere=!isEmployee?'':employeeScope==='mine'?'WHERE (p.customer_id IN (SELECT id FROM customers WHERE owner_user_id=?) OR p.broker_id=? OR (? IS NOT NULL AND p.broker_id IN (SELECT local_broker_id FROM canonical_broker_links WHERE broker_uuid=?)))':'WHERE ((p.customer_id IN (SELECT id FROM customers WHERE owner_user_id IS NULL)) OR (p.customer_id IS NULL AND COALESCE(p.broker_id,0)=0))';
    setRows(await db.getAllAsync<PaymentRow>(`SELECT p.id,p.customer_id,p.broker_id,p.type,p.amount,p.currency_code,p.date,p.note,c.name customer_name,b.name broker_name FROM payments p LEFT JOIN customers c ON c.id=p.customer_id LEFT JOIN brokers b ON b.id=p.broker_id ${scopeWhere} ORDER BY p.id DESC`,...(isEmployee&&employeeScope==='mine'?[currentUserId||'',assignedBrokerId||0,assignedBrokerUuid||null,assignedBrokerUuid||'']:[])));
    if(isEmployee){
      setCustomers(currentUserId?await db.getAllAsync<ExchangeParty>('SELECT id,name FROM customers WHERE owner_user_id=? ORDER BY name',currentUserId):[]);
      setBrokers(assignedBrokerId?await db.getAllAsync<ExchangeParty>('SELECT id,name FROM brokers WHERE id=? ORDER BY name',assignedBrokerId):[]);
    }else{
      setCustomers(await db.getAllAsync<ExchangeParty>('SELECT id,name FROM customers ORDER BY name'));
      setBrokers(await db.getAllAsync<ExchangeParty>('SELECT id,name FROM brokers ORDER BY name'));
    }
  }, [db,isEmployee,currentUserId,assignedBrokerId,assignedBrokerUuid,showManagerData,employeeScope]);
  useEffect(() => { load();const refresh=setInterval(()=>{if(AppState.currentState==='active')load();},10000);return()=>clearInterval(refresh); }, [load]);
  const money = (n:number) => n.toLocaleString('en-US',{maximumFractionDigits:2});
  const [editingPaymentId,setEditingPaymentId]=useState<number|null>(null);
  const save = async () => {
    if(isEmployee&&editingPaymentId!==null)return;
    const n=Number(amount.replace(/,/g,''));
    if (!Number.isFinite(n)||n<=0||saving) return;
    if(customerId!==null&&brokerId>0){Alert.alert('حساب نامعتبر','یک گردش را فقط به یک مشتری یا یک صراف وصل کنید.');return;}
    if(isEmployee){
      if(!currentUserId||((customerId===null)&&(brokerId<=0))){Alert.alert('انتخاب حساب','برای ثبت گردش، حساب یکی از مشتریان خودتان یا حساب صراف تعیین‌شده را انتخاب کنید.');return;}
      if(customerId!==null){const owned=await db.getFirstAsync<{id:number}>('SELECT id FROM customers WHERE id=? AND owner_user_id=?',customerId,currentUserId);if(!owned){Alert.alert('دسترسی غیرمجاز','فقط در حساب مشتریان متعلق به خودتان می‌توانید گردش ثبت کنید.');return;}}
      if(brokerId>0&&(!assignedBrokerId||brokerId!==assignedBrokerId||!(await db.getFirstAsync<{id:number}>('SELECT id FROM brokers WHERE id=?',brokerId)))){Alert.alert('دسترسی غیرمجاز','فقط در حساب صراف تعیین‌شده برای شما می‌توانید گردش ثبت کنید.');return;}
    }
    if(!isValidLocalDate(date)){Alert.alert('تاریخ نامعتبر','تاریخ را به شکل درست YYYY-MM-DD وارد کنید.');return;}
    setSaving(true);
    try {
      await db.withTransactionAsync(async () => {
        if(editingPaymentId!==null){
          await db.runAsync('UPDATE payments SET customer_id=?,type=?,amount=?,currency_code=?,broker_id=?,date=?,note=? WHERE id=?',customerId,kind,n,currency,brokerId,date,note.trim()||null,editingPaymentId);
          await db.runAsync('DELETE FROM broker_payment_ledger WHERE payment_id=?',editingPaymentId);
          if(brokerId>0) await db.runAsync('INSERT INTO broker_payment_ledger(broker_id,payment_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',brokerId,editingPaymentId,currency,n,kind==='RECEIVE'?'دریافت پول از صراف':'پرداخت پول به صراف',date);
        }else{
          const result=await db.runAsync('INSERT INTO payments(customer_id,transaction_id,type,amount,currency_code,broker_id,date,note) VALUES(?,NULL,?,?,?,?,?,?)',customerId,kind,n,currency,brokerId,date,note.trim()||null);
          if (brokerId>0) await db.runAsync('INSERT INTO broker_payment_ledger(broker_id,payment_id,currency_code,amount,description,date) VALUES(?,?,?,?,?,?)',brokerId,result.lastInsertRowId,currency,n,kind==='RECEIVE'?'دریافت پول از صراف':'پرداخت پول به صراف',date);
        }
      });
      setOpen(false); setEditingPaymentId(null); setAmount(''); setNote(''); setCustomerId(null); setBrokerId(0); setDate(today()); await load();
    } catch(e:any) {
      Alert.alert('خطا','ثبت یا ویرایش دریافت/پرداخت ناموفق بود: '+(e?.message||'خطای نامشخص'));
    } finally { setSaving(false); }
  };
  const start = () => { setEditingPaymentId(null);setKind('RECEIVE'); setAmount(''); setCurrency('AFN'); setCustomerId(null); setBrokerId(0); setDate(today()); setNote(''); setOpen(true); };
  const editPayment=(p:PaymentRow)=>{setEditingPaymentId(p.id);setKind(p.type as 'RECEIVE'|'PAY');setAmount(String(p.amount));setCurrency(p.currency_code);setCustomerId(p.customer_id);setBrokerId(p.broker_id||0);setDate(p.date);setNote(p.note||'');setSelectedPayment(null);setOpen(true);};
  const deletePayment=(p:PaymentRow)=>Alert.alert('حذف گردش','آیا از حذف این دریافت/پرداخت مطمئن هستید؟ این عمل قابل برگشت نیست.',[{text:'انصراف',style:'cancel'},{text:'حذف',style:'destructive',onPress:async()=>{try{await db.withTransactionAsync(async()=>{await db.runAsync('DELETE FROM broker_payment_ledger WHERE payment_id=?',p.id);await db.runAsync('DELETE FROM payments WHERE id=?',p.id);});setSelectedPayment(null);await load();if(syncNow){const synced=await syncNow();if(!synced)Alert.alert('حذف در گوشی انجام شد','ارسال حذف به سرور کامل نشد؛ پس از اتصال اینترنت دوباره همگام‌سازی کنید.');}}catch(e:any){Alert.alert('خطا','حذف دریافت/پرداخت ناموفق بود: '+(e?.message||'خطای نامشخص'));}}}]);
  const filteredPayments=rows.filter(p=>(paymentTypeFilter==='ALL'||p.type===paymentTypeFilter)&&[p.customer_name||'',p.broker_name||'',p.note||'',p.currency_code,p.date,p.type==='RECEIVE'?'دریافت':'پرداخت',String(p.amount)].join(' ').toLowerCase().includes(paymentQuery.trim().toLowerCase()));
  return <View style={styles.screen}>
    <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title="دریافت و پرداخت" titleStyle={styles.appbarTitle}/>{isEmployee&&<Appbar.Action icon="refresh" onPress={()=>refreshWithCloud(load,syncNow)} iconColor={colors.text}/>}</Appbar.Header>
    <ScrollView contentContainerStyle={{padding:16,paddingBottom:110}}>
      <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>سوابق دریافت و پرداخت</Text><Chip compact>{filteredPayments.length} از {rows.length} مورد</Chip></View>
      {isEmployee&&showManagerData&&<View style={[styles.currencyChoices,{marginBottom:8}]}><Chip selected={employeeScope==='mine'} onPress={()=>setEmployeeScope('mine')}>معاملات خودم</Chip><Chip selected={employeeScope==='center'} onPress={()=>setEmployeeScope('center')}>معاملات مرکز</Chip></View>}
      <Searchbar placeholder="جستجو: نام، مبلغ، ارز، تاریخ یا یادداشت" value={paymentQuery} onChangeText={setPaymentQuery} style={styles.search} inputStyle={styles.searchInput}/>
      <View style={[styles.currencyChoices,{marginTop:10,marginBottom:8}]}>
        {([{value:'ALL',label:'همه'},{value:'RECEIVE',label:'دریافت'},{value:'PAY',label:'پرداخت'}] as const).map(x=><Chip key={x.value} selected={paymentTypeFilter===x.value} onPress={()=>setPaymentTypeFilter(x.value)}>{x.label}</Chip>)}
      </View>
      {filteredPayments.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>{rows.length===0?'هنوز دریافت یا پرداختی ثبت نشده است.':'موردی با این فیلتر پیدا نشد.'}</Text></Surface>:filteredPayments.map(p=><Card key={p.id} style={styles.entryCard} onPress={()=>setSelectedPayment(p)}><Card.Content style={styles.entryRow}>
        <View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{p.type==='RECEIVE'?'دریافت پول':'پرداخت پول'} • {p.customer_name||p.broker_name||'حساب عمومی'}</Text><Text style={styles.customerMeta}>{dateBoth(p.date)} • {p.broker_name?'صراف: '+p.broker_name+' • ':''}{p.note||'بدون یادداشت'}</Text></View>
        <Text style={{fontWeight:'700',color:p.type==='RECEIVE'?'#70DDB6':'#FF9B9B'}}>{money(p.amount)} {p.currency_code}</Text>
      </Card.Content></Card>)}
    </ScrollView>
    <FAB icon="plus" label="ثبت گردش" style={styles.fab} color="#fff" onPress={start}/>
    <Portal>
    <Dialog visible={selectedPayment!==null} onDismiss={()=>setSelectedPayment(null)} style={styles.dialog}>
      <Dialog.Title style={styles.dialogTitle}>جزئیات دریافت و پرداخت</Dialog.Title>
      <Dialog.Content>
        <Text style={styles.customerName}>{selectedPayment?.type==='RECEIVE'?'دریافت پول':'پرداخت پول'}</Text>
        <Text style={styles.customerMeta}>مبلغ: {selectedPayment?money(selectedPayment.amount)+' '+selectedPayment.currency_code:''}</Text>
        <Text style={styles.customerMeta}>تاریخ: {selectedPayment?dateBoth(selectedPayment.date):''}</Text>
        <Text style={styles.customerMeta}>مشتری: {selectedPayment?.customer_name||'حساب عمومی'}</Text>
        <Text style={styles.customerMeta}>صراف: {selectedPayment?.broker_name||'ندارد'}</Text>
        <Text style={styles.customerMeta}>یادداشت: {selectedPayment?.note||'ندارد'}</Text>
      </Dialog.Content>
      <Dialog.Actions>{!isEmployee&&selectedPayment&&<><Button onPress={()=>deletePayment(selectedPayment)} textColor="#D9534F">حذف</Button><Button onPress={()=>editPayment(selectedPayment)}>ویرایش</Button></>}<Button onPress={()=>setSelectedPayment(null)}>بستن</Button></Dialog.Actions>
    </Dialog>
    <Dialog visible={open} onDismiss={()=>!saving&&setOpen(false)} style={styles.dialog}>
      <Dialog.Title style={styles.dialogTitle}>{editingPaymentId!==null?'ویرایش':'ثبت'} {kind==='RECEIVE'?'دریافت پول':'پرداخت پول'}</Dialog.Title>
      <Dialog.ScrollArea style={{maxHeight:500}}><ScrollView contentContainerStyle={{paddingHorizontal:20,paddingVertical:10}}>
        <View style={{flexDirection:'row-reverse',gap:8,marginBottom:10}}><Button mode={kind==='RECEIVE'?'contained':'outlined'} onPress={()=>setKind('RECEIVE')}>دریافت</Button><Button mode={kind==='PAY'?'contained':'outlined'} onPress={()=>setKind('PAY')}>پرداخت</Button></View>
        <TextInput mode="outlined" label="مبلغ" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={styles.formInput}/>
        <Text style={{color:colors.muted,textAlign:'right'}}>نوع ارز</Text><View style={styles.currencyChoices}>{currencies.map(x=><Chip key={x} selected={currency===x} onPress={()=>setCurrency(x)}>{x}</Chip>)}</View>
        <Surface style={{backgroundColor:colors.surface2,borderRadius:12,padding:10,marginTop:8}}>
         <Text style={{color:colors.text,textAlign:'right',fontWeight:'700',marginBottom:7}}>انتخاب مشتری یا صراف</Text>
         <Button mode="outlined" compact icon={partyListExpanded?'chevron-up':'chevron-down'} contentStyle={{flexDirection:'row-reverse'}} onPress={()=>setPartyListExpanded(v=>!v)} style={{marginBottom:partyListExpanded?9:0}}>
          {partyListExpanded?'مخفی‌کردن فهرست مشتریان و صراف‌ها':'نمایش فهرست مشتریان و صراف‌ها'}
         </Button>
         {partyListExpanded&&<>
          <TextInput mode="outlined" dense label="نام مشتری یا صراف را بنویسید..." value={partySearch} onChangeText={setPartySearch} style={{marginBottom:9,backgroundColor:colors.surface}} right={<TextInput.Icon icon="magnify"/>}/>
          <View style={styles.currencyChoices}>
           {!isEmployee&&<><Chip selected={customerId===null&&brokerId===0} onPress={()=>{setCustomerId(null);setBrokerId(0);}}>بدون حساب</Chip></>}
           {customers.filter(x=>x.name.toLowerCase().includes(partySearch.trim().toLowerCase())).map(x=><Chip key={'customer-'+x.id} selected={customerId===x.id} onPress={()=>{setCustomerId(x.id);setBrokerId(0);setPartyListExpanded(false);}}>{'مشتری • '+x.name}</Chip>)}
           {brokers.filter(x=>x.name.toLowerCase().includes(partySearch.trim().toLowerCase())).map(x=><Chip key={'broker-'+x.id} selected={brokerId===x.id} onPress={()=>{setBrokerId(x.id);setCustomerId(null);setPartyListExpanded(false);}}>{'صراف • '+x.name}</Chip>)}
           {customers.filter(x=>x.name.toLowerCase().includes(partySearch.trim().toLowerCase())).length===0&&brokers.filter(x=>x.name.toLowerCase().includes(partySearch.trim().toLowerCase())).length===0&&<Text style={{color:colors.muted,textAlign:'right'}}>موردی پیدا نشد.</Text>}
          </View>
         </>}
         {(customerId!==null||brokerId>0)&&<Text style={{color:colors.secondary,textAlign:'right',marginTop:8}}>انتخاب‌شده: {customerId!==null?'مشتری • '+(customers.find(x=>x.id===customerId)?.name||''):'صراف • '+(brokers.find(x=>x.id===brokerId)?.name||'')}</Text>}
        </Surface>
        <TextInput mode="outlined" label="تاریخ (YYYY-MM-DD)" value={date} onChangeText={setDate} style={styles.formInput}/>
        <TextInput mode="outlined" label="یادداشت" value={note} onChangeText={setNote} multiline style={styles.formInput}/>
      </ScrollView></Dialog.ScrollArea>
      <Dialog.Actions><Button onPress={()=>{setOpen(false);setEditingPaymentId(null);}} disabled={saving}>انصراف</Button><Button mode="contained" onPress={save} loading={saving} disabled={!amount.trim()||saving}>{editingPaymentId!==null?'ذخیره تغییرات':'ثبت'}</Button></Dialog.Actions>
    </Dialog></Portal>
  </View>;
}
function today() { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function isValidLocalDate(value:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const [year,month,day]=value.split('-').map(Number);const parsed=new Date(year,month-1,day);return parsed.getFullYear()===year&&parsed.getMonth()===month-1&&parsed.getDate()===day;}



type ExpenseRow = {id:number;category:string;amount:number;currency_code:string;date:string;note:string|null;owner_user_id?:string|null;broker_uuid?:string|null};
function ExpensesScreen({onBack,isEmployee=false,currentUserId=null,ownerFilterUserId=null,brokerUuid=null,showManagerData=true}:{onBack:()=>void;isEmployee?:boolean;currentUserId?:string|null;ownerFilterUserId?:string|null;brokerUuid?:string|null;showManagerData?:boolean}) {
 const db=useSQLiteContext();
 const syncNow=useContext(CloudSyncContext);
 const [rows,setRows]=useState<ExpenseRow[]>([]);
 const [managerUserIds,setManagerUserIds]=useState<string[]>([]);
 const [expenseQuery,setExpenseQuery]=useState('');
 const [expenseCurrency,setExpenseCurrency]=useState('ALL');
 const [expenseSummaryExpanded,setExpenseSummaryExpanded]=useState(false);
 const [expensePeriod,setExpensePeriod]=useState<'daily'|'monthly'|'all'|'date'>('daily');
 const [expenseDate,setExpenseDate]=useState(today());
 const [expenseScope,setExpenseScope]=useState<'mine'|'center'|'all'|'employees'>(isEmployee?'mine':'all');
 const [open,setOpen]=useState(false);
 const [category,setCategory]=useState('');
 const [amount,setAmount]=useState('');
 const [currency,setCurrency]=useState('AFN');
 const [date,setDate]=useState(today());
 const [note,setNote]=useState('');
 const [saving,setSaving]=useState(false);
 const [editingId,setEditingId]=useState<number|null>(null);
 const load=useCallback(async()=>{
  let admins=managerUserIds;
  if(isEmployee&&showManagerData&&supabase){
   const {data,error}=await supabase.from('user_profiles').select('user_id').eq('role','admin').eq('active',true);
   if(!error&&data){admins=data.map(x=>String(x.user_id));setManagerUserIds(previous=>previous.length===admins.length&&previous.every((id,index)=>id===admins[index])?previous:admins);}
  }
  let sql='SELECT * FROM expenses',params:(string|number)[]=[];
  if(brokerUuid){sql+=' WHERE broker_uuid=?'+(ownerFilterUserId?' OR owner_user_id=?':'');params=[brokerUuid,...(ownerFilterUserId?[ownerFilterUserId]:[])];}
  else if(ownerFilterUserId){sql+=' WHERE owner_user_id=?';params=[ownerFilterUserId];}
  else if(isEmployee){
   if(showManagerData&&admins.length){sql+=' WHERE owner_user_id=? OR owner_user_id IS NULL OR owner_user_id IN ('+admins.map(()=>'?').join(',')+')';params=[currentUserId||'',...admins];}
   else sql+=showManagerData?' WHERE owner_user_id=? OR owner_user_id IS NULL':' WHERE owner_user_id=?',params=[currentUserId||''];
  }
  sql+=' ORDER BY date DESC,id DESC';
  setRows(await db.getAllAsync<ExpenseRow>(sql,...params));
 },[db,isEmployee,currentUserId,ownerFilterUserId,brokerUuid,showManagerData,managerUserIds]);
 useEffect(()=>{load();const refresh=setInterval(()=>{if(AppState.currentState==='active')load();},10000);return()=>clearInterval(refresh);},[load]);
 const scopedExpenses=isEmployee?rows.filter(x=>expenseScope==='mine'?x.owner_user_id===currentUserId:(x.owner_user_id===null||managerUserIds.includes(String(x.owner_user_id)))):ownerFilterUserId?rows:expenseScope==='center'?rows.filter(x=>x.owner_user_id===null):expenseScope==='employees'?rows.filter(x=>!!x.owner_user_id):rows;
 const filteredExpenses=scopedExpenses.filter(x=>(expenseCurrency==='ALL'||x.currency_code===expenseCurrency)&&[x.category,x.note||'',x.currency_code,x.date,String(x.amount)].join(' ').toLowerCase().includes(expenseQuery.trim().toLowerCase()));
 const periodExpenses=scopedExpenses.filter(x=>{
  if(expensePeriod==='all')return true;
  if(expensePeriod==='daily')return x.date===today();
  if(expensePeriod==='monthly')return x.date.slice(0,7)===today().slice(0,7);
  return x.date===expenseDate;
 });
 const periodTotals=Array.from(periodExpenses.reduce((map,x)=>{map.set(x.currency_code,(map.get(x.currency_code)||0)+Number(x.amount||0));return map;},new Map<string,number>()).entries()).sort((a,b)=>a[0].localeCompare(b[0]));
 const money=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2});
 const startEdit=(x:ExpenseRow)=>{if(isEmployee&&x.owner_user_id!==currentUserId)return;setEditingId(x.id);setCategory(x.category);setAmount(String(x.amount));setCurrency(x.currency_code);setDate(x.date);setNote(x.note||'');setOpen(true);};
 const resetForm=()=>{setEditingId(null);setCategory('');setAmount('');setNote('');setDate(today());setCurrency('AFN');};
 const deleteExpense=(x:ExpenseRow)=>{if(isEmployee&&x.owner_user_id!==currentUserId)return;Alert.alert('حذف مصرف','آیا از حذف این مصرف مطمئن هستید؟',[{text:'انصراف',style:'cancel'},{text:'حذف',style:'destructive',onPress:async()=>{await db.runAsync('DELETE FROM expenses WHERE id=?'+(isEmployee?' AND owner_user_id=?':''),...(isEmployee?[x.id,currentUserId||'']:[x.id]));await load();}}]);};
 const save=async()=>{const n=Number(amount.replace(/,/g,''));if(!isValidLocalDate(date.trim())){Alert.alert('تاریخ نامعتبر','تاریخ مصرف را به شکل درست YYYY-MM-DD وارد کنید.');return;}if(!category.trim()||!Number.isFinite(n)||n<=0||saving||(!currentUserId&&!ownerFilterUserId&&!brokerUuid))return;setSaving(true);try{if(editingId!==null){await db.runAsync('UPDATE expenses SET category=?,amount=?,currency_code=?,date=?,note=? WHERE id=?'+(isEmployee?' AND owner_user_id=?':''),...(isEmployee?[category.trim(),n,currency,date,note.trim()||null,editingId,currentUserId]:[category.trim(),n,currency,date,note.trim()||null,editingId]));}else{await db.runAsync('INSERT INTO expenses(category,amount,currency_code,date,note,owner_user_id,broker_uuid) VALUES(?,?,?,?,?,?,?)',category.trim(),n,currency,date,note.trim()||null,ownerFilterUserId||(isEmployee?currentUserId:null),brokerUuid);}resetForm();setOpen(false);await load();}catch(e){Alert.alert('خطا در ذخیره مصرف',e instanceof Error?e.message:'ذخیره‌سازی مصرف انجام نشد.');}finally{setSaving(false);}};
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title={isEmployee?(expenseScope==='mine'?'مصارف من':'مصارف مرکز'):'مصارف'} titleStyle={styles.appbarTitle}/><Appbar.Action icon="refresh" onPress={()=>refreshWithCloud(load,syncNow)} iconColor={colors.text}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:16,paddingBottom:100}}>
   <Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:16,borderWidth:1,borderColor:colors.outline}}>
    <Text variant="titleMedium" style={{color:colors.text,textAlign:'right'}}>ثبت مصارف دفتر و هزینه‌های جاری</Text>
    <Text style={styles.customerMeta}>مانند کرایه، برق، انترنت، معاش، ترانسپورت و سایر هزینه‌ها. این ثبت به حساب مشتری یا صراف اضافه نمی‌شود.</Text>
    {(!isEmployee||expenseScope==='mine')&&<Button mode="contained" icon="plus" onPress={()=>{resetForm();setOpen(true);}} style={{marginTop:12}}>ثبت مصرف جدید</Button>}
   </Surface>
   {(isEmployee||!ownerFilterUserId)&&<View style={{flexDirection:'row-reverse',gap:8,marginTop:10,marginBottom:8,flexWrap:'wrap'}}>{isEmployee?<><Button mode={expenseScope==='mine'?'contained':'outlined'} onPress={()=>setExpenseScope('mine')}>مصارف من ({rows.filter(x=>x.owner_user_id===currentUserId).length})</Button>{showManagerData&&<Button mode={expenseScope==='center'?'contained':'outlined'} onPress={()=>setExpenseScope('center')}>مصارف مرکز ({rows.filter(x=>x.owner_user_id===null||managerUserIds.includes(String(x.owner_user_id))).length})</Button>}</>:<><Button mode={expenseScope==='all'?'contained':'outlined'} onPress={()=>setExpenseScope('all')}>همه ({rows.length})</Button><Button mode={expenseScope==='center'?'contained':'outlined'} onPress={()=>setExpenseScope('center')}>مرکز ({rows.filter(x=>x.owner_user_id===null).length})</Button><Button mode={expenseScope==='employees'?'contained':'outlined'} onPress={()=>setExpenseScope('employees')}>کارمندان ({rows.filter(x=>!!x.owner_user_id).length})</Button></>}</View>}
   <Surface style={{backgroundColor:colors.surface,borderRadius:16,padding:14,borderWidth:1,borderColor:colors.outline,marginTop:10,marginBottom:10}}>
    <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}>
     <Text variant="titleMedium" style={{color:colors.text,textAlign:'right'}}>خلاصهٔ مصرف</Text>
     <Appbar.Action icon={expenseSummaryExpanded?'chevron-up':'chevron-down'} onPress={()=>setExpenseSummaryExpanded(v=>!v)} iconColor={colors.text} accessibilityLabel={expenseSummaryExpanded?'کوچک‌کردن خلاصه مصرف':'بازکردن خلاصه مصرف'}/>
    </View>
    {expenseSummaryExpanded&&<>
     <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6,marginTop:8}}>
      <Chip selected={expensePeriod==='daily'} onPress={()=>setExpensePeriod('daily')}>روزانه</Chip>
      <Chip selected={expensePeriod==='monthly'} onPress={()=>setExpensePeriod('monthly')}>ماهانه</Chip>
      <Chip selected={expensePeriod==='all'} onPress={()=>setExpensePeriod('all')}>تمام وقت</Chip>
      <Chip selected={expensePeriod==='date'} onPress={()=>setExpensePeriod('date')}>تاریخ مشخص</Chip>
     </View>
     {expensePeriod==='date'&&<TextInput mode="outlined" label="تاریخ (YYYY-MM-DD)" value={expenseDate} onChangeText={setExpenseDate} style={[styles.formInput,{marginTop:10}]}/>}
     <Text style={[styles.customerMeta,{marginTop:10}]}>{expensePeriod==='daily'?'مجموع مصرف امروز':expensePeriod==='monthly'?'مجموع مصرف ماه جاری':expensePeriod==='all'?'مجموع تمام مصارف ثبت‌شده':'مجموع مصرف تاریخ انتخاب‌شده'}</Text>
     {periodTotals.length===0?<Text style={[styles.customerMeta,{marginTop:8}]}>برای این بازه مصرفی ثبت نشده است.</Text>:periodTotals.map(([code,value])=><View key={code} style={[styles.entryRow,{paddingVertical:7}]}><Text style={{color:'#FF9B9B',fontWeight:'700'}}>{money(value)} {code}</Text><Text style={styles.customerMeta}>{code}</Text></View>)}
    </>}
   </Surface>
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>فهرست مصارف</Text><Chip compact>{filteredExpenses.length} از {rows.length} مورد</Chip></View>
   <Searchbar placeholder="جستجو: نوع مصرف، مبلغ، ارز یا تاریخ" value={expenseQuery} onChangeText={setExpenseQuery} style={styles.search} inputStyle={styles.searchInput}/>
   <View style={[styles.currencyChoices,{marginTop:10,marginBottom:8}]}>{['ALL','AFN','USD','PKR','IRR','SAR','TRY'].map(c=><Chip key={c} selected={expenseCurrency===c} onPress={()=>setExpenseCurrency(c)}>{c==='ALL'?'همه ارزها':c}</Chip>)}</View>
   {filteredExpenses.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>{rows.length===0?'هنوز مصرفی ثبت نشده است.':'مصرفی با این فیلتر پیدا نشد.'}</Text></Surface>:filteredExpenses.map(x=><Card key={x.id} style={styles.entryCard} onPress={()=>startEdit(x)}><Card.Content style={styles.entryRow}><View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{x.category}</Text><Text style={styles.customerMeta}>{dateBoth(x.date)} • {x.note||'بدون یادداشت'}{isEmployee?' • '+(x.owner_user_id===currentUserId?'مصرف شما':'مصرف مرکز'):''}</Text></View><View style={{alignItems:'flex-end'}}><Text style={{fontWeight:'700',color:'#FF9B9B'}}>{money(x.amount)} {currencyFa(x.currency_code)}</Text><View style={{flexDirection:'row-reverse',gap:4,marginTop:6}}>{(!isEmployee||x.owner_user_id===currentUserId)&&<Button compact onPress={()=>startEdit(x)}>ویرایش</Button>}{(!isEmployee||x.owner_user_id===currentUserId)&&<Button compact textColor="#D9534F" onPress={()=>deleteExpense(x)}>حذف</Button>}</View></View></Card.Content></Card>)}
  </ScrollView>
  {(!isEmployee||expenseScope==='mine')&&<FAB icon="plus" label="ثبت مصرف" style={styles.fab} color="#fff" onPress={()=>{resetForm();setOpen(true);}}/>}
  <Portal><Dialog visible={open} onDismiss={()=>!saving&&setOpen(false)} style={styles.dialog}><Dialog.Title style={styles.dialogTitle}>{editingId!==null?'ویرایش مصرف':'ثبت مصرف جدید'}</Dialog.Title><Dialog.Content>
   <TextInput mode="outlined" label="نوع مصرف (مثلاً کرایه، برق، معاش) *" value={category} onChangeText={setCategory} style={styles.formInput}/>
   <TextInput mode="outlined" label="مبلغ *" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={styles.formInput}/>
   <Text style={styles.customerMeta}>نوع ارز</Text><View style={styles.currencyChoices}>{['AFN','USD','PKR','IRR','SAR','TRY'].map(x=><Chip key={x} selected={currency===x} onPress={()=>setCurrency(x)}>{x}</Chip>)}</View>
   <TextInput mode="outlined" label="تاریخ (YYYY-MM-DD)" value={date} onChangeText={setDate} style={styles.formInput}/>
   <TextInput mode="outlined" label="یادداشت" value={note} onChangeText={setNote} style={styles.formInput}/>
  </Dialog.Content><Dialog.Actions><Button onPress={()=>{setOpen(false);resetForm();}}>انصراف</Button><Button mode="contained" onPress={save} loading={saving} disabled={!category.trim()||!amount.trim()||saving}>{editingId!==null?'ذخیره تغییرات':'ذخیره مصرف'}</Button></Dialog.Actions></Dialog></Portal>
 </View>;
}

type ReportItem = { category:string; currency_code:string; amount:number; date:string; details:string|null };
type ProfitRow = { currency_code:string; income:number; expense:number; net:number };
type ExchangeProfitRow = { currency_code:string; counter_currency_code:string; profit:number; matchedAmount:number; unmatchedAmount:number };
function ReportsScreen({onBack,isEmployee=false,currentUserId=null,assignedBrokerId=null,showManagerData=true}:{onBack:()=>void;isEmployee?:boolean;currentUserId?:string|null;assignedBrokerId?:number|null;showManagerData?:boolean}) {
 const syncNow=useContext(CloudSyncContext);
 const db=useSQLiteContext();
 const [startDate,setStartDate]=useState('');
 const [endDate,setEndDate]=useState('');
 const [items,setItems]=useState<ReportItem[]>([]);
 const [profits,setProfits]=useState<ProfitRow[]>([]);
 const [brokerFeeRows,setBrokerFeeRows]=useState<{broker_id:number;broker_name:string;currency_code:string;income:number}[]>([]);
 const [employeeNetRows,setEmployeeNetRows]=useState<{actor_id:string;currency_code:string;income:number;expense:number;net:number}[]>([]);
 const [employeeNames,setEmployeeNames]=useState<Record<string,string>>({});
 const [exchangeProfits,setExchangeProfits]=useState<ExchangeProfitRow[]>([]);
 const [selectedReport,setSelectedReport]=useState<ReportItem|null>(null);
 const [loading,setLoading]=useState(false);
 const [loadError,setLoadError]=useState('');
 useEffect(()=>{let active=true;if(supabase){(async()=>{try{const {data}=await supabase!.from('user_profiles').select('user_id,display_name').eq('role','employee');if(active&&data){const map:Record<string,string>={};for(const p of data)map[String(p.user_id)]=String(p.display_name||'کارمند');setEmployeeNames(map);}}catch{}})();}return()=>{active=false;};},[]);
 const load=useCallback(async()=>{
  setLoading(true);setLoadError('');
  try {
   // Reports must remain read-only; ledger backfills belong in sync/migration flows, not screen rendering.
   const validReportDate=(value:string)=>!value||isValidLocalDate(value);const start=startDate.trim(),end=endDate.trim();if(!validReportDate(start)||!validReportDate(end)||(start&&end&&start>end))throw new Error('بازهٔ گزارش نامعتبر است؛ تاریخ‌ها را به شکل YYYY-MM-DD و با ترتیب درست وارد کنید.');const from=start||'0000-01-01';const to=end||'9999-12-31';
   setItems(await db.getAllAsync<ReportItem>(`SELECT category,currency_code,amount,date,details FROM (
    SELECT CASE WHEN p.type='RECEIVE' THEN 'دریافت' ELSE 'پرداخت' END category,p.currency_code,p.amount,p.date,COALESCE(c.name,b.name,'حساب عمومی')||' • '||COALESCE(p.note,'') details,p.rowid sort_id FROM payments p LEFT JOIN customers c ON c.id=p.customer_id LEFT JOIN brokers b ON b.id=p.broker_id WHERE p.date>=? AND p.date<=? AND (?=0 OR p.customer_id IN (SELECT id FROM customers WHERE owner_user_id=?) OR p.broker_id=? OR (?=1 AND p.customer_id IS NULL AND p.broker_id IS NULL))
    UNION ALL SELECT CASE WHEN t.direction='BUY' THEN 'خرید ارز' ELSE 'فروش ارز' END,t.currency_code,t.foreign_amount,t.date,t.currency_code||' • نرخ '||t.exchange_rate||' • مجموع '||t.afn_amount||' '||COALESCE(t.counter_currency_code,'AFN')||' • '||COALESCE(t.note,''),t.rowid FROM exchange_transactions t WHERE t.date>=? AND t.date<=? AND (?=0 OR t.customer_id IN (SELECT id FROM customers WHERE owner_user_id=?) OR EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=t.id AND bl.broker_id=?) OR (?=1 AND t.customer_id IS NULL AND NOT EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=t.id)))
    UNION ALL SELECT CASE WHEN r.direction='INCOMING' THEN 'حواله دریافتی' ELSE 'حواله ارسالی' END,r.currency_code,r.amount,r.date,r.tracking_number||' • '||r.sender_name||' ← '||r.receiver_name||' • وضعیت '||CASE WHEN r.status='PAID' THEN 'پرداخت‌شده' WHEN r.status='PENDING' THEN 'در انتظار پرداخت' WHEN r.status='CANCELLED' THEN 'لغوشده' ELSE r.status END||' • کارمزد '||r.fee||' '||r.fee_currency_code||' • '||COALESCE(r.note,''),r.rowid FROM remittances r WHERE r.date>=? AND r.date<=? AND r.status!='CANCELLED' AND (?=0 OR r.created_by_user_id=? OR r.broker_id=? OR r.forwarded_broker_id=? OR (?=1 AND r.broker_id IS NULL AND COALESCE(r.forwarded_broker_id,0)=0 AND r.sender_party_type='CENTER'))
    UNION ALL SELECT 'مصرف: '||category,currency_code,amount,date,COALESCE(note,''),rowid FROM expenses WHERE date>=? AND date<=? AND (?=0 OR owner_user_id=? OR (?=1 AND owner_user_id IS NULL))
   ) ORDER BY date DESC,sort_id DESC`,from,to,isEmployee?1:0,currentUserId||'',assignedBrokerId||0,showManagerData?1:0,from,to,isEmployee?1:0,currentUserId||'',assignedBrokerId||0,showManagerData?1:0,from,to,isEmployee?1:0,currentUserId||'',assignedBrokerId||0,assignedBrokerId||0,showManagerData?1:0,from,to,isEmployee?1:0,currentUserId||'',showManagerData?1:0));
   setProfits(await db.getAllAsync<ProfitRow>(`SELECT currency_code,SUM(income) income,SUM(expense) expense,SUM(income)-SUM(expense) net FROM (
    SELECT fee_currency_code currency_code,fee income,0 expense FROM remittances WHERE date>=? AND date<=? AND status='PAID' AND fee>0 AND (?=0 OR created_by_user_id=? OR broker_id=? OR forwarded_broker_id=? OR (?=1 AND broker_id IS NULL AND COALESCE(forwarded_broker_id,0)=0 AND sender_party_type='CENTER'))
    UNION ALL SELECT currency_code,0 income,amount expense FROM expenses WHERE date>=? AND date<=? AND (?=0 OR owner_user_id=? OR (?=1 AND owner_user_id IS NULL))
   ) GROUP BY currency_code ORDER BY currency_code`,from,to,isEmployee?1:0,currentUserId||'',assignedBrokerId||0,assignedBrokerId||0,showManagerData?1:0,from,to,isEmployee?1:0,currentUserId||'',showManagerData?1:0));
   setBrokerFeeRows(await db.getAllAsync<{broker_id:number;broker_name:string;currency_code:string;income:number}>(`SELECT bl.broker_id,COALESCE(b.name,'صراف') broker_name,bl.currency_code,SUM(-bl.amount) income FROM broker_ledger bl LEFT JOIN brokers b ON b.id=bl.broker_id WHERE bl.date>=? AND bl.date<=? AND bl.amount<0 AND bl.description LIKE 'کارمزد صراف حواله%' AND (?=0 OR bl.broker_id=?) GROUP BY bl.broker_id,b.name,bl.currency_code ORDER BY b.name,bl.currency_code`,from,to,isEmployee?1:0,assignedBrokerId||0));
   setEmployeeNetRows(await db.getAllAsync<{actor_id:string;currency_code:string;income:number;expense:number;net:number}>(`SELECT actor_id,currency_code,SUM(income) income,SUM(expense) expense,SUM(income)-SUM(expense) net FROM (
    SELECT created_by_user_id actor_id,fee_currency_code currency_code,SUM(fee) income,0 expense FROM remittances WHERE date>=? AND date<=? AND status='PAID' AND fee>0 AND created_by_user_id IS NOT NULL AND (?=0 OR created_by_user_id=?) GROUP BY created_by_user_id,fee_currency_code
    UNION ALL SELECT owner_user_id actor_id,currency_code,0 income,SUM(amount) expense FROM expenses WHERE date>=? AND date<=? AND owner_user_id IS NOT NULL AND (?=0 OR owner_user_id=?) GROUP BY owner_user_id,currency_code
   ) GROUP BY actor_id,currency_code ORDER BY actor_id,currency_code`,from,to,isEmployee?1:0,currentUserId||'',from,to,isEmployee?1:0,currentUserId||''));
   const allTrades=await db.getAllAsync<{id:number;direction:string;currency_code:string;counter_currency_code:string;foreign_amount:number;exchange_rate:number;date:string}>("SELECT t.id,t.direction,t.currency_code,t.counter_currency_code,t.foreign_amount,t.exchange_rate,t.date FROM exchange_transactions t WHERE t.date<=? AND (?=0 OR t.customer_id IN (SELECT id FROM customers WHERE owner_user_id=?) OR EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=t.id AND bl.broker_id=?) OR (?=1 AND t.customer_id IS NULL AND NOT EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=t.id))) ORDER BY t.date ASC,t.id ASC",to,isEmployee?1:0,currentUserId||'',assignedBrokerId||0,showManagerData?1:0);
   setExchangeProfits(calculateWeightedFxProfit(allTrades,from,to));
  } catch(e) {
   const message=e instanceof Error?e.message:'خطای ناشناخته در خواندن گزارش';
   console.warn('ReportsScreen load failed:',message);
   setLoadError('گزارش بارگذاری نشد: '+message);
  } finally {setLoading(false);}
 },[db,startDate,endDate,isEmployee,currentUserId,assignedBrokerId,showManagerData]);
 useEffect(()=>{load();const refresh=setInterval(()=>{if(AppState.currentState==='active')load();},10000);return()=>clearInterval(refresh);},[load]);
 const money=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2});
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title="گزارش‌های مالی" titleStyle={styles.appbarTitle}/><Appbar.Action icon="refresh" onPress={()=>refreshWithCloud(load,syncNow)} iconColor={colors.text}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:16,paddingBottom:40}}>
   <View style={{alignItems:'flex-start',marginBottom:8}}><ExportMenu title="گزارش مالی" fileBase="گزارش-مالی" rows={ [['تاریخ','بخش','ارز','مبلغ'],...items.map(x=>[dateBoth(x.date),x.category,x.currency_code,String(x.amount)])] }/></View>
   <Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:16,borderWidth:1,borderColor:colors.outline}}>
    <Text variant="titleMedium" style={{color:colors.text,textAlign:'right'}}>بازهٔ گزارش مالی</Text>
    <TextInput mode="outlined" label="از تاریخ (YYYY-MM-DD)" value={startDate} onChangeText={setStartDate} keyboardType="numbers-and-punctuation" style={[styles.formInput,{marginTop:12}]}/>
    <TextInput mode="outlined" label="تا تاریخ (YYYY-MM-DD)" value={endDate} onChangeText={setEndDate} keyboardType="numbers-and-punctuation" style={styles.formInput}/>
    <Text style={[styles.customerMeta,{marginBottom:8}]}>تاریخ آغاز و پایان را جداگانه تعیین کنید؛ برای همهٔ تاریخ‌ها هر دو خانه را خالی بگذارید.</Text>
    <View style={{flexDirection:'row-reverse',gap:8,flexWrap:'wrap',marginBottom:10}}>
     <Button compact mode="outlined" onPress={()=>{setStartDate(today());setEndDate(today());}}>امروز</Button>
     <Button compact mode="outlined" onPress={()=>{setStartDate(today().slice(0,7)+'-01');setEndDate(today());}}>ماه جاری</Button>
     <Button compact mode="outlined" onPress={()=>{setStartDate('');setEndDate('');}}>همه تاریخ‌ها</Button>
    </View>
    <Button mode="contained" onPress={()=>refreshWithCloud(load,syncNow)} loading={loading}>نمایش گزارش و به‌روزرسانی سرور</Button>
   </Surface>
   {!!loadError&&<Surface style={{backgroundColor:colors.surface,borderRadius:12,padding:12,marginTop:10,borderWidth:1,borderColor:'#B85C5C'}}><Text style={{color:'#FF9B9B',textAlign:'right',lineHeight:23}}>{loadError}</Text><Button compact onPress={()=>refreshWithCloud(load,syncNow)} loading={loading}>تلاش دوباره</Button></Surface>}
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>خلاصهٔ نتیجه در این بازه</Text></View>
   <Surface style={{backgroundColor:colors.surface,borderRadius:16,padding:14,borderWidth:1,borderColor:colors.outline,marginBottom:12}}>
    <Text style={styles.customerMeta}>مبالغ هر ارز جداگانه محاسبه می‌شود؛ ارزهای متفاوت با هم جمع نشده‌اند. سود معاملات ارز نیز جدا از درآمد کارمزد و مصارف نمایش داده می‌شود.</Text>
    {profits.length===0?<Text style={[styles.customerMeta,{marginTop:10}]}>درآمد کارمزد یا مصرفی در این بازه ثبت نشده است.</Text>:profits.map(x=><View key={'summary-'+x.currency_code} style={{marginTop:12,paddingTop:10,borderTopWidth:1,borderTopColor:colors.outline,gap:7}}>
     <Text style={{color:colors.text,textAlign:'right',fontWeight:'700',fontSize:16}}>{x.currency_code}</Text>
     <View style={{flexDirection:'row-reverse',justifyContent:'space-between'}}><Text style={styles.customerMeta}>درآمد کارمزد حواله</Text><Text style={{color:'#70DDB6',fontWeight:'700'}}>{money(x.income)} {x.currency_code}</Text></View>
     <View style={{flexDirection:'row-reverse',justifyContent:'space-between'}}><Text style={styles.customerMeta}>مصارف عمومی</Text><Text style={{color:'#FF9B9B',fontWeight:'700'}}>{money(x.expense)} {x.currency_code}</Text></View>
     <View style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center'}}><Text style={{color:colors.text,fontWeight:'700'}}>ماندهٔ کارمزد پس از مصرف</Text><Text style={{color:x.net>=0?'#70DDB6':'#FF9B9B',fontWeight:'700',fontSize:17}}>{x.net<0?'زیان ':'سود '}{money(Math.abs(x.net))} {x.currency_code}</Text></View>
    </View>)}
    {exchangeProfits.length>0&&<View style={{marginTop:12,paddingTop:10,borderTopWidth:1,borderTopColor:colors.outline,gap:8}}>
     <Text style={{color:colors.text,textAlign:'right',fontWeight:'700'}}>نتیجهٔ خرید و فروش ارز (جداگانه)</Text>
     {exchangeProfits.map(x=><View key={'fx-summary-'+x.currency_code+'-'+x.counter_currency_code} style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center',gap:8}}><Text style={styles.customerMeta}>{x.currency_code}/{x.counter_currency_code||'AFN'}</Text><Text style={{color:x.profit>=0?'#70DDB6':'#FF9B9B',fontWeight:'700'}}>{x.profit<0?'زیان ':'سود '}{money(Math.abs(x.profit))} {x.counter_currency_code||'AFN'}</Text></View>)}
    </View>}
   </Surface>
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>۱. درآمد کارمزد حواله‌ها</Text></View>
   <Surface style={{backgroundColor:colors.surface,borderRadius:16,padding:14,borderWidth:1,borderColor:colors.outline,marginBottom:12}}><Text style={styles.customerMeta}>درآمد کارمزد حواله‌ها جداگانه نشان داده می‌شود. مصارف عمومی در بخش بعدی جداست و تا وقتی به هر حواله وصل نشده، از سود یک حوالهٔ مشخص کم نمی‌شود.</Text></Surface>
   {profits.filter(x=>x.income>0).length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>در این بازه کارمزد حواله‌ای ثبت نشده است.</Text></Surface>:profits.filter(x=>x.income>0).map(x=><Card key={"rem-"+x.currency_code} style={styles.entryCard}><Card.Content><Text style={[styles.customerName,{fontWeight:"700",fontSize:18}]}>حواله‌ها • {x.currency_code}</Text><Text style={{textAlign:"right",marginTop:10,fontWeight:"700",fontSize:18,color:"#70DDB6"}}>درآمد کارمزد: {money(x.income)} {x.currency_code}</Text><Text style={styles.customerMeta}>این مبلغ قبل از کسر مصارف عمومی است.</Text></Card.Content></Card>)}
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>۲. سود و زیان خرید و فروش ارز</Text></View>
   <Surface style={{backgroundColor:colors.surface,borderRadius:16,padding:14,borderWidth:1,borderColor:colors.outline,marginBottom:12}}><Text style={styles.customerMeta}>محاسبه با روش میانگین بهای خرید انجام می‌شود: سود فروش = (نرخ فروش − میانگین نرخ خرید) × مقدار فروشِ دارای موجودی.</Text><Text style={[styles.customerMeta,{marginTop:6}]}>اگر مقدار فروخته‌شده از خریدهای ثبت‌شده بیشتر باشد، بخش بدون سابقهٔ خرید در سود محاسبه نمی‌شود.</Text><Text style={[styles.customerMeta,{marginTop:6}]}>سود و زیان هر جفت‌ارز جداگانه محاسبه می‌شود؛ برای نمونه USD در برابر AFN و USD در برابر PKR گزارش مستقل دارند.</Text></Surface>
   {exchangeProfits.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>در این بازه فروش دارای سابقهٔ خرید ثبت نشده است.</Text></Surface>:exchangeProfits.map(x=><Card key={"fx-"+x.currency_code+"-"+x.counter_currency_code} style={styles.entryCard}><Card.Content><Text style={[styles.customerName,{fontWeight:"700",fontSize:18}]} >معاملات {x.currency_code} در برابر {x.counter_currency_code||'AFN'}</Text><View style={{marginTop:12,gap:9}}><View style={{flexDirection:"row-reverse",justifyContent:"space-between"}}><Text style={styles.customerMeta}>مقدار فروش محاسبه‌شده</Text><Text style={styles.customerName}>{money(x.matchedAmount)} {x.currency_code}</Text></View><View style={{flexDirection:"row-reverse",justifyContent:"space-between",alignItems:"center"}}><Text style={[styles.customerName,{fontWeight:"700"}]}>{x.profit>=0?"سود خرید و فروش":"زیان خرید و فروش"}</Text><Text style={{fontSize:18,fontWeight:"700",color:x.profit>=0?"#70DDB6":"#FF9B9B"}}>{money(Math.abs(x.profit))} {x.counter_currency_code||'AFN'}</Text></View>{x.unmatchedAmount>0.000001&&<Text style={[styles.customerMeta,{color:"#FFB45C"}]}>مقدار فروش بدون سابقهٔ خرید: {money(x.unmatchedAmount)} {x.currency_code}</Text>}</View></Card.Content></Card>)}
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>۳. مصارف عمومی</Text></View>
   {profits.filter(x=>x.expense>0).length===0?<Text style={styles.customerMeta}>مصرفی در این بازه ثبت نشده است.</Text>:profits.filter(x=>x.expense>0).map(x=><Card key={"exp-"+x.currency_code} style={styles.entryCard}><Card.Content><Text style={styles.customerName}>{x.currency_code}</Text><Text style={{textAlign:"right",marginTop:8,color:"#FF9B9B",fontWeight:"700"}}>مجموع مصرف: {money(x.expense)} {x.currency_code}</Text></Card.Content></Card>)}
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>۴. سهم کارمزد به تفکیک صراف</Text></View>
   {brokerFeeRows.length===0?<Text style={styles.customerMeta}>کارمزدی برای صراف‌ها در این بازه ثبت نشده است.</Text>:brokerFeeRows.map((x,i)=><Card key={'bf'+i} style={styles.entryCard}><Card.Content style={styles.entryRow}><View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{x.broker_name}</Text><Text style={styles.customerMeta}>درآمد کارمزد</Text></View><Text style={{color:'#70DDB6',fontWeight:'700'}}>{money(x.income)} {x.currency_code}</Text></Card.Content></Card>)}
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>۵. درآمد و مصرف به تفکیک کارمند</Text></View>
   {employeeNetRows.length===0?<Text style={styles.customerMeta}>رکوردی برای تفکیک کارمندان وجود ندارد.</Text>:employeeNetRows.map((x,i)=><Card key={'en'+i} style={styles.entryCard}><Card.Content><View style={styles.entryRow}><View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{employeeNames[x.actor_id]|| (x.actor_id===currentUserId?'حساب من':'کارمند')}</Text><Text style={styles.customerMeta}>{x.currency_code}</Text></View><Text style={{color:x.net>=0?'#70DDB6':'#FF9B9B',fontWeight:'700'}}>{money(x.net)} {x.currency_code}</Text></View><Text style={styles.customerMeta}>کارمزد: {money(x.income)} • مصرف: {money(x.expense)}</Text></Card.Content></Card>)}
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>۶. جزئیات تمام گردش‌های مالی</Text><Chip compact>{items.length} مورد</Chip></View>
   {items.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>گردشی برای نمایش وجود ندارد.</Text></Surface>:items.map((x,i)=><Card key={i} style={styles.entryCard} onPress={()=>setSelectedReport(x)}><Card.Content style={styles.entryRow}>
    <View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{x.category}</Text><Text style={styles.customerMeta}>{dateBoth(x.date)}</Text></View>
    <Text style={{fontWeight:'700',color:colors.secondary}}>{money(x.amount)} {currencyFa(x.currency_code)}</Text>
   </Card.Content></Card>)}
  </ScrollView>
  <Portal><Dialog visible={selectedReport!==null} onDismiss={()=>setSelectedReport(null)} style={styles.dialog}>
   <Dialog.Title style={styles.dialogTitle}>جزئیات گردش گزارش</Dialog.Title>
   <Dialog.Content>
    <Text style={styles.customerName}>{selectedReport?.category}</Text>
    <Text style={styles.customerMeta}>تاریخ: {selectedReport?dateBoth(selectedReport.date):''}</Text>
    <Text style={styles.customerMeta}>مبلغ: {selectedReport?money(selectedReport.amount)+' '+selectedReport.currency_code:''}</Text>
    <Text style={styles.customerMeta}>جزئیات: {selectedReport?.details||'ندارد'}</Text>
   </Dialog.Content>
   <Dialog.Actions><Button onPress={()=>setSelectedReport(null)}>بستن</Button></Dialog.Actions>
  </Dialog></Portal>
 </View>;
}

type BalanceLine = { currency_code:string; amount:number };
type PendingBalanceRemittance = { remittance_id:number; tracking_number:string|null; date:string|null; direction:string; amount:number; currency_code:string; sender_name:string|null; receiver_name:string|null; payer_party_name:string|null; forwarded_broker_uuid:string|null; broker_uuid?:string|null; broker_id?:number|null; forwarded_broker_id?:number|null };
type PartyBalance = { id:number; name:string; currency_code:string; balance:number };
function BalanceScreen({onBack,isEmployee=false,currentUserId=null,assignedBrokerId=null,showManagerData=true}:{onBack:()=>void;isEmployee?:boolean;currentUserId?:string|null;assignedBrokerId?:number|null;showManagerData?:boolean}) {
 const syncNow=useContext(CloudSyncContext);
 const db=useSQLiteContext();
 const [cash,setCash]=useState<BalanceLine[]>([]);
 const [pendingRemittances,setPendingRemittances]=useState<PendingBalanceRemittance[]>([]);
 const [pendingRemittancesError,setPendingRemittancesError]=useState('');
 const [pendingRemittancesExpanded,setPendingRemittancesExpanded]=useState(false);
 const [centerCash,setCenterCash]=useState<BalanceLine[]>([]);
 const [personalCash,setPersonalCash]=useState<BalanceLine[]>([]);
 const [personalCashError,setPersonalCashError]=useState('');
 const [brokerExpenseRows,setBrokerExpenseRows]=useState<BalanceLine[]>([]);
 const [expenseRows,setExpenseRows]=useState<BalanceLine[]>([]);
 const [customerRows,setCustomerRows]=useState<PartyBalance[]>([]);
 const [brokerRows,setBrokerRows]=useState<PartyBalance[]>([]);
 const [loading,setLoading]=useState(false);
 const [centerExpanded,setCenterExpanded]=useState(showManagerData);
 const [personalExpanded,setPersonalExpanded]=useState(!showManagerData);
 const [managerBalanceExpanded,setManagerBalanceExpanded]=useState(true);
 const [customerRowsExpanded,setCustomerRowsExpanded]=useState(false);
 const [brokerRowsExpanded,setBrokerRowsExpanded]=useState(false);
 const [selectedBalance,setSelectedBalance]=useState<{name:string;currency_code:string;balance:number}|null>(null);
 const [balanceDetails,setBalanceDetails]=useState<{date:string;description:string|null;amount:number;currency_code:string}[]>([]);
 const [balanceDetailsError,setBalanceDetailsError]=useState('');
 const [transferOpen,setTransferOpen]=useState(false);
 const [transferKind,setTransferKind]=useState<'customer'|'broker'>('customer');
 const [transferParties,setTransferParties]=useState<{id:number;name:string}[]>([]);
 const [transferFrom,setTransferFrom]=useState(0);
 const [transferTo,setTransferTo]=useState(0);
 const [transferCurrency,setTransferCurrency]=useState('AFN');
 const [transferAmount,setTransferAmount]=useState('');
 const [transferNote,setTransferNote]=useState('');
 const [transferSaving,setTransferSaving]=useState(false);
 const [closingBrokerId,setClosingBrokerId]=useState(isEmployee?(assignedBrokerId||0):0);
 const [closingBrokerOptions,setClosingBrokerOptions]=useState<{id:number;name:string}[]>([]);
 const [closingDate,setClosingDate]=useState(today());
 const [closingCurrency,setClosingCurrency]=useState('AFN');
 const [openingAmount,setOpeningAmount]=useState('');
 const [openingRegistered,setOpeningRegistered]=useState(false);
 const [openingBusy,setOpeningBusy]=useState(false);
 const [openingExpanded,setOpeningExpanded]=useState(false);
 const [closingOpening,setClosingOpening]=useState('');
 const [closingOpeningLocked,setClosingOpeningLocked]=useState(false);
 const [closingOpeningAdjustment,setClosingOpeningAdjustment]=useState<{close_date:string;difference:number}|null>(null);
 const [closingCounted,setClosingCounted]=useState('');
 const [closingSystem,setClosingSystem]=useState(0);
 const [closingMovement,setClosingMovement]=useState(0);
 const [closingExpanded,setClosingExpanded]=useState(false);
 const [closingNote,setClosingNote]=useState('');
 const [closingBusy,setClosingBusy]=useState(false);
 const [closingSaved,setClosingSaved]=useState(false);
 const [closingHistory,setClosingHistory]=useState<{id:number;close_date:string;currency_code:string;opening_balance:number;system_closing:number;counted_closing:number;difference:number;note:string|null}[]>([]);
 const closingLoadSeq=useRef(0);
 const currencies=['AFN','USD','PKR','IRR','SAR','TRY'];
 const money=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2});
 const getCurrentBalance=useCallback(async(scopeType:'center'|'broker',brokerId:number)=>{
  if(!supabase)throw new Error('اتصال سرور در دسترس نیست.');
  let openingBase=0;
  if(scopeType==='center'){
   const {data,error}=await supabase.rpc('get_center_cash_balance');if(error)throw error;
   const item=Array.isArray(data)?data.find((x:any)=>x.currency_code===closingCurrency):null;
   if(!item)throw new Error('موجودی فعلی این ارز از صفحه بیلانس دریافت نشد.');
   const adjustments=await supabase.from('daily_cash_closings').select('difference').eq('scope_type','center').is('broker_uuid',null).eq('currency_code',closingCurrency).lt('close_date',closingDate);
   if(adjustments.error)throw adjustments.error;
   return (Number(item.amount)||0)+(adjustments.data||[]).reduce((sum:any,x:any)=>sum+(Number(x.difference)||0),0);
  }
  const openingQuery=supabase.from('daily_cash_openings').select('opening_balance').eq('scope_type','broker').eq('currency_code',closingCurrency);
  const link=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',brokerId);
  if(!link?.broker_uuid)throw new Error('شناسه مرکزی صراف پیدا نشد.');
  const openingResult=await openingQuery.eq('broker_uuid',link.broker_uuid).maybeSingle();if(openingResult.error)throw openingResult.error;
  openingBase=Number(openingResult.data?.opening_balance||0);
  const row=await db.getFirstAsync<{amount:number}>(`SELECT COALESCE(SUM(amount),0) amount FROM (
   SELECT bl.amount FROM broker_ledger bl WHERE bl.broker_id=? AND bl.currency_code=? AND NOT EXISTS(SELECT 1 FROM remittances pr WHERE pr.id=bl.remittance_id AND pr.status IN ('PENDING','CANCELLED'))
   UNION ALL SELECT CASE WHEN t.id IS NULL THEN l.amount WHEN t.direction='BUY' THEN ABS(t.afn_amount) ELSE -ABS(t.afn_amount) END amount FROM broker_exchange_ledger l LEFT JOIN exchange_transactions t ON t.id=l.exchange_transaction_id WHERE l.broker_id=? AND l.currency_code=? AND (t.id IS NULL OR l.currency_code=COALESCE(t.counter_currency_code,'AFN'))
   UNION ALL SELECT CASE WHEN p.type='RECEIVE' THEN ABS(l.amount) ELSE -ABS(l.amount) END amount FROM broker_payment_ledger l LEFT JOIN payments p ON p.id=l.payment_id WHERE l.broker_id=? AND l.currency_code=?
   UNION ALL SELECT CASE WHEN r.direction='OUTGOING' THEN -CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END ELSE CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END END amount FROM remittances r WHERE r.status='PAID' AND r.broker_id=? AND (CASE WHEN r.amount>0 THEN r.currency_code ELSE r.payment_currency_code END)=? AND NOT EXISTS(SELECT 1 FROM broker_ledger l WHERE l.remittance_id=r.id AND l.broker_id=r.broker_id)
  ) AS balance_rows`,brokerId,closingCurrency,brokerId,closingCurrency,brokerId,closingCurrency,brokerId,closingCurrency);
  const adjustments=await supabase.from('daily_cash_closings').select('difference').eq('scope_type','broker').eq('broker_uuid',link.broker_uuid).eq('currency_code',closingCurrency).lt('close_date',closingDate);
  if(adjustments.error)throw adjustments.error;
  return openingBase+Number(row?.amount||0)+(adjustments.data||[]).reduce((sum:any,x:any)=>sum+(Number(x.difference)||0),0);
 },[db,closingCurrency,closingDate]);

 const load=useCallback(async()=>{
  setLoading(true);
  try {
   let cashRows:BalanceLine[]=[];let usedLocalBalance=false;
   if(supabase){
    try{
    const {data:pendingData,error:pendingError}=await Promise.race([supabase.rpc('get_pending_balance_remittances'),new Promise<any>((_,reject)=>setTimeout(()=>reject(new Error('سرور در دسترس نیست؛ حواله‌های آنلاین فعلاً بارگذاری نشد.')),5000))]);
    if(pendingError){setPendingRemittancesError('دریافت حواله‌های پرداخت‌نشده ناموفق بود: '+pendingError.message);setPendingRemittances([]);}
    else {const rows=Array.isArray(pendingData)?pendingData:[];let ownRows=rows;if(isEmployee){const linked=assignedBrokerId?await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM broker_directory_cache WHERE local_broker_id=? UNION SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=? LIMIT 1',assignedBrokerId,assignedBrokerId):null;const brokerUuid=linked?.broker_uuid||null;ownRows=ownRows.filter((item:any)=>(brokerUuid&&String(item.forwarded_broker_uuid||item.broker_uuid||'')===String(brokerUuid))||Number(item.forwarded_broker_id||item.broker_id||0)===(assignedBrokerId||-1));}setPendingRemittances(ownRows);setPendingRemittancesError('');}
    // Keep a read-only local snapshot of center opening balances and daily closing adjustments
    // so the manager cash calculation remains consistent when the RPC is unavailable.
    if(!isEmployee){
     try{
      const [openingSnapshot,closingSnapshot]=await Promise.all([
       supabase.from('daily_cash_openings').select('id,scope_type,broker_uuid,currency_code,opening_balance').eq('scope_type','center').is('broker_uuid',null),
       supabase.from('daily_cash_closings').select('id,scope_type,broker_uuid,currency_code,close_date,difference').eq('scope_type','center').is('broker_uuid',null)
      ]);
      if(openingSnapshot.error)throw openingSnapshot.error;
      if(closingSnapshot.error)throw closingSnapshot.error;
      await db.withTransactionAsync(async()=>{
       await db.runAsync("DELETE FROM daily_cash_openings_cache WHERE scope_type='center' AND broker_uuid IS NULL");
       await db.runAsync("DELETE FROM daily_cash_closings_cache WHERE scope_type='center' AND broker_uuid IS NULL");
       for(const item of openingSnapshot.data||[])await db.runAsync('INSERT OR REPLACE INTO daily_cash_openings_cache(remote_id,scope_type,broker_uuid,currency_code,opening_balance) VALUES(?,?,?,?,?)',String(item.id),'center',null,String(item.currency_code),Number(item.opening_balance)||0);
       for(const item of closingSnapshot.data||[])await db.runAsync('INSERT OR REPLACE INTO daily_cash_closings_cache(remote_id,scope_type,broker_uuid,currency_code,close_date,difference) VALUES(?,?,?,?,?,?)',String(item.id),'center',null,String(item.currency_code),String(item.close_date),Number(item.difference)||0);
      });
     }catch(cacheError){console.warn('Could not refresh local center cash adjustment cache',cacheError);}
    }
    const centerBalanceRpc=isEmployee?'get_center_cash_balance_for_employee':'get_center_cash_balance';
    const {data:centerBalanceData,error:centerBalanceError}=await Promise.race([supabase.rpc(centerBalanceRpc),new Promise<any>((_,reject)=>setTimeout(()=>reject(new Error('پاسخ سرور در دسترس نیست؛ محاسبه محلی اجرا می‌شود.')),5000))]);
    if(centerBalanceError)throw new Error('دریافت بیلانس مرکزی از سرور ناموفق بود: '+centerBalanceError.message);
    if(!Array.isArray(centerBalanceData)||centerBalanceData.length!==currencies.length)throw new Error('پاسخ بیلانس مرکزی سرور کامل نیست؛ لطفاً اتصال را بررسی کنید.');
    cashRows=currencies.map(code=>{
     const remote=centerBalanceData.find((item:any)=>item.currency_code===code);
     if(!remote)throw new Error('بیلانس '+code+' از سرور دریافت نشد.');
     return {currency_code:code,amount:Number(remote.amount)||0};
    });

    }catch(onlineBalanceError){
     usedLocalBalance=true;
     console.warn('Balance server unavailable; using local SQLite balances',onlineBalanceError);

    const localPending=await db.getAllAsync<PendingBalanceRemittance>(`SELECT id remittance_id,tracking_number,date,direction,CASE WHEN amount>0 THEN amount ELSE payment_amount END amount,CASE WHEN amount>0 THEN currency_code ELSE payment_currency_code END currency_code,sender_name,receiver_name,payer_party_name,payer_party_type,NULL forwarded_broker_uuid,broker_id,COALESCE(forwarded_broker_id,0) forwarded_broker_id FROM remittances WHERE status='PENDING' ORDER BY date DESC,id DESC`);
    const ownPending=localPending.filter((item:any)=>isEmployee?(String(item.payer_party_type||'').toUpperCase()==='BROKER'&&(Number(item.broker_id||0)===(assignedBrokerId||-1)||Number(item.forwarded_broker_id||0)===(assignedBrokerId||-1))):String(item.payer_party_type||'').toUpperCase()==='CENTER');
    setPendingRemittances(ownPending);setPendingRemittancesError('');
    for(const code of currencies){
     const row=await db.getFirstAsync<BalanceLine>(`SELECT
      COALESCE((SELECT SUM(CASE WHEN type='RECEIVE' THEN amount ELSE -amount END) FROM payments WHERE currency_code=? AND NOT (COALESCE(broker_id,0)>0 AND COALESCE(note,'') LIKE 'گردش نقدی مشتری %')),0)
      + COALESCE((SELECT SUM(CASE WHEN currency_code=? THEN CASE WHEN direction='BUY' THEN foreign_amount ELSE -foreign_amount END ELSE 0 END + CASE WHEN COALESCE(counter_currency_code,'AFN')=? AND customer_id IS NULL AND NOT EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=exchange_transactions.id) THEN CASE WHEN direction='BUY' THEN -afn_amount ELSE afn_amount END ELSE 0 END) FROM exchange_transactions WHERE (currency_code=? OR COALESCE(counter_currency_code,'AFN')=?) AND (customer_id IS NULL OR customer_id IN (SELECT id FROM customers WHERE owner_user_id IS NULL)) AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.currency_code=exchange_transactions.currency_code AND p.type=CASE WHEN exchange_transactions.direction='BUY' THEN 'RECEIVE' ELSE 'PAY' END AND ABS(COALESCE(p.amount,0)-COALESCE(exchange_transactions.foreign_amount,0))<0.000001 AND date(p.date) BETWEEN date(exchange_transactions.date,'-1 day') AND date(exchange_transactions.date,'+1 day') AND ((exchange_transactions.customer_id IS NOT NULL AND p.customer_id=exchange_transactions.customer_id) OR (exchange_transactions.customer_id IS NULL AND EXISTS (SELECT 1 FROM broker_exchange_ledger bel JOIN broker_payment_ledger bpl ON bpl.broker_id=bel.broker_id JOIN payments bp ON bp.id=bpl.payment_id WHERE bel.exchange_transaction_id=exchange_transactions.id AND bp.id=p.id))))),0)
      + COALESCE((SELECT SUM(CASE WHEN direction='OUTGOING' THEN CASE WHEN amount>0 THEN amount ELSE payment_amount END ELSE 0 END) FROM remittances WHERE status IN ('PENDING','PAID') AND COALESCE(sender_customer_id,0)<=0 AND COALESCE(sender_party_type,'CENTER')='CENTER' AND ((amount>0 AND currency_code=? AND COALESCE(broker_id,0)<=0) OR (amount<=0 AND payment_currency_code=?))),0)
      + COALESCE((SELECT SUM(CASE WHEN direction='INCOMING' AND status='PAID' THEN -payment_amount ELSE 0 END) FROM remittances r WHERE status='PAID' AND payment_currency_code=? AND NOT EXISTS (SELECT 1 FROM broker_ledger bl WHERE bl.remittance_id=r.id AND COALESCE(bl.description,'') LIKE 'حواله ارسالی به صراف%')),0)
      + COALESCE((SELECT SUM(opening_balance) FROM daily_cash_openings_cache WHERE scope_type='center' AND broker_uuid IS NULL AND currency_code=?),0)
      + COALESCE((SELECT SUM(difference) FROM daily_cash_closings_cache WHERE scope_type='center' AND broker_uuid IS NULL AND currency_code=? AND close_date<=date('now','localtime')),0)
      - COALESCE((SELECT SUM(amount) FROM expenses WHERE currency_code=? AND COALESCE(owner_user_id,'')='' AND broker_uuid IS NULL),0) amount`,code,code,code,code,code,code,code,code,code,code,code);
     cashRows.push({currency_code:code,amount:row?.amount||0});
    }
 
    }
   }else{
    const localPending=await db.getAllAsync<PendingBalanceRemittance>(`SELECT id remittance_id,tracking_number,date,direction,CASE WHEN amount>0 THEN amount ELSE payment_amount END amount,CASE WHEN amount>0 THEN currency_code ELSE payment_currency_code END currency_code,sender_name,receiver_name,payer_party_name,payer_party_type,NULL forwarded_broker_uuid,broker_id,COALESCE(forwarded_broker_id,0) forwarded_broker_id FROM remittances WHERE status='PENDING' ORDER BY date DESC,id DESC`);
    const ownPending=localPending.filter((item:any)=>isEmployee?(String(item.payer_party_type||'').toUpperCase()==='BROKER'&&(Number(item.broker_id||0)===(assignedBrokerId||-1)||Number(item.forwarded_broker_id||0)===(assignedBrokerId||-1))):String(item.payer_party_type||'').toUpperCase()==='CENTER');
    setPendingRemittances(ownPending);setPendingRemittancesError('');
    for(const code of currencies){
     const row=await db.getFirstAsync<BalanceLine>(`SELECT
      COALESCE((SELECT SUM(CASE WHEN type='RECEIVE' THEN amount ELSE -amount END) FROM payments WHERE currency_code=? AND NOT (COALESCE(broker_id,0)>0 AND COALESCE(note,'') LIKE 'گردش نقدی مشتری %')),0)
      + COALESCE((SELECT SUM(CASE WHEN currency_code=? THEN CASE WHEN direction='BUY' THEN foreign_amount ELSE -foreign_amount END ELSE 0 END + CASE WHEN COALESCE(counter_currency_code,'AFN')=? AND customer_id IS NULL AND NOT EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=exchange_transactions.id) THEN CASE WHEN direction='BUY' THEN -afn_amount ELSE afn_amount END ELSE 0 END) FROM exchange_transactions WHERE (currency_code=? OR COALESCE(counter_currency_code,'AFN')=?) AND (customer_id IS NULL OR customer_id IN (SELECT id FROM customers WHERE owner_user_id IS NULL)) AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.currency_code=exchange_transactions.currency_code AND p.type=CASE WHEN exchange_transactions.direction='BUY' THEN 'RECEIVE' ELSE 'PAY' END AND ABS(COALESCE(p.amount,0)-COALESCE(exchange_transactions.foreign_amount,0))<0.000001 AND date(p.date) BETWEEN date(exchange_transactions.date,'-1 day') AND date(exchange_transactions.date,'+1 day') AND ((exchange_transactions.customer_id IS NOT NULL AND p.customer_id=exchange_transactions.customer_id) OR (exchange_transactions.customer_id IS NULL AND EXISTS (SELECT 1 FROM broker_exchange_ledger bel JOIN broker_payment_ledger bpl ON bpl.broker_id=bel.broker_id JOIN payments bp ON bp.id=bpl.payment_id WHERE bel.exchange_transaction_id=exchange_transactions.id AND bp.id=p.id))))),0)
      + COALESCE((SELECT SUM(CASE WHEN direction='OUTGOING' THEN CASE WHEN amount>0 THEN amount ELSE payment_amount END ELSE 0 END) FROM remittances WHERE status IN ('PENDING','PAID') AND COALESCE(sender_customer_id,0)<=0 AND COALESCE(sender_party_type,'CENTER')='CENTER' AND ((amount>0 AND currency_code=? AND COALESCE(broker_id,0)<=0) OR (amount<=0 AND payment_currency_code=?))),0)
      + COALESCE((SELECT SUM(CASE WHEN direction='INCOMING' AND status='PAID' THEN -payment_amount ELSE 0 END) FROM remittances r WHERE status='PAID' AND payment_currency_code=? AND NOT EXISTS (SELECT 1 FROM broker_ledger bl WHERE bl.remittance_id=r.id AND COALESCE(bl.description,'') LIKE 'حواله ارسالی به صراف%')),0)
      + COALESCE((SELECT SUM(opening_balance) FROM daily_cash_openings_cache WHERE scope_type='center' AND broker_uuid IS NULL AND currency_code=?),0)
      + COALESCE((SELECT SUM(difference) FROM daily_cash_closings_cache WHERE scope_type='center' AND broker_uuid IS NULL AND currency_code=? AND close_date<=date('now','localtime')),0)
      - COALESCE((SELECT SUM(amount) FROM expenses WHERE currency_code=? AND COALESCE(owner_user_id,'')='' AND broker_uuid IS NULL),0) amount`,code,code,code,code,code,code,code,code,code,code,code);
     cashRows.push({currency_code:code,amount:row?.amount||0});
    }
 
   }
   if(supabase&&!isEmployee&&!usedLocalBalance){
    const adjustmentRows=await supabase.from('daily_cash_closings').select('currency_code,difference').eq('scope_type','center').is('broker_uuid',null).lte('close_date',today());
    if(adjustmentRows.error)throw adjustmentRows.error;
    for(const row of adjustmentRows.data||[]){const target=cashRows.find(x=>x.currency_code===row.currency_code);if(target)target.amount+=Number(row.difference)||0;}
   }
   setCash(cashRows);
   if(isEmployee){
    setPersonalCashError('');
    try{
     if(!assignedBrokerId)throw new Error('صراف تعیین‌شده برای این حساب کارمند مشخص نیست.');
     if(!supabase)throw new Error('اتصال سرور برای دریافت بیلانس صراف در دسترس نیست.');
     const linked=await db.getFirstAsync<{broker_uuid:string}>(`SELECT broker_uuid FROM broker_directory_cache WHERE local_broker_id=? UNION SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=? LIMIT 1`,assignedBrokerId,assignedBrokerId);
     if(!linked?.broker_uuid)throw new Error('شناسه مرکزی صراف این کارمند در گوشی وصل نیست؛ ابتدا همگام‌سازی سرور را اجرا کنید.');
     const {data:brokerBalanceData,error:brokerBalanceError}=await Promise.race([supabase.rpc('get_broker_physical_cash_balances'),new Promise<any>((_,reject)=>setTimeout(()=>reject(new Error('سرور در دسترس نیست؛ بیلانس محلی نمایش داده می‌شود.')),5000))]);
     if(brokerBalanceError)throw new Error('دریافت بیلانس نقد از سرور ناموفق بود: '+brokerBalanceError.message);
     if(!Array.isArray(brokerBalanceData))throw new Error('پاسخ بیلانس نقد از سرور معتبر نیست.');
     const brokerRows=brokerBalanceData.filter((item:any)=>String(item.broker_uuid)===String(linked.broker_uuid));
     const personalRows=currencies.map(code=>{
      const remote=brokerRows.find((item:any)=>item.currency_code===code);
      return {currency_code:code,amount:remote?Number(remote.amount)||0:0};
     });
     const personalAdjustments=await supabase.from('daily_cash_closings').select('currency_code,difference').eq('scope_type','broker').eq('broker_uuid',linked.broker_uuid).lte('close_date',today());
     if(personalAdjustments.error)throw personalAdjustments.error;
     for(const adjustment of personalAdjustments.data||[]){const target=personalRows.find(x=>x.currency_code===adjustment.currency_code);if(target)target.amount+=Number(adjustment.difference)||0;}
     setPersonalCash(personalRows);
     const brokerExpenseTotals=await db.getAllAsync<BalanceLine>('SELECT currency_code,SUM(amount) amount FROM expenses WHERE broker_uuid=? OR (owner_user_id=? AND broker_uuid IS NULL) GROUP BY currency_code ORDER BY currency_code',linked.broker_uuid,currentUserId||'');
     setBrokerExpenseRows(brokerExpenseTotals);
    }catch(e){
     try{
      const localRows=await db.getAllAsync<BalanceLine>(`SELECT currency_code,SUM(amount) amount FROM (
       SELECT bl.currency_code,CASE WHEN r.direction='OUTGOING' AND r.payer_party_type='BROKER' AND bl.description NOT LIKE 'کارمزد صراف حواله%' THEN COALESCE(NULLIF(r.payment_amount,0),bl.amount) ELSE bl.amount END amount FROM broker_ledger bl LEFT JOIN remittances r ON r.id=bl.remittance_id WHERE bl.broker_id=? AND bl.description NOT LIKE 'حواله پاس‌شده به صراف%' AND NOT EXISTS(SELECT 1 FROM remittances pr WHERE pr.id=bl.remittance_id AND pr.status IN ('PENDING','CANCELLED'))
       UNION ALL SELECT l.currency_code,CASE WHEN t.id IS NULL THEN l.amount WHEN t.direction='BUY' THEN ABS(t.afn_amount) ELSE -ABS(t.afn_amount) END FROM broker_exchange_ledger l LEFT JOIN exchange_transactions t ON t.id=l.exchange_transaction_id WHERE l.broker_id=? AND (t.id IS NULL OR l.currency_code=COALESCE(t.counter_currency_code,'AFN'))
       UNION ALL SELECT l.currency_code,CASE WHEN p.type='RECEIVE' THEN ABS(l.amount) ELSE -ABS(l.amount) END FROM broker_payment_ledger l LEFT JOIN payments p ON p.id=l.payment_id WHERE l.broker_id=?
       UNION ALL SELECT p.currency_code,CASE WHEN p.type='RECEIVE' THEN ABS(p.amount) ELSE -ABS(p.amount) END FROM payments p WHERE p.broker_id=? AND NOT EXISTS(SELECT 1 FROM broker_payment_ledger l WHERE l.payment_id=p.id AND l.broker_id=p.broker_id)
      ) GROUP BY currency_code`,assignedBrokerId,assignedBrokerId,assignedBrokerId,assignedBrokerId);
      setPersonalCash(localRows.map(row=>({currency_code:row.currency_code,amount:Number(row.amount)||0})));
      setPersonalCashError('نمایش از اطلاعات ذخیره‌شدهٔ گوشی؛ ممکن است آخرین تغییرات سرور هنوز همگام نشده باشد.');
     }catch(localError){
      setPersonalCash([]);
      setPersonalCashError(localError instanceof Error?localError.message:'بیلانس محلی صراف در دسترس نیست.');
     }
    }
    setCenterCash(showManagerData?cashRows:[]);
   }else{
    setPersonalCash([]);setPersonalCashError('');setCenterCash(cashRows);
   }
   setExpenseRows(await db.getAllAsync<BalanceLine>(`SELECT currency_code,SUM(amount) amount FROM expenses WHERE COALESCE(owner_user_id,'')='' AND broker_uuid IS NULL GROUP BY currency_code ORDER BY currency_code`));
   setCustomerRows(await db.getAllAsync<PartyBalance>(`SELECT c.id,c.name,x.currency_code,SUM(x.amount) balance FROM customers c JOIN (
    SELECT customer_id,currency_code,amount FROM customer_ledger
    UNION ALL SELECT customer_id,currency_code,amount FROM customer_manual_ledger
    UNION ALL SELECT customer_id,COALESCE(counter_currency_code,'AFN') currency_code,CASE WHEN direction='BUY' THEN afn_amount ELSE -afn_amount END FROM exchange_transactions WHERE customer_id IS NOT NULL
    UNION ALL SELECT p.customer_id,p.currency_code,CASE WHEN p.type='RECEIVE' THEN p.amount ELSE -p.amount END FROM payments p WHERE p.customer_id IS NOT NULL AND NOT (p.type='RECEIVE' AND EXISTS (SELECT 1 FROM exchange_transactions t WHERE t.customer_id=p.customer_id AND t.direction='BUY' AND t.currency_code=p.currency_code AND ABS(t.foreign_amount-p.amount)<0.000001 AND date(t.date) BETWEEN date(p.date,'-1 day') AND date(p.date,'+1 day')))
    UNION ALL SELECT CASE WHEN r.direction='OUTGOING' THEN r.sender_customer_id ELSE r.receiver_customer_id END,CASE WHEN r.amount>0 THEN r.currency_code ELSE r.payment_currency_code END,CASE WHEN r.direction='OUTGOING' THEN -CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END ELSE CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END END FROM remittances r WHERE r.status<>'CANCELLED' AND ((r.direction='OUTGOING' AND r.sender_customer_id>0) OR (r.direction='INCOMING' AND r.receiver_customer_id>0)) AND NOT EXISTS(SELECT 1 FROM customer_ledger l WHERE l.remittance_id=r.id AND l.customer_id=CASE WHEN r.direction='OUTGOING' THEN r.sender_customer_id ELSE r.receiver_customer_id END AND l.description LIKE 'مبلغ حواله%')
    UNION ALL SELECT r.sender_customer_id,r.fee_currency_code,-r.fee FROM remittances r WHERE r.status<>'CANCELLED' AND r.direction='OUTGOING' AND r.sender_customer_id>0 AND r.fee>0 AND NOT EXISTS(SELECT 1 FROM customer_ledger l WHERE l.remittance_id=r.id AND l.customer_id=r.sender_customer_id AND l.description LIKE 'کارمزد%')
   ) x ON x.customer_id=c.id WHERE (?=0 OR (?=1 AND c.owner_user_id IS NULL) OR c.owner_user_id=?) GROUP BY c.id,c.name,x.currency_code HAVING ABS(SUM(x.amount))>0.000001 ORDER BY c.name,x.currency_code`,isEmployee?1:0,isEmployee&&showManagerData?1:0,currentUserId||''));
   setBrokerRows(await db.getAllAsync<PartyBalance>(`WITH broker_name_sources AS (SELECT id,name FROM brokers UNION ALL SELECT COALESCE(d.local_broker_id,c.local_broker_id) id,d.name FROM broker_directory_cache d LEFT JOIN canonical_broker_links c ON c.broker_uuid=d.broker_uuid WHERE COALESCE(d.local_broker_id,c.local_broker_id) IS NOT NULL UNION ALL SELECT broker_id id,NULL name FROM broker_ledger WHERE broker_id>0 UNION ALL SELECT broker_id id,NULL name FROM broker_exchange_ledger WHERE broker_id>0 UNION ALL SELECT broker_id id,NULL name FROM broker_payment_ledger WHERE broker_id>0 UNION ALL SELECT COALESCE(NULLIF(forwarded_broker_id,0),broker_id) id,NULL name FROM remittances WHERE status='PAID' AND COALESCE(NULLIF(forwarded_broker_id,0),broker_id)>0), broker_names AS (SELECT id,COALESCE(MAX(NULLIF(name,'')),'صراف '||id) name FROM broker_name_sources WHERE id IS NOT NULL GROUP BY id) SELECT b.id,b.name,x.currency_code,SUM(x.amount) balance FROM broker_names b JOIN (
    SELECT broker_id,currency_code,amount FROM broker_ledger bl WHERE NOT EXISTS(SELECT 1 FROM remittances pr WHERE pr.id=bl.remittance_id AND pr.status IN ('PENDING','CANCELLED'))
    UNION ALL SELECT l.broker_id,l.currency_code,CASE WHEN t.id IS NULL THEN l.amount WHEN l.currency_code=COALESCE(t.counter_currency_code,'AFN') AND t.direction='BUY' THEN ABS(t.afn_amount) WHEN l.currency_code=COALESCE(t.counter_currency_code,'AFN') THEN -ABS(t.afn_amount) ELSE 0 END FROM broker_exchange_ledger l LEFT JOIN exchange_transactions t ON t.id=l.exchange_transaction_id
    UNION ALL SELECT l.broker_id,l.currency_code,CASE WHEN p.type='RECEIVE' THEN ABS(l.amount) ELSE -ABS(l.amount) END FROM broker_payment_ledger l LEFT JOIN payments p ON p.id=l.payment_id
    UNION ALL SELECT COALESCE(NULLIF(r.forwarded_broker_id,0),r.broker_id),CASE WHEN r.amount>0 THEN r.currency_code ELSE r.payment_currency_code END,CASE WHEN r.direction='OUTGOING' THEN CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END ELSE -CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END END FROM remittances r WHERE r.status='PAID' AND COALESCE(NULLIF(r.forwarded_broker_id,0),r.broker_id)>0 AND NOT EXISTS(SELECT 1 FROM broker_ledger l WHERE l.remittance_id=r.id AND l.broker_id=COALESCE(NULLIF(r.forwarded_broker_id,0),r.broker_id) AND l.description NOT LIKE 'حواله پاس‌شده به صراف%' AND l.description NOT LIKE 'کارمزد صراف حواله پاس‌شده%')
   ) x ON x.broker_id=b.id WHERE (?=0 OR b.id=?) GROUP BY b.id,b.name,x.currency_code HAVING ABS(SUM(x.amount))>0.000001 ORDER BY b.name,x.currency_code`,isEmployee?1:0,assignedBrokerId||0));
   if(supabase&&!usedLocalBalance){
    const [adjustments,links]=await Promise.all([
     supabase.from('daily_cash_closings').select('broker_uuid,currency_code,difference').eq('scope_type','broker').lte('close_date',today()),
     db.getAllAsync<{local_broker_id:number;broker_uuid:string}>('SELECT local_broker_id,broker_uuid FROM canonical_broker_links UNION SELECT local_broker_id,broker_uuid FROM broker_directory_cache WHERE local_broker_id IS NOT NULL')
    ]);
    if(adjustments.error)throw adjustments.error;
    const brokerNames=await db.getAllAsync<{id:number;name:string}>(`SELECT id,name FROM brokers UNION SELECT local_broker_id id,name FROM broker_directory_cache WHERE local_broker_id IS NOT NULL`);
    setBrokerRows(prev=>{const next=prev.map(row=>({...row}));for(const adjustment of adjustments.data||[]){const link=links.find(x=>String(x.broker_uuid)===String(adjustment.broker_uuid));if(!link)continue;const brokerId=Number(link.local_broker_id);const row=next.find(x=>x.id===brokerId&&x.currency_code===adjustment.currency_code);if(row)row.balance+=Number(adjustment.difference)||0;else next.push({id:brokerId,name:brokerNames.find(x=>x.id===brokerId)?.name||'صراف',currency_code:String(adjustment.currency_code),balance:Number(adjustment.difference)||0});}return next;});
   }
  } finally {setLoading(false);}
 },[db,isEmployee,currentUserId,assignedBrokerId,showManagerData]);
 useEffect(()=>{load();const refresh=setInterval(()=>{if(AppState.currentState==='active')load();},10000);return()=>clearInterval(refresh);},[load]);
 const openTransfer=async(kind: 'customer'|'broker'=transferKind)=>{
  setTransferKind(kind);
  const rows=kind==='customer'
   ? await db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM customers ORDER BY name COLLATE NOCASE')
   : await db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM brokers ORDER BY name COLLATE NOCASE');
  setTransferParties(rows);setTransferFrom(0);setTransferTo(0);setTransferAmount('');setTransferNote('');setTransferCurrency('AFN');setTransferOpen(true);
 };
 const saveTransfer=async()=>{
  const amount=Number(transferAmount.replace(/,/g,''));
  if(!transferFrom||!transferTo||transferFrom===transferTo||!Number.isFinite(amount)||amount<=0){Alert.alert('اطلاعات ناقص','مبدا، مقصد متفاوت و مبلغ معتبر را انتخاب کنید.');return;}
  const from=transferParties.find(x=>x.id===transferFrom),to=transferParties.find(x=>x.id===transferTo);
  if(!from||!to)return;
  setTransferSaving(true);
  try{
   const date=today(),note=transferNote.trim();
   await db.withTransactionAsync(async()=>{
    if(transferKind==='customer'){
     await db.runAsync('INSERT INTO customer_manual_ledger(customer_id,currency_code,amount,description,date) VALUES(?,?,?,?,?)',transferFrom,transferCurrency,-amount,'انتقال به '+to.name+(note?' • '+note:''),date);
     await db.runAsync('INSERT INTO customer_manual_ledger(customer_id,currency_code,amount,description,date) VALUES(?,?,?,?,?)',transferTo,transferCurrency,amount,'انتقال از '+from.name+(note?' • '+note:''),date);
    }else{
     await db.runAsync('INSERT INTO broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,0,?,?,?,?)',transferFrom,transferCurrency,-amount,'انتقال به صراف '+to.name+(note?' • '+note:''),date);
     await db.runAsync('INSERT INTO broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,0,?,?,?,?)',transferTo,transferCurrency,amount,'انتقال از صراف '+from.name+(note?' • '+note:''),date);
    }
   });
   setTransferOpen(false);setTransferAmount('');setTransferNote('');await load();
   Alert.alert('انجام شد','انتقال در حساب هر دو طرف ثبت شد. این انتقال نقدینهٔ صندوق را تغییر نمی‌دهد.');
  }catch(e){Alert.alert('خطا','انتقال ثبت نشد: '+(e instanceof Error?e.message:'خطای ناشناخته'));}
  finally{setTransferSaving(false);}
 };
 const shareSelectedBalance=async(format:'text'|'pdf'|'excel')=>{
  if(!selectedBalance)return;
  const title='گزارش بیلانس '+selectedBalance.name;
  const rows=[['تاریخ','شرح','مبلغ','ارز'],...balanceDetails.map(item=>[item.date,item.description||'گردش حساب',String(item.amount),item.currency_code]),['','','مانده: '+selectedBalance.balance,selectedBalance.currency_code]];
  const fileBase='balance-'+safeExportName(selectedBalance.name)+'-'+selectedBalance.currency_code;
  try{
   if(format==='text'){
    const lines=[title,'مانده: '+money(selectedBalance.balance)+' '+currencyFa(selectedBalance.currency_code),'','گردش حساب:',...balanceDetails.map(item=>dateBoth(item.date)+' | '+(item.description||'گردش حساب')+' | '+money(item.amount)+' '+currencyFa(item.currency_code))];
    await Share.share({title,message:lines.join('\n')});
   }else if(format==='pdf'){
    await exportPdf(title,rows,fileBase);
   }else{
    await exportExcel(title,rows,fileBase);
   }
  }catch(error:any){Alert.alert('خطا در آماده‌سازی گزارش',error?.message||'گزارش آماده نشد.');}
 };
 const shareAllBalances=async(format:'text'|'pdf'|'excel')=>{
  const title='گزارش کامل بیلانس';
  const rows:string[][]=[['نوع حساب','نام حساب','ارز','وضعیت','مانده']];
  const lines:string[]=[title,''];
  for(const code of currencies){
   const value=total(cash,code);
   const status=value<0?'کسری نقدینه':value>0?'موجودی نقد':'صفر';
   rows.push(['نقدینه مدیر','مرکز',code,status,String(value)]);
   lines.push('نقدینه مدیر • '+currencyFa(code)+': '+money(value)+' ('+status+')');
  }
  for(const item of customerRows){
   const status=item.balance>0?'بدهی ما':item.balance<0?'طلب ما':'تسویه';
   rows.push(['مشتری',item.name,item.currency_code,status,String(item.balance)]);
   lines.push('مشتری • '+item.name+' • '+currencyFa(item.currency_code)+': '+money(Math.abs(item.balance))+' ('+status+')');
  }
  for(const item of brokerRows){
   const status=item.balance>0?'بدهی ما':item.balance<0?'طلب ما':'تسویه';
   rows.push(['صراف',item.name,item.currency_code,status,String(item.balance)]);
   lines.push('صراف • '+item.name+' • '+currencyFa(item.currency_code)+': '+money(Math.abs(item.balance))+' ('+status+')');
  }
  try{
   if(format==='text'){
    await Share.share({title,message:lines.join('\n')});
   }else if(format==='pdf'){
    await exportPdf(title,rows,'all-balances');
   }else{
    await exportExcel(title,rows,'all-balances');
   }
  }catch(error:any){Alert.alert('خطا در آماده‌سازی گزارش',error?.message||'گزارش آماده نشد.');}
 };
 const openBalanceDetail=async(kind:'customer'|'broker'|'center',id:number,currency:string,name:string,balance:number)=>{
  setSelectedBalance({name,currency_code:currency,balance});setBalanceDetails([]);setBalanceDetailsError('');
  try{
  if(kind==='customer'){
   setBalanceDetails(await db.getAllAsync<{date:string;description:string|null;amount:number;currency_code:string}>(`SELECT date,description,amount,currency_code FROM customer_ledger WHERE customer_id=? AND currency_code=?
    UNION ALL SELECT date,description,amount,currency_code FROM customer_manual_ledger WHERE customer_id=? AND currency_code=?
    UNION ALL SELECT date,CASE WHEN direction='BUY' THEN 'دریافت مبلغ مقصد معامله' ELSE 'پرداخت مبلغ مقصد معامله' END,CASE WHEN direction='BUY' THEN afn_amount ELSE -afn_amount END,COALESCE(counter_currency_code,'AFN') FROM exchange_transactions WHERE customer_id=? AND COALESCE(counter_currency_code,'AFN')=?
    UNION ALL SELECT p.date,CASE WHEN p.type='RECEIVE' THEN 'دریافت پول' ELSE 'پرداخت پول' END,CASE WHEN p.type='RECEIVE' THEN p.amount ELSE -p.amount END,p.currency_code FROM payments p WHERE p.customer_id=? AND p.currency_code=? AND NOT (p.type='RECEIVE' AND EXISTS (SELECT 1 FROM exchange_transactions t WHERE t.customer_id=p.customer_id AND t.direction='BUY' AND t.currency_code=p.currency_code AND ABS(t.foreign_amount-p.amount)<0.000001 AND date(t.date) BETWEEN date(p.date,'-1 day') AND date(p.date,'+1 day')))
    UNION ALL SELECT r.date,CASE WHEN r.direction='OUTGOING' THEN 'مبلغ حواله ارسالی (قدیمی)' ELSE 'مبلغ حواله دریافتی (قدیمی)' END,CASE WHEN r.direction='OUTGOING' THEN -CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END ELSE CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END END,CASE WHEN r.amount>0 THEN r.currency_code ELSE r.payment_currency_code END FROM remittances r WHERE r.status<>'CANCELLED' AND (CASE WHEN r.amount>0 THEN r.currency_code ELSE r.payment_currency_code END)=? AND ((r.direction='OUTGOING' AND r.sender_customer_id=?) OR (r.direction='INCOMING' AND r.receiver_customer_id=?)) AND NOT EXISTS(SELECT 1 FROM customer_ledger l WHERE l.remittance_id=r.id AND l.customer_id=? AND l.description LIKE 'مبلغ حواله%')
    UNION ALL SELECT r.date,'کارمزد حواله ارسالی (قدیمی)',-r.fee,r.fee_currency_code FROM remittances r WHERE r.status<>'CANCELLED' AND r.direction='OUTGOING' AND r.sender_customer_id=? AND r.fee_currency_code=? AND r.fee>0 AND NOT EXISTS(SELECT 1 FROM customer_ledger l WHERE l.remittance_id=r.id AND l.customer_id=r.sender_customer_id AND l.description LIKE 'کارمزد%')
    ORDER BY date DESC`,id,currency,id,currency,id,currency,id,currency,currency,id,id,id,id,currency));
  }else if(kind==='center'){
   let detailRows:{date:string;description:string|null;amount:number;currency_code:string}[]=[];
   try{
    if(!supabase)throw new Error('offline');
    const result=await Promise.race([supabase.rpc('get_center_cash_balance_details',{p_currency_code:currency}),new Promise<any>((_,reject)=>setTimeout(()=>reject(new Error('offline')),5000))]);
    if(result.error)throw result.error;
    detailRows=(Array.isArray(result.data)?result.data:[]).map((row:any)=>({date:String(row.date||''),description:String(row.description||''),amount:Number(row.amount)||0,currency_code:String(row.currency_code||currency)}));
   }catch{
    detailRows=await db.getAllAsync<{date:string;description:string|null;amount:number;currency_code:string}>(`
     SELECT date,CASE WHEN type='RECEIVE' THEN 'دریافت نقد' ELSE 'پرداخت نقد' END description,CASE WHEN type='RECEIVE' THEN amount ELSE -amount END amount,currency_code FROM payments WHERE currency_code=? AND NOT (COALESCE(broker_id,0)>0 AND COALESCE(note,'') LIKE 'گردش نقدی مشتری %')
     UNION ALL SELECT date,CASE WHEN direction='BUY' THEN 'خرید ارز' ELSE 'فروش ارز' END,CASE WHEN direction='BUY' THEN foreign_amount ELSE -foreign_amount END,currency_code FROM exchange_transactions WHERE currency_code=? AND (customer_id IS NULL OR customer_id IN (SELECT id FROM customers WHERE owner_user_id IS NULL))
     UNION ALL SELECT date,CASE WHEN direction='OUTGOING' THEN 'حواله ارسالی' ELSE 'حواله دریافتی' END,CASE WHEN direction='OUTGOING' THEN CASE WHEN amount>0 THEN amount ELSE payment_amount END ELSE -payment_amount END,CASE WHEN direction='OUTGOING' AND amount>0 THEN currency_code ELSE payment_currency_code END FROM remittances WHERE status IN ('PENDING','PAID') AND COALESCE(sender_customer_id,0)<=0 AND ((amount>0 AND currency_code=?) OR payment_currency_code=?)
     UNION ALL SELECT date,'کارمزد حواله',fee,fee_currency_code FROM remittances WHERE status='PAID' AND fee_currency_code=? AND fee>0
     UNION ALL SELECT date,'مصارف',-amount,currency_code FROM expenses WHERE currency_code=? AND owner_user_id IS NULL AND broker_uuid IS NULL
     ORDER BY date DESC`,currency,currency,currency,currency,currency,currency);
   }
   setBalanceDetails(detailRows);
  }else{
   setBalanceDetails(await db.getAllAsync<{date:string;description:string|null;amount:number;currency_code:string}>(`SELECT date,description,amount,currency_code FROM broker_ledger bl WHERE broker_id=? AND currency_code=? AND NOT EXISTS(SELECT 1 FROM remittances pr WHERE pr.id=bl.remittance_id AND pr.status IN ('PENDING','CANCELLED'))
    UNION ALL SELECT l.date,l.description,CASE WHEN t.id IS NULL THEN l.amount WHEN t.direction='BUY' THEN ABS(t.afn_amount) ELSE -ABS(t.afn_amount) END,l.currency_code FROM broker_exchange_ledger l LEFT JOIN exchange_transactions t ON t.id=l.exchange_transaction_id WHERE l.broker_id=? AND l.currency_code=? AND (t.id IS NULL OR l.currency_code=COALESCE(t.counter_currency_code,'AFN'))
    UNION ALL SELECT l.date,l.description,CASE WHEN p.type='RECEIVE' THEN ABS(l.amount) ELSE -ABS(l.amount) END,l.currency_code FROM broker_payment_ledger l LEFT JOIN payments p ON p.id=l.payment_id WHERE l.broker_id=? AND l.currency_code=?
    UNION ALL SELECT r.date,CASE WHEN r.direction='OUTGOING' THEN 'حواله ارسالی (قدیمی)' ELSE 'حواله دریافتی (قدیمی)' END,CASE WHEN r.direction='OUTGOING' THEN -CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END ELSE CASE WHEN r.amount>0 THEN r.amount ELSE r.payment_amount END END,CASE WHEN r.amount>0 THEN r.currency_code ELSE r.payment_currency_code END FROM remittances r WHERE r.status='PAID' AND r.broker_id=? AND (CASE WHEN r.amount>0 THEN r.currency_code ELSE r.payment_currency_code END)=? AND NOT EXISTS(SELECT 1 FROM broker_ledger l WHERE l.remittance_id=r.id AND l.broker_id=r.broker_id)
    ORDER BY date DESC`,id,currency,id,currency,id,currency,id,currency));
  }
  }catch(e){setBalanceDetailsError(e instanceof Error?e.message:'دریافت جزئیات گردش ناموفق بود.');}
 };
 const loadClosing=useCallback(async()=>{
  if(!supabase)return;
  const requestId=++closingLoadSeq.current;
  setOpeningRegistered(false);setOpeningAmount('');setClosingSaved(false);setClosingHistory([]);setClosingSystem(0);setClosingOpening('');setClosingCounted('');
  try{
   const scopeType=isEmployee||closingBrokerId>0?'broker':'center';
   let brokerUuid:string|null=null;
   if(scopeType==='broker'){
    const link=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',isEmployee?(assignedBrokerId||closingBrokerId):closingBrokerId);
    brokerUuid=link?.broker_uuid||null;if(!brokerUuid){if(requestId===closingLoadSeq.current){setClosingSystem(0);setClosingSaved(false);}return;}
   }
   let currentQuery=supabase.from('daily_cash_closings').select('*').eq('close_date',closingDate).eq('scope_type',scopeType).eq('currency_code',closingCurrency);
   currentQuery=brokerUuid?currentQuery.eq('broker_uuid',brokerUuid):currentQuery.is('broker_uuid',null);
   const current=await currentQuery.maybeSingle();if(current.error)throw current.error;
   let priorQuery=supabase.from('daily_cash_closings').select('close_date,counted_closing,system_closing,difference').lt('close_date',closingDate).eq('scope_type',scopeType).eq('currency_code',closingCurrency).order('close_date',{ascending:false}).limit(1);
   priorQuery=brokerUuid?priorQuery.eq('broker_uuid',brokerUuid):priorQuery.is('broker_uuid',null);
   const prior=await priorQuery.maybeSingle();if(prior.error)throw prior.error;
   let openingQuery=supabase.from('daily_cash_openings').select('opening_balance').eq('scope_type',scopeType).eq('currency_code',closingCurrency);
   const scopedOpening=brokerUuid?openingQuery.eq('broker_uuid',brokerUuid):openingQuery.is('broker_uuid',null);
   const openingResult=await scopedOpening.maybeSingle();if(openingResult.error)throw openingResult.error;
   const registeredOpening=openingResult.data?Number(openingResult.data.opening_balance):null;
   if(requestId!==closingLoadSeq.current)return;
   setOpeningRegistered(registeredOpening!==null);setOpeningAmount(registeredOpening!==null?String(registeredOpening):'');
   setClosingOpeningAdjustment(prior.data?{close_date:String(prior.data.close_date),difference:Number(prior.data.difference||0)}:null);
   let opening=0;
   if(current.data){opening=Number(current.data.opening_balance||0);setClosingOpening(String(opening));setClosingCounted(String(current.data.counted_closing??''));setClosingNote(current.data.note||'');setClosingSaved(true);setClosingOpeningLocked(true);}
   else{opening=prior.data?Number(prior.data.counted_closing||0):(registeredOpening??0);setClosingOpening(String(opening));setClosingCounted('');setClosingNote('');setClosingSaved(false);setClosingOpeningLocked(true);}
   let historyQuery=supabase.from('daily_cash_closings').select('id,close_date,currency_code,opening_balance,system_closing,counted_closing,difference,note').eq('scope_type',scopeType).eq('currency_code',closingCurrency).order('close_date',{ascending:false}).limit(30);
   historyQuery=brokerUuid?historyQuery.eq('broker_uuid',brokerUuid):historyQuery.is('broker_uuid',null);
   const history=await historyQuery; if(history.error)throw history.error;
   setClosingHistory((history.data||[]) as {id:number;close_date:string;currency_code:string;opening_balance:number;system_closing:number;counted_closing:number;difference:number;note:string|null}[]);
   let movement=0;
   if(scopeType==='broker'){
    const bid=isEmployee?(assignedBrokerId||closingBrokerId):closingBrokerId;
    const row=await db.getFirstAsync<{amount:number}>(`SELECT COALESCE((SELECT SUM(amount) FROM broker_ledger WHERE broker_id=? AND currency_code=? AND date=?),0)+COALESCE((SELECT SUM(CASE WHEN t.id IS NULL THEN l.amount WHEN t.direction='BUY' THEN ABS(t.afn_amount) ELSE -ABS(t.afn_amount) END) FROM broker_exchange_ledger l LEFT JOIN exchange_transactions t ON t.id=l.exchange_transaction_id WHERE l.broker_id=? AND l.currency_code=? AND l.date=? AND (t.id IS NULL OR l.currency_code=COALESCE(t.counter_currency_code,'AFN'))),0)+COALESCE((SELECT SUM(CASE WHEN p.type='RECEIVE' THEN ABS(l.amount) ELSE -ABS(l.amount) END) FROM broker_payment_ledger l LEFT JOIN payments p ON p.id=l.payment_id WHERE l.broker_id=? AND l.currency_code=? AND l.date=?),0) amount`,bid,closingCurrency,closingDate,bid,closingCurrency,closingDate,bid,closingCurrency,closingDate);
    movement=Number(row?.amount||0);
   }else{
    const row=await db.getFirstAsync<{amount:number}>(`SELECT COALESCE((SELECT SUM(CASE WHEN type='RECEIVE' THEN amount ELSE -amount END) FROM payments WHERE currency_code=? AND date=? AND NOT (COALESCE(broker_id,0)>0 AND COALESCE(note,'') LIKE 'گردش نقدی مشتری %')),0)+COALESCE((SELECT SUM(CASE WHEN currency_code=? THEN CASE WHEN direction='BUY' THEN foreign_amount ELSE -foreign_amount END ELSE 0 END+CASE WHEN COALESCE(counter_currency_code,'AFN')=? AND customer_id IS NULL AND NOT EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=exchange_transactions.id) THEN CASE WHEN direction='BUY' THEN -afn_amount ELSE afn_amount END ELSE 0 END) FROM exchange_transactions WHERE date=? AND (currency_code=? OR COALESCE(counter_currency_code,'AFN')=?)),0)+COALESCE((SELECT SUM(CASE WHEN direction='OUTGOING' THEN CASE WHEN amount>0 THEN amount ELSE payment_amount END ELSE -CASE WHEN payment_amount>0 THEN payment_amount ELSE amount END END) FROM remittances WHERE date=? AND status!='CANCELLED' AND COALESCE(sender_customer_id,0)<=0 AND (direction='OUTGOING' OR status='PAID')),0)+COALESCE((SELECT SUM(fee) FROM remittances WHERE date=? AND fee_currency_code=? AND status='PAID'),0)-COALESCE((SELECT SUM(amount) FROM expenses WHERE date=? AND currency_code=?),0) amount`,closingCurrency,closingDate,closingCurrency,closingCurrency,closingDate,closingCurrency,closingCurrency,closingDate,closingDate,closingCurrency,closingDate,closingCurrency);
    movement=Number(row?.amount||0);
   }
   const balanceBrokerId=isEmployee?(assignedBrokerId||closingBrokerId):closingBrokerId;
   const bookBalance=await getCurrentBalance(scopeType,balanceBrokerId);
   const currentBalance=calculateDailySystemClosing(bookBalance,prior.data?.system_closing,prior.data?.counted_closing);
   if(requestId!==closingLoadSeq.current)return;
   setClosingMovement(movement);setClosingSystem(currentBalance);
  }catch(e){console.warn('daily closing load',e);}
 },[db,isEmployee,assignedBrokerId,closingBrokerId,closingDate,closingCurrency,getCurrentBalance]);
 useEffect(()=>{let active=true;if(!isEmployee){(async()=>{try{const options=await db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM brokers ORDER BY name');if(active)setClosingBrokerOptions(options);}catch{}})();}return()=>{active=false;};},[db,isEmployee]);
 useEffect(()=>{loadClosing();},[loadClosing]);
 const saveOpeningBalance=async()=>{
  if(!supabase||openingBusy||openingRegistered)return;
  const amount=Number(openingAmount.replace(/,/g,''));if(!openingAmount.trim()||!Number.isFinite(amount)){Alert.alert('اطلاعات ناقص','مبلغ افتتاحیه را وارد کنید.');return;}
  setOpeningBusy(true);
  try{
   const scopeType=isEmployee||closingBrokerId>0?'broker':'center';let brokerUuid:string|null=null;
   if(scopeType==='broker'){const link=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',isEmployee?(assignedBrokerId||closingBrokerId):closingBrokerId);brokerUuid=link?.broker_uuid||null;if(!brokerUuid)throw new Error('شناسه مرکزی صراف پیدا نشد؛ ابتدا همگام‌سازی کنید.');}
   const {data:{session}}=await supabase.auth.getSession();if(!session?.user?.id)throw new Error('نشست کاربری معتبر نیست.');
   let q=supabase.from('daily_cash_openings').select('id').eq('scope_type',scopeType).eq('currency_code',closingCurrency);q=brokerUuid?q.eq('broker_uuid',brokerUuid):q.is('broker_uuid',null);
   const ex=await q.maybeSingle();if(ex.error)throw ex.error;if(ex.data)throw new Error('افتتاحیه قبلاً ثبت شده است.');
   const res=await supabase.from('daily_cash_openings').insert({scope_type:scopeType,broker_uuid:brokerUuid,currency_code:closingCurrency,opening_balance:amount,created_by:session.user.id}).select('id').single();if(res.error)throw res.error;
   await loadClosing();setOpeningRegistered(true);setOpeningAmount(String(amount));Alert.alert('ثبت شد','بیلانس افتتاحیه در سرور ثبت و تأیید شد؛ امکان ثبت مجدد ندارد.');
  }catch(e){Alert.alert('خطا',e instanceof Error?e.message:'ثبت افتتاحیه انجام نشد.');}finally{setOpeningBusy(false);}
 };
 const saveDailyClosing=async()=>{
  if(!supabase||closingBusy)return;
  const opening=Number(closingOpening.replace(/,/g,''))||0,counted=Number(closingCounted.replace(/,/g,''));
  if(!openingRegistered){Alert.alert('افتتاحیه ثبت نشده','ابتدا بیلانس افتتاحیه را در بخش مستقل ثبت کنید.');return;}
  if(!isValidLocalDate(closingDate)||!closingCounted.trim()||!Number.isFinite(counted)){Alert.alert('اطلاعات ناقص','تاریخ معتبر و موجودی شمارش‌شده را درست وارد کنید.');return;}
  setClosingBusy(true);
  try{
   const scopeType=isEmployee||closingBrokerId>0?'broker':'center';
   let brokerUuid:string|null=null;
   if(scopeType==='broker'){const link=await db.getFirstAsync<{broker_uuid:string}>('SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?',isEmployee?(assignedBrokerId||closingBrokerId):closingBrokerId);brokerUuid=link?.broker_uuid||null;if(!brokerUuid)throw new Error('شناسه مرکزی صراف پیدا نشد؛ ابتدا همگام‌سازی کنید.');}
   const {data:{session}}=await supabase.auth.getSession();if(!session?.user?.id)throw new Error('نشست کاربری معتبر نیست.');
   let priorQuery=supabase.from('daily_cash_closings').select('system_closing,counted_closing').lt('close_date',closingDate).eq('scope_type',scopeType).eq('currency_code',closingCurrency).order('close_date',{ascending:false}).limit(1);
   priorQuery=brokerUuid?priorQuery.eq('broker_uuid',brokerUuid):priorQuery.is('broker_uuid',null);
   const prior=await priorQuery.maybeSingle();if(prior.error)throw prior.error;
   const bookBalance=await getCurrentBalance(scopeType,isEmployee?(assignedBrokerId||closingBrokerId):closingBrokerId);
   const currentBalance=calculateDailySystemClosing(bookBalance,prior.data?.system_closing,prior.data?.counted_closing);
   setClosingSystem(currentBalance);
   const payload={close_date:closingDate,scope_type:scopeType,broker_uuid:brokerUuid,currency_code:closingCurrency,opening_balance:opening,system_closing:currentBalance,counted_closing:counted,difference:counted-currentBalance,note:closingNote.trim(),created_by:session.user.id,updated_at:new Date().toISOString()};
   let q=supabase.from('daily_cash_closings').select('id,created_by').eq('close_date',closingDate).eq('scope_type',scopeType).eq('currency_code',closingCurrency);q=brokerUuid?q.eq('broker_uuid',brokerUuid):q.is('broker_uuid',null);
   const existing=await q.maybeSingle();if(existing.error)throw existing.error;
   const saved=existing.data?await supabase.from('daily_cash_closings').update({...payload,created_by:existing.data.created_by}).eq('id',existing.data.id).select('id').single():await supabase.from('daily_cash_closings').insert(payload).select('id').single();
   if(saved.error)throw saved.error;setClosingSaved(true);setClosingOpeningLocked(true);await loadClosing();Alert.alert('ثبت شد','بستن حساب روز در سرور ذخیره شد.');
  }catch(e){Alert.alert('خطا در بستن حساب',e instanceof Error?e.message:'ذخیره‌سازی انجام نشد.');}finally{setClosingBusy(false);}
 };
 const total=(list:BalanceLine[],code:string)=>list.find(x=>x.currency_code===code)?.amount||0;
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title="بیلانس و موجودی" titleStyle={styles.appbarTitle}/><Appbar.Action icon="information-outline" accessibilityLabel="معلومات بیلانس" onPress={()=>Alert.alert("بیلانس و موجودی","این صفحه نقدینهٔ خالص مدیر و ماندهٔ حساب تمام مشتریان و صراف‌ها را به تفکیک ارز نشان می‌دهد. گزارش اشتراکی شامل هر سه بخش است.")} iconColor={colors.text}/><Appbar.Action icon="refresh" onPress={()=>refreshWithCloud(load,syncNow)} iconColor={colors.text}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:16,paddingBottom:40}}>
   {isEmployee?<View style={{gap:12}}>
    {showManagerData&&<Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:16,borderWidth:1,borderColor:colors.outline}}>
     <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}><Text variant="titleMedium" style={{color:colors.text,textAlign:'right'}}>بیلانس مرکز</Text><Appbar.Action icon={centerExpanded?'chevron-up':'chevron-down'} onPress={()=>setCenterExpanded(v=>!v)} iconColor={colors.text}/></View>
     {centerExpanded&&<><Text style={{color:colors.muted,textAlign:'right',marginTop:4}}>همان بیلانس مرکز که در برنامه مدیر نمایش داده می‌شود.</Text>
     <View style={styles.balanceGrid}>{currencies.map(code=>{const v=total(centerCash,code);return <Surface key={code} style={styles.balanceTile}><Text style={styles.balanceCurrency}>{currencyFa(code)}</Text><Text style={[styles.balanceValue,{color:v<0?'#FF9B9B':'#70DDB6'}]}>{money(v)}</Text></Surface>;})}</View></>}
    </Surface>}
    <Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:16,borderWidth:1,borderColor:colors.outline}}>
     <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}><View style={{flexDirection:'row-reverse',alignItems:'center'}}><Text variant="titleMedium" style={{color:colors.text,textAlign:'right'}}>بیلانس نقد</Text><DescriptionInfoButton title="بیلانس نقد" description="موجودی نقد ثبت‌شده را به تفکیک ارز نشان می‌دهد. حواله‌های پرداخت‌نشده در این محاسبه شامل نمی‌شوند."/></View><Appbar.Action icon={personalExpanded?'chevron-up':'chevron-down'} onPress={()=>setPersonalExpanded(v=>!v)} iconColor={colors.text}/></View>
     {personalExpanded&&<>
     {!!personalCashError&&<Text style={{color:'#FF9B9B',textAlign:'right'}}>{personalCashError}</Text>}
     <View style={styles.balanceGrid}>{currencies.map(code=>{const v=total(personalCash,code);return <Surface key={code} style={styles.balanceTile}><Text style={styles.balanceCurrency}>{currencyFa(code)}</Text><Text style={[styles.balanceValue,{color:v<0?'#FF9B9B':v>0?'#70DDB6':colors.text}]}>{money(v)}</Text><Text style={styles.balanceMeaning}>{v<0?'کسری نقدینه':v>0?'موجودی نقد':'صفر'}</Text></Surface>;})}</View>
     <Text style={{color:colors.text,textAlign:'right',fontWeight:'700',marginTop:14}}>مصارف همین صراف (کسرشده از نقدینه)</Text>
     <View style={styles.balanceGrid}>{currencies.map(code=>{const v=total(brokerExpenseRows,code);return <Surface key={'broker-expense-'+code} style={styles.balanceTile}><Text style={styles.balanceCurrency}>{currencyFa(code)}</Text><Text style={styles.balanceValue}>{money(v)}</Text><Text style={styles.balanceMeaning}>مجموع مصارف</Text></Surface>;})}</View>
     {!brokerExpenseRows.some(x=>Number(x.amount)!==0)&&<Text style={{color:colors.muted,textAlign:'right'}}>برای این صراف مصرفی ثبت نشده است.</Text>}</>}
    </Surface>
   </View>:<Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:16,borderWidth:1,borderColor:colors.outline}}>
    <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}><View style={{flexDirection:'row-reverse',alignItems:'center'}}><Text variant="titleMedium" style={{color:colors.text,textAlign:'right'}}>بیلانس مدیر • نقدینهٔ خالص</Text><DescriptionInfoButton title="بیلانس مدیر • نقدینهٔ خالص" description="بر اساس دریافت و پرداخت نقدی، خرید و فروش ارز و مصارف ثبت‌شده. حواله‌های متصل به مشتری فقط در حساب مشتری و حواله‌های عمومی در نقدینه محاسبه می‌شوند."/></View><Appbar.Action icon={managerBalanceExpanded?'chevron-up':'chevron-down'} onPress={()=>setManagerBalanceExpanded(v=>!v)} iconColor={colors.text}/></View>
    {managerBalanceExpanded&&<>
    <Text style={{color:colors.muted,textAlign:'right',fontSize:11,marginTop:4}}>برای دیدن معاملات تشکیل‌دهندهٔ بیلانس، روی ارز موردنظر بزنید.</Text>
    <View style={styles.balanceGrid}>{currencies.map(code=>{const v=total(cash,code);return <Pressable key={code} accessibilityRole="button" accessibilityLabel={'نمایش معاملات نقدینه خالص '+currencyFa(code)} onPress={()=>openBalanceDetail('center',0,code,'نقدینه خالص مدیر',v)} style={({pressed})=>[styles.balanceTile,{opacity:pressed?0.72:1}]}><Text style={styles.balanceCurrency}>{currencyFa(code)}</Text><Text style={[styles.balanceValue,{color:v<0?'#FF9B9B':'#70DDB6'}]}>{money(v)}</Text><Text style={{color:colors.secondary,textAlign:'center',fontSize:10,marginTop:4}}>نمایش معاملات</Text></Pressable>;})}</View></>}
   </Surface>}
   <Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:16,borderWidth:1,borderColor:colors.outline,marginBottom:14,gap:10}}>
    <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}>
     <View style={{flexDirection:'row-reverse',alignItems:'center',gap:4}}><Text style={{color:colors.text,fontWeight:'800'}}>حواله‌های پرداخت‌نشده</Text><DescriptionInfoButton title="حواله‌های پرداخت‌نشده" description="این حواله‌ها هنوز پرداخت نشده‌اند و در بیلانس نقدینه حساب نمی‌شوند. پس از ثبت پرداخت، از این فهرست خارج شده و اثرشان در بیلانس ثبت‌شده محاسبه می‌شود."/></View>
     <View style={{flexDirection:'row-reverse',alignItems:'center',gap:4}}><Chip compact>{pendingRemittances.length} حواله</Chip><Appbar.Action icon={pendingRemittancesExpanded?'chevron-up':'chevron-down'} onPress={()=>setPendingRemittancesExpanded(v=>!v)} iconColor={colors.text}/></View>
    </View>
    {pendingRemittancesExpanded&&<>
     {pendingRemittancesError?<Text style={{color:'#FF9B9B',textAlign:'right'}}>{pendingRemittancesError}</Text>:pendingRemittances.length===0?<Text style={styles.customerMeta}>حوالهٔ پرداخت‌نشده‌ای وجود ندارد.</Text>:pendingRemittances.map(r=><View key={String(r.remittance_id)} style={{backgroundColor:colors.surface2,borderRadius:12,padding:11,marginTop:6,gap:4}}>
      <View style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center'}}><Text style={{color:colors.text,fontWeight:'700',textAlign:'right'}}>حواله #{r.tracking_number||r.remittance_id}</Text><Text style={{color:colors.secondary,fontWeight:'700'}}>{money(Number(r.amount)||0)} {r.currency_code}</Text></View>
      <Text style={styles.customerMeta}>{r.direction==='OUTGOING'?'ارسالی':'دریافتی'} • {r.sender_name||'—'} ← {r.receiver_name||'—'}</Text>
      <Text style={styles.customerMeta}>{r.date||''}{r.payer_party_name?' • پرداخت‌کننده: '+r.payer_party_name:''}</Text>
     </View>)}
    </>}
   </Surface>
   <Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:16,borderWidth:1,borderColor:colors.outline,marginBottom:14,gap:10}}>
    <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}>
     <Text variant="titleMedium" style={{color:colors.text,textAlign:'right'}}>ثبت بیلانس افتتاحیه</Text>
     <Appbar.Action icon={openingExpanded?'chevron-up':'chevron-down'} onPress={()=>setOpeningExpanded(v=>!v)} iconColor={colors.text} accessibilityLabel={openingExpanded?'کوچک‌کردن بخش افتتاحیه':'بازکردن بخش افتتاحیه'}/>
    </View>
    {openingExpanded&&<>
    <Text style={styles.customerMeta}>افتتاحیه فقط یک‌بار برای هر حساب و ارز ثبت می‌شود. موجودی واقعی را در پایان روز وارد کنید.</Text>
    {!isEmployee&&<View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6}}><Chip selected={closingBrokerId===0} onPress={()=>setClosingBrokerId(0)}>مرکز</Chip>{closingBrokerOptions.map(x=><Chip key={'opening-'+x.id} selected={closingBrokerId===x.id} onPress={()=>setClosingBrokerId(x.id)}>{x.name}</Chip>)}</View>}
    {isEmployee&&<Text style={styles.customerMeta}>حساب صراف تعیین‌شده</Text>}
    <View style={styles.currencyChoices}>{currencies.map(code=><Chip key={'opening-'+code} selected={closingCurrency===code} onPress={()=>setClosingCurrency(code)}>{code}</Chip>)}</View>
    <Text style={styles.customerMeta}>حساب انتخاب‌شده: {isEmployee?'صراف تعیین‌شده':closingBrokerId===0?'مرکز':closingBrokerOptions.find(x=>x.id===closingBrokerId)?.name||'صراف'} • {currencyFa(closingCurrency)}</Text>
    <TextInput mode="outlined" label="مبلغ بیلانس افتتاحیه" value={openingAmount} onChangeText={setOpeningAmount} keyboardType="decimal-pad" editable={!openingRegistered} style={styles.formInput}/>
    {openingRegistered&&<Text style={{color:colors.secondary,textAlign:'right'}}>افتتاحیه این حساب و ارز قبلاً ثبت شده و قابل ثبت مجدد نیست.</Text>}
    <Button mode="contained" icon="content-save" loading={openingBusy} disabled={openingBusy||openingRegistered||!openingAmount.trim()} onPress={saveOpeningBalance}>ثبت افتتاحیه</Button>
    </>}
   </Surface>
   <Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:14,borderWidth:1,borderColor:colors.outline,marginBottom:14}}>
    <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}>
     <Text variant="titleMedium" style={{color:colors.text,textAlign:'right'}}>بستن حساب روز</Text>
     <Appbar.Action icon={closingExpanded?'chevron-up':'chevron-down'} onPress={()=>setClosingExpanded(v=>!v)} iconColor={colors.text} accessibilityLabel={closingExpanded?'کوچک‌کردن بستن حساب روزانه':'بازکردن بستن حساب روزانه'}/>
    </View>
    {closingExpanded&&<>
     <Text style={[styles.customerMeta,{marginTop:4}]}>بیلانس افتتاحیه، اختتامیهٔ سیستم و موجودی واقعی را ثبت کنید؛ اختلاف خودکار محاسبه و در سرور ذخیره می‌شود.</Text>
     {!isEmployee&&<View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6,marginTop:10}}><Chip selected={closingBrokerId===0} onPress={()=>setClosingBrokerId(0)}>مرکز</Chip>{closingBrokerOptions.map(x=><Chip key={x.id} selected={closingBrokerId===x.id} onPress={()=>setClosingBrokerId(x.id)}>{x.name}</Chip>)}</View>}
     {isEmployee&&<Text style={[styles.customerMeta,{marginTop:8}]}>حساب صراف تعیین‌شده</Text>}
     <TextInput mode="outlined" label="تاریخ بستن (YYYY-MM-DD)" value={closingDate} onChangeText={setClosingDate} style={styles.formInput}/>
     <View style={styles.currencyChoices}>{currencies.map(code=><Chip key={code} selected={closingCurrency===code} onPress={()=>setClosingCurrency(code)}>{code}</Chip>)}</View>
     <Text style={styles.customerMeta}>بیلانس افتتاحیهٔ روز (از ثبت مستقل): {money(Number(closingOpening)||0)} {currencyFa(closingCurrency)}</Text>
     {closingOpeningAdjustment&&<Text style={[styles.customerMeta,{marginBottom:8}]}>تعدیل موجودی از تاریخ {closingOpeningAdjustment.close_date}: {closingOpeningAdjustment.difference<0?'کسر':'افزایش'} {Math.abs(closingOpeningAdjustment.difference).toLocaleString('en-US',{maximumFractionDigits:2})} {closingCurrency}؛ این تعدیل فوراً در بیلانس‌ها اعمال شده و دوباره به افتتاحیه اضافه نمی‌شود.</Text>}
     <View style={{backgroundColor:colors.surface2,borderRadius:12,padding:10,marginVertical:8}}><Text style={styles.customerMeta}>بیلانس اختتامیهٔ سیستم</Text><Text style={{color:colors.secondary,textAlign:'right',fontWeight:'700',fontSize:18}}>{closingSystem.toLocaleString('en-US',{maximumFractionDigits:2})} {currencyFa(closingCurrency)}</Text><Text style={styles.customerMeta}>اختلاف با موجودی فعلی: {closingCounted.trim()&&Number.isFinite(Number(closingCounted.replace(/,/g,'')))?(Number(closingCounted.replace(/,/g,''))-closingSystem).toLocaleString('en-US',{maximumFractionDigits:2}):'—'} {currencyFa(closingCurrency)}</Text></View>
     <TextInput mode="outlined" label="موجودی واقعی شمارش‌شده" value={closingCounted} onChangeText={setClosingCounted} keyboardType="decimal-pad" style={styles.formInput}/>
     <TextInput mode="outlined" label="یادداشت (اختیاری)" value={closingNote} onChangeText={setClosingNote} style={styles.formInput}/>
     <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',marginTop:6}}><Text style={styles.customerMeta}>{closingSaved?'برای این تاریخ و ارز قبلاً ثبت شده':'ثبت جدید'}</Text><Button mode="contained" onPress={saveDailyClosing} loading={closingBusy} disabled={closingBusy||!closingCounted.trim()}>ثبت بستن حساب</Button></View>
     <Divider style={{marginVertical:12,backgroundColor:colors.outline}}/>
     <Text variant="titleSmall" style={{color:colors.text,textAlign:'right',marginBottom:8}}>نتیجه بستن حساب‌های روزانه</Text>
     {closingHistory.length===0?<Text style={styles.customerMeta}>هنوز بستن حسابی برای این حساب و ارز ثبت نشده است.</Text>:closingHistory.map(item=><View key={item.id} style={{backgroundColor:colors.surface2,borderRadius:10,padding:10,marginBottom:8}}>
      <Text style={{color:colors.text,textAlign:'right',fontWeight:'700'}}>{item.close_date} • {currencyFa(item.currency_code)}</Text>
      <Text style={styles.customerMeta}>افتتاحیه: {Number(item.opening_balance||0).toLocaleString('en-US')}  |  اختتامیه سیستم: {Number(item.system_closing||0).toLocaleString('en-US')}</Text>
      <Text style={styles.customerMeta}>موجودی واقعی: {Number(item.counted_closing||0).toLocaleString('en-US')}  |  تفاوت: {Number(item.difference||0).toLocaleString('en-US')} {currencyFa(item.currency_code)}</Text>
      {Number(item.difference||0)!==0?<Text style={styles.customerMeta}>تعدیل افتتاحیه روز بعد: {Number(item.difference)<0?'کسر':'افزایش'} {Math.abs(Number(item.difference)).toLocaleString('en-US',{maximumFractionDigits:2})} {currencyFa(item.currency_code)}</Text>:null}
      {item.note?<Text style={styles.customerMeta}>یادداشت: {item.note}</Text>:null}
     </View>)}
    </>}
   </Surface>
   <Surface style={{backgroundColor:colors.surface2,borderRadius:16,padding:13,marginTop:16,borderWidth:1,borderColor:colors.outline}}><Text variant="titleMedium" style={{color:colors.text,textAlign:'right'}}>مصارف کسرشده از نقدینه</Text><Text style={[styles.customerMeta,{marginTop:4}]}>مصارف ثبت‌شده در محاسبهٔ نقدینه از موجودی هر ارز کم شده‌اند.</Text>{(isEmployee?brokerExpenseRows:expenseRows).length===0?<Text style={[styles.customerMeta,{marginTop:8}]}>مصرفی ثبت نشده است.</Text>:(isEmployee?brokerExpenseRows:expenseRows).map(x=><View key={x.currency_code} style={[styles.entryRow,{paddingVertical:7}]}><Text style={{color:'#FF9B9B',fontWeight:'700'}}>- {money(x.amount)} {currencyFa(x.currency_code)}</Text><Text style={styles.customerMeta}>{x.currency_code}</Text></View>)}</Surface>
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>طلب‌ها و بدهی‌های مشتریان</Text><View style={{flexDirection:'row-reverse',alignItems:'center',gap:6}}><Chip compact>{customerRows.length} مورد</Chip><Appbar.Action icon={customerRowsExpanded?'chevron-up':'chevron-down'} onPress={()=>setCustomerRowsExpanded(v=>!v)} iconColor={colors.text}/></View></View>
   <Text style={[styles.customerMeta,{marginBottom:8}]}>بدهکاری و بستانکاری دستی نیز در همین حساب مشتری جمع می‌شود؛ این گردش‌ها نقدینهٔ صندوق را تغییر نمی‌دهند مگر آن‌که دریافت یا پرداخت واقعی جداگانه ثبت شود.</Text>
   {customerRowsExpanded&&(customerRows.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>ماندهٔ حساب مشتریان صفر است.</Text></Surface>:customerRows.map((x,i)=><Card key={x.id+'-'+x.currency_code} style={styles.entryCard} onPress={()=>openBalanceDetail('customer',x.id,x.currency_code,x.name,x.balance)}><Card.Content style={styles.entryRow}>
    <View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{x.name}</Text><Text style={styles.customerMeta}>{x.balance<0?'مشتری به ما بدهکار است':'ما به مشتری بدهکار هستیم'}</Text></View>
    <Text style={{fontWeight:'700',color:x.balance<0?'#FF9B9B':'#70DDB6'}}>{money(Math.abs(x.balance))} {currencyFa(x.currency_code)}</Text>
   </Card.Content></Card>))}
   <View style={styles.customerSummary}><Text variant="titleMedium" style={styles.summaryTitle}>حساب صراف‌ها</Text><View style={{flexDirection:'row-reverse',alignItems:'center',gap:6}}><Chip compact>{brokerRows.length} مورد</Chip><Appbar.Action icon={brokerRowsExpanded?'chevron-up':'chevron-down'} onPress={()=>setBrokerRowsExpanded(v=>!v)} iconColor={colors.text}/></View></View>
   <Text style={[styles.customerMeta,{marginBottom:8}]}>طلب و بدهی هر صراف به تفکیک ارز؛ برای مشاهدهٔ جزئیات، حساب را لمس کنید.</Text>
   {brokerRowsExpanded&&(brokerRows.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>ماندهٔ حساب صراف‌ها صفر است.</Text></Surface>:brokerRows.map(x=><Card key={x.id+'-'+x.currency_code} style={styles.entryCard} onPress={()=>openBalanceDetail('broker',x.id,x.currency_code,x.name,x.balance)}><Card.Content style={styles.entryRow}>
    <View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{x.name}</Text><Text style={styles.customerMeta}>{x.balance>0?'بدهی ما':x.balance<0?'طلب ما':'تسویه'}</Text></View>
    <Text style={{fontWeight:'700',color:x.balance>0?'#FF9B9B':'#70DDB6'}}>{money(Math.abs(x.balance))} {currencyFa(x.currency_code)}</Text>
   </Card.Content></Card>))}
   <Button mode="outlined" icon="refresh" onPress={()=>refreshWithCloud(load,syncNow)} loading={loading} style={{marginTop:18}}>به‌روزرسانی بیلانس از سرور</Button>
  </ScrollView>
  <Portal><Dialog visible={selectedBalance!==null} onDismiss={()=>setSelectedBalance(null)} style={styles.dialog}>
   <Dialog.Title style={styles.dialogTitle}>گردش حساب {selectedBalance?.name}</Dialog.Title>
   <Dialog.Content>
    <Text style={styles.customerMeta}>مانده: {selectedBalance?money(selectedBalance.balance)+' '+currencyFa(selectedBalance.currency_code):''}</Text>
    <ScrollView style={{maxHeight:340}}>
     {balanceDetailsError?<Text style={{color:'#FF9B9B',textAlign:'right'}}>{balanceDetailsError}</Text>:balanceDetails.length===0?<Text style={styles.customerMeta}>جزئیاتی برای نمایش وجود ندارد.</Text>:balanceDetails.map((x,i)=><View key={i} style={{paddingVertical:8,borderBottomWidth:1,borderBottomColor:colors.outline}}>
      <Text style={styles.customerName}>{x.description||'گردش حساب'}</Text>
      <Text style={styles.customerMeta}>{dateBoth(x.date)} • {currencyFa(x.currency_code)}</Text>
      <Text style={{color:x.amount<0?'#FF9B9B':'#70DDB6',textAlign:'right'}}>{money(x.amount)} {currencyFa(x.currency_code)}</Text>
     </View>)}
    </ScrollView>
   </Dialog.Content>
   <Dialog.Actions>
    {!isEmployee&&<View style={{width:'100%',gap:8}}>
     <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:8}}>
      <Button compact mode="outlined" icon="share-variant" onPress={()=>shareSelectedBalance('text')}>ارسال متنی</Button>
      <Button compact mode="outlined" icon="file-pdf-box" onPress={()=>shareSelectedBalance('pdf')}>PDF</Button>
      <Button compact mode="outlined" icon="file-excel" onPress={()=>shareSelectedBalance('excel')}>اکسل</Button>
     </View>
     <Button onPress={()=>setSelectedBalance(null)}>برگشت</Button>
    </View>}
    {isEmployee&&<Button onPress={()=>setSelectedBalance(null)}>برگشت</Button>}
   </Dialog.Actions>
  </Dialog>
  <Dialog visible={transferOpen} onDismiss={()=>!transferSaving&&setTransferOpen(false)} style={styles.dialog}>
   <Dialog.Title style={styles.dialogTitle}>انتقال بین حساب‌ها</Dialog.Title>
   <Dialog.Content>
    <Text style={styles.customerMeta}>نوع حساب</Text>
    <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:7,marginVertical:8}}>
     <Chip selected={transferKind==='customer'} onPress={async()=>{setTransferKind('customer');const rows=await db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM customers ORDER BY name COLLATE NOCASE');setTransferParties(rows);setTransferFrom(0);setTransferTo(0);}}>مشتری به مشتری</Chip>
     <Chip selected={transferKind==='broker'} onPress={async()=>{setTransferKind('broker');const rows=await db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM brokers ORDER BY name COLLATE NOCASE');setTransferParties(rows);setTransferFrom(0);setTransferTo(0);}}>صراف به صراف</Chip>
    </View>
    <Text style={styles.customerMeta}>حساب مبدا</Text>
    <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6,marginVertical:7}}>
     {transferParties.map(p=><Chip key={'f'+p.id} selected={transferFrom===p.id} onPress={()=>setTransferFrom(p.id)}>{p.name}</Chip>)}
    </View>
    <Text style={styles.customerMeta}>حساب مقصد</Text>
    <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6,marginVertical:7}}>
     {transferParties.filter(p=>p.id!==transferFrom).map(p=><Chip key={'t'+p.id} selected={transferTo===p.id} onPress={()=>setTransferTo(p.id)}>{p.name}</Chip>)}
    </View>
    <Text style={styles.customerMeta}>ارز انتقال</Text>
    <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6,marginVertical:7}}>
     {currencies.map(c=><Chip key={c} selected={transferCurrency===c} onPress={()=>setTransferCurrency(c)}>{c}</Chip>)}
    </View>
    <TextInput mode="outlined" label="مبلغ انتقال" value={transferAmount} onChangeText={setTransferAmount} keyboardType="decimal-pad" style={styles.formInput}/>
    <TextInput mode="outlined" label="یادداشت (اختیاری)" value={transferNote} onChangeText={setTransferNote} style={styles.formInput}/>
    <Text style={styles.customerMeta}>این انتقال فقط حساب دو طرف را تغییر می‌دهد و به نقدینهٔ صندوق اضافه یا از آن کم نمی‌کند.</Text>
   </Dialog.Content>
   <Dialog.Actions><Button disabled={transferSaving} onPress={()=>setTransferOpen(false)}>انصراف</Button><Button loading={transferSaving} disabled={transferSaving} onPress={saveTransfer}>ثبت انتقال</Button></Dialog.Actions>
  </Dialog></Portal>
 </View>;
}
type AuditRow = { id:number|string; table_name:string; operation:string; record_id:string|null; details:string|null; created_at:string|null; actor_name?:string|null; actor_user_id?:string|null; broker_uuid?:string|null; record_payload?:Record<string,unknown>|null; old_payload?:Record<string,unknown>|null; new_payload?:Record<string,unknown>|null };


type DueReminderRow={id:string;kind:'customer'|'remittance';title:string;due_date:string;detail:string};
function DueRemindersScreen({onBack,isEmployee=false,currentUserId=null,assignedBrokerId=null,showManagerData=true}:{onBack:()=>void;isEmployee?:boolean;currentUserId?:string|null;assignedBrokerId?:number|null;showManagerData?:boolean}){
 const syncNow=useContext(CloudSyncContext);
 const db=useSQLiteContext();
 const [rows,setRows]=useState<DueReminderRow[]>([]);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const load=useCallback(async()=>{
  setBusy(true);setMessage('');
  try{
   const customerSql=`SELECT CAST(id AS TEXT) id,'customer' kind,name title,due_date,COALESCE(phone,'') detail FROM customers WHERE due_date IS NOT NULL AND TRIM(due_date)<>'' ${isEmployee?'AND owner_user_id=?':''}`;
   const customerRows=await db.getAllAsync<DueReminderRow>(customerSql,...(isEmployee?[currentUserId||'']:[]));
   const remittanceSql=`SELECT CAST(id AS TEXT) id,'remittance' kind,('حواله شماره '||tracking_number) title,due_date,(COALESCE(receiver_name,'')||' • '||COALESCE(sender_name,'')) detail FROM remittances WHERE due_date IS NOT NULL AND TRIM(due_date)<>'' AND status='PENDING' ${isEmployee?'AND (created_by_user_id=? OR broker_id=? OR forwarded_broker_id=?)':''}`;
   const remittanceRows=await db.getAllAsync<DueReminderRow>(remittanceSql,...(isEmployee?[currentUserId||'',assignedBrokerId||0,assignedBrokerId||0]:[]));
   const merged=[...customerRows,...remittanceRows].sort((a,b)=>a.due_date.localeCompare(b.due_date));
   setRows(merged);
  }catch(e){setMessage('خواندن سررسیدها ناموفق بود: '+(e instanceof Error?e.message:'خطای نامشخص'));}
  finally{setBusy(false);}
 },[db,isEmployee,currentUserId,assignedBrokerId,showManagerData]);
 useEffect(()=>{load();const timer=setInterval(()=>{if(AppState.currentState==='active')load();},10000);return()=>clearInterval(timer);},[load]);
 const enableReminders=async()=>{
  setBusy(true);setMessage('');
  try{
   if(Platform.OS==='android')await Notifications.setNotificationChannelAsync('due-reminders',{name:'یادآوری سررسید',importance:Notifications.AndroidImportance.HIGH,vibrationPattern:[0,250,250,250]});
   let permission=await Notifications.getPermissionsAsync();
   if(permission.status!=='granted')permission=await Notifications.requestPermissionsAsync();
   if(permission.status!=='granted'){setMessage('اجازهٔ اعلان‌ها داده نشد. از تنظیمات گوشی، اعلان‌های حساب‌کتاب را فعال کنید.');return;}
   const scheduled=await Notifications.getAllScheduledNotificationsAsync();
   for(const item of scheduled){if(item.content.data?.tag==='hesabketab_due')await Notifications.cancelScheduledNotificationAsync(item.identifier);}
   const now=new Date();let count=0;
   for(const row of rows){
    if(count>=60)break;
    const match=row.due_date.slice(0,10).match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!match)continue;
    const trigger=new Date(Number(match[1]),Number(match[2])-1,Number(match[3]),9,0,0);
    if(trigger.getTime()<=now.getTime()){
     if(row.due_date.slice(0,10)!==today())continue;
     trigger.setTime(now.getTime()+60000);
    }
    await Notifications.scheduleNotificationAsync({content:{title:tr(row.kind==='customer'?'سررسید بدهی مشتری':'سررسید حواله') as string,body:row.title+' • '+dateBoth(row.due_date.slice(0,10)),sound:true,data:{tag:'hesabketab_due',kind:row.kind,id:row.id}},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:trigger,channelId:'due-reminders'}});
    count++;
   }
   setMessage(activeLanguage==='en'?count+' reminders have been scheduled on this phone. Refresh this section to schedule new reminders.':count+' یادآوری روی همین گوشی تنظیم شد. برای یادآوری‌های جدید، این بخش را دوباره بروزرسانی کنید.');
  }catch(e){setMessage('تنظیم یادآوری ناموفق بود: '+(e instanceof Error?e.message:'خطای نامشخص'));}
  finally{setBusy(false);}
 };
 const deleteDueReminder=(row:DueReminderRow)=>{
  Alert.alert('حذف سررسید','فقط تاریخ سررسید و یادآوری آن حذف می‌شود؛ اطلاعات مشتری یا حواله حذف نخواهد شد.',[
   {text:'انصراف',style:'cancel'},
   {text:'حذف سررسید',style:'destructive',onPress:async()=>{
    if(busy)return;
    setBusy(true);setMessage('');
    try{
     if(row.kind==='customer'){
      await db.runAsync('UPDATE customers SET due_date=NULL WHERE id=?'+(isEmployee?' AND owner_user_id=?':''),...(isEmployee?[Number(row.id),currentUserId||'']:[Number(row.id)]));
     }else{
      await db.runAsync('UPDATE remittances SET due_date=NULL WHERE id=?'+(isEmployee?' AND (created_by_user_id=? OR broker_id=? OR forwarded_broker_id=?)':''),...(isEmployee?[Number(row.id),currentUserId||'',assignedBrokerId||0,assignedBrokerId||0]:[Number(row.id)]));
     }
     const scheduled=await Notifications.getAllScheduledNotificationsAsync();
     for(const item of scheduled){if(item.content.data?.tag==='hesabketab_due'&&item.content.data?.kind===row.kind&&String(item.content.data?.id)===row.id)await Notifications.cancelScheduledNotificationAsync(item.identifier);}
     await load();
     setMessage('تاریخ سررسید حذف شد. خودِ اطلاعات مشتری یا حواله محفوظ است.');
    }catch(e){setMessage('حذف سررسید ناموفق بود: '+(e instanceof Error?e.message:'خطای نامشخص'));}
    finally{setBusy(false);}
   }}
  ]);
 };
 const overdue=rows.filter(x=>x.due_date.slice(0,10)<today());
 const upcoming=rows.filter(x=>x.due_date.slice(0,10)>=today());
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.Content title="یادآوری سررسید" titleStyle={styles.appbarTitle}/><Appbar.Action icon="refresh" onPress={()=>refreshWithCloud(load,syncNow)} iconColor={colors.text}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:16,paddingBottom:40,gap:12}}>
   <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',gap:8}}>
    <Text style={{color:colors.muted,fontSize:12}}>{'سررسیدهای خودم • '+rows.length+' مورد'}</Text>
    <Button compact mode="outlined" icon="bell-ring" loading={busy} disabled={busy||rows.length===0} onPress={enableReminders}>تنظیم اعلان</Button>
   </View>
   {!!message&&<Text style={{color:colors.secondary,textAlign:'right',lineHeight:22}}>{message}</Text>}
   {rows.length===0&&!busy?<Surface style={styles.empty}><Text style={styles.emptyText}>سررسید ثبت‌شده‌ای پیدا نشد. برای مشتری تاریخ سررسید و برای حواله تاریخ سررسید تعیین کنید.</Text></Surface>:rows.map(row=><Card key={row.kind+'-'+row.id} style={styles.entryCard}><Card.Content style={{gap:5}}>
    <View style={{flexDirection:'row-reverse',justifyContent:'space-between',alignItems:'center',gap:8}}><Text style={styles.customerName}>{row.title}</Text><Chip compact>{row.kind==='customer'?'بدهی مشتری':'حواله'}</Chip></View>
    <Text style={styles.customerMeta}>سررسید: {dateBoth(row.due_date.slice(0,10))}</Text>
    {!!row.detail&&<Text style={styles.customerMeta}>{row.detail}</Text>}
    <Text style={{color:row.due_date.slice(0,10)<today()?colors.orange:colors.secondary,textAlign:'right',fontSize:12}}>{row.due_date.slice(0,10)<today()?'سررسید گذشته است':row.due_date.slice(0,10)===today()?'سررسید امروز است':'در انتظار سررسید'}</Text>
    <View style={{flexDirection:'row-reverse',justifyContent:'flex-start'}}><Button compact icon="calendar-remove" textColor={colors.orange} disabled={busy} onPress={()=>deleteDueReminder(row)}>حذف سررسید</Button></View>
   </Card.Content></Card>)}
  </ScrollView>
 </View>;
}


function ActivityScreen({onBack,isEmployee=false,currentUserId=null,assignedBrokerId=null,showManagerData=true}:{onBack:()=>void;isEmployee?:boolean;currentUserId?:string|null;assignedBrokerId?:number|null;showManagerData?:boolean}) {
 const syncNow=useContext(CloudSyncContext);
 const db=useSQLiteContext();
 const [rows,setRows]=useState<AuditRow[]>([]);
 const [query,setQuery]=useState('');
 const [filter,setFilter]=useState('همه');
 const [loadError,setLoadError]=useState('');
 const [selectedActivity,setSelectedActivity]=useState<AuditRow|null>(null);
 const load=useCallback(async()=>{
   if(supabase){
    const {data,error}=await supabase.from('activity_logs')
     .select('id,source_table,local_id,operation,details,actor_name,actor_user_id,broker_uuid,record_payload,old_payload,new_payload,created_at')
     .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(500);
    if(!error&&data){
     setRows(data.map((r:any)=>({id:String(r.id),table_name:r.source_table,operation:r.operation,record_id:r.local_id,details:r.details,created_at:r.created_at,actor_name:r.actor_name,actor_user_id:r.actor_user_id,broker_uuid:r.broker_uuid,record_payload:r.record_payload,old_payload:r.old_payload,new_payload:r.new_payload})));
     setLoadError('');
     return;
    }
    setLoadError('خواندن تاریخچهٔ مرکزی ناموفق بود؛ فعلاً تاریخچهٔ همین گوشی نمایش داده می‌شود. '+(error?.message||''));
   }else{
    setLoadError('اتصال سرور در دسترس نیست؛ تاریخچهٔ همین گوشی نمایش داده می‌شود.');
   }
   const local=await db.getAllAsync<AuditRow>(`SELECT id,table_name,operation,record_id,details,created_at FROM audit_logs
    WHERE (?=1 OR (table_name='customers' AND record_id IN (SELECT CAST(id AS TEXT) FROM customers WHERE owner_user_id=?))
    OR (table_name='expenses' AND record_id IN (SELECT CAST(id AS TEXT) FROM expenses WHERE owner_user_id=?))
    OR (table_name='brokers' AND record_id=CAST(? AS TEXT))
    OR (table_name='payments' AND record_id IN (SELECT CAST(id AS TEXT) FROM payments WHERE customer_id IN (SELECT id FROM customers WHERE owner_user_id=?) OR broker_id=?))
    OR (table_name='exchange_transactions' AND record_id IN (SELECT CAST(t.id AS TEXT) FROM exchange_transactions t WHERE t.customer_id IN (SELECT id FROM customers WHERE owner_user_id=?) OR EXISTS(SELECT 1 FROM broker_exchange_ledger bl WHERE bl.exchange_transaction_id=t.id AND bl.broker_id=?)))
    OR (table_name='remittances' AND record_id IN (SELECT CAST(id AS TEXT) FROM remittances WHERE created_by_user_id=? OR broker_id=? OR forwarded_broker_id=?)))
    ORDER BY id DESC`,isEmployee?0:1,currentUserId||'',currentUserId||'',assignedBrokerId||0,currentUserId||'',assignedBrokerId||0,currentUserId||'',assignedBrokerId||0,currentUserId||'',assignedBrokerId||0,assignedBrokerId||0);
   setRows(local);
 },[db,isEmployee,currentUserId,assignedBrokerId,showManagerData]);
 useEffect(()=>{load();const refresh=setInterval(()=>{if(AppState.currentState==='active')load();},10000);return()=>clearInterval(refresh);},[load]);
 const names:Record<string,string>={customers:'مشتریان',brokers:'صراف‌ها',payments:'دریافت و پرداخت',expenses:'مصارف',remittances:'حواله‌ها',exchange_transactions:'معاملات ارز',customer_manual_ledger:'حساب دستی مشتری',customer_ledger:'دفتر حساب مشتری',broker_ledger:'دفتر حساب صراف',broker_exchange_ledger:'دفتر معاملات صراف',broker_payment_ledger:'دفتر دریافت و پرداخت صراف',exchange_rates:'نرخ ارز',rate_history:'تاریخچه نرخ',products:'اجناس',account_transactions:'معاملات حساب',transaction_items:'اقلام معامله'};
 const operationLabel=(op:string)=>{const map:Record<string,string>={INSERT:'ثبت',CREATE:'ثبت',CREATED:'ثبت',UPDATE:'ویرایش',UPDATED:'ویرایش',EDIT:'ویرایش',DELETE:'حذف',DELETED:'حذف',INSERTED:'ثبت'};return map[op.toUpperCase()]||op;};
 const pretty=(value:string)=>{
  if(activeLanguage==='en')return value.replace(/\bINCOMING\b/g,'Incoming remittance').replace(/\bOUTGOING\b/g,'Outgoing remittance').replace(/\bPENDING\b/g,'Pending payment').replace(/\bPAID\b/g,'Paid').replace(/\bCANCELLED\b/g,'Cancelled').replace(/\bRECEIVE\b/g,'Receipt').replace(/\bPAY\b/g,'Payment').replace(/\bBUY\b/g,'Buy').replace(/\bSELL\b/g,'Sell').replace(/\bAFN\b/g,'AFN').replace(/\bUSD\b/g,'US dollars').replace(/\bPKR\b/g,'Pakistani rupees').replace(/\bIRR\b/g,'Tomans').replace(/\bINSERT\b/g,'Create').replace(/\bUPDATE\b/g,'Edit').replace(/\bDELETE\b/g,'Delete').replace(/\bcustomers\b/g,'Customers').replace(/\bbrokers\b/g,'Brokers').replace(/\bremittances\b/g,'Remittances').replace(/\bpayments\b/g,'Receipts and payments').replace(/\bexpenses\b/g,'Expenses').replace(/\bexchange_transactions\b/g,'Currency transactions').replace(/قبل:/g,'Before:').replace(/بعد:/g,'After:').replace(/ \\| /g,'  •  ');
  return value.replace(/\bINCOMING\b/g,'حواله دریافتی').replace(/\bOUTGOING\b/g,'حواله ارسالی').replace(/\bPENDING\b/g,'در انتظار پرداخت').replace(/\bPAID\b/g,'پرداخت‌شده').replace(/\bCANCELLED\b/g,'لغوشده').replace(/\bRECEIVE\b/g,'دریافت').replace(/\bPAY\b/g,'پرداخت').replace(/\bBUY\b/g,'خرید').replace(/\bSELL\b/g,'فروش').replace(/\bINSERT\b/g,'ثبت').replace(/\bCREATE\b/g,'ثبت').replace(/\bUPDATE\b/g,'ویرایش').replace(/\bEDIT\b/g,'ویرایش').replace(/\bDELETE\b/g,'حذف').replace(/\bcustomers\b/g,'مشتریان').replace(/\bbrokers\b/g,'صراف‌ها').replace(/\bremittances\b/g,'حواله‌ها').replace(/\bpayments\b/g,'دریافت و پرداخت').replace(/\bexpenses\b/g,'مصارف').replace(/\bexchange_transactions\b/g,'معاملات ارز').replace(/\bUSD\b/g,'دالر').replace(/\bAFN\b/g,'افغانی').replace(/\bPKR\b/g,'کلدار').replace(/\bIRR\b/g,'تومان').replace(/قبل:/g,'قبل از تغییر:').replace(/بعد:/g,'بعد از تغییر:').replace(/ \\| /g,'  •  ');
 };
 const filtered=rows.filter(r=>(filter==='همه'||operationLabel(r.operation)===filter)&&(names[r.table_name]||r.table_name).concat(' ',r.details||'',r.record_id||'',r.actor_name||'').toLowerCase().includes(query.toLowerCase().trim()));
 const auditLabels:Record<string,string>={id:'شناسه',name:'نام',phone:'شماره تماس',address:'آدرس',date:'تاریخ',created_at:'زمان ثبت',updated_at:'زمان ویرایش',amount:'مبلغ',currency_code:'ارز',description:'شرح',note:'یادداشت',status:'وضعیت',direction:'نوع عملیات',type:'نوع',tracking_number:'شماره حواله',sender_name:'نام فرستنده',receiver_name:'نام گیرنده',sender_customer_id:'شناسه مشتری فرستنده',receiver_customer_id:'شناسه مشتری گیرنده',broker_id:'شناسه صراف',customer_id:'شناسه مشتری',exchange_rate:'نرخ تبدیل',fee:'کارمزد',fee_currency_code:'ارز کارمزد',payment_amount:'مبلغ پرداختی',owner_user_id:'شناسه مالک رکورد',paid_by_name:'پرداخت‌کننده',paid_by_email:'ایمیل پرداخت‌کننده',paid_at:'زمان پرداخت',cancelled_by_name:'لغوکننده',cancelled_at:'زمان لغو',category:'دسته‌بندی',foreign_amount:'مبلغ ارزی',afn_amount:'مبلغ افغانی',buy_rate:'نرخ خرید',sell_rate:'نرخ فروش',exchange_transaction_id:'شناسه معامله ارز',remittance_id:'شناسه حواله',customer_name:'نام مشتری',broker_name:'نام صراف',destination_city:'شهر مقصد',source_city:'شهر مبدأ',due_date:'تاریخ سررسید',counter_currency_code:'ارز مقابل',payment_currency_code:'ارز پرداخت'};
 const auditValue=(value:unknown)=>value===null||value===undefined||value===''?'—':typeof value==='object'?pretty(JSON.stringify(value)):pretty(String(value));
 const renderChangedFields=(before:Record<string,unknown>|null|undefined,after:Record<string,unknown>|null|undefined)=>{
  const oldData=before||{},newData=after||{};
  const keys=Array.from(new Set([...Object.keys(oldData),...Object.keys(newData)]));
  const changed=keys.filter(key=>JSON.stringify(oldData[key])!==JSON.stringify(newData[key]));
  return <View style={{gap:3,marginTop:8}}>
   <Text style={{color:colors.secondary,textAlign:'right',fontWeight:'700',marginTop:5}}>فقط تغییرات ثبت‌شده</Text>
   {changed.length===0?<Text style={{color:colors.secondary,textAlign:'right',lineHeight:23,marginTop:6}}>تغییری در اطلاعات این رکورد ثبت نشده است.</Text>:changed.map(key=><View key={key} style={{paddingVertical:9,borderBottomWidth:1,borderBottomColor:colors.outline,gap:5}}>
    <Text style={{color:colors.text,textAlign:'right',fontWeight:'700'}}>{auditLabels[key]||pretty(key.replace(/_/g,' '))}</Text>
    <View style={{flexDirection:'row',gap:8,alignItems:'flex-start'}}>
     <View style={{flex:1,gap:3}}><Text style={{color:colors.secondary,textAlign:'right',fontSize:11}}>قبل</Text><Text selectable style={{color:colors.secondary,textAlign:'right',lineHeight:22}}>{auditValue(oldData[key])}</Text></View>
     <View style={{flex:1,gap:3}}><Text style={{color:colors.secondary,textAlign:'right',fontSize:11}}>بعد</Text><Text selectable style={{color:colors.text,textAlign:'right',lineHeight:22}}>{auditValue(newData[key])}</Text></View>
    </View>
   </View>)}
  </View>;
 };
 const renderSnapshot=(heading:string,payload:Record<string,unknown>|null|undefined)=>payload?<View style={{gap:3,marginTop:8}}><Text style={{color:colors.secondary,textAlign:'right',fontWeight:'700',marginTop:5}}>{heading}</Text>{Object.entries(payload).map(([key,value])=><View key={key} style={{paddingVertical:7,borderBottomWidth:1,borderBottomColor:colors.outline,gap:3}}><Text style={{color:colors.secondary,textAlign:'right',fontWeight:'700'}}>{auditLabels[key]||pretty(key.replace(/_/g,' '))}</Text><Text selectable style={{color:colors.text,textAlign:'right',lineHeight:23}}>{auditValue(value)}</Text></View>)}</View>:null;
 const color=(op:string)=>operationLabel(op)==='ثبت'?'#70DDB6':operationLabel(op)==='حذف'?'#FF9B9B':colors.primary;
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title="تاریخچه فعالیت‌ها" titleStyle={styles.appbarTitle}/><Appbar.Action icon="refresh" onPress={()=>refreshWithCloud(load,syncNow)} iconColor={colors.text}/></Appbar.Header>
  <View style={{paddingHorizontal:16,paddingTop:12}}>
   <Searchbar placeholder="جستجو در فعالیت‌ها" value={query} onChangeText={setQuery} style={styles.search} inputStyle={styles.searchInput}/>
   <View style={{flexDirection:'row',gap:8,marginVertical:12,flexWrap:'wrap'}}>
    {['همه','ثبت','ویرایش','حذف'].map(x=><Chip key={x} selected={filter===x} onPress={()=>setFilter(x)}>{x}</Chip>)}
   </View>
   <Text style={styles.customerMeta}>آخرین {rows.length} فعالیت قابل دسترس</Text>
   {!!loadError&&<Text style={{color:colors.secondary,textAlign:'right',fontSize:11,lineHeight:19,marginTop:5}}>{loadError}</Text>}
  </View>
  <ScrollView contentContainerStyle={{padding:16,paddingTop:4,gap:10}}>
   {filtered.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>فعالیتی برای نمایش وجود ندارد.</Text></Surface>:filtered.map(r=><Card key={String(r.id)} style={styles.entryCard} onPress={()=>setSelectedActivity(r)}><Card.Content style={{gap:7}}>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
     <Text style={[styles.customerName,{color:color(r.operation)}]}>{operationLabel(r.operation)} {names[r.table_name]||pretty(r.table_name)}</Text>
     <Chip compact>{'#'+(r.record_id||'—')}</Chip>
    </View>
    <Text style={styles.customerMeta}>{r.created_at?dateBoth(r.created_at.slice(0,10))+' • '+r.created_at.slice(11,19):'زمان نامشخص'}</Text>
    {!!r.actor_name&&<Text style={styles.customerMeta}>کاربر: {r.actor_name}</Text>}
    {!!r.details&&<Text style={[styles.customerMeta,{lineHeight:25}]}>{pretty(r.details)}</Text>}
   </Card.Content></Card>)}
  </ScrollView>
  <Portal><Dialog visible={selectedActivity!==null} onDismiss={()=>setSelectedActivity(null)} style={styles.dialog}>
   <Dialog.Title style={styles.dialogTitle}>تمام جزئیات فعالیت</Dialog.Title>
   <Dialog.ScrollArea style={{maxHeight:560}}><ScrollView contentContainerStyle={{paddingHorizontal:20,paddingVertical:10,gap:10}}>
    <Text style={styles.customerName}>{selectedActivity?operationLabel(selectedActivity.operation)+' • '+(names[selectedActivity.table_name]||pretty(selectedActivity.table_name)):' '}</Text>
    <Text style={styles.customerMeta}>تاریخ و ساعت: {selectedActivity?.created_at||'—'}</Text>
    <Text style={styles.customerMeta}>کاربر انجام‌دهنده: {selectedActivity?.actor_name||'نام ثبت نشده'}</Text>
    <Text style={styles.customerMeta}>شناسه کاربر: {selectedActivity?.actor_user_id||'—'}</Text>
    <Text style={styles.customerMeta}>شناسه رکورد: {selectedActivity?.record_id||'—'}</Text>
    <Text style={styles.customerMeta}>شناسه صراف مرکزی: {selectedActivity?.broker_uuid||'مرکزی / بدون صراف'}</Text>
    {!!selectedActivity?.details&&<Text style={[styles.customerMeta,{lineHeight:25}]}>خلاصه: {pretty(selectedActivity.details)}</Text>}
    <Divider/>
    {selectedActivity?.old_payload||selectedActivity?.new_payload?renderChangedFields(selectedActivity.old_payload,selectedActivity.new_payload):renderSnapshot('تمام معلومات ثبت‌شده در این فعالیت',selectedActivity?.record_payload)}
    {!selectedActivity?.record_payload&&!selectedActivity?.old_payload&&!selectedActivity?.new_payload&&<Text style={styles.customerMeta}>برای این فعالیت قدیمی، نسخهٔ کامل رکورد در سرور ذخیره نشده است.</Text>}
   </ScrollView></Dialog.ScrollArea>
   <Dialog.Actions><Button onPress={()=>setSelectedActivity(null)}>بستن</Button></Dialog.Actions>
  </Dialog></Portal>
 </View>;
}

function CloudInboxScreen({ onBack }: { onBack: () => void }) {
 const syncNow=useContext(CloudSyncContext);
 const db=useSQLiteContext();
 const [rows,setRows]=useState<{source_table:string;total:number;latest:string|null}[]>([]);
 const [total,setTotal]=useState(0);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [selectedTable,setSelectedTable]=useState<string|null>(null);
 const [records,setRecords]=useState<{remote_id:string;local_id:string;origin_device_id:string;payload_json:string;broker_id:number|null;remote_updated_at:string|null;received_at:string;deleted_at:string|null}[]>([]);
 const [selectedRecord,setSelectedRecord]=useState<typeof records[number]|null>(null); const [brokerNames,setBrokerNames]=useState<Record<string,string>>({}); const [search,setSearch]=useState('');
 const names:Record<string,string>={customers:'مشتریان',customer_ledger:'دفتر حساب مشتریان',exchange_rates:'نرخ ارز',rate_history:'تاریخچه نرخ ارز',exchange_transactions:'معاملات ارز',products:'اجناس',account_transactions:'معاملات حساب',transaction_items:'اقلام معاملات',payments:'دریافت و پرداخت',expenses:'مصارف',customer_manual_ledger:'حساب دستی مشتریان',remittances:'حواله‌ها',brokers:'صراف‌ها',broker_ledger:'دفتر حساب صراف',broker_exchange_ledger:'دفتر معاملات ارز صراف',broker_payment_ledger:'دفتر پرداخت صراف'};
 const labels:Record<string,string>={id:'شناسه',uuid:'شناسه یکتا',remote_id:'شناسه سرور',local_id:'شناسه محلی',name:'نام',full_name:'نام کامل',phone:'شماره تماس',email:'ایمیل',address:'آدرس',city:'شهر',source_city:'شهر مبدأ',destination_city:'شهر مقصد',date:'تاریخ',due_date:'تاریخ سررسید',created_at:'زمان ثبت',updated_at:'آخرین ویرایش',deleted_at:'زمان حذف',amount:'مبلغ',currency_code:'ارز',currency_name:'نام ارز',description:'شرح',note:'یادداشت',status:'وضعیت',direction:'جهت عملیات',tracking_number:'شماره پیگیری',sender_name:'نام فرستنده',receiver_name:'نام گیرنده',sender_phone:'شماره فرستنده',receiver_phone:'شماره گیرنده',broker_id:'شناسه صراف',customer_id:'شناسه مشتری',exchange_rate:'نرخ تبدیل',fee:'کارمزد',fee_amount:'مبلغ کارمزد',fee_currency_code:'ارز کارمزد',payment_amount:'مبلغ پرداختی',payment_currency_code:'ارز پرداختی',payment_method:'روش پرداخت',paid_at:'زمان پرداخت',paid_by_name:'پرداخت‌کننده',buy_rate:'نرخ خرید',sell_rate:'نرخ فروش',foreign_amount:'مبلغ ارزی',afn_amount:'مبلغ افغانی',type:'نوع گردش',category:'دسته‌بندی',quantity:'تعداد',price:'قیمت',total:'مجموع',balance:'موجودی',debit:'بدهکار',credit:'بستانکار',is_active:'وضعیت فعالیت',is_deleted:'وضعیت حذف',source_table:'جدول مبدأ',origin_device_id:'شناسه دستگاه مبدأ',remote_updated_at:'آخرین به‌روزرسانی سرور',received_at:'زمان دریافت',owner_user_id:'شناسه مالک',user_id:'شناسه کاربر',transaction_id:'شناسه معامله',remittance_id:'شناسه حواله',items:'اقلام',metadata:'اطلاعات تکمیلی'};
 const load=useCallback(async()=>{
  setBusy(true);setError('');
  try{
   const result=await db.getAllAsync<{source_table:string;total:number;latest:string|null}>('SELECT source_table,COUNT(*) AS total,MAX(received_at) AS latest FROM cloud_sync_inbox GROUP BY source_table ORDER BY source_table');
   setRows(result);setTotal(result.reduce((sum,r)=>sum+Number(r.total||0),0));
   const brokerMap:Record<string,string>={};   const localBrokers=await db.getAllAsync<{id:number;name:string}>('SELECT id,name FROM brokers');
   localBrokers.forEach(b=>{brokerMap[String(b.id)]=b.name;});
   const remoteBrokers=await db.getAllAsync<{local_id:string;payload_json:string}>("SELECT local_id,payload_json FROM cloud_sync_inbox WHERE source_table='brokers'");
   remoteBrokers.forEach(b=>{try{const p=JSON.parse(b.payload_json);if(p?.name)brokerMap[String(b.local_id)]=String(p.name);}catch{}});
   setBrokerNames(brokerMap);
  }catch(e){setError(e instanceof Error?e.message:'خطای نامشخص');}
  finally{setBusy(false);}
 },[db]);
 const openTable=async(table:string)=>{
  setSelectedTable(table);setRecords([]);
  try{
   const found=await db.getAllAsync<typeof records[number]>('SELECT remote_id,local_id,origin_device_id,payload_json,broker_id,remote_updated_at,received_at,deleted_at FROM cloud_sync_inbox WHERE source_table=? ORDER BY received_at DESC LIMIT 500',table);
   setRecords(found);
  }catch(e){setError(e instanceof Error?e.message:'خواندن جزئیات ناموفق بود.');}
 };
 useEffect(()=>{load();const refresh=setInterval(()=>{if(AppState.currentState==='active'){load();if(selectedTable)openTable(selectedTable);}},10000);return()=>clearInterval(refresh);},[load,selectedTable]);
 const visibleRows=rows.filter(r=>(names[r.source_table]||r.source_table).toLowerCase().includes(search.trim().toLowerCase())||r.source_table.toLowerCase().includes(search.trim().toLowerCase()));
 const visibleRecords=records.filter(r=>{if(!search.trim())return true;const q=search.trim().toLowerCase();return r.local_id.toLowerCase().includes(q)||r.payload_json.toLowerCase().includes(q);});
 const translateTokens=(input:string)=>{
  const words:Record<string,string>={INCOMING:'ورودی',OUTGOING:'خروجی',PENDING:'در انتظار',PAID:'پرداخت‌شده',CANCELLED:'لغوشده',COMPLETED:'تکمیل‌شده',ACTIVE:'فعال',INACTIVE:'غیرفعال',DELETED:'حذف‌شده',TRUE:'بله',FALSE:'خیر',YES:'بله',NO:'خیر',RECEIVE:'دریافت',RECEIVED:'دریافت‌شده',PAY:'پرداخت',PAYMENT:'پرداخت',BUY:'خرید',SELL:'فروش',CASH:'نقدی',TRANSFER:'انتقال',BANK:'بانکی',USD:'دالر',AFN:'افغانی',PKR:'کلدار',IRR:'تومان',EUR:'یورو',TRY:'لیر',NULL:'—'};
  return input.replace(/\b[A-Z][A-Z0-9_]*\b/g,token=>words[token]||'سایر');
 };
 const displayValue=(value:unknown):string=>{
  if(value===null||value===undefined||value==='')return '—';
  if(typeof value==='boolean')return value?'بله':'خیر';
  if(Array.isArray(value))return value.length?value.map(item=>displayValue(item)).join('، '):'—';
  if(typeof value==='object')return Object.entries(value as Record<string,unknown>).map(([key,item])=>(labels[key]||'مشخصات دیگر')+': '+displayValue(item)).join('، ');
  return translateTokens(String(value));
 };
 const displayFieldLabel=(key:string)=>labels[key]||'مشخصات دیگر';
 let parsed:Record<string,unknown>={};
 if(selectedRecord){try{const value=JSON.parse(selectedRecord.payload_json);if(value&&typeof value==='object'&&!Array.isArray(value))parsed=value;}catch{}}
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={selectedTable?()=>{setSelectedTable(null);setRecords([]);}:onBack} iconColor={colors.text}/><Appbar.Content title={selectedTable?(names[selectedTable]||selectedTable):'صندوق بررسی اطلاعات دریافتی'} titleStyle={styles.appbarTitle}/><Appbar.Action icon="refresh" onPress={()=>refreshWithCloud(async()=>{await load();if(selectedTable)await openTable(selectedTable);},syncNow)} iconColor={colors.text}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:16,paddingBottom:40,gap:12}}>
   <TextInput mode="outlined" dense value={search} onChangeText={setSearch} placeholder={selectedTable?'جستجو در رکوردها و مشخصات…':'جستجو در جدول‌های صندوق…'} left={<TextInput.Icon icon="magnify"/>} style={{backgroundColor:colors.surface}}/>
   {!selectedTable&&<Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:18,borderWidth:1,borderColor:colors.outline}}>
    <Text style={{color:colors.muted,textAlign:'right'}}>مجموع رکوردهای ذخیره‌شده از سرور</Text>
    <Text variant="headlineLarge" style={{color:colors.secondary,textAlign:'right',marginTop:5}}>{total}</Text>
    <Text style={{color:colors.muted,textAlign:'right',lineHeight:24,marginTop:8}}>برای دیدن جزئیات، روی نام هر جدول بزن. اطلاعات هنوز فقط در صندوق بررسی است و با معاملات اصلی یکجا نشده است.</Text>
   </Surface>}
   {busy&&<Text style={{color:colors.muted,textAlign:'center'}}>در حال خواندن صندوق…</Text>}
   {!!error&&<Text style={{color:'#FF9B9B',textAlign:'right'}}>خطا: {error}</Text>}
   {!selectedTable?(rows.length===0&&!busy?<Surface style={styles.empty}><Text style={styles.emptyText}>هنوز رکوردی در صندوق نیست. ابتدا از بخش همگام‌سازی، دریافت از سرور را اجرا کن.</Text></Surface>:visibleRows.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>جدولی با این جستجو پیدا نشد.</Text></Surface>:visibleRows.map(r=><Card key={r.source_table} style={styles.entryCard} onPress={()=>openTable(r.source_table)}><Card.Content style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between',gap:10}}>
    <View style={{flex:1,alignItems:'flex-end'}}><Text style={styles.customerName}>{names[r.source_table]||r.source_table}</Text><Text style={styles.customerMeta}>{r.latest?'آخرین دریافت: '+r.latest:'زمان نامشخص'} • برای دیدن جزئیات لمس کن</Text></View>
    <Chip compact>{Number(r.total)} رکورد</Chip><Icon source="chevron-left" size={20} color={colors.muted}/>
   </Card.Content></Card>)):
    records.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>در این جدول رکوردی نیست.</Text></Surface>:visibleRecords.length===0?<Surface style={styles.empty}><Text style={styles.emptyText}>رکوردی با این جستجو پیدا نشد.</Text></Surface>:visibleRecords.map((r,i)=>{
     let p:Record<string,unknown>={};try{const x=JSON.parse(r.payload_json);if(x&&typeof x==='object'&&!Array.isArray(x))p=x;}catch{}
     const headline=String(p.name||p.tracking_number||p.currency_name||p.category||p.type||('رکورد '+(i+1)));
     const detail=[p.amount!==undefined?displayValue(p.amount)+' '+displayValue(p.currency_code):'',p.date?displayValue(p.date):''].filter(Boolean).join(' • ');
     return <Card key={r.remote_id} style={styles.entryCard} onPress={()=>setSelectedRecord(r)}><Card.Content style={{gap:5}}>
      <View style={{flexDirection:'row-reverse',alignItems:'center',justifyContent:'space-between'}}><Text style={styles.customerName}>{headline}</Text><Chip compact>#{r.local_id}</Chip></View>
      <Text style={styles.customerMeta}>{detail||'برای مشاهده تمام مشخصات لمس کن'}</Text>
      <Text style={[styles.customerMeta,{fontSize:11}]}>دریافت: {r.received_at||'نامشخص'}</Text>
      {!!r.deleted_at&&<Chip compact textStyle={{color:'#FFB4AB'}}>حذف‌شده در سرور • {r.deleted_at}</Chip>}
     </Card.Content></Card>;
    })}
   {selectedTable&&<Text style={{color:'#FFBE91',textAlign:'right',lineHeight:24}}>این رکوردها فقط برای بررسی هستند؛ هنوز به جدول‌های اصلی معاملات انتقال داده نشده‌اند.</Text>}
  </ScrollView>
  <Portal><Dialog visible={selectedRecord!==null} onDismiss={()=>setSelectedRecord(null)} style={styles.dialog}>
   <Dialog.Title style={styles.dialogTitle}>جزئیات کامل رکورد</Dialog.Title>
   <Dialog.ScrollArea style={{maxHeight:480}}><ScrollView contentContainerStyle={{paddingHorizontal:20,paddingVertical:10,gap:10}}>
    <Text style={styles.customerMeta}>جدول: {selectedTable?names[selectedTable]||selectedTable:''} • شناسه محلی: {selectedRecord?.local_id||'—'}</Text>
    <Text style={styles.customerMeta}>شناسه دستگاه مبدأ: {selectedRecord?.origin_device_id||'—'}</Text>
    <Text style={styles.customerMeta}>شناسه رکورد سرور: {selectedRecord?.remote_id||'—'}</Text>
    <Text style={styles.customerMeta}>وضعیت: {selectedRecord?.deleted_at?'حذف‌شده در سرور':'موجود در صندوق بررسی'}</Text>
    {Object.entries(parsed).map(([key,value])=>{
     const brokerId=key==='broker_id'?String(value):'';
     const shownValue=key==='broker_id'?(brokerNames[brokerId]||('صراف با شماره '+brokerId+' (نام در صندوق موجود نیست)')):displayValue(value);
     return <View key={key} style={{paddingVertical:7,borderBottomWidth:1,borderBottomColor:colors.outline,gap:3}}>
      <Text style={{color:colors.secondary,textAlign:'right',fontWeight:'700'}}>{key==='broker_id'?'نام صراف':displayFieldLabel(key)}</Text>
      <Text selectable style={{color:colors.text,textAlign:'right',lineHeight:23}}>{shownValue}</Text>
     </View>;
    })}
    <Text style={styles.customerMeta}>آخرین به‌روزرسانی سرور: {selectedRecord?.remote_updated_at||'—'}</Text>
    <Text style={styles.customerMeta}>زمان دریافت در این گوشی: {selectedRecord?.received_at||'—'}</Text>
   </ScrollView></Dialog.ScrollArea>
   <Dialog.Actions><Button onPress={()=>setSelectedRecord(null)}>بستن</Button></Dialog.Actions>
  </Dialog></Portal>
 </View>;
}

const BACKUP_FORMAT = 'hesab-ketab-backup';
const BACKUP_VERSION = 2;
type BackupFile = { originalPath:string; fileName:string; base64:string };
type BackupPayload = { format:string; version:number; createdAt:string; tables:Record<string,Record<string,unknown>[]>; files?:BackupFile[] };
const isMediaPathColumn=(name:string)=>/(image|photo|receipt|avatar).*path|path.*(image|photo|receipt|avatar)/i.test(name);
function safeMediaExtension(path:string){const ext=path.split('?')[0].split('.').pop()?.replace(/[^a-zA-Z0-9]/g,'').slice(0,8);return ext||'jpg';}

function BackupScreen({ onBack }: { onBack: () => void }) {
 const db=useSQLiteContext();
 const syncNow=useContext(CloudSyncContext);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [confirmRestore,setConfirmRestore]=useState(false);
 const makeBackup=useCallback(async()=>{
  if(busy)return;
  setBusy(true);setMessage('');
  try{
   const tableRows=await db.getAllAsync<{name:string}>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
   const tableNames=tableRows.map(x=>x.name).filter(x=>/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(x));
   const tables:Record<string,Record<string,unknown>[]>= {};
   const files:BackupFile[]=[];
   const seen=new Set<string>();
   for(const table of tableNames){
    const rows=await db.getAllAsync<Record<string,unknown>>('SELECT * FROM "'+table+'"');
    tables[table]=rows;
    for(const row of rows){
     for(const [column,value] of Object.entries(row)){
      if(!isMediaPathColumn(column)||typeof value!=='string'||!value||seen.has(value))continue;
      seen.add(value);
      const info=await FileSystem.getInfoAsync(value);
      if(!info.exists||info.isDirectory)throw new Error('فایل عکس پیدا نشد: '+value.split('/').pop());
      const base64=await FileSystem.readAsStringAsync(value,{encoding:FileSystem.EncodingType.Base64});
      files.push({originalPath:value,fileName:value.split('/').pop()||'image.'+safeMediaExtension(value),base64});
     }
    }
   }
   const payload:BackupPayload={format:BACKUP_FORMAT,version:BACKUP_VERSION,createdAt:new Date().toISOString(),tables,files};
   const json=JSON.stringify(payload);
   const filename='hesab-ketab-backup-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
   const uri=(FileSystem.documentDirectory||FileSystem.cacheDirectory||'')+filename;
   if(!uri)throw new Error('فضای ذخیره‌سازی در دسترس نیست.');
   await FileSystem.writeAsStringAsync(uri,json,{encoding:FileSystem.EncodingType.UTF8});
   if(!(await Sharing.isAvailableAsync()))throw new Error('اشتراک‌گذاری فایل در این دستگاه پشتیبانی نمی‌شود.');
   await Sharing.shareAsync(uri,{mimeType:'application/json',dialogTitle:'ذخیرهٔ پشتیبان کامل حساب کتاب'});
   setMessage(activeLanguage==='en'?'Full backup ready: '+tableNames.length+' tables and '+files.length+' photos. Store the file in a secure location.':'پشتیبان کامل آماده شد: '+tableNames.length+' جدول و '+files.length+' فایل عکس. فایل را در جای امن نگه‌داری کن.');
  }catch(e){setMessage('ساخت پشتیبان ناموفق بود: '+(e instanceof Error?e.message:'خطای ناشناخته'));}
  finally{setBusy(false);}
 },[db,busy]);
 const importLegacyDatabase=useCallback(async()=>{
  if(busy)return;
  setBusy(true);setMessage('');
  let legacyDb:SQLiteDatabase|null=null;
  let copiedUri:string|null=null;
  try{
   const picked=await DocumentPicker.getDocumentAsync({type:'*/*',copyToCacheDirectory:true,multiple:false});
   if(picked.canceled)return;
   const asset=picked.assets[0];
   if(!/\\.(db|sqlite|sqlite3)$/i.test(asset.name||''))throw new Error('فایل پشتیبان نسخه قدیمی باید با پسوند DB یا SQLite باشد.');
   copiedUri=(FileSystem.documentDirectory||FileSystem.cacheDirectory||'')+'legacy-import-'+Date.now()+'.db';
   if(!copiedUri)throw new Error('فضای موقت در دسترس نیست.');
   await FileSystem.copyAsync({from:asset.uri,to:copiedUri});
   const directory=copiedUri.slice(0,copiedUri.lastIndexOf('/')+1);
   const databaseName=copiedUri.slice(copiedUri.lastIndexOf('/')+1);
   legacyDb=await openDatabaseAsync(databaseName,{},directory);
   const check=await legacyDb.getFirstAsync<{quick_check:string}>('PRAGMA quick_check');
   if(check?.quick_check!=='ok')throw new Error('فایل SQLite خراب یا ناقص است.');
   const sourceNames=(await legacyDb.getAllAsync<{name:string}>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")).map(x=>x.name);
   if(!sourceNames.includes('customers')||!sourceNames.includes('remittances'))throw new Error('این فایل، پشتیبان شناخته‌شده برنامه حساب‌کتاب نسخه Java نیست.');
   const sourceCounts:Record<string,number>={};
   for(const table of sourceNames){if(/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table)){const count=await legacyDb.getFirstAsync<{n:number}>('SELECT COUNT(*) n FROM "'+table+'"');sourceCounts[table]=Number(count?.n||0);}}
   const fingerprintSeed=(asset.name||'legacy-db')+'|'+String(asset.size||0)+'|'+JSON.stringify(sourceCounts);
   let fingerprintHash=2166136261;for(let i=0;i<fingerprintSeed.length;i++){fingerprintHash^=fingerprintSeed.charCodeAt(i);fingerprintHash=Math.imul(fingerprintHash,16777619);}
   const fingerprint='legacy-v1-'+(fingerprintHash>>>0).toString(16);
   await db.execAsync('CREATE TABLE IF NOT EXISTS legacy_import_runs (fingerprint TEXT PRIMARY KEY,file_name TEXT NOT NULL,imported_at TEXT NOT NULL,counts_json TEXT NOT NULL)');
   const priorImport=await db.getFirstAsync<{fingerprint:string}>('SELECT fingerprint FROM legacy_import_runs WHERE fingerprint=?',fingerprint);
   if(priorImport)throw new Error('این فایل پشتیبان قبلاً وارد شده است؛ برای جلوگیری از ثبت دوباره اطلاعات، انتقال تکراری انجام نشد.');
   const baselineViolations=await db.getAllAsync<Record<string,unknown>>('PRAGMA foreign_key_check');
   const targetNames=new Set((await db.getAllAsync<{name:string}>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")).map(x=>x.name));
   const order=['brokers','customers','products','exchange_rates','account_transactions','remittances','exchange_transactions','payments','transaction_items','customer_ledger','broker_ledger','broker_exchange_ledger','broker_payment_ledger','rate_history','audit_logs'];
   const foreignKeys:Record<string,Record<string,string>>={
    account_transactions:{customer_id:'customers'},
    transaction_items:{transaction_id:'account_transactions',product_id:'products'},
    payments:{customer_id:'customers',transaction_id:'account_transactions',broker_id:'brokers'},
    exchange_transactions:{customer_id:'customers'},
    remittances:{sender_customer_id:'customers',receiver_customer_id:'customers',broker_id:'brokers'},
    customer_ledger:{customer_id:'customers',remittance_id:'remittances'},
    broker_ledger:{broker_id:'brokers',remittance_id:'remittances'},
    broker_exchange_ledger:{broker_id:'brokers',exchange_transaction_id:'exchange_transactions'},
    broker_payment_ledger:{broker_id:'brokers',payment_id:'payments'}
   };
   const idMaps:Record<string,Map<number,number>>={};
   for(const table of order)idMaps[table]=new Map<number,number>();
   const counts:Record<string,number>={};let skipped=0;let total=0;
   const targetColumns:Record<string,Set<string>>={};
   for(const table of order){if(!targetNames.has(table)||!sourceNames.includes(table))continue;const cols=await db.getAllAsync<{name:string}>('PRAGMA table_info("'+table+'")');targetColumns[table]=new Set(cols.map(x=>x.name));}
   if(targetNames.has('expenses')){const cols=await db.getAllAsync<{name:string}>('PRAGMA table_info("expenses")');targetColumns.expenses=new Set(cols.map(x=>x.name));}
   await db.withTransactionAsync(async()=>{
    for(const table of order){
     if(!sourceNames.includes(table)||!targetNames.has(table))continue;
     const rows=await legacyDb!.getAllAsync<Record<string,unknown>>('SELECT * FROM "'+table+'" ORDER BY id ASC');
     counts[table]=0;
     for(const sourceRow of rows){
      total++;
      const oldId=Number(sourceRow.id);
      // The Java app stored general cash expenses as PAY rows with no customer or broker.
      // Convert those into the dedicated Expenses table instead of double-counting them as payments.
      if(table==='payments'&&String(sourceRow.type||'').toUpperCase()==='PAY'&&!Number(sourceRow.customer_id||0)&&!Number(sourceRow.broker_id||0)&&targetNames.has('expenses')){
       const expenseRow:Record<string,unknown>={category:'مصرف انتقال‌یافته از نسخه Java',amount:Number(sourceRow.amount||0),currency_code:String(sourceRow.currency_code||'AFN'),date:String(sourceRow.date||today()),note:sourceRow.note==null?null:String(sourceRow.note)};
       const expenseColumns=Object.keys(expenseRow).filter(k=>targetColumns.expenses?.has(k));
       await db.runAsync('INSERT INTO expenses ('+expenseColumns.map(k=>'"'+k+'"').join(',')+') VALUES ('+expenseColumns.map(()=>'?').join(',')+')',...expenseColumns.map(k=>expenseRow[k] as string|number|null|Uint8Array));
       counts.expenses=(counts.expenses||0)+1;
       continue;
      }
      if(Number.isSafeInteger(oldId)&&oldId>0){
       let match:any=null;
       if(table==='brokers'&&typeof sourceRow.name==='string')match=await db.getFirstAsync<{id:number}>('SELECT id FROM brokers WHERE lower(name)=lower(?) LIMIT 1',sourceRow.name);
       else if(table==='remittances'&&typeof sourceRow.tracking_number==='string'){const sourceBrokerId=Number(sourceRow.broker_id||0);const mappedBrokerId=idMaps.brokers.get(sourceBrokerId)??sourceBrokerId;match=await db.getFirstAsync<{id:number}>('SELECT id FROM remittances WHERE tracking_number=? AND COALESCE(broker_id,0)=? LIMIT 1',sourceRow.tracking_number,mappedBrokerId);}
       else if(table==='exchange_rates'&&typeof sourceRow.currency_code==='string')match=await db.getFirstAsync<{currency_code:string}>('SELECT currency_code FROM exchange_rates WHERE currency_code=?',sourceRow.currency_code);
       if(match){if(table!=='exchange_rates'&&match.id!=null)idMaps[table].set(oldId,Number(match.id));skipped++;continue;}
      }
      const row:Record<string,unknown>={};
      for(const [key,value] of Object.entries(sourceRow)){
       if(!targetColumns[table]?.has(key))continue;
       if((key==='image_path'||key==='receiver_id_image_path')&&typeof value==='string'&&value) {row[key]=null;continue;}
       row[key]=value;
      }
      if(table==='audit_logs'&&typeof sourceRow.table_name==='string'&&sourceRow.record_id!=null){
       const mappedAuditId=idMaps[sourceRow.table_name]?.get(Number(sourceRow.record_id));
       if(mappedAuditId!=null)row.record_id=String(mappedAuditId);
      }
      let invalidParent=false;
      for(const [column,parent] of Object.entries(foreignKeys[table]||{})){
       const value=Number(row[column]||0);
       if(!value)continue;
       let mapped=idMaps[parent]?.get(value);
       if(mapped==null){const exists=await db.getFirstAsync<{id:number}>('SELECT id FROM "'+parent+'" WHERE id=?',value);if(exists)mapped=Number(exists.id);}
       if(mapped==null){if(['transaction_items','customer_ledger','broker_ledger','broker_exchange_ledger','broker_payment_ledger'].includes(table)){invalidParent=true;break;}row[column]=null;}
       else row[column]=mapped;
      }
      if(invalidParent){skipped++;continue;}
      if(row.id!=null){
       const collision=await db.getFirstAsync<{id:number}>('SELECT id FROM "'+table+'" WHERE id=?',Number(row.id));
       if(collision)delete row.id;
      }
      const columns=Object.keys(row);
      if(columns.length===0){skipped++;continue;}
      const result=await db.runAsync('INSERT INTO "'+table+'" ('+columns.map(k=>'"'+k+'"').join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')',...columns.map(k=>row[k] as string|number|null|Uint8Array));
      if(Number.isSafeInteger(oldId)&&oldId>0&&table!=='exchange_rates')idMaps[table].set(oldId,Number(result.lastInsertRowId||oldId));
      counts[table]=(counts[table]||0)+1;
     }
    }
    const violations=await db.getAllAsync<Record<string,unknown>>('PRAGMA foreign_key_check');
    if(violations.length>baselineViolations.length)throw new Error('برخی ارتباط‌های مالی در فایل قدیمی ناقص است؛ برای جلوگیری از ورود ناقص، عملیات لغو شد.');
    await db.runAsync('INSERT INTO legacy_import_runs(fingerprint,file_name,imported_at,counts_json) VALUES(?,?,?,?)',fingerprint,asset.name||'legacy.db',new Date().toISOString(),JSON.stringify(counts));
   });
   const imported=Object.entries(counts).filter(([,n])=>n>0).map(([name,n])=>name+': '+n).join('، ');
   let syncMessage='';
   if(syncNow){try{const ok=await syncNow();syncMessage=ok?' همگام‌سازی سرور نیز اجرا شد.':' اطلاعات وارد گوشی شد؛ همگام‌سازی سرور کامل نشد و باید دوباره اجرا شود.';}catch{syncMessage=' اطلاعات وارد گوشی شد؛ همگام‌سازی سرور انجام نشد.';}}
   setMessage('انتقال نسخه Java کامل شد. '+imported+' • مجموع رکوردهای بررسی‌شده: '+total+' • موارد تکراری/ناسازگار: '+skipped+'.'+syncMessage+' عکس‌های داخل حافظه خصوصی برنامه قدیمی در فایل DB نیستند و جداگانه منتقل نمی‌شوند.');
  }catch(e){setMessage('انتقال نسخه قدیمی ناموفق بود: '+(e instanceof Error?e.message:'فایل نامعتبر یا ناسازگار'));}
  finally{try{await legacyDb?.closeAsync();}catch{}if(copiedUri){try{await FileSystem.deleteAsync(copiedUri,{idempotent:true});}catch{}}setBusy(false);}
 },[db,busy,syncNow]);
 const restoreBackup=useCallback(async()=>{
  if(busy)return;
  setBusy(true);setMessage('');
  try{
   const picked=await DocumentPicker.getDocumentAsync({type:['application/json','text/json'],copyToCacheDirectory:true,multiple:false});
   if(picked.canceled)return;
   const raw=await FileSystem.readAsStringAsync(picked.assets[0].uri,{encoding:FileSystem.EncodingType.UTF8});
   const parsed=JSON.parse(raw) as BackupPayload;
   if(parsed?.format!==BACKUP_FORMAT||![1,BACKUP_VERSION].includes(parsed?.version)||!parsed?.tables||typeof parsed.tables!=='object'||Array.isArray(parsed.tables))throw new Error('ساختار فایل پشتیبان معتبر نیست.');
   const available=await db.getAllAsync<{name:string}>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'");
   const allowed=new Set(available.map(x=>x.name));
   const importTables=Object.keys(parsed.tables).filter(t=>allowed.has(t)&&/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(t));
   if(importTables.length===0)throw new Error('هیچ جدول سازگار در فایل پشتیبان پیدا نشد.');
   for(const table of importTables)if(!Array.isArray(parsed.tables[table]))throw new Error('ساختار جدول '+table+' نادرست است.');
   const mediaMap=new Map<string,string>();
   const files=Array.isArray(parsed.files)?parsed.files:[];
   let restoredFiles=0;
   for(let i=0;i<files.length;i++){
    const file=files[i];
    if(!file||typeof file.originalPath!=='string'||typeof file.base64!=='string'||!file.base64)throw new Error('اطلاعات یکی از عکس‌های پشتیبان خراب است.');
    const ext=safeMediaExtension(file.fileName||file.originalPath);
    const newPath=(FileSystem.documentDirectory||FileSystem.cacheDirectory||'')+'restored-media-'+Date.now()+'-'+i+'.'+ext;
    await FileSystem.writeAsStringAsync(newPath,file.base64,{encoding:FileSystem.EncodingType.Base64});
    mediaMap.set(file.originalPath,newPath);restoredFiles++;
   }
   const existingColumns:Record<string,Set<string>>={};
   for(const table of importTables){
    const cols=await db.getAllAsync<{name:string}>('PRAGMA table_info("'+table+'")');
    existingColumns[table]=new Set(cols.map(c=>c.name));
   }
   for(const table of importTables){
    for(const row of parsed.tables[table]){
     if(!row||typeof row!=='object'||Array.isArray(row))throw new Error('رکورد نامعتبر در '+table);
     for(const key of Object.keys(row))if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key))throw new Error('نام ستون نامعتبر است.');
    }
   }
   await db.withTransactionAsync(async()=>{
    for(const table of [...importTables].reverse())await db.runAsync('DELETE FROM "'+table+'"');
    for(const table of importTables){
     for(const row of parsed.tables[table]){
      const columns=Object.keys(row).filter(k=>existingColumns[table].has(k));
      if(columns.length===0)continue;
      const values=columns.map(k=>{
       const value=row[k];
       return isMediaPathColumn(k)&&typeof value==='string'?(mediaMap.get(value)||value):value??null;
      });
      const marks=columns.map(()=>'?').join(',');
      await db.runAsync('INSERT INTO "'+table+'" ('+columns.map(k=>'"'+k+'"').join(',')+') VALUES ('+marks+')',...values as (string|number|null|Uint8Array)[]);
     }
    }
   });
   setMessage(activeLanguage==='en'?'Restore complete: '+importTables.length+' tables and '+restoredFiles+' photos restored. Close and reopen the app.':'بازیابی موفق شد: '+importTables.length+' جدول و '+restoredFiles+' عکس بازیابی شد. برنامه را یک‌بار ببند و باز کن.');
  }catch(e){setMessage('بازیابی انجام نشد: '+(e instanceof Error?e.message:'فایل نامعتبر یا ناسازگار'));}
  finally{setBusy(false);setConfirmRestore(false);}
 },[db,busy]);
 return <View style={styles.screen}>
  <Appbar.Header style={styles.appbar}><Appbar.BackAction onPress={onBack} iconColor={colors.text}/><Appbar.Content title="پشتیبان‌گیری و بازیابی" titleStyle={styles.appbarTitle}/></Appbar.Header>
  <ScrollView contentContainerStyle={{padding:16,paddingBottom:40,gap:14}}>
   <Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:18,borderWidth:1,borderColor:colors.outline}}>
    <Avatar.Icon size={58} icon="cloud-upload-outline" style={{backgroundColor:colors.blue,alignSelf:'center'}} color="#FFFFFF"/>
    <Text variant="titleLarge" style={{color:colors.text,textAlign:'center',marginTop:12}}>پشتیبان کامل اطلاعات و عکس‌ها</Text>
    <Text style={{color:colors.muted,textAlign:'right',lineHeight:25,marginTop:8}}>تمام جدول‌های دیتابیس، معاملات، حواله‌ها، مشتریان، صراف‌ها، تاریخچه و عکس‌های ذخیره‌شده در گوشی داخل یک فایل پشتیبان قرار می‌گیرند.</Text>
    <Button mode="contained" icon="download" loading={busy} disabled={busy} onPress={makeBackup} style={{marginTop:18}}>ساخت و ذخیره پشتیبان کامل</Button>
   </Surface>
   <Surface style={{backgroundColor:colors.surface,borderRadius:18,padding:18,borderWidth:1,borderColor:colors.outline}}>
    <Avatar.Icon size={58} icon="backup-restore" style={{backgroundColor:colors.orange,alignSelf:'center'}} color="#FFFFFF"/>
    <Text variant="titleLarge" style={{color:colors.text,textAlign:'center',marginTop:12}}>بازیابی اطلاعات و عکس‌ها</Text>
    <Text style={{color:'#FFBE91',textAlign:'right',lineHeight:24,marginTop:8}}>بازیابی، اطلاعات فعلی جدول‌های موجود را با نسخهٔ پشتیبان جایگزین می‌کند. پیش از بازیابی، از اطلاعات فعلی نیز پشتیبان بگیر.</Text>
    <Button mode="outlined" icon="file-upload-outline" loading={busy} disabled={busy} onPress={()=>setConfirmRestore(true)} style={{marginTop:16}}>انتخاب فایل و بازیابی</Button>
   </Surface>
   {!!message&&<Surface style={{backgroundColor:colors.surface2,borderRadius:14,padding:14}}><Text style={{color:colors.text,textAlign:'right',lineHeight:24}}>{message}</Text></Surface>}
   <Text style={{color:colors.muted,textAlign:'center',lineHeight:22}}>فایل پشتیبان شامل اطلاعات مالی و عکس‌ها است؛ آن را فقط در فضای امن نگه‌داری کن.</Text>
  </ScrollView>
  <Portal><Dialog visible={confirmRestore} onDismiss={()=>setConfirmRestore(false)} style={{backgroundColor:colors.surface}}><Dialog.Title style={{color:colors.text,textAlign:'right'}}>تأیید بازیابی اطلاعات</Dialog.Title><Dialog.Content><Text style={{color:colors.muted,textAlign:'right',lineHeight:25}}>با ادامه، داده‌های فعلی جدول‌های موجود پاک و داده‌های فایل انتخابی وارد می‌شوند. آیا مطمئنی؟</Text></Dialog.Content><Dialog.Actions><Button onPress={()=>setConfirmRestore(false)}>انصراف</Button><Button textColor="#FF9B9B" onPress={restoreBackup}>ادامه و انتخاب فایل</Button></Dialog.Actions></Dialog></Portal>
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

const buildStyles=()=>({
  root: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  dashboard: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 48, gap: 8 },
  hero: { backgroundColor: colors.surface, borderRadius: 28, padding: 20, borderWidth: 1.5, borderColor: colors.primary, elevation: 5 },
  heroTop: { flexDirection: I18nManager.isRTL?'row-reverse':'row', justifyContent: 'space-between', alignItems: 'center' },
  logo: { backgroundColor: colors.primary },
  chip: { backgroundColor: '#1B4168' },
  chipText: { color: '#A8DFFF' },
  heroTitle: { color: colors.text, textAlign: I18nManager.isRTL?'right':'left', marginTop: 10 },
  heroSubtitle: { color: colors.muted, textAlign: 'right', marginTop: 5 },
  heroLine: { height: 1, backgroundColor: colors.outline, marginVertical: 14 },
  heroFoot: { color: colors.secondary, textAlign: 'right' },
  sectionHead: { marginTop: 20, marginBottom: 14, alignItems: 'flex-end', paddingHorizontal: 12, paddingVertical: 10, gap: 3, borderRightWidth: 4, borderRightColor: colors.secondary, backgroundColor: colors.surface2, borderRadius: 12 },
  sectionTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  sectionCaption: { color: colors.muted, marginTop: 3 },
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12, columnGap: 0 },
  menuCard: { width: '48.5%', minHeight: 94, borderRadius: 16, borderWidth: 1, borderColor: '#FFFFFF88', overflow: 'hidden', elevation: 2 },
  menuContent: { minHeight: 92, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 9 },
  iconBubble: { width: 52, height: 52, borderRadius: 16, backgroundColor: '#FFFFFF12', borderWidth: 1, borderColor: '#FFFFFFB8', alignItems: 'center', justifyContent: 'center', elevation: 2, shadowColor: '#FFFFFF', shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  menuTitle: { color: '#FFFFFF', textAlign: 'right', marginTop: 0, fontWeight: '900', fontSize: 15, lineHeight: 21 },
  menuHint: { color: '#FFFFFFE0', textAlign: 'right', marginTop: 2, lineHeight: 14, fontSize: 10 },
  footer: { color: '#7894B5', textAlign: 'center', marginTop: 25 },
  screen: { flex: 1, backgroundColor: colors.background },
  appbar: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.outline, elevation: 2 },
  appbarTitle: { color: colors.text, textAlign: 'right', fontWeight: '800', fontSize: 19 },
  customerBody: { flex: 1, paddingHorizontal: 20 },
  search: { backgroundColor: colors.surface, borderRadius: 16, marginTop: 8 },
  searchInput: { color: colors.text, textAlign: 'right' },
  customerSummary: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: 20, marginBottom: 16, padding: 12, borderRadius: 16, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.outline },
  summaryTitle: { color: colors.text },  countChip: { backgroundColor: '#183C60' },
  countText: { color: '#A8DFFF' },
  customerList: { paddingHorizontal: 3, paddingBottom: 110, gap: 8 },
  customerDetail: { padding: 12, paddingBottom: 36, gap: 7 },
  detailHero: { backgroundColor: colors.surface, borderRadius: 18, padding: 12, alignItems: 'center', borderWidth: 1.5, borderColor: colors.primary, elevation: 2 },
  detailName: { color: colors.text, marginTop: 10 },
  detailDivider: { width: '100%', marginVertical: 9, backgroundColor: colors.outline },
  detailSectionTitle: { color: colors.text, alignSelf: 'flex-end', marginBottom: 16, marginTop: 8 },
  balanceGrid: { width: '100%', flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 13 },
  balanceTile: { width: '48.5%', minHeight: 82, backgroundColor: colors.surface2, borderRadius: 19, padding: 15, alignItems: 'flex-end', justifyContent: 'center', borderWidth: 1, borderColor: colors.outline, elevation: 1 },  balanceCurrency: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  balanceValue: { fontSize: 18, fontWeight: '800', marginTop: 2, color: colors.text },
  balanceMeaning: { color: colors.muted, fontSize: 10, marginTop: 0 },
  addEntryButton: { marginTop: 18, width: '100%', borderRadius: 14 },
  entryCard: { backgroundColor: colors.surface, borderRadius: 21, marginBottom: 15, borderWidth: 1, borderColor: colors.outline, elevation: 2 },
  entryRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  entryAmount: { fontWeight: '700', fontSize: 14 },
  entryKinds: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10, marginVertical: 13 },
  currencyChoices: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 9, marginVertical: 12 },
  customerCard: { backgroundColor: colors.surface, borderRadius: 15, borderWidth: 1, borderColor: colors.outline, elevation: 1 },
  customerRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingVertical: 7, paddingHorizontal: 10 },
  customerAvatar: { backgroundColor: '#1C5683' },
  customerInfo: { flex: 1, alignItems: 'flex-end' },
  customerName: { color: colors.text, textAlign: 'right', fontWeight: '700', fontSize: 15 },
  customerMeta: { color: colors.muted, textAlign: 'right', marginTop: 3 },
  empty: { backgroundColor: colors.surface, borderRadius: 26, padding: 30, alignItems: 'center', marginTop: 20, borderWidth: 1.5, borderColor: colors.outline, elevation: 1 },
  emptyIcon: { backgroundColor: '#173C5E', marginBottom: 12 },
  emptyTitle: { color: colors.text, textAlign: 'center' },
  emptyText: { color: colors.muted, textAlign: 'center', marginTop: 6 },
  addFirst: { marginTop: 17 },
  fab: { position: 'absolute', right: 18, bottom: 22, backgroundColor: colors.primary },
  dialog: { backgroundColor: colors.surface, borderRadius: 26, borderWidth: 1, borderColor: colors.outline },
  dialogTitle: { color: colors.text, textAlign: 'right' },
  formInput: { marginBottom: 12, backgroundColor: colors.surface2, borderRadius: 14 },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  placeholderTitle: { color: colors.text, marginTop: 18 },
  placeholderText: { color: colors.muted, textAlign: 'center', lineHeight: 27, marginTop: 10 }
});
let styles=StyleSheet.create(buildStyles() as any);

export default Root;
// Trigger production OTA publication for the approved accounting balance update.
