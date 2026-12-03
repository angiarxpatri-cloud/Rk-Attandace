# Final software implementation and audit report

Read-only inspection of the repository at `d:\SOFTWARE DEVELOPMENT\Attandance`.
No application source file was changed. No production record was created, edited, or deleted. Nothing was deployed.

Date of this run: 3 December 2026.
Machine: Windows, Node v26.13.1.
Application package: `auren-hrms` 0.1.0.

Statuses used below: PASS, FAIL, BLOCKED, NEEDS CONFIGURATION, NOT TESTED, NOT APPLICABLE.

Completion percentages are not assigned. This run did not re-execute each module against an accepted requirements list, so there is no honest denominator.

## 1. Executive summary

The repository is a Next.js App Router HRMS with Firebase Authentication, Cloud Firestore, Firebase Storage, and the Firebase Admin SDK. Sensitive writes are implemented as server routes. The local Firestore and Storage rules deny client writes.

Automated checks that exist in `package.json` passed, except the dependency audit:

- `npx tsc --noEmit` exit 0
- `npm run lint` exit 0, with 4 image warnings
- `npm test` exit 0, 19 files, 69 tests
- `npx next build` exit 0
- `npm audit --json` exit 1, 11 advisories (3 critical, 5 high, 3 moderate)

There is no integration-test script, no end-to-end script, and no Firebase rules test script. `firebase.json` does not define an emulator. This run did not click through business workflows and did not open the camera.

**Release recommendation: NO-GO.**

The build is usable for continued testing. It is not cleared for production because live Firebase rules were not compared or deployed, backups were not evidenced, HTTPS and the Windows host were not verified, dependency advisories remain, and core workflows were not re-tested against live or isolated data in this run.

## 2. Software architecture

### Technology stack (from `package.json`)

| Item | Version in package.json |
| --- | --- |
| Next.js | 16.4.6 |
| React / React DOM | 19.3.0 |
| TypeScript | ^5 |
| Tailwind CSS | 4.3.3 |
| Zod | ^4.6.7 |
| firebase | ^13.4.0 |
| firebase-admin | ^14.5.1 |
| exceljs | ^4.4.0 |
| jspdf / jspdf-autotable | ^4.2.1 / ^5.0.9 |
| framer-motion | ^14.14.0 |
| recharts | ^3.11.2 |
| lucide-react | ^1.82.0 |
| vitest | ^3.2.4 |
| eslint / eslint-config-next | ^9 / 16.4.6 |

`engines.node` is `24.x`. This machine reported `v26.13.1`. There is no next-pwa, Serwist, or Workbox dependency. The PWA is a hand-written `public/sw.js` plus `src/app/manifest.ts`.

### Architecture

- App Router pages live under `src/app`.
- Server business logic lives under `src/lib/server`.
- `src/proxy.ts` redirects `/admin`, `/employee`, and `/kiosk` to `/login` when the `hrms_session` cookie is absent. It does not check the role. Role checks are in server routes and layouts.
- Session cookies are HTTP-only, `SameSite=Lax`, and `Secure` only when `NODE_ENV` is production (`src/lib/server/auth.ts` lines 29–34).
- Client Firestore and Storage writes are denied in the local rules. The Admin SDK is used on the server and bypasses those rules, so each route must authorize the caller itself.
- `next.config.ts` sets `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, and `Permissions-Policy: camera=(self), microphone=(), geolocation=()`. It does not set Content-Security-Policy or Strict-Transport-Security.

### Size counted in this run

| Item | Count | How counted |
| --- | --- | --- |
| Page files | 120 | `src/app/**/page.tsx` |
| API route files | 252 | `src/app/api/**/route.ts` |
| HTTP handlers | 338 | `export async function` of GET 128, POST 146, PATCH 41, PUT 8, DELETE 15 |
| Firestore collection matches | 105 | `match /` lines in `firestore.rules` |
| Unit test files | 19 | `*.test.ts` |
| Admin nav destinations | 22 | `src/components/shell.tsx` lines 51–72 |

### Roles

`src/types/index.ts` lines 1–4:

- `super_admin`
- `hr_admin`
- `employee`
- `kiosk`

`HR_ROLES` is `super_admin` and `hr_admin`. Users and Settings nav items are limited to `super_admin` in the shell (lines 71–72). Hiding a link is not the authorization control. Server handlers call `requireUser`, `requireRole`, or `requireAuth`.

### Firebase Storage paths in `storage.rules`

Client write is `false` on every matched path. Client read is denied for `employee-documents`, `attendance-evidence`, `payslips`, `announcements`, `recruitment`, `performance`, `assets`, `helpdesk`, `expenses`, `training`, and `exit`. Signed-in active users may read `company/`. HR or the owning employee may read `employee-photos`, `employees/{id}`, and `attendance/{employeeId}/{date}`.

## 3. Existing module inventory

These are the admin navigation destinations in `src/components/shell.tsx`, plus the kiosk terminal and the public careers pages. Documents and the PWA are cross-cutting, not separate nav items.

| Area | Primary routes |
| --- | --- |
| Dashboard | `/admin/dashboard`, `/employee/dashboard` |
| Employees and documents | `/admin/employees`, `/employee/profile` |
| Recruitment and careers | `/admin/recruitment`, `/careers` |
| Performance | `/admin/performance`, `/employee/performance` |
| Assets | `/admin/assets`, `/employee/assets`, `/a/[token]` |
| Helpdesk | `/admin/helpdesk`, `/employee/helpdesk` |
| Expenses | `/admin/expenses`, `/employee/expenses` |
| Training | `/admin/training`, `/employee/training` |
| Exit | `/admin/exit`, `/employee/exit` |
| Attendance | `/admin/attendance`, `/employee/attendance` |
| Leave | `/admin/leaves`, `/employee/leaves` |
| Shifts | `/admin/shifts`, `/employee/shifts` |
| Holidays | `/admin/holidays` |
| Departments | `/admin/departments` |
| Payroll | `/admin/payroll`, `/employee/payslips` |
| Reports | `/admin/reports` |
| Announcements | `/admin/announcements`, `/employee/announcements` |
| Notifications | `/admin/notifications`, `/employee/notifications` |
| Audit logs | `/admin/audit-logs` |
| Kiosk devices and terminal | `/admin/kiosk-devices`, `/kiosk` |
| Users | `/admin/users` |
| Settings | `/admin/settings` |
| Login | `/login`, `/login/forgot`, `/login/reset` |

## 4. Module-wise implementation status

“Verified through testing” means a unit test in this run, or a command in this run. Page loads and business writes were not repeated. Completion percentage: not calculated.

| Module | Implemented in source | Verified this run | Missing or not in scope | Bugs seen in source | Testing status |
| --- | --- | --- | --- | --- | --- |
| Authentication | Email/password session, setup secret, logout revocation, password reset pages | Typecheck includes the files. No login was performed | Email verification workflow not found as a separate verified flow | Login schema allows 6 characters (`src/lib/validators.ts` line 10) while reset UI asks for 8 | NOT TESTED as a login |
| Employees | Directory, create/edit pages, employee ID transaction in `people.ts`, documents API | `document-file.test.ts` passed (3) | No separate onboarding checklist module | Not re-tested live | NOT TESTED live |
| Self-service | Own dashboard, attendance, leave, shifts, payslips, profile, and the extra portals in the employee nav | None of these pages were opened as an employee | Personal-device punch is not a kiosk substitute | Not re-tested | NOT TESTED |
| Attendance | Register, corrections, classification shared with dashboard and reports | `dashboard-classify.test.ts` passed (3) | Offline punch is intentionally unsupported | Live punch not submitted | NOT TESTED live |
| Kiosk | Device pairing, lookup, selfie, server punch, reset | Camera code inspected. Camera not opened | No device lockdown. Face recognition only if an HTTP provider is configured | Face-in-frame check is skipped when `FaceDetector` is missing (`kiosk-camera.tsx` lines 107–120) | NOT TESTED |
| Leave | Apply, approve, reject, cancel, balance | Overlap check read in `timekeeping.ts` lines 581–605. No request submitted | No encashment or sandwich rule found | Overlap check is not inside a transaction | NOT TESTED live |
| Shift | CRUD, assignment, overnight flag, calendar page | Not executed | No rotation engine found in this inspection | Not re-tested | NOT TESTED |
| Holiday | CRUD, department scope, recurring dates | `holiday.test.ts` passed (4) | No holiday category or optional-holiday type confirmed in this pass | Live create not run | Unit PASS only |
| Payroll | Structures, runs, payslips, reports | `payroll-math.test.ts` passed (17) | No statutory rate is hardcoded; rates depend on settings | No payroll run executed | Unit PASS only |
| Notifications | In-app list and announcements. Push is optional | Not sent | Email, SMS, and WhatsApp senders were not found | Push needs `NEXT_PUBLIC_FIREBASE_VAPID_KEY` | NOT TESTED |
| Settings and departments | Company settings page, departments page | Not saved | No branch catalog found | Not re-tested | NOT TESTED |
| Audit logs | Server `audit()`, super-admin read in rules line 98 | `audit-shape.test.ts` passed (4). No export clicked | Client cannot write logs. Admin SDK can | Many business writes are not in the same transaction as the audit row | Unit PASS only |
| Dashboard | Admin and employee summaries | Classification unit tests passed. Page not opened in this run | Not a live listener | Not re-tested in the browser this run | Unit PASS only |
| Reports | Preview and CSV/Excel/PDF export | `sheet-value.test.ts` passed (1) | No scheduled report job found | Export not clicked | Unit PASS only |
| Documents | Upload, open, delete through server APIs. Storage rules deny client access | `document-file.test.ts` passed | No verification workflow or expiry tracker found as a separate module | No file uploaded | Unit PASS only |
| PWA | Manifest, service worker, offline page, install prompt | Manifest source inspected. Worker does not cache `/api/` (`public/sw.js` lines 16–22) | No maskable icon. No 180×180 Apple icon | Install and update cycle not exercised | NOT TESTED in a browser this run |
| Recruitment | Admin pipeline and public `/careers` apply | `recruitment.test.ts` passed (3) | Not exercised in the browser | Public apply is rate-limited, not authenticated | Unit PASS only |
| Performance | Cycles, goals, reviews | `performance.test.ts` passed (6) | Not exercised | Not re-tested | Unit PASS only |
| Assets | Register, allocations, QR route requires a signed-in user | `assets.test.ts` passed (3) | Not exercised | Not re-tested | Unit PASS only |
| Helpdesk | Tickets, SLA, knowledge base | `helpdesk.test.ts` passed (4) | Not exercised | Not re-tested | Unit PASS only |
| Expenses | Claims and advances | `expenses.test.ts` passed (4) | Not exercised | Not re-tested | Unit PASS only |
| Training | Courses, enrollments, certificates | `training.test.ts` passed (4) | Not exercised | Not re-tested | Unit PASS only |
| Exit | Resignation, clearance, settlement pages and APIs | `exit.test.ts` passed (3) | Not exercised | Not re-tested | Unit PASS only |

## 5. Complete bug list

No page was found broken in this run, because this run did not browse the application. “Broken page” and “non-functional button” rows are therefore NOT TESTED, not PASS.

| ID | Severity | Affected file | Lines | What is wrong | Recommended fix | Status |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | Medium | `src/lib/server/timekeeping.ts` | 581–605, write at 605–628 | Leave overlap and balance are checked with ordinary reads, then a separate write. Two concurrent requests can both pass the check | Check overlap and remaining balance inside a Firestore transaction, or use a precondition | NOT TESTED as a live race |
| B2 | Low | `src/lib/validators.ts` | 10 | Sign-in accepts a password of 6 characters. The reset form uses `minLength={8}` (`src/app/login/reset/page.tsx` lines 81–82). Company minimum is applied when a password is created or changed | Keep sign-in at 6 only if older accounts still have shorter passwords. Otherwise align the schema with the company minimum | NOT TESTED against a live account |
| B3 | Low | `src/app/admin/attendance/[employeeId]/page.tsx` | 174 | ESLint `@next/next/no-img-element` warning | Keep `<img>` for Storage URLs, or add a loader. Warning only | PASS as a warning, not a failure |
| B4 | Low | `src/components/ui.tsx` | 117, 196, 202 | Same image warning on shared logo/photo markup | Same as B3 | PASS as a warning |
| B5 | Medium | `package-lock.json` / installed tree | — | `npm audit` reports 3 critical, 5 high, 3 moderate. Critical names in this run: `vitest` (dev UI file read), `tinypool` (via Vitest), `cross-spawn` 7.0.0–7.0.6 (Windows batch spawn). High includes Firebase via `@grpc/grpc-js` and `websocket-driver`. ExcelJS is moderate via `uuid` | Review each advisory. Do not run `npm audit fix --force` without a compatibility check | FAIL for the audit command |
| B6 | Medium for release | `firestore.rules`, `storage.rules` | whole files | Rules in the repo were not compared with the live Firebase project and were not deployed | Deploy or confirm the live project matches, in an authorized change window | NEEDS CONFIGURATION |
| B7 | Low | `next.config.ts` | 12–17 | No Content-Security-Policy header | Add a policy that still allows Firebase Auth, Storage, and the service worker, then retest | NOT TESTED |
| B8 | Low | `package.json` | 5 | `engines.node` is 24.x. This process is Node v26.13.1 | Run production on a Node 24 runtime, or change `engines` after a build on that runtime | NEEDS CONFIGURATION |
| B9 | Low | `storage.rules` | 68–70 | Path `attendance/{employeeId}/{date}/{file}` is readable by HR or the owning employee. Current selfie uploads use `attendance-evidence`, which is denied to clients (lines 38–39). The older path remains readable if any object still exists there | Confirm whether objects remain under `attendance/` and whether that read is still intended | NOT TESTED against live objects |

No runtime exception, Firebase permission error, or API 500 was produced by this run. The commands that failed are the audit command above. The first historical typecheck failure from an earlier session (missing `.next/dev/types` while the dev server was busy) did not recur. This run’s typecheck exited 0.

Mobile overflow, dialog clipping, and tablet layout were not measured in this run.

## 6. Missing and incomplete functionality

These items are absent from the inspected code, or present only as configuration, not as a finished workflow. They are not listed as bugs unless a control claims to do them and does not.

| Item | Evidence | Status |
| --- | --- | --- |
| Offline attendance queue | `public/sw.js` does not cache `/api/`. Offline page and kiosk copy say a punch is not saved without the server | NOT APPLICABLE (intentionally unsupported) |
| GPS attendance, facial recognition, liveness | Face provider is an optional HTTP env setting. `FaceDetector` only checks that a face is in the frame, and only when the company setting is on and the browser has the API | NOT APPLICABLE unless that provider is configured |
| Email, SMS, WhatsApp delivery | No sender implementation found in this inspection. In-app notifications exist | NOT APPLICABLE |
| Web push | Code exists and returns early without `NEXT_PUBLIC_FIREBASE_VAPID_KEY` | NEEDS CONFIGURATION |
| Maskable icon and 180×180 Apple icon | `src/app/manifest.ts` lines 13–16 list 192 and 512, purpose `any` only | NOT APPLICABLE until artwork exists |
| Separate onboarding checklist, document verification, expiry, letter generator | Documents are profile files. No checklist module was found | NOT APPLICABLE |
| Statutory payroll rates in code | Payroll uses configured components. No PF/ESI/PT rate was found hardcoded in this inspection | NEEDS CONFIGURATION if the company needs those rates |
| Backup job, Windows service, IIS site, Cloudflare tunnel config | No matching file in the repository | NEEDS CONFIGURATION |
| Firestore emulator and rules tests | `firebase.json` has rules and indexes only | NOT TESTED |

The face-in-frame setting does nothing on browsers without `FaceDetector`. That matches the current README: other browsers still allow the capture. It is incomplete relative to a guarantee that every device will reject a faceless frame.

## 7. Security findings

| Control | Finding | Status |
| --- | --- | --- |
| Authentication | Session cookie is HTTP-only. Logout revokes refresh tokens in `src/app/api/auth/session/route.ts`. Setup bootstrap requires `SETUP_SECRET` and refuses to run after a user exists | PASS by code inspection. Login NOT TESTED this run |
| Route gate | `src/proxy.ts` only checks that a cookie exists | PASS for the cookie check. Role enforcement is elsewhere |
| API authorization | Route files use `requireUser`, `requireRole`, `requireAuth`, or a public limiter (careers apply, setup). This was established by a file scan in the previous session and not re-scanned line by line in this run | NOT TESTED as live IDOR cases |
| Firestore rules | Client writes are `false`. Audit logs: read `isSuper()`, write `false` (lines 97–99). `companySettings` is readable by HR (lines 74–76) | PASS in the file. Live deploy NEEDS CONFIGURATION |
| Storage rules | Client writes `false`. Confidential prefixes denied, listed in section 2 | PASS in the file. Live deploy NEEDS CONFIGURATION |
| Payroll | Payslip path is client-denied. Payroll routes are server-authorized | NOT TESTED live |
| Attendance | Punch path uses a server transaction (call site `runTransaction` in `timekeeping.ts` line 203). Selfie path `attendance-evidence` is client-denied | NOT TESTED live |
| Kiosk | Requires a role plus a device key. User-Agent is not the device proof. Fullscreen is not device lock | NOT TESTED live |
| Secrets | `.gitignore` ignores `.env*` and keeps `.env.example`. The example file has placeholders. Admin credentials are not `NEXT_PUBLIC_` | PASS for the example file. Live values were not printed |
| Dependencies | Audit exit 1. See B5. Vitest critical advisory is about the Vitest UI server, a dev dependency | FAIL for the audit command |
| Headers | Camera limited to self. Microphone and geolocation denied. No CSP, no HSTS in the app | PARTIAL. HSTS belongs on the HTTPS host |

Employee privacy: list APIs are server-filtered. This run did not attempt to read another employee’s record. Service worker cache excludes `/api/` and does not cache navigation HTML except the offline fallback (`public/sw.js` lines 16–22).

## 8. Cross-module integration findings

Inspected from source, not from a live lifecycle.

| Flow | Expected | What the code does | This run |
| --- | --- | --- | --- |
| Employee to attendance | Punch and reports use the employee id and code | Attendance document id is employee plus date. Kiosk lookup uses `employeeCode` | NOT TESTED live |
| Shift and holiday to attendance | Status uses the shift and holiday for that date | Shared helpers. Night-shift classification is covered by `dashboard-classify.test.ts` | Unit PASS only |
| Leave to attendance | Approved leave is on-leave only when there is no punch | Implemented in the classifier used by dashboard and reports | Unit PASS only |
| Attendance and leave to payroll | Payroll reads stored attendance and approved leave | `payroll-math.test.ts` covers money helpers, not a live month | Unit PASS only |
| Documents to self-service | Employee opens only their own file | `ownsDocumentPath` is unit-tested | Unit PASS only |
| Business writes to audit | Server writes an audit row | Not the same transaction as most business writes. A swallowed audit failure can leave the business row without a log | NOT TESTED |
| Business writes to notifications | In-app rows for selected events | No message was sent | NOT TESTED |
| Dashboard and reports | Same classification as attendance | Shared server helpers | Unit PASS only |
| Kiosk to attendance | Success only after the server confirms | Page copy and processing state say so. No punch was sent | NOT TESTED |

No broken foreign key was counted, because production documents were not scanned.

## 9. Database integrity findings

- 105 collection matches are declared in `firestore.rules`. Client writes are denied on them.
- Employee id allocation, attendance punch creation, and several payroll status changes use `runTransaction`. Leave overlap does not (B1).
- Firestore and Storage cannot commit a selfie upload and an attendance document in one transaction. The punch path has to tolerate a file without a record, or a record whose response was lost. This run did not simulate that failure.
- Duplicate employee codes, orphan files, and invalid timestamps were not counted. A production scan was not performed.
- `firestore.indexes.json` exists. Indexes were not deployed.

Status: NOT TESTED against live data. Local rules file: PASS for “client write denied”.

## 10. UI/UX findings

This section is source inspection. This run did not open the app in a browser and did not use a phone, tablet, or installed PWA.

| Surface | Source finding | Browser or device |
| --- | --- | --- |
| Desktop shell | Admin sidebar lists 22 destinations. Users and Settings are `super_admin` only | NOT TESTED this run |
| Employee nav | Bottom/side links for the employee portals, including pay, profile, and the extra modules | NOT TESTED this run |
| Dashboard | Admin and employee pages exist. Charts use Recharts | NOT TESTED this run |
| Forms | Shared `Input` / `Field` controls. Server Zod validation | NOT TESTED this run |
| Tables | Wide tables use horizontal scroll in prior layout work. Not remeasured | NOT TESTED this run |
| Kiosk | Large ID field, camera, check-in/out, reset. Copy says the terminal does not lock Android | NOT TESTED this run |
| Loading and errors | `src/app/error.tsx`, `global-error.tsx`, `not-found.tsx` exist | NOT TESTED this run |
| Dark mode | Root layout uses the dark class | NOT TESTED this run |
| Accessibility | Icon buttons and labels exist in many forms. No screen-reader pass | NOT TESTED |
| PWA | Manifest name `RK Life Care HRMS`, start `/login`, display `standalone` | NOT TESTED this run |
| Images | 4 ESLint warnings (B3, B4) | Warning only |

Do not treat an earlier emulated 390px check from a previous session as a result of this run.

## 11. Performance findings

No Lighthouse run, no load test, and no bundle-size comparison.

Measured only:

- Unit tests finished in 44.20s of Vitest duration (command elapsed 59639 ms).
- Production build elapsed 170143 ms and exited 0.
- Typecheck elapsed 69979 ms and exited 0.
- Lint elapsed 75139 ms and exited 0.

No claim is made about dashboard latency, punch latency, or kiosk memory.

## 12. Actual test results

Environment: local Windows shell, Node v26.13.1, working directory `d:\SOFTWARE DEVELOPMENT\Attandance`. Tests do not start a Firebase emulator. They did not write production documents.

| Command | Exit | Result | Ended (UTC) |
| --- | --- | --- | --- |
| `node -v; npx tsc --noEmit` | 0 | Node v26.13.1. Typecheck printed only the npm `devdir` warning | 2026-12-03T06:06:40.788Z |
| `npm run lint` | 0 | 0 errors, 4 warnings. Files: `src/app/admin/attendance/[employeeId]/page.tsx` line 174; `src/components/ui.tsx` lines 117, 196, 202 | 2026-12-03T06:06:45.999Z |
| `npm test` (`vitest run`) | 0 | 19 files passed, 69 tests passed, 0 failed, 0 skipped | 2026-12-03T06:06:30.657Z |
| `npm audit --json` | 1 | info 0, low 0, moderate 3, high 5, critical 3, total 11, across 895 dependencies in the audit metadata | 2026-12-03T06:05:45.321Z |
| `npx next build` | 0 | Next.js 16.4.6 production build completed. Elapsed 170143 ms | 2026-12-03T06:09:44.478Z |

Unit files that passed: `assets`, `audit-shape`, `auth-errors`, `dashboard-classify`, `document-file`, `exit`, `expenses`, `helpdesk`, `holiday`, `labels`, `payroll-math`, `performance`, `rate-limit`, `recruitment`, `schedule`, `sheet-value`, `time`, `training`, `utils`.

Not present, so not executed:

| Requested check | Status |
| --- | --- |
| Integration tests | NOT APPLICABLE (no script) |
| End-to-end tests | NOT APPLICABLE (no Playwright or Cypress config) |
| Firestore rules tests | NOT APPLICABLE (no test file, no emulator block) |
| Storage rules tests | NOT APPLICABLE |
| PWA automated test | NOT APPLICABLE |

npm printed `Unknown env config "devdir"` on these commands. That warning is from the local npm environment, not from an application failure.

## 13. Production build results

`npx next build` exit 0. Elapsed 170143 ms. Ended 2026-12-03T06:09:44.478Z.

The build log reported Next.js 16.4.6 with Cache Components and Partial Prefetching enabled. The route table included static, partial, and dynamic routes. `next start` was not run. The built app was not opened in a browser.

## 14. Pending configuration

| Item | Status |
| --- | --- |
| Firebase web config and Admin private key | Required at runtime. Values were not read or printed. Example file has empty placeholders |
| `SETUP_SECRET` | Required before first administrator bootstrap |
| `COMPANY_TIMEZONE` | Defaults in code to Asia/Kolkata when unset |
| `NEXT_PUBLIC_FIREBASE_VAPID_KEY` | Empty means in-app notifications only |
| `FACE_VERIFICATION_PROVIDER` | Default `none`. Selfie is not an identity match |
| Deploy `firestore.rules`, `storage.rules`, and indexes | Not done | 
| HTTPS certificate, authorized domains, HSTS | Not inspected on a public host |
| Node 24 versus the Node 26 used here | NEEDS CONFIGURATION |
| Backup schedule and retention | Not configured in the repo |

## 15. Production release blockers

1. Live Firestore and Storage rules were not verified or deployed (B6).
2. No backup or restore evidence (section 8 of the readiness notes below).
3. HTTPS, Windows service, IIS, and Cloudflare Tunnel were not present as repo config and were not tested on a server.
4. Dependency audit failed (B5).
5. Core workflows (login as each role, punch, leave approval, payroll, document upload) were not executed in this run.
6. User acceptance by HR, finance, and a gate operator was not done.
7. `engines.node` does not match the Node binary used for this build (B8).

## 16. Prioritized recommended fixes

These are recommendations only. They were not applied.

| Priority | Action |
| --- | --- |
| P1 | Confirm or deploy the current Firestore rules, Storage rules, and indexes. Do not weaken them |
| P1 | Put the app behind HTTPS before any camera or service-worker use outside localhost |
| P1 | Define who backs up Firestore, Auth, and Storage, and test a restore in a copy of the project |
| P1 | Run the gate punch, leave, and payroll flows in an isolated project, not on real employee rows |
| P2 | Put the leave overlap and balance check in a transaction (B1) |
| P2 | Triage the 11 npm advisories without `audit fix --force` |
| P2 | Run production on Node 24, or update `engines` after proving the build there |
| P3 | Decide whether sign-in should keep the 6-character floor (B2) |
| P3 | Add a Content-Security-Policy after a Firebase and service-worker regression check |
| P3 | Confirm whether any selfie objects remain on the client-readable `attendance/` Storage path (B9) |

## 17. Final software readiness scorecard

No percentage is given. A percentage would need a counted set of requirements that were each tested. That set was not executed.

The only numeric command result is: 4 of the 5 commands that exist and were run exited 0. The fifth, `npm audit`, exited 1. That fraction is not a product-readiness score.

| Area | Applicable checks | Verified | Failed | Blocked or untested | Status |
| --- | --- | --- | --- | --- | --- |
| Functionality | Module workflows | Unit helpers listed in section 12 | None in unit tests | Live workflows | NOT TESTED live |
| UI/UX | Desktop, tablet, mobile, kiosk | Source structure only | 4 image lint warnings | Browser and devices | NOT TESTED |
| Security | Auth, rules, APIs, secrets, dependencies | Rules file and cookie code | `npm audit` exit 1 | Live rules, IDOR tests | FAIL on dependencies; rules file PASS |
| Database integrity | Transactions, duplicates, orphans | Transaction call sites read | Leave overlap is not transactional (B1) | Live scan | NOT TESTED |
| Module integration | Attendance, leave, payroll, reports | Shared helpers and unit tests | None proven | Live lifecycle | NOT TESTED live |
| Performance | Load, bundle, kiosk memory | Build and test durations only | None measured | Lighthouse and load | NOT TESTED |
| Mobile responsiveness | 320–1920 and devices | Not measured this run | None proven | All viewports | NOT TESTED |
| Code quality | tsc, eslint | Both exit 0 | 0 lint errors | — | PASS with 4 warnings |
| Testing | Unit, integration, e2e, rules | 69 unit tests passed | 0 unit failures | No integration, e2e, or rules suite | PASS for unit tests only |
| Production readiness | Build, host, backup, UAT | Build exit 0 | Audit exit 1 | Host, backup, UAT | NO-GO |

## 18. Final release recommendation

**NO-GO.**

Reason: the production build, typecheck, lint, and unit tests passed, and the local security-rule files deny client writes. That is not enough to release. Live rules, backups, HTTPS, the process manager, dependency remediation, and the actual employee, kiosk, leave, and payroll workflows were not verified in this run.

No deployment and no infrastructure change was performed.
