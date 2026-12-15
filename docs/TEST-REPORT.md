# تقرير التحقق من Android 4.1.0 | Android demo verification

نجح تشغيل الاختبارات الـ41 السابقة و6 اختبارات إضافية على Linux وNode.js 24،
مع قاعدة PostgreSQL 17 مؤقتة. اختبرت الحسابات التجريبية الثلاثة، رفض الدخول
الخاطئ، الحجز والتكرار والإلغاء وإعادة الحجز، إتمام زيارة للطبيب وحدود صلاحياته،
عمل الإدارة، إعادة القراءة من القرص في عمليات جديدة دون شبكة، والتراجع عن
حفظ غير مكتمل. نجح TypeScript وExpo lint.

اختُبرت واجهات العرض باستخدام React Native Web في Chromium بعرض هاتف، مع
محاكاة استدعاءات ملفات Expo بتخزين المتصفح. نجحت العربية RTL والإنجليزية LTR،
وإدارة الأدوار والحجز والإلغاء والاستعادة بعد إعادة التحميل. بقي سياق المتصفح
دون اتصال أثناء الإجراءات ولم تصدر طلبات API. هذا فحص للواجهة والمنطق
ولا يختبر تخزين Expo الأصلي أو تثبيت APK على Android. لم يظهر جهاز أو محاكي
متصل في قائمة ADB.

نجح `assembleRelease` خلال 18 دقيقة و55 ثانية. فُحص الملف الموقّع
`Al-Amroniya-Demo-4.1.0.apk` باستخدام `apksigner` و`zipalign`. تحقق
توقيع v2 وv3 وتطابقت شهادة الإصدار السابق. الحزمة
`org.amroniya.medicalcenter` بالإصدار 4.1.0 ورقم البناء 3، وتدعم ARM64
ابتداءً من Android 7. تحتوي على حزمة Hermes وعلى شاشتَي اختيار الوضع
وعلى منطق العرض. بقي ملف الإصدار السابق كما هو.

بصمة الملف الجديد بخوارزمية SHA-256 هي
`192f8a66b74a0317a5b4b6ef7bf1be820fd4e3924178fb34884135c81191bec2`.

نتائج الإصدار 4.0.0 وتفاصيل الاختبارات المرجعية موجودة داخل `Al-Amroniya-Final.zip` في `source/docs/TEST-REPORT.md`.

## English summary

All 47 automated test results passed, including 41 regression results and six
offline demo checks. Chromium exercised Arabic RTL and English LTR with network
access disabled during the workflow. The browser test substituted browser
storage for native Expo file operations. Android device installation, launch
and restart were not run because no Android device or emulator was connected.

The signed ARM64 APK passed signature schemes v2 and v3, package structure and
alignment checks. It has the same signing certificate and package ID as 4.0.0.
