# حساب کتاب — React Native

این پروژه مستقل از برنامه اصلی Java Android است و در مسیر `app-rn/` نگهداری می‌شود. نسخه Java و داده‌های آن تغییر نمی‌کنند.

## راه‌اندازی

```bash
cd app-rn
npm install
npx expo start
```

## ساخت APK اندروید

برای ساخت APK مستقل، پروژه Expo را prebuild کرده و با Android Gradle build کنید:

```bash
npm install
npx expo prebuild --platform android
cd android
./gradlew assembleRelease
```

خروجی معمولاً در `android/app/build/outputs/apk/release/` قرار می‌گیرد.

## وضعیت انتقال

- [x] پایه Expo / React Native و TypeScript
- [x] فونت Vazirmatn و رابط راست‌به‌چپ
- [x] داشبورد با تم سرمه‌ای و کارت‌های رنگی
- [ ] انتقال پایگاه داده و مهاجرت امن داده‌های نسخه Java
- [ ] پیاده‌سازی کامل حواله‌ها، صراف‌ها، مشتریان و دریافت/پرداخت
- [ ] پیاده‌سازی گزارش‌ها، سود و زیان، بیلانس و تاریخچه تغییرات
- [ ] آزمون و ساخت APK امضاشده

**هشدار:** این اسکلت اولیه هنوز جایگزین نسخه اصلی نیست و صفحه‌های ماژول فعلاً اطلاع‌رسانی می‌کنند. تا تکمیل و آزمایش مهاجرت داده‌ها، از نسخه Java استفاده کنید.
