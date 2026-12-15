# Al Amroniya Medical Center for Android

## عرض Android دون إنترنت | Offline Android demo

حمّل إصدار **v4.1.0** على هاتف ARM64 يعمل بنظام Android 7 أو أحدث. اختر
**الوضع التجريبي**، ثم اضغط على المريض أو الطبيب أو الإدارة لتعبئة بيانات
حساب العرض، واضغط **دخول تجريبي**. يعمل العرض دون عنوان خادم.

Install **v4.1.0**, choose **Demo Mode**, and select a role to fill its demo
sign-in fields. The demo keeps bookings locally and supports Arabic and English.

- [إصدار APK | APK release](https://github.com/jafarjafar21392002-code/al-omraniya-medical-center-mobile/releases/tag/v4.1.0)
- [دليل العرض | Demo guide](docs/OFFLINE-DEMO.md)
- [تقرير الاختبارات | Test report](docs/TEST-REPORT.md)

## المصدر وأرشيف الإصدار السابق | Source and earlier delivery

يحتوي مجلد `mobile/` على مصدر تطبيق Android المبني بـReact Native وExpo.
يحتوي ملف `Al-Amroniya-Final.zip` على APK الموقّع للإصدار 4.0.0 والسورس الكامل
ودليل التشغيل، بما في ذلك خادم التطبيق والموقع وترحيلات قاعدة البيانات.

لتشغيل مصدر الهاتف أثناء التطوير استخدم Node.js 24 ثم نفّذ من داخل `mobile/`
الأمر `npm ci` ثم `npm start`. بعد تثبيت APK على جهاز ARM64 بنظام Android 7
أو أحدث، اضبط عنوان HTTPS للخادم في إعدادات اتصال التطبيق. راجع دليل Android
في `docs/ANDROID-AR.md` ودليل النظام الكامل داخل ZIP.
