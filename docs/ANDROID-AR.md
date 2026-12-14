# Android Release

يستهدف الملف Al-Amroniya.apk أجهزة Android بمعمارية arm64-v8a، مع حد أدنى Android 7.0 (API 24). إصدار التطبيق 4.0.0 ورقم البناء 2 ومعرّف الحزمة org.amroniya.medicalcenter. اسم حزمة التسليم على GitHub هو v1.0.0. لا يتطلب التطبيق Expo Go أو عملية Metro بعد التثبيت. تبقى عمليات الدخول والقراءة والحجز بحاجة إلى الخادم.

## التحقق من النسخة المسلّمة

- بصمة SHA-256 لملف Al-Amroniya.apk هي `e9911e5d8eeaf34b9c26bb23a87ea912949ea2c6db905dcfa944969f1a3c4b56`.
- بصمة SHA-256 لشهادة الموقّع هي `028ac31dc1188738ae0c8bbfd280c30eb65735c3c4a67a132df38b664ef0009b`.
- على Windows يمكن مقارنة بصمة الملف الناتجة من `Get-FileHash .\Al-Amroniya.apk -Algorithm SHA256` بالقيمة الأولى. تُستخدم القيمة الثانية للتحقق من هوية موقّع الإصدار. مخزن المفتاح وكلمة مروره غير مرفقين، ويلزم حفظهما على نحو منفصل وآمن قبل انتهاء بيئة البناء لتوقيع تحديثات النسخة المثبتة.

## الاتصال

بعد التثبيت افتح «متابعة» ثم «إعدادات الاتصال». أدخل عنوان HTTPS الذي يقدمه المركز، مثل https://clinic.example.org، واضغط «تحقق واحفظ». يمكن فتح الإعداد نفسه من الملف الشخصي. الإصدار لا يقبل HTTP أو كلمة مرور داخل العنوان. لا يوجد عنوان افتراضي فعلي ما لم يضبطه المشغّل قبل التجميع. تُستخدم لغة عربية أو فارسية أو إنجليزية وتقويم ميلادي أو فارسي من الواجهة.

يتحقق الهاتف من نجاح /api/v1/health واتصال قاعدة البيانات قبل الحفظ. يفصل الجلسة الحالية عند تغيير الوجهة حتى لا يرسل رمز الخادم القديم إلى الخادم الجديد. لا تستخدم رابط مستودع المصدر كعنوان للخدمة. راجع DEPLOY-AR.md.

## إعادة الإنتاج

يتطلب البناء Node 24 وJDK 21 وAndroid SDK Platform 37.0 وBuild Tools 37.0.0 و36.0.0 وNDK 27.1.12297006 وCMake 3.22.1. يستخدم غلاف Gradle الإصدار 9.4.1 مع AGP 9.2.1، وقد ينزّل Gradle أداة JDK 17 لبعض التبعيات. يضبط Expo SDK 58 المستوى المستهدف 36. نفذ الأوامر التالية من الجذر في Bash بعد ضبط ANDROID_HOME.

```bash
npm ci --prefix mobile
npm run typecheck:mobile
npm --prefix mobile run lint
cd mobile
npx expo prebuild --platform android --no-install
cd android
NODE_ENV=production ./gradlew :app:assembleRelease --no-daemon --no-build-cache --max-workers=1 \
  -PreactNativeArchitectures=arm64-v8a -Pandroid.enableMinifyInReleaseBuilds=false \
  -Pkotlin.compiler.execution.strategy=in-process \
  -I ../../scripts/android-low-memory.gradle -I ../../scripts/android-architectures.gradle
cd ../..
```

الناتج في هذه المرحلة غير موقّع. يفصل السكربت توقيع Release عن مفتاح التصحيح الافتراضي لقالب Expo. يقيّد البناء مهام الترجمة المتوازية ويقلّل رموز التصحيح في C++ لتخفيض استهلاك القرص. استُخدم تعطيل تصغير R8 في هذا البناء لتقليل الحمل، وجرى تجميع JavaScript للإنتاج بواسطة Hermes.

## التوقيع

احتفظ بمخزن PKCS12 خارج المستودع وفي نسخة آمنة خارج بيئة البناء. استخدم المفتاح نفسه في كل تحديث وزد versionCode. لا تنشر المخزن ولا كلمة مروره ولا تضفهما إلى GitHub. لن تقبل أجهزة Android تحديثًا بمفتاح آخر فوق النسخة الحالية.

لإنشاء مفتاح مستقل لتطبيق جديد فقط، استخدم keytool مع اسم ملف جديد في مجلد خاص. لتحديث النسخة المسلّمة استخدم مفتاح الإصدار الأصلي. يتوقع سكربت التوقيع كلمة مرور مشتركة للمخزن والمفتاح.

```bash
export AMRONIYA_KEYSTORE=/secure/location/release.p12
export AMRONIYA_KEY_ALIAS=amroniya-release
read -rsp 'Signing password ' AMRONIYA_STORE_PASSWORD
export AMRONIYA_STORE_PASSWORD
bash scripts/sign-apk.sh
unset AMRONIYA_STORE_PASSWORD
```

يفحص السكربت بنية الحزمة وحزمة Hermes والمكتبات وCRC ثم يطبع SHA-256. لفحص ملف مستقل من الجذر نفذ ما يلي.

```bash
"$ANDROID_HOME/build-tools/37.0.0/apksigner" verify --verbose --print-certs release/Al-Amroniya.apk
"$ANDROID_HOME/build-tools/37.0.0/zipalign" -c -P 16 4 release/Al-Amroniya.apk
python3 scripts/verify-apk.py release/Al-Amroniya.apk
```

على Windows استعمل BUILD-APK.ps1 -Local -LowMemory مع JDK وSDK وPython ومتغيرات التوقيع نفسها. يتيح BUILD-APK.ps1 دون -Local ملف preview الخاص بخدمة EAS ويتطلب حساب Expo وإعداد توقيع ملائم. لا تُرسل مفاتيح محلية إلى خدمة خارجية دون قرار المالك.

## قبول على هاتف

تحقق من بصمة الشهادة قبل تثبيت الحزمة. يمكن تثبيتها بفتحها على هاتف متوافق أو باستخدام adb install -r release/Al-Amroniya.apk. افصل Metro وتحقق من ظهور شاشة الاتصال ثم من الدخول والحجز مقابل نطاق HTTPS. اختبر تدوير التقويم وتبديل اللغة ومشاركة ملف طبي اصطناعي وتسجيل الخروج. إن رفض Android التحديث فافحص هوية الحزمة وبصمة الشهادة ورقم البناء أولًا. لا تُزل تطبيقًا يحوي بيانات محلية قبل التأكد من حفظها.
