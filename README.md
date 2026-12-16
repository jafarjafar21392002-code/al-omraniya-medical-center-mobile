# Al Amroniya Medical Center

تطبيق طبي بثلاث لغات للمريض والطبيب وإدارة المركز ومدير المنصة. يجمع هذا المستودع مصدر Android والويب وخادم Express وقاعدة PostgreSQL 17. بُني على مشروع V3 المرفق. يظل رقم التطبيق الداخلي 4.0.0، ويخص اسم v1.0.0 أول حزمة تسليم من هذا المستودع.

![صفحة الدخول](docs/screenshots/login-ar.png)

## التشغيل

استخدم Node.js 24 وPostgreSQL 17. ثبّت الاعتمادات من جذر المشروع.

```bash
npm ci
npm ci --prefix backend
npm ci --prefix web
npm ci --prefix mobile
npm run build
```

اضبط backend/.env محليًا وفق backend/.env.example. للترقية، خذ نسخة احتياطية واستخدم إعدادات القاعدة السابقة ثم نفّذ `npm --prefix backend run migrate`. للتثبيت على قاعدة جديدة جهّز كلمات البداية ونفّذ `npm --prefix backend run setup`. شغّل `npm --prefix backend start` ثم افتح http://localhost:4000 في بيئة التطوير. يقدّم الخادم نسخة الويب المجمّعة.

يستخدم Android نفس الخادم. اختر عنوان الموقع المنشور عبر HTTPS من إعدادات الاتصال. لا يتطلب تغيير العنوان إعادة تثبيت التطبيق.

| المجلد | المحتوى |
|---|---|
| backend/ وdatabase/ | المصادقة والصلاحيات والمواعيد والزيارات والمرفقات والتقارير وترحيلات PostgreSQL |
| mobile/ | تطبيق React Native وExpo مع إعدادات الاتصال والتقويمين واللغات الثلاث |
| web/ | React وVite مع صفحات الأدوار الأربعة ولوحة إدارة المراكز |
| tests/ | اختبارات API وقاعدة البيانات واستعادة النسخ والمتصفح والإعدادات |
| scripts/ و.github/workflows/ | التشغيل والبناء والتوقيع والفحص الآلي وإعداد الإصدار |
| docs/ | التقارير والرسوم وأدلة التشغيل والنتائج الفعلية |

## الأدلة والتقييم

- [التشغيل وترقية V3](docs/RUN-AR.md) و[النشر على الإنترنت](docs/DEPLOY-AR.md)
- [المستودع المستقل والفروع وإدارة الإصدار](docs/GITHUB-AR.md)
- [بناء Android والتحقق من التوقيع](docs/ANDROID-AR.md)
- [تقرير الاختبارات](docs/TEST-REPORT.md) و[حالة الإصدار](docs/RELEASE-STATUS.md)
- [المتطلبات](docs/REQUIREMENTS.md) و[المعمارية](docs/ARCHITECTURE.md) و[مخطط قاعدة البيانات](docs/diagrams/database-erd.svg)
- [تقرير التخرج بالفارسية](docs/reports/REPORT-FA.docx) و[نسخة نصية](docs/reports/REPORT-FA.md)

تُنفَّذ الاختبارات في قاعدة مستقلة تحتوي كلمة test في اسمها. الدفع محاكاة، والإشعارات داخل التطبيق. لا يتضمن المشروع قاعدة بيانات تشغيلية أو بيانات مرضى أو مفاتيح إصدار. راجع حدود التحقق قبل الاعتماد على النسخة في بيئة طبية.

## عرض Android دون إنترنت | Offline Android demo

حمّل إصدار **v4.1.0** على هاتف ARM64 يعمل بنظام Android 7 أو أحدث. اختر
**الوضع التجريبي**، ثم اضغط على المريض أو الطبيب أو الإدارة لتعبئة بيانات
حساب العرض، واضغط **دخول تجريبي**. يعمل العرض دون عنوان خادم.

Install **v4.1.0**, choose **Demo Mode**, and select a role to fill its demo
sign-in fields. The demo keeps bookings locally and supports Arabic and English.

- [إصدار APK | APK release](https://github.com/jafarjafar21392002-code/al-omraniya-medical-center-mobile/releases/tag/v4.1.0)
- [دليل العرض | Demo guide](docs/OFFLINE-DEMO.md)
- [تقرير الاختبارات | Test report](docs/TEST-REPORT.md)

## الإصدار 4.0.0 | Release 4.0.0

كان المصدر الكامل وAPK الإصدار 4.0.0 داخل الملف `Al-Amroniya-Final.zip` في
المستودع. نُقلت ملفات المصدر من الأرشيف إلى المستودع كما هي، وبقي الأرشيف
نفسه في سجل Git ضمن الالتزام `8e9faa5`. تقرير اختبارات الإصدار 4.0.0 موجود في
[docs/TEST-REPORT-4.0.0.md](docs/TEST-REPORT-4.0.0.md).

The full source that was shipped inside `Al-Amroniya-Final.zip` is now tracked
directly in this repository, byte-identical to the archive. The archive itself,
including the signed 4.0.0 APK, remains available in Git history at commit
`8e9faa5`.
