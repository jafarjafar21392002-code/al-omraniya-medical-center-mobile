# Al Amroniya Medical Center — Appointment Booking App

**University graduation project · Academic demonstration version 4.2.0 · Fictional data only**

مركز العمرونية الطبي — تطبيق Android لحجز المواعيد الطبية بثلاث واجهات: المريض والطبيب والإدارة.
اقرأ [القسم العربي](#بالعربية) في آخر الصفحة.

An Android application (React Native + Expo + TypeScript) backed by a Node.js/Express
REST API and a PostgreSQL database. One app serves three roles, each with its own
dashboard and navigation. All screens show live data from the backend; there are
no mock screens in the app.

| Patient | Doctor | Administrator |
|---|---|---|
| ![Patient home](docs/screenshots/app/02-patient-home.png) | ![Doctor home](docs/screenshots/app/03-doctor-home.png) | ![Admin home](docs/screenshots/app/04-admin-home.png) |

Screenshots are captured from the app's own screens (React Native Web rendering of the
same source) against the real demo backend by `tests/e2e-workflow.mjs`.

## Features by role

**Patient** — register and sign in · browse doctors by specialty and search · doctor profile ·
calendar of free times and "next available" · book · see status (pending, confirmed,
rejected, cancelled, completed, no-show) with an Arabic explanation · reschedule · cancel ·
notifications · personal health record (published visit reports).

**Doctor** — dashboard with today's appointments and booking requests · accept or reject
requests · confirm, undo confirmation, mark no-show, finalize a visit (diagnosis,
prescription, vital signs) · weekly working hours, slot generation, single slots, leave ·
own patients and their records.

**Administrator** — dashboard with statistics and 14-day activity · manage users (create
doctors/patients/admins, edit, deactivate) · manage medical specialties (departments) and
link doctors · manage all appointments (filter by status, search, accept, reject,
reschedule, cancel) · doctors' schedules · center information (phone, address, time zone) ·
audit log.

Security is enforced on the server, not only in the app: every route checks the role, a
patient can only read and change their own appointments, a doctor only appointments in
their own slots, and administrators cannot read clinical content. Double booking is
prevented by a row lock, advisory locks and a unique index; a concurrent-booking test
proves exactly one of two simultaneous requests wins.

## Architecture

```
Android app (Expo / React Native)  ──HTTP(S) JSON──►  Express API (/api/v1)  ──►  PostgreSQL
web/ (React + Vite admin & portal) ──────────────────►  same API, served by Express
```

| Folder | Contents |
|---|---|
| `mobile/` | Android app. Screens: `src/app/index.tsx`; translations (ar/fa/en): `src/lib/i18n.ts` |
| `backend/` | Express API: `auth.ts` (JWT + sessions), `scheduling.ts` (slots, booking, statuses), `admin.ts`, `clinical.ts`, `platform.ts` |
| `database/` | SQL migrations `schema.sql`, `v2.sql`, `v4.sql`, `v5.sql`, `v6.sql` (applied in order, tracked in `schema_migrations`) |
| `web/` | Browser version (React + Vite), served by the API |
| `tests/` | API/database tests, release checks, end-to-end app workflow |
| `scripts/` | `demo.mjs` (local demo), build and signing helpers |
| `docs/` | Architecture, requirements, diagrams (`docs/diagrams/`), screenshots, test evidence, reports |

Main API endpoints for appointments: `GET /slots`, `POST /appointments` (book),
`GET /appointments` (own, filters `status`, `doctor_id`), `POST /appointments/:id/cancel`,
`/reschedule`, `/status` (confirmed, booked, no_show), `/reject`, and
`POST /appointments/:id/record` (finalize visit). The database diagram is in
[docs/diagrams/database-erd.svg](docs/diagrams/database-erd.svg).

## Run the demonstration (no internet server needed)

Requirements: **Node.js 22 or 24** and **PostgreSQL 16 or 17** on one computer.

```bash
git clone https://github.com/jafarjafar21392002-code/al-omraniya-medical-center-mobile.git
cd al-omraniya-medical-center-mobile
DB_USER=postgres DB_PASSWORD=yourpassword npm run demo   # creates amroniya_demo if missing
```

`npm run demo` installs dependencies on first run, builds the API and website, applies the
migrations, creates the center and administrator, loads the fictional demo data, and starts
the server on port 4000. It prints the addresses to use, for example:

```
Website on this computer:  http://localhost:4000
Android app server address (same Wi-Fi):  http://192.168.1.10:4000
Android emulator on this computer:        http://10.0.2.2:4000
```

On Windows, double-click **`Start-Demo.bat`**: it checks Node.js and PostgreSQL, asks for the
PostgreSQL password (hidden, not stored) and starts the demo. Step-by-step guide in Persian for
running the demo on another computer: [PROFESSOR_DEMO_GUIDE.md](PROFESSOR_DEMO_GUIDE.md).

### Demo accounts (fictional)

Password for every account: **`AcademicDemo2026!`**

| Role | E-mail |
|---|---|
| Administrator | `admin@amroniya.local` |
| Doctor (family medicine) | `doctor.demo@amroniya.local` |
| Doctor (cardiology / paediatrics / dermatology) | `cardio.demo@`, `pediatrics.demo@`, `derm.demo@amroniya.local` |
| Patient | `patient.demo@amroniya.local`, `patient2.demo@amroniya.local` |

### Install and connect the Android app

1. Download the APK from [GitHub Releases](https://github.com/jafarjafar21392002-code/al-omraniya-medical-center-mobile/releases)
   (or from the latest "Android release build" run under **Actions → Artifacts**).
   Android 7.0 or newer; ARM64 phones and x86_64 emulators. If an older version of the app is
   installed, uninstall it first (the demo build may be signed with a different key).
2. Start the backend with `npm run demo` and keep the phone on the **same Wi-Fi** as the computer.
   Allow Node.js through the computer's firewall on port 4000 if asked.
3. Open the app → **متابعة** → **إعدادات الاتصال** → enter the address printed by the demo,
   e.g. `http://192.168.1.10:4000` → **تحقق واحفظ**. The app checks `/api/v1/health` first.
4. Sign in with a demo account.

**Connectivity rules:** this academic demo build accepts plain HTTP only for private
network addresses (`10.x`, `172.16–31.x`, `192.168.x`, `localhost`); any public server must
use HTTPS. The backend runs in development mode for the demo; production mode (Docker +
Caddy, see `docs/DEPLOY-AR.md`) requires HTTPS. No public server is deployed.

### Suggested demonstration script

1. Patient `patient2.demo` → الأطباء → choose a doctor → book the next free time → status **بانتظار التأكيد**.
2. Doctor `pediatrics.demo` (or the booked doctor) → dashboard → **قبول الطلب** → status **مؤكد**.
3. Patient → المواعيد shows the confirmation; **تغيير الموعد** moves it back to pending.
4. Doctor → **رفض الطلب** → patient sees **مرفوض** with an explanation and a notification.
5. Admin → المواعيد → filter by status; المستخدمون, الأقسام, statistics on the dashboard.

## Testing

| Suite | Command | Result (16 Dec 2026) |
|---|---|---|
| API + database (auth, roles, booking races, tenancy, statuses, reschedule, reject, migrations, backup) | `DB_NAME=amroniya_test npm test` | 52 of 54 passed. The 2 failures are one assertion that the server is PostgreSQL 17 (our run used 16) and its parent test. CI uses PostgreSQL 17. |
| App workflow with three accounts through the app screens, live API | `node tests/e2e-workflow.mjs` (demo + Expo web running) | 13 of 13 passed |
| Mobile type check / lint | `npm run typecheck:mobile`, `npm --prefix mobile run lint` | pass |
| Android JavaScript bundle | `cd mobile && npx expo export --platform android` | pass |
| Native APK build and signing | GitHub Actions workflow `android.yml` | see Releases / Actions |

Details: [docs/TEST-REPORT-4.2.0.md](docs/TEST-REPORT-4.2.0.md). Earlier reports:
[4.1.0](docs/TEST-REPORT.md), [4.0.0](docs/TEST-REPORT-4.0.0.md).

## Building the APK

GitHub Actions (`.github/workflows/android.yml`) builds a release APK for ARM64 and
x86_64 on every push to `main` or a `claude/*` branch and attaches it to a GitHub
release when a `v*` tag is pushed. If the repository secrets `AMRONIYA_KEYSTORE_BASE64`,
`AMRONIYA_STORE_PASSWORD` and `AMRONIYA_KEY_ALIAS` hold the original release key, the APK
is signed with it; otherwise it is signed with a one-off key labelled "Academic Demo".
Local build steps are in [docs/ANDROID-AR.md](docs/ANDROID-AR.md).

## Known limitations

- Not tested on a physical Android device or emulator in this development environment
  (no Android SDK/emulator available there); app screens were tested through React Native
  Web with the same source code. Test on a device before the presentation.
- Session persistence after closing the app uses Android SecureStore and is therefore not
  exercised by the web-based test.
- Notifications are in-app only (no push/SMS). Payments in the subscription module are simulated.
- The original release signing key is not in the repository; see "Building the APK".
- The older offline Demo Mode APK (v4.1.0) was built from source that is not in this repository.

## AI-assisted development

AI tools were used and their use is documented in
[docs/ai-usage/log.md](docs/ai-usage/log.md): ChatGPT and Codex for earlier versions, and
Claude (Anthropic) for version 4.2.0 (audit, appointment workflow, role dashboards,
tests and documentation). All generated code was reviewed and verified with the tests above.

---

## بالعربية

تطبيق Android لحجز المواعيد في مركز العمرونية الطبي، نسخة عرض جامعي ببيانات خيالية.
يعمل التطبيق مع خادم Express وقاعدة PostgreSQL على حاسوب العرض دون نشر على الإنترنت.

**التشغيل:** ثبّت Node.js وPostgreSQL، ثم نفّذ `createdb amroniya_demo` و`npm run demo`.
يطبع الأمر عنوان الحاسوب مثل `http://192.168.1.10:4000`.

**الهاتف:** ثبّت APK من صفحة Releases، واجعل الهاتف على شبكة Wi-Fi نفسها، ثم افتح
«متابعة» ← «إعدادات الاتصال» وأدخل العنوان واضغط «تحقق واحفظ».

**الحسابات:** كلمة المرور لجميع الحسابات `AcademicDemo2026!` —
الإدارة `admin@amroniya.local`، الطبيب `doctor.demo@amroniya.local`، المريض `patient.demo@amroniya.local`.

**حالات الموعد:** بانتظار التأكيد، مؤكد، مرفوض، ملغى، مكتمل، لم يحضر. تظهر الحالة نفسها
للمريض والطبيب والإدارة لأنها تُقرأ من قاعدة البيانات نفسها.
