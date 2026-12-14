# Al Amroniya Medical Center for Android

يحتوي مجلد `mobile/` على مصدر تطبيق Android المبني بـReact Native وExpo.
يحتوي ملف `Al-Amroniya-Final.zip` على APK الموقّع والسورس الكامل
ودليل التشغيل، بما في ذلك خادم التطبيق والموقع وترحيلات قاعدة البيانات.

لتشغيل مصدر الهاتف أثناء التطوير استخدم Node.js 24 ثم نفّذ من داخل `mobile/`
الأمر `npm ci` ثم `npm start`. بعد تثبيت APK على جهاز ARM64 بنظام Android 7
أو أحدث، اضبط عنوان HTTPS للخادم في إعدادات اتصال التطبيق. راجع دليل Android
في `docs/ANDROID-AR.md` ودليل النظام الكامل داخل ZIP.
