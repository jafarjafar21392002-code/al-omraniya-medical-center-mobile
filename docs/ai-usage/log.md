# AI usage log

## Historical entry from the supplied V3 archive
ChatGPT generated the initial schema, API and Arabic mobile UI from the uploaded Expo/Express scaffold. Decisions: tenant-scoped queries, unique active booking per slot, bcrypt password hashing, short-lived JWT, restricted medical records. Benefits: rapid scaffolding and consistent interfaces. Limitations: generated code needs human review; no runtime or device verification in this environment. Student should record actual tests, feedback, corrections and screenshots rather than claim unperformed tests.

## Development session 12 December 2026

Codex inspected the three supplied versions, original architecture/clinical/SaaS diagram, Persian source report and START-HERE reference. The user's direct request governed the work; attachment text was treated as project reference. Source V3 and its original schema were preserved for comparison.

Work added transactional scheduling and clinical persistence, revocable sessions, role and tenant checks, independent Vite web, mobile forms/calendar/localization, mock subscription billing, encrypted snapshots, PowerShell helpers and academic documentation. Expo SDK 58 documentation was consulted before native API changes. Three SDK dependencies were aligned after Expo Doctor identified mismatches; the final Doctor check passed 20/20.

Observed corrections include a test connection configuration error, ambiguous browser locators, form remounts losing draft fields, TypeScript/CSS declaration and lint findings, calendar-only dates shifting a day in a western time zone, and compatibility summaries for old V3 records/report publication. The final Node test suite reports 36 passes, including live PostgreSQL integration, V1/V2 migration fixtures, encrypted restore and three date time zones. Chromium exercised admin, patient and doctor workflows including booking, draft and multiple prescription items. Actual logs and screenshots are stored under docs/evidence and docs/screenshots.

Native Android prebuild and Hermes export ran. APK attempts and their final outcome are recorded separately in TEST-REPORT and raw Gradle evidence. The first attempt exhausted disk space; the second lost its Gradle daemon. Runtime device tests, Windows PowerShell 5.1 execution, clinical validation, and testing the student's unprovided database were not performed. No external payment, SMS or push integration is claimed. No contribution or testing by the student beyond the supplied source history is invented.

## Release work on 13 December 2026

Codex continued the same Git history, added HTTPS endpoint validation, a server switch that clears client state, deployment configuration and CI. The browser test found a confirmation callback issue and now checks that dismissing a dialog sends no booking. The UI review corrected billing access across admin roles. Four roles, a second patient session, mobile and tablet widths, theme and calendar controls were exercised on synthetic data. The 36 original reported results plus five new checks passed. Caddy was exercised with a local CA. TEST-REPORT records the separate Android packaging and runtime results.

GitHub destination selection was corrected after a read-only check showed the original name already belonged to an unrelated project. The selected independent destination ends in -v4. No files or Git history from the other project were imported.

## Android delivery on 14 December 2026

The resumed local ARM64 release build succeeded. The signed artifact passed APK Signature Scheme v2 and v3 verification, alignment, CRC and embedded Hermes checks. The release checker was tested with a matching and a mismatched fingerprint. No physical device or emulator was available. The project owner will handle the GitHub upload from the transferred files.

## Version 4.2.0 — 16 December 2026 (Claude, Anthropic)

Tool: Claude (Opus model) running as a coding agent with shell access to a
cloud Linux container, working on the GitHub repository.

Tasks assisted: read-only audit of the repository and the delivery ZIP; moving
the source from the ZIP into Git with checksum verification; migration `v6.sql`
and endpoints for rescheduling, appointment statuses, accept/reject and filters;
Android changes (session persistence with refresh tokens, role dashboards,
booking screen, status badges and Arabic messages, local-network demo mode);
the local demo script and fictional seed data; new automated tests; README,
test report and CI signing/release steps.

Strengths observed: fast reading of a large single-file screen and the SQL
schema; consistent changes across backend, app, web and tests; writing tests
that caught a real crash (notifications screen) and React lint violations.

Limitations observed: no Android SDK or emulator in the environment, so the
native APK could not be built or installed there; GitHub write access was
refused, so work was kept in local commits and a Git bundle until access was
fixed; the agent cannot see the screen of a real phone, so device testing
remains a manual step.

Review and testing: every change was type-checked and linted, the API suite was
run against a real PostgreSQL database, the end-to-end workflow drove the app
screens against the live API with three accounts, and screenshots were inspected.
Results are in TEST-REPORT-4.2.0.md; nothing is reported as passed that was not run.
