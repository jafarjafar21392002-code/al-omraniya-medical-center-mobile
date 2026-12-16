# Test report — version 4.2.0 (academic demo)

Date: 16 December 2026. Environment: Linux, Node.js 22.23, PostgreSQL 16.15,
Chromium (Playwright). All data is fictional.

## 1. API and database tests — `npm test`

Command: `DB_HOST=… DB_NAME=amroniya_test npm test` (a disposable database whose name
contains `test`). Raw list: [evidence/api-tests-4.2.0.txt](evidence/api-tests-4.2.0.txt).

Result: **52 of 54 passed.** The two failures are a single assertion that the
database server reports "PostgreSQL 17" (this run used 16.15) and the parent test
that contains it; every functional subtest in that parent passed. The CI workflow
`verify.yml` runs the same suite on PostgreSQL 17.

New in 4.2.0 (`tests/appointments.cjs`, 11 subtests, all passed):

| Test | What it proves |
|---|---|
| Migration v6 recorded and idempotent | `v6.sql` applies once and can run again |
| Doctor confirms own appointment; others cannot | another doctor gets 404, a patient 403, invalid status 400 |
| No-show refused before start | `not_started` (409) |
| Patient reschedules; old slot released | new slot taken, old slot free, count incremented |
| Reschedule refuses a booked slot and the same slot | 409 conflict |
| Admin reschedules across doctors | both doctors' lists update |
| No-show after start, revert by admin | patient notified; no-show cannot be cancelled/rescheduled |
| Admin filters by status and doctor | invalid filter → 400 |
| Doctor rejects a pending booking | patient/other doctor refused; slot released; reason `rejected`; confirmed bookings cannot be rejected |
| Statistics include pending, confirmed, no-show, today | `/stats` fields present |
| Audit records changes | audit rows for confirm, reschedule, no-show |

Existing suites still passing include login and JWT validation, registration
validation, role separation (admin has no clinical access, patient cannot manage
users), concurrent booking (exactly one winner), tenant isolation, cancellation and
rebooking, leave protection, visit finalization rules, attachments, refresh-token
rotation and logout, migrations from V1/V2 data and encrypted backup/restore.

`tests/release.cjs` adds a check that the demo build accepts HTTP only for
private-network addresses and still rejects public HTTP addresses.

## 2. End-to-end workflow through the app screens — `tests/e2e-workflow.mjs`

The Android app's screens (same source, rendered by React Native Web in Chromium at
412×900, Arabic, RTL) were driven against the running demo backend (`npm run demo`)
with three separate accounts in separate browser sessions.
Raw result: [evidence/e2e-workflow.txt](evidence/e2e-workflow.txt). Screenshots:
[screenshots/app/](screenshots/app/).

Result: **13 of 13 passed.**

1. Wrong password shows an Arabic error and no session
2. Each role sees its own dashboard and navigation
3. Patient books the next free time of a doctor → "بانتظار التأكيد"
4. Doctor sees the request and accepts it
5. Patient sees the confirmed status and message
6. Patient reschedules; status returns to pending
7. Doctor rejects the rescheduled request
8. Patient sees the rejection and its explanation
9. Patient receives notifications for each change
10. Admin sees the same statuses and can filter them
11. Admin accepts a pending booking of another doctor
12. Admin user management and doctor schedule screens load
13. No uncaught page errors

A crash found by this test was fixed before the final run: opening the
notifications screen right after the appointments screen rendered rows of the
wrong type and threw "Invalid time value".

## 3. Static checks and build

| Check | Result |
|---|---|
| `npm run typecheck:mobile` | pass |
| `npm --prefix mobile run lint` | pass (0 problems) |
| `npm run build` (API + website) | pass |
| `npx expo export --platform android` | pass, 3.1 MB Hermes bytecode bundle |
| Native APK (`assembleRelease`) and signing | built by GitHub Actions `android.yml`; not built in the development environment because the Android SDK could not be downloaded there |

## 4. Not tested

- Installation and use on a physical Android phone or emulator (no emulator was
  available). Arabic RTL was verified in the web rendering of the same screens.
- Session restore after closing the app (uses Android SecureStore; native only).
- Windows PowerShell scripts.
