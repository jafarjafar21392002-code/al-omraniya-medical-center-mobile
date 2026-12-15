# Offline Android demo | تجربة Android دون إنترنت

## العربية

نزّل [ملف APK من إصدار v4.1.0](https://github.com/jafarjafar21392002-code/al-omraniya-medical-center-mobile/releases/tag/v4.1.0) عبر قسم Releases في المستودع.

ثبّت إصدار Android 4.1.0 على هاتف ARM64 يعمل بإصدار Android 7 أو أحدث.
من شاشة البداية اختر **الوضع التجريبي**. لا يلزم إدخال عنوان خادم.
يمكن تشغيل العرض ووضع الطيران مفعّل. كل الأسماء والمواعيد في هذا الوضع خيالية.

| الدور | البريد التجريبي |
|---|---|
| المريض | `patient@demo.invalid` |
| الطبيب | `doctor@demo.invalid` |
| الإدارة | `admin@demo.invalid` |

اضغط على اسم الدور لتعبئة البريد وبيانات الدخول التجريبية تلقائيًا، ثم **دخول تجريبي**. اعرض الأطباء والتخصصات
بصفة مريض، اختر وقتًا واحجزه. يختفي الوقت من الأوقات المتاحة بعد الحجز.
افتح الحجوزات وألغِه ليصبح متاحًا من جديد. يمكن إجراء حجز ثم تسجيل الخروج
والدخول كطبيب لتسجيل إتمام زيارة تجريبية أو إضافة وقت لطبيبه. يرى المدير
جميع حجوزات العرض وعددها بحسب الحالة، ويمكنه فتح أوقات للأطباء أو إغلاق
الأوقات الشاغرة وإلغاء الحجوزات. لإضافة وقت كمدير، اختر الطبيب أولًا ثم
اضغط «إضافة وقت العرض التالي». يضيف الزر أول خانة غير مكررة عند الساعة
الواحدة ظهرًا بدءًا من اليوم التالي. الأوقات الابتدائية تمتد أسبوعًا من
أول تغيير يحفظ البيانات.

اختر **English** أو **العربية** في أي وقت. العربية باتجاه اليمين إلى
اليسار. لإثبات استمرار الحجز، احجز ثم أغلق التطبيق بالكامل وافتحه واختر الوضع
التجريبي وسجّل الدخول من جديد. الحساب نفسه غير محفوظ، أما الحجوزات والأوقات
فتبقى. حذف التطبيق أو مسح بياناته يحذف بيانات العرض.

لاستخدام حساب مركز حقيقي، اضغط **اختيار الوضع** واختر **الوضع الحقيقي**.
يحتاج تسجيل الدخول الحقيقي والحجز والسجلات والوصفات والتقارير وإدارة المنصة
إلى خادم HTTPS وقاعدة PostgreSQL. لا تُدخل معلومات مرضى حقيقية في وضع العرض.

## English

Install Android 4.1.0 on an ARM64 phone running Android 7 or later. Choose
**Demo Mode** at startup. Airplane mode is supported by design. No server address
is needed. Select Patient, Doctor, or Administration to fill the matching account
from the table above, then tap **Demo sign-in**.

As a patient, browse the doctors and specialties, book an available time, and
cancel it from Appointments. A booked slot disappears from availability and a
cancelled slot becomes available again. The doctor sees their own appointments
and can complete a simulated visit or manage their times. Administration can
review totals, cancel bookings, select a doctor, and add or close open slots.
Each added slot uses the first unused 1 p.m. time starting tomorrow. The initial
sample covers a week after the first saved change.

To verify persistence, book a slot, close the app, reopen it, and sign in to
Demo Mode again. The app remembers appointments and slots. Your demo session
stays in memory and ends when you leave the mode. Choose **Production Mode** to
use the existing HTTPS server for real account and clinical features.

## Isolation and storage

```mermaid
flowchart LR
    Start[Mode chooser] --> Demo[Offline demo]
    Demo --> Logic[Local scheduling and fictional roles]
    Logic --> Files[(Private Android app files)]
    Start --> Production[Production client]
    Production --> HTTPS[HTTPS health check and REST]
    HTTPS --> Express[Express JWT and role checks]
    Express --> DB[(PostgreSQL)]
```

Demo Mode stores only synthetic schedule rows, without passwords, authentication
tokens, or real patient fields. It uses versioned snapshots in the Android app
sandbox. The original production and database diagrams still apply to the
production branch. The APK keeps the existing package ID and Android signing
identity. Version code 3 supersedes code 2 without overwriting the previous
download file.

## Verification

The 4.1.0 verification used `node --test tests/demo.cjs` in the build workspace with Node.js 24. The persistence test starts
new Node processes with network calls blocked and reads data from disk. This test
covers the demo engine. See the [test report](TEST-REPORT.md). On-device validation also requires installing the APK,
turning on airplane mode, checking both languages, and force-stopping and
relaunching the app after booking.
