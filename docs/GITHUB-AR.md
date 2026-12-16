# المستودع المستقل وإدارة الإصدار

الوجهة المحددة لهذا المشروع هي jafarjafar21392002-code/al-amroniya-medical-center-v4. تحفظ الفروع سجل التطوير بدءًا من أساس V3 عند 4365fb8. عنوان origin وحده لا يثبت إنشاء المستودع أو نجاح الدفع. يجب أن يطابق اسم المالك والمستودع هذه الوجهة تمامًا وأن يكون المستودع خاصًا. لا تُستخدم مستودعات أخرى للاستيراد أو الدمج.

## الفروع

- يضم develop التغييرات أثناء التطوير.
- يحدّد main نسخة المصدر التي اجتازت الفحوص المحلية المذكورة في TEST-REPORT.
- يخص v1.0.0 أول حزمة تسليم من هذا المستودع. يحتفظ تطبيق الهاتف برقم إصدار 4.0.0 من خط التطوير الحالي.

## اختيار نسخة العمل

للحفاظ على السجل والفروع استخدم ملف التاريخ المرافق. يتضمن سجل Git أسماء مؤلفي التعديلات وبريدهم كما سجّلها Git. راجعها محليًا عبر `git log --format="%h %an <%ae> %s"` قبل الرفع. ملف ZIP يكفي لتشغيل المشروع دون سجل Git. تجنّب جمع ملفات ZIP وملف التاريخ وAPK داخل مجلد السورس.

## استعادة Git من حزمة التاريخ

عند تسلّم ملف al-amroniya-history.bundle منفصلًا، يمكن الحصول على نسخة محلية مستقلة تحمل تاريخ الفروع عبر الأوامر التالية. نفّذها فقط داخل مجلد جديد فارغ. لا تخلطها بمجلد مشروع آخر.

```bash
git clone -b main al-amroniya-history.bundle al-amroniya-medical-center-v4
cd al-amroniya-medical-center-v4
git branch develop origin/develop
git remote set-url origin https://github.com/jafarjafar21392002-code/al-amroniya-medical-center-v4.git
git remote -v
git log --oneline -8
git tag --list
```

## البدء من السورس وحده عند عدم نقل سجل Git

هذا المسار الاختياري يبدأ سجلًا جديدًا ولن ينقل التعديلات السابقة. فك al-amroniya-final.zip في مجلد جديد خارج أي مستودع. تأكد أن المجلد يحتوي README.md وbackend وmobile وweb وملف .gitignore. افتح الطرفية بداخله قبل إنشاء أي ملف إعداد محلي ثم شغّل الأوامر التالية. افحص قائمة الملفات المضافة قبل تنفيذ commit.

```bash
git init -b main
git add .
git status --short
git diff --cached --stat
```

إذا كانت القائمة تقتصر على ملفات المشروع ولا تضم ملفات خاصة، تابع بهذه الأوامر.

```bash
git commit -m "Import reviewed Al Amroniya V4 source"
git branch develop
git tag -a v1.0.0 -m "Al Amroniya Medical Center v1.0.0"
git remote add origin https://github.com/jafarjafar21392002-code/al-amroniya-medical-center-v4.git
git remote -v
```

## أول رفع من لابتوب جعفر

استخدم GitHub CLI بحساب المالك المخوّل. إذا كان المستودع الجديد موجودًا، افحص هويته وخصوصيته والملفات الموجودة قبل الدفع. لا تستخدم force أو mirror. استخدم أمر الإنشاء فقط إذا لم يُنشأ المستودع من قبل.

```bash
gh auth login --hostname github.com --git-protocol https --web --scopes workflow
gh api user --jq .login
gh repo create jafarjafar21392002-code/al-amroniya-medical-center-v4 --private
gh repo view jafarjafar21392002-code/al-amroniya-medical-center-v4 --json nameWithOwner,visibility,isEmpty,viewerPermission
```

بعد التأكد من أن الوجهة هي المستودع الخاص الفارغ المطلوب، ومن عدم وجود ملفات حساسة في سجل Git، استخدم الأوامر الآتية.

```bash
git push -u origin main
git push -u origin develop
git push origin refs/tags/v1.0.0
git ls-remote origin refs/heads/main refs/heads/develop refs/tags/v1.0.0
```

قارِن البصمات مع git show-ref. يُشغل verify.yml اختبار PostgreSQL وChromium والبناء وفحوص الهاتف وحاوية التطبيق. يُنشئ android.yml عند التشغيل اليدوي أو تغيير ملفات الهاتف حزمة غير موقّعة للفحص والتوقيع في بيئة المالك. لا تنتقل مفاتيح Android لخوادم Actions.

## مسودة الإصدار

تحقق من نتائج Actions ومن توافق APK وبصمته مع المصدر المراجع. أنشئ مجلد release في جذر نسخة Git وضع فيه Al-Amroniya.apk. اضبط ANDROID_HOME وAMRONIYA_CERT_SHA256 ببصمة شهادة التوقيع العامة المتوقعة. نفّذ في Bash الأمر التالي بعد التحقق من الوسم المرفوع.

```bash
export AMRONIYA_CERT_SHA256=028ac31dc1188738ae0c8bbfd280c30eb65735c3c4a67a132df38b664ef0009b
bash scripts/draft-release.sh --verify-only
bash scripts/draft-release.sh jafarjafar21392002-code/al-amroniya-medical-center-v4
```

يتحقق السكربت من هوية المستودع وخصوصيته ووسم الإصدار والشهادة وملفات التطبيق. يُنشئ أرشيف المصدر من Git، ثم يُرفق الحزمة الموقّعة وZIP وبصمتيهما في مسودة خاصة. لا يتولى نشر المسودة علنًا.
