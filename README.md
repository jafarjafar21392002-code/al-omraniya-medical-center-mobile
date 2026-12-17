# Al Amroniya Medical Center — Appointment Booking App

**University graduation project · Academic demonstration version 4.2.0 · Fictional data only**

مركز العمرونية الطبي — تطبيق Android لحجز المواعيد الطبية بثلاث واجهات: المريض والطبيب والإدارة.
اقرأ [القسم العربي](#بالعربية) في آخر الصفحة.

| | |
|---|---|
| **Source code** | https://github.com/jafarjafar21392002-code/al-omraniya-medical-center-mobile |
| **Android APK (v4.2.0, signed)** | [Al-Amroniya-4.2.0.apk](https://github.com/jafarjafar21392002-code/al-omraniya-medical-center-mobile/releases/download/v4.2.0/Al-Amroniya-4.2.0.apk) · [release page](https://github.com/jafarjafar21392002-code/al-omraniya-medical-center-mobile/releases/tag/v4.2.0) |
| **Run it on your own laptop** | [Quick start for evaluators (Windows)](#quick-start-for-evaluators-windows) |
| **Persian step-by-step guide** | [PROFESSOR_DEMO_GUIDE.md](PROFESSOR_DEMO_GUIDE.md) |
| **Academic report (Persian)** | [PDF](docs/reports/Al-Amroniya-Academic-Final-Report-FA.pdf) · [editable DOCX](docs/reports/Al-Amroniya-Academic-Final-Report-Editable.docx) |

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

## Quick start for evaluators (Windows)

The app needs its backend (API + PostgreSQL database). For this academic demo the backend
runs **on your own computer**; the phone connects to it over your local Wi-Fi. No online
server and no other laptop are involved, and all data is fictional.

```
 Android phone (APK) ──── same Wi-Fi ────► Your Windows laptop
                                            ├─ Node.js API + website   (port 4000)
                                            └─ PostgreSQL database     amroniya_demo
```

### 1. Install the prerequisites (once)

| Software | Version | Notes |
|---|---|---|
| [Node.js](https://nodejs.org) | 22 or newer (LTS recommended) | Default installer options. |
| [PostgreSQL](https://www.postgresql.org/download/windows/) | 16 or 17 | Keep port `5432`. **Remember the password** you set for the `postgres` user. Stack Builder is not needed. |
| Android phone | Android 7.0 or newer | Must be on the **same Wi-Fi** as the laptop. |

An internet connection is needed only the first time (to download the Node.js libraries).

### 2. Get the project

Either clone it:

```bat
git clone https://github.com/jafarjafar21392002-code/al-omraniya-medical-center-mobile.git
cd al-omraniya-medical-center-mobile
```

or on GitHub choose **Code → Download ZIP** and extract it (for example to `C:\Amroniya`).
Folder paths with spaces are supported.

### 3. Start the backend

Double-click **`Start-Demo.bat`** in the project folder. It will:

1. check Node.js and npm, and whether PostgreSQL is installed;
2. on the first run, install the libraries and build the API and website (a few minutes);
3. connect to PostgreSQL and **ask for the `postgres` password** (typing is hidden; it is never saved);
4. create the database `amroniya_demo` if it does not exist — an existing database is **never dropped or reset**;
5. apply the migrations and add the fictional demo accounts, doctors and free appointment slots;
6. start the server and print the address the phone should use, for example:

```
 Android app server address (same Wi-Fi):
   http://192.168.1.10:4000   (Wi-Fi, recommended)
```

When **Windows Defender Firewall** asks about Node.js, tick **Private networks** and click
**Allow access**. Keep the window open while testing; press **Ctrl+C** to stop.
Data is kept between runs.

> Other operating systems: `DB_USER=postgres DB_PASSWORD=... npm run demo` does the same.

### 4. Install and connect the Android app

1. Download [Al-Amroniya-4.2.0.apk](https://github.com/jafarjafar21392002-code/al-omraniya-medical-center-mobile/releases/download/v4.2.0/Al-Amroniya-4.2.0.apk) to the
   phone and install it (allow installing from this source if Android asks). If version 4.0.0
   or 4.1.0 is installed, uninstall it first — 4.2.0 is signed with a new key.
2. Optional check: open `http://<laptop IP>:4000/api/v1/health` in the phone's browser; it
   should show `"database":"connected"`.
3. Open the app → **إعدادات الاتصال** (Connection settings) → enter the address printed by
   `Start-Demo.bat`, e.g. `http://192.168.1.10:4000` → **تحقق واحفظ** (Verify and save).
4. Sign in with one of the accounts below.

**Server address format:** `http://<laptop IPv4 address>:4000` — `http`, not `https`, nothing
after the port. If several addresses are listed, use the one marked *recommended*, or run
`ipconfig` and take the **IPv4 Address** of the *Wireless LAN adapter Wi-Fi*.

The website (admin panel) is also available on the laptop at `http://localhost:4000`.

### Troubleshooting

| Problem | Fix |
|---|---|
| `Node.js was not found` | Install Node.js, then open `Start-Demo.bat` again. |
| `Cannot connect to PostgreSQL ... ECONNREFUSED` | Start the service: `services.msc` → `postgresql-x64-16` (or 17) → Start. |
| `PostgreSQL rejected the password` | Use the password chosen when PostgreSQL was installed. |
| PostgreSQL uses another port or user | In Command Prompt: `set DB_PORT=5433` / `set DB_USER=name`, then run `Start-Demo.bat`. |
| Port 4000 already in use | `set PORT=4001`, run `Start-Demo.bat`, and use `:4001` in the app. |
| Phone cannot reach the laptop | Same Wi-Fi (not a guest network); VPN off on the phone; Windows network profile set to **Private**; Node.js allowed in the firewall. Admin Command Prompt: `netsh advfirewall firewall add rule name="Amroniya Demo 4000" dir=in action=allow protocol=TCP localport=4000 profile=private` |
| Rebuild after changing the source | `Start-Demo.bat --build` |

### Demo accounts (fictional)

Password for every account: **`AcademicDemo2026!`**

| Role | E-mail |
|---|---|
| Administrator | `admin@amroniya.local` |
| Doctor (family medicine) | `doctor.demo@amroniya.local` |
| Doctor (cardiology / paediatrics / dermatology) | `cardio.demo@`, `pediatrics.demo@`, `derm.demo@amroniya.local` |
| Patient | `patient.demo@amroniya.local`, `patient2.demo@amroniya.local` |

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
| Native APK build, signing, certificate check, emulator install + launch | GitHub Actions workflow `android.yml` | pass ([run](https://github.com/jafarjafar21392002-code/al-omraniya-medical-center-mobile/actions/runs/49878666715)) |

Details: [docs/TEST-REPORT-4.2.0.md](docs/TEST-REPORT-4.2.0.md). Earlier reports:
[4.1.0](docs/TEST-REPORT.md), [4.0.0](docs/TEST-REPORT-4.0.0.md).

## Building the APK

GitHub Actions (`.github/workflows/android.yml`) builds a release APK for ARM64 and
x86_64, signs it with the release key held in the repository secrets
`AMRONIYA_KEYSTORE_BASE64`, `AMRONIYA_STORE_PASSWORD` and `AMRONIYA_KEY_ALIAS`, checks the
certificate against the pinned SHA-256, installs and launches it on an Android 14 emulator,
and only then publishes the GitHub release with the APK and a source ZIP. See
[docs/SIGNING.md](docs/SIGNING.md) for the signing key introduced in 4.2.0.
Local build steps are in [docs/ANDROID-AR.md](docs/ANDROID-AR.md).

## Known limitations

- App screens were tested through React Native Web with the same source code; the signed APK
  was installed and launched on an Android 14 emulator in CI. Full workflows on a physical
  phone are tested by the student, not by the automated tests.
- Session persistence after closing the app uses Android SecureStore and is therefore not
  exercised by the web-based test.
- Notifications are in-app only (no push/SMS). Payments in the subscription module are simulated.
- The original 4.0/4.1 signing key was lost; 4.2.0 uses a new key, so older installs must be
  removed first.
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
