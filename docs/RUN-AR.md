# دليل التشغيل والترقية

## ترقية V3 أو V2 أو V1 على Windows

1. فك الأرشيف في مجلد جديد، واحتفظ بمجلد مشروعك السابق. انسخ backend/.env المحلي إلى backend/.env في الإصدار الجديد دون نشره. لا تنسخ قاعدة بيانات فارغة فوق الحالية ولا تشغل seed تلقائيًا.
2. احفظ نسخة احتياطية بآلية PostgreSQL المعتادة قبل الترقية. السكربت BACKUP.ps1 في هذا الإصدار يعمل بعد الترحيل ويشمل الجداول الجديدة؛ لا يستخدم مع البنية القديمة مباشرة.
3. تأكد من DB_HOST وDB_PORT وDB_NAME وDB_USER وDB_PASSWORD. أبق DB_NAME الحالي al_amroniya_db. أضف JWT_SECRET بطول 32+ وBACKUP_KEY منفصلًا بطول 16+ وHOST=0.0.0.0 وPORT=4000. إعدادات .env.example أمثلة وليست أسرارًا صالحة.
4. من PowerShell 5.1 داخل المجلد الجديد نفذ `powershell -File .\INSTALL.ps1`. يثبت الاعتمادات ويبني الخادم ويرحل القاعدة ويجهز الويب ويفحص الهاتف. لا يحتاج ADMIN_PASSWORD لترقية حسابات موجودة. يفشل الترحيل ويرجع كامل المعاملة إذا تعارضت قيود البيانات؛ لا يصلح البيانات بحذفها.
5. نفذ `powershell -File .\START.ps1`. الويب http://localhost:3000 والخادم http://localhost:4000/api/v1/health. يشغل كل خدمة في نافذة مستقلة. STOP.ps1 يوقف عمليات هذا المشروع المسجلة فقط، ولا يوقف PostgreSQL.
6. يستخدم إصدار Android اتصال HTTPS. أدخل عنوان المركز في إعدادات الاتصال قبل الدخول أو من الملف الشخصي ثم اضغط «تحقق واحفظ». لا يلزم إعادة البناء عند تغييره. لعناوين HTTP المحلية استخدم بيئة تطوير فقط.

## تثبيت جديد

أنشئ قاعدة PostgreSQL 17 ودورًا يملك schema التطبيق بالطريقة المعتادة، واضبط backend/.env. أضف ADMIN_PASSWORD فريدًا بطول 12+، وPLATFORM_PASSWORD إذا أردت حساب مدير المنصة. نفذ `INSTALL.ps1 -Initialize`. حساب المدير admin@amroniya.local وحساب المنصة الاختياري owner@amroniya.local. لا يغير setup كلمات مرور موجودة. احذف متغيري كلمات إعداد المدير من .env بعد الإعداد.

## Linux أو macOS

من backend نفذ npm ci ثم npm run migrate للترقية، أو npm run setup للتثبيت الجديد، ثم npm run build وnpm start. من web نفذ npm ci وnpm run build وnpm run dev. من mobile نفذ npm ci وnpm start. ثبّت اعتماد الجذر بواسطة npm ci قبل اختبارات المتصفح. الخادم يقدم web/dist أيضًا على منفذ API بعد البناء، ويمكن استخدامه خلف reverse proxy واحد.

## بيانات العرض الاختيارية

من backend، اضبط DEMO_PASSWORD محليًا بطول 12+ ثم `npm run seed:demo`. ينشئ حسابي doctor.demo@amroniya.local وcardio.demo@amroniya.local وحساب patient.demo@amroniya.local وأوقاتًا مستقبلية، ولا يستبدل كلمات مرور حساب موجود. جميع الأسماء والمحتويات اصطناعية. seed لا يعمل تلقائيًا مع INSTALL أو migrate.

## النسخ والاستعادة

بعد الترقية اضبط BACKUP_KEY ونفذ `BACKUP.ps1`. يحتفظ الملف بجميع المراكز والملفات الطبية؛ لا تنشره ولو كان مشفرًا. اختبر الاستعادة دوريًا. أنشئ قاعدة هدف جديدة فارغة، ثم `RESTORE.ps1 -Path C:\Backups\snapshot.amr -TargetDatabase amroniya_restore`. يطلب كتابة اسم الهدف ويمنع أي استعادة فوق قاعدة غير فارغة. يبقى المصدر دون تغيير. بعد مراجعة النتائج غيّر DB_NAME يدويًا إذا أردت تشغيل النسخة المستعادة. فقدان BACKUP_KEY يمنع فك النسخة.

## الاختبارات

أنشئ قاعدة منفصلة اسمها يحتوي test ودور اختبار يملك CREATEDB لاختبارات قواعد الترحيل المؤقتة فقط. `TEST.ps1 -TestDatabase amroniya_test` يبني ويشغل تكامل PostgreSQL ويفحص الويب والهاتف. لا تستخدم قاعدة المستخدم. اختبارات الترحيل تنشئ وتحذف ثلاث قواعد مؤقتة بأسماء عشوائية. للتجربة من backend مرر DB_NAME=amroniya_test في البيئة وشغل npm test. ثبت Chromium عبر `npx playwright install chromium` من الجذر، وشغل الويب والخادم ثم `TEST.ps1 -TestDatabase amroniya_test -Browser` مع TEST_ADMIN_EMAIL وTEST_ADMIN_PASSWORD وTEST_PLATFORM_PASSWORD لحساب اختبار في خادم العرض. اختبارات المتصفح تكتب بيانات اصطناعية في المركز المختار، فلا توجهها لقاعدة حقيقية.

## Android

راجع [دليل البناء والتوقيع](ANDROID-AR.md) و[النشر عبر HTTPS](DEPLOY-AR.md). في ملف الإصدار الموزع على أجهزة ARM64 اختر عنوان الموقع الحقيقي في إعدادات الاتصال. لا تستخدم رابط GitHub كعنوان خادم.
