# FIX 10 — Final production readiness

Date: 2026-12-03  
Application: auren-hrms 0.1.0  
Directory: `d:\SOFTWARE DEVELOPMENT\Attandance`  
Last commit: `5fe035c` on `main`  
Remote: `origin` → `https://github.com/angiarxpatri-cloud/Rk-Attandace.git`  
No production deploy, DNS change, firewall change, tunnel change, Firebase rules deploy, or production data change was made.

Status words: PASS, FIXED, FAIL, BLOCKED, NEEDS CONFIGURATION, NOT TESTED, NOT APPLICABLE.

## 1. Executive summary

The repository can be type-checked, linted, unit-tested, and built. An isolated production process on `127.0.0.1:3109` answered `/api/health` and `/login`, redirected `/admin/dashboard` to login, and returned 401 from `/api/auth/me`. That process was stopped after the smoke.

The release is **NO-GO**. The working tree is not the commit `5fe035c`. Live Firestore and Storage rules were not compared or deployed. Java is not installed, so emulator rule tests did not run. No native backup or restore of the production project exists. Windows Firewall profiles are disabled, and Windows Time is using the local CMOS clock. There is no approved public hostname, no verified HTTPS certificate, and no Cloudflare Tunnel mapping for this application. Physical kiosk testing and signed user acceptance were not done. `FIX_04_APPLICATION_SECURITY_REPORT.md` and `FIX_07_BROWSER_MODULE_TESTING_REPORT.md` are not in the repository.

## 2. Current application version

`package.json` version `0.1.0`. Next.js 16.4.6. `engines.node` is `24.x`. This machine is Node v26.13.1 and npm 11.20.0.

## 3. Current Git commit

`5fe035c` on branch `main`. `git tag --list` returned no tags. The commit id is the last commit, not the working tree.

## 4. Current repository status

`git status --short` had 156 lines before this phase added files. Those changes were not committed. This phase added `src/app/api/health/route.ts` and `scripts/deploy/plan.mjs`, plus the documents named at the end. Nothing was committed, pushed, reset, or discarded.

## 5. Previous remediation report inventory

| File | Present | Date | Version named |
| --- | --- | --- | --- |
| `FINAL_SOFTWARE_AUDIT_REPORT.md` | Yes | 3 December 2026 | 0.1.0 |
| `FIX_01_DEPENDENCY_SECURITY_REPORT.md` | Yes | 3 December 2026 | 0.1.0 |
| `FIX_02_FIREBASE_SECURITY_REPORT.md` | Yes | 3 December 2026 | auren-hrms |
| `FIX_03_DATABASE_INTEGRITY_REPORT.md` | Yes | 3 December 2026 | auren-hrms |
| `FIX_04_APPLICATION_SECURITY_REPORT.md` | **Absent** | — | — |
| `FIX_05_ATTENDANCE_KIOSK_REPORT.md` | Yes | 2026-12-03 | auren-hrms |
| `FIX_06_LEAVE_SHIFT_PAYROLL_REPORT.md` | Yes | 2026-12-03 | auren-hrms |
| `FIX_07_BROWSER_MODULE_TESTING_REPORT.md` | **Absent** | — | — |
| `FIX_08_UI_UX_PERFORMANCE_REPORT.md` | Yes | 2026-12-03 | auren-hrms |
| `FIX_09_BACKUP_DISASTER_RECOVERY_REPORT.md` | Yes | 2026-12-03 | auren-hrms |

Each existing report describes a dirty tree newer than `5fe035c`. A written report is not treated as proof where this phase did not re-run the underlying test. Fix 04 code (CSP report-only, request guard, session cache headers) is in the tree and was observed again on the production responses below. Fix 07 was not closed.

## 6. Original audit findings reconciliation

The final audit on 3 December 2026 was NO-GO. Open items it named remain open: live rules not verified, no production backup, no public HTTPS host, no user acceptance. Dependency critical and high counts in the production tree are 0 (Fix 01). ExcelJS/`uuid` moderate remains. Database contention (Fix 03) passed an in-process barrier and was not run on Firestore. Kiosk and payroll reports both say NOT READY for live sign-off.

## 7. Current application architecture

Browser portals (`/admin`, `/employee`, `/kiosk`) talk to the Next.js server. `src/proxy.ts` checks that a session cookie exists for those pages and rejects cross-site mutating `/api` calls. Role checks are server-side (`requireUser` / `guardRole`). Firestore and Storage client writes are denied in the local rules. Privileged reads and writes use the Firebase Admin SDK on the server. There are no `"use server"` actions. Backup helpers live in `src/lib/backup/` and `scripts/backup/`. They do not call production Firebase.

## 8. Existing module inventory

Recount this phase: 120 `page.tsx` files, 253 `route.ts` files after `/api/health`, handlers GET 129, POST 146, PATCH 41, PUT 8, DELETE 15 (339). Modules present as routes include admin dashboard, employees, attendance, kiosk, leave, shifts, holidays, payroll, payslips, departments, designations, recruitment, performance, training, assets, expenses, advances, helpdesk, documents, announcements, notifications, exit, reports, audit, users, settings, and the public careers and login pages. No module was added.

## 9. Module-wise readiness matrix

| Module | This phase |
| --- | --- |
| Login page and signed-out redirects | PASS for the production smoke below |
| Authenticated admin, HR, employee, and kiosk workflows | NOT TESTED |
| Payroll calculation fixtures | Prior Fix 06 unit tests still in the suite that passed; live payroll NOT TESTED |
| Attendance punch against Firestore | NOT TESTED |
| Every other business module | Source present; live operation NOT TESTED |

A page existing in the build output is not a pass for that module.

## 10. Windows Server assessment

This machine is Microsoft Windows Server 2019 Standard 10.0.17763. It is the machine where the repository lives. It is not evidence that the HRMS is the published production site. IIS sites observed in Fix 09 (Default Web Site :80, WSUS :8530/:8531, TestSite :8080) are still consistent with listeners on 80, 8080, 8530, and 8531. None of those is this Next.js app.

## 11. Server resource assessment

Read-only, 2026-12-03 16:52 IST: Intel Core i7-14700, 20 cores, 28 logical processors, 15.7 GB RAM, 7.6 GB free, uptime 6.1 hours. Fix 09 disk: C about 97.8 GB used and 292.2 GB free. This phase did not measure application CPU under load. 15.7 GB is the installed memory. It is not a capacity claim for an employee count.

## 12. Operating system security assessment

`Get-NetFirewallProfile` showed Domain, Private, and Public all `Enabled = False`. Firewall rules were not changed. Defender was not queried successfully in this phase (NOT TESTED). Listening TCP ports included 80, 445, 3000, 8080, 8530, and 8531. Port 3389 was not listening. With the firewall profiles off, those listeners are not blocked by Windows Firewall. Do not expose RDP, SMB, or the Node port to the internet.

## 13. Server time synchronization assessment

Timezone `India Standard Time`, offset +05:30, which matches `COMPANY_TIMEZONE=Asia/Kolkata` in `.env.example`. W32Time is Running and Automatic. `w32tm /query /source` returned `Local CMOS Clock`. The time source was not changed. Attendance must keep using server time, not kiosk device time. Pointing W32Time at an approved NTP source needs a separate approval.

## 14. File system permissions

NOT TESTED as an ACL review. Proposed layout, not created: `C:\WebHosting\AurenHRMS\releases`, `shared`, `logs`, `scripts`, `backups`, and `current`. The repository was not moved. The runtime identity should not be Administrator. This phase did not create that account.

## 15. Node.js compatibility

Declared engine `24.x`. Runtime used for every check here: v26.13.1. Node 24 is not installed. `engines` was not changed. EBADENGINE warnings are expected and were not treated as test failures.

## 16. Dependency installation results

`npm ci` was **NOT TESTED**. It deletes `node_modules` in this checkout, which is also the working development tree. The lockfile was not regenerated. Existing `node_modules` was sufficient for the build.

## 17. Dependency security findings

`npm audit --omit=dev` exit 1: 2 moderate, both `uuid` via `exceljs`. Suggested fix is `exceljs@3.4.0`, a breaking downgrade. Not applied.

`npm audit` exit 1: 15 (14 moderate, 1 high). The high is `tar` under `firebase-tools` (dev tooling). Production critical 0, production high 0. `npm audit fix` was not run.

## 18. Production build results

`npx next build` exit 0, elapsed 219100 ms, ended 2026-12-03T11:26:58Z. Next.js 16.4.6. The log line `Environments: .env.local` means this build read the local env file. Public `NEXT_PUBLIC_*` values are baked at build time. A production artifact must be built with the approved production public config, not an accidental emulator or staging file. `/api/health` appears as a static route in the build output. TypeScript and ESLint were not disabled.

## 19. Production startup results

`npx next start -H 127.0.0.1 -p 3109` ready in 1096 ms. Smoke with `curl.exe` against `http://127.0.0.1:3109`:

- `GET /api/health` → 200 `{"status":"ok","service":"auren-hrms"}`, `cache-control: no-store`
- `GET /login` → 200, 10846 bytes
- `GET /admin/dashboard` → 307 to `/login?next=%2Fadmin%2Fdashboard`
- `GET /api/auth/me` → 401

The process was then stopped with `taskkill`. Exit 1 on that terminal is the kill, not a failed start. `next dev` was not used for this smoke. The user’s dev server on port 3000 was left running.

## 20. Application port configuration

`npm start` is `next start`, which defaults to port 3000. Port 3000 was already listening (the development server). The smoke used 3109 bound to `127.0.0.1` only. Production should listen on loopback and be reached through an approved tunnel or proxy. Do not publish port 3000 on the internet.

## 21. Windows service preparation

No service was installed. A Node executable was not registered as a service. Recommended later, after approval: one Windows service, display name `Auren HRMS`, identity a dedicated user, command `npm start` with an explicit port and hostname `127.0.0.1`, working directory the release `current` folder, recovery restart after 10 seconds, reset the failure count after 24 hours, stop after repeated failures. Not created.

## 22. Automatic restart verification

NOT TESTED. No service and no scheduled task exist for this app.

## 23. Server reboot recovery results

NOT TESTED. The server was not rebooted.

## 24. IIS infrastructure assessment

IIS is installed and is serving other sites. This application is not an IIS site. No site, binding, or rewrite rule was changed.

## 25. Selected hosting architecture

**Option A: Cloudflare Tunnel directly to Next.js on `http://127.0.0.1:<approved port>`.**

Option B (tunnel → IIS → Node) adds a proxy that this app does not need. IIS is already used by other sites. Option C (public inbound HTTPS) was not justified: inbound reachability and CGNAT were not verified, and opening a public listener is the larger exposure. No tunnel, DNS, or IIS change was applied. The hostname in planning examples is not a real record.

## 26. Reverse proxy verification

NOT APPLICABLE for the selected architecture. No reverse proxy was configured or tested.

## 27. Network architecture

NOT TESTED beyond this host. Default gateway, DNS servers, and public egress were not recorded, so they are not invented here. Listeners are in section 12.

## 28. CGNAT assessment

NOT TESTED. A Jio Fiber connection was named in the request and was not verified from this host. If the WAN address is not a routable address assigned to the site, inbound hosting will not work and the outbound tunnel in section 25 is the path that avoids port forwarding.

## 29. Firewall assessment

Windows Firewall profiles are off (section 12). Least privilege after approval: leave the Node port bound to loopback with no inbound rule, allow outbound HTTPS to Firebase and Cloudflare, and do not create inbound rules for RDP, SMB, or WinRM from the internet. Rules were not edited.

## 30. Network connectivity results

Loopback production smoke PASS (section 19). LAN client, Firebase from a production service account check, Cloudflare, kiosk device, and an external client: NOT TESTED.

## 31. Cloudflare Tunnel assessment

Fix 09: `cloudflared.exe` is installed and `cloudflared tunnel list` failed because this account has no origin certificate. No tunnel id, token, or hostname was read. NOT TESTED as an application route. Credentials were not printed.

## 32. Domain configuration assessment

NOT TESTED. No domain was queried. Mail records must not be replaced when an application hostname is added later.

## 33. DNS verification

NOT TESTED. No record was created. Do not point a public name at a private address.

## 34. Public hostname verification

NOT TESTED. There is no approved hostname in this assessment.

## 35. HTTPS verification

NOT TESTED. The smoke used HTTP on loopback. Camera access on a kiosk needs a trusted HTTPS origin. That was not available.

## 36. TLS configuration assessment

Browser-to-Cloudflare TLS, tunnel transport, and origin HTTP on loopback are the intended segments for Option A. They were not configured. Insecure TLS modes are not recommended.

## 37. Security header verification

On the production responses: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()`, and `Content-Security-Policy-Report-Only` (script and style `unsafe-inline`, no `unsafe-eval`, `object-src 'none'`, `frame-ancestors 'self'`). HSTS was absent. HSTS was not enabled. Preload and `includeSubDomains` were not set.

## 38. Session cookie verification

NOT TESTED in this phase. No login was submitted. Prior code sets `hrms_session` HttpOnly, SameSite=Lax, and Secure when `NODE_ENV=production`. Cookie values were not collected.

## 39. CSRF and origin verification

`mutationAllowed` still allows non-mutating methods and rejects cross-site mutating `/api` calls. A new CSRF probe was not sent. Status for a fresh probe: NOT TESTED. The production admin redirect shows the proxy still requires a session cookie for `/admin`.

## 40. Firebase environment separation

`.firebaserc` default project remains `rk-attandance`. Backup scripts refuse that project id unless the operator is outside this plan script. The production build loaded `.env.local`. Whether that file points at production or another project was not printed and was not switched. Emulator fallback is not silent in the backup guard. Application runtime fallback was not re-tested here.

## 41. Firebase Authentication configuration

NOT TESTED against the live console. No user was created or edited. Providers, authorized domains, and custom claims were not read from Google.

## 42. Firebase Admin SDK configuration

Server routes use the Admin SDK. A search of `.next` for `private_key` hit firebase-admin library source (property names and a documentation placeholder), not a committed service-account file. Secret values were not printed. Credential file location on this server was not changed.

## 43. Firestore production rules verification

Local rules were not deployed and were not diffed against the live project. Emulator tests are BLOCKED (no Java). Live verification NOT TESTED.

## 44. Storage production rules verification

Same as section 43. The local legacy `attendance/` deny from Fix 02 is not known to be deployed.

## 45. Firestore index verification

`firestore.indexes.json` exists. Live index status was not read. Deploy NOT done. Missing-index behavior in production is NOT TESTED.

## 46. Firebase billing and quota assessment

NOT TESTED. No billing account, quota, or usage figure was read. No paid feature was enabled. Pricing notes in Fix 09 are Google’s published backup prices, not this company’s bill.

## 47. Environment variable inventory

Names only, from `.env.example`: `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`, `NEXT_PUBLIC_FIREBASE_DATABASE_URL`, `NEXT_PUBLIC_FIREBASE_VAPID_KEY` (client, build-time), `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY` (server only), `SETUP_SECRET` (server), `COMPANY_TIMEZONE` (server, example `Asia/Kolkata`), `FACE_VERIFICATION_PROVIDER`, `FACE_VERIFICATION_URL`, `FACE_VERIFICATION_API_KEY` (optional, server). Values are not listed.

## 48. Secret management assessment

`.gitignore` ignores `.env*` except `.env.example`, plus `*.pem` and backup exports. This phase did not commit secrets. Tunnel tokens were not present in the command output used here. A dedicated secret store beyond the env file was not configured.

## 49. Attendance workflow verification

NOT TESTED against Firestore this phase. Fix 05 remains the latest attendance code review and was not a live punch.

## 50. Kiosk authorization verification

NOT TESTED with a device cookie. `/kiosk` is behind the session-cookie proxy. A kiosk request without a cookie redirects to login. That redirect was not re-requested in this smoke (admin was). Device pairing was not exercised.

## 51. Physical Android device testing

NOT TESTED. No Android device was used. Browser emulation was not claimed as a device test.

## 52. Attendance integrity results

NOT TESTED on the database. Unit tests in the passing suite include prior attendance helpers. That is not a live duplicate-punch proof.

## 53. Internet failure testing

NOT TESTED. Offline punch remains unsupported in the existing kiosk code.

## 54. Authentication workflow results

Production smoke: unauthenticated `/api/auth/me` is 401 and `/admin/dashboard` redirects to login. Super admin, HR, employee, disabled account, reset, logout, and expiry: NOT TESTED. No password was submitted.

## 55. Employee lifecycle results

NOT TESTED. No employee record was written.

## 56. Leave workflow results

NOT TESTED on the database. Prior unit coverage remains in the suite that passed.

## 57. Shift and holiday results

NOT TESTED on the database.

## 58. Payroll workflow results

NOT TESTED on the database. No payroll was generated. Synthetic fixtures from Fix 06 are still in the unit suite. They are not finance sign-off.

## 59. Reports and export results

NOT TESTED. Excel export still depends on `exceljs` with the moderate `uuid` advisory.

## 60. Remaining module results

NOT TESTED live. Routes are in the production build table.

## 61. Cross-module integration results

NOT TESTED.

## 62. Role-based access matrix

| Actor | Evidence this phase |
| --- | --- |
| Unauthenticated | `/admin/dashboard` redirects to login; `/api/auth/me` is 401 |
| super_admin, hr_admin, employee, kiosk, disabled, revoked device | NOT TESTED |

## 63. API authorization results

Inventory is 253 route files and 339 handlers. A full authorization matrix was not re-executed. Hidden navigation is not treated as authorization.

## 64. Confidential data protection results

The health body is `status` and `service` only. No salary, document, or session value was requested. Browser storage and downloads were NOT TESTED.

## 65. File upload security results

NOT TESTED this phase. Malware scanning is not claimed.

## 66. Final security findings

| ID | Severity | Status |
| --- | --- | --- |
| F10-1 | High (host) | Windows Firewall profiles disabled. NEEDS CONFIGURATION. Not changed. |
| F10-2 | Medium (host) | Time source is Local CMOS Clock. NEEDS CONFIGURATION. Not changed. |
| F10-3 | Medium (app) | Production `uuid` advisory via ExcelJS. Accepted only as a known residual. No force-fix. |
| F10-4 | High (release) | Live Firebase rules and indexes not verified. BLOCKED without an authorized read of the live project, and emulator tests BLOCKED without Java. |
| F10-5 | High (release) | No verified production backup or restore. |
| F10-6 | Info | CSP is report-only. HSTS not set, on purpose, until HTTPS exists. |

## 67. Performance measurements

NOT TESTED this phase. Fix 08 recorded one Lighthouse run of `/login` before later edits. Those numbers are not repeated as this build’s field data.

## 68. Server resource measurements

Section 11 is the host snapshot. Node memory during the smoke was not sampled. The smoke process was short-lived.

## 69. Controlled concurrency results

NOT TESTED. Production was not load-tested.

## 70. Capacity assessment

No employee-count capacity is claimed. Installed RAM is 15.7 GB with 7.6 GB free at rest, shared with IIS, WSUS, and the development server.

## 71. Storage growth assessment

NOT TESTED. No Storage bucket size was read. Attendance photos and backups will dominate growth once backups exist. Retention is not configured.

## 72. Health check implementation

`GET /api/health` in `src/app/api/health/route.ts` returns `{ status: "ok", service: "auren-hrms" }` with `Cache-Control: no-store`. It does not call Firebase. It is liveness, not readiness. Verified on the production server in section 19.

## 73. Application logging

NOT TESTED as a log review. The production start log contained the Next.js ready lines and an npm `devdir` warning. No password or token appeared in that log.

## 74. Log rotation assessment

NOT TESTED. No application log directory is configured. The proposed hosting layout keeps logs out of the release folder. Rotation was not installed.

## 75. Monitoring requirements

Still required before go-live: process up, `/api/health` from the server itself, CPU, RAM, disk free, tunnel connector, backup age, and certificate expiry. No paid monitor was enabled.

## 76. Alerting requirements

No alert channel was configured. Required alerts match section 75 plus repeated crashes and backup failure. Employee-facing notifications were not added.

## 77. Incident response readiness

Procedures are in `SERVER_OPERATIONS_GUIDE.md`. They were not drilled.

## 78. Backup readiness

Fix 09 synthetic logical round trip remains in the unit suite (the suite passed: 102 tests). `wbadmin get versions` in Fix 09 returned no backup. No Firestore export schedule was activated. Production backup is NOT TESTED and is not PASS.

## 79. Restore readiness

NOT TESTED for production data. The synthetic codec test is not a restore.

## 80. Recovery objective assessment

No RPO or RTO is claimed. Without a backup schedule, data loss can be the full period since the last manual export, and no manual export was run.

## 81. Deployment strategy

Versioned directories under the proposed `releases` folder, `current` as the live pointer, env files only in `shared`, previous release kept for rollback. No Docker and no Kubernetes. Not executed.

## 82. Deployment script preparation

`scripts/deploy/plan.mjs` prints a plan and does not build or deploy. With no target it exits 0. With `DEPLOY_TARGET=production` it exits 2. Verified this phase: plan exit 0, production target exit 2.

## 83. Release artifact integrity

Not produced. A future manifest should record version `0.1.0`, commit, Node version, lockfile hash, and build time. It must not include secrets. This build is not a release artifact because the tree is dirty and `.env.local` was loaded.

## 84. Database compatibility assessment

This phase adds no collection, field, index, or rule. `/api/health` does not touch the database. No migration is required for this phase’s code. Earlier uncommitted rule and application changes still need their own review before any deploy. No migration was run.

## 85. Deployment runbook

See `PRODUCTION_DEPLOYMENT_RUNBOOK.md`. Not executed.

## 86. Rollback procedure

See that runbook. Not tested. Code rollback does not undo data changes.

## 87. Rollback verification

NOT TESTED.

## 88. Administrator UAT

NOT TESTED. Checklist is `PRODUCTION_UAT_CHECKLIST.md`. No signature was invented.

## 89. HR UAT

NOT TESTED.

## 90. Employee UAT

NOT TESTED.

## 91. Finance UAT

NOT TESTED.

## 92. Kiosk UAT

NOT TESTED. Physical device required before the gate is called operational.

## 93. Compliance applicability assessment

No determination was made that GxP, GMP, 21 CFR Part 11, GDPR, DPDP, or an ISO control set applies. If the company uses this system for regulated personnel or batch records, that decision belongs to the company’s quality unit. This report does not claim compliance.

## 94. TypeScript results

`npx tsc --noEmit` exit 0, elapsed about 9.7 s, ended 2026-12-03T11:22:58Z.

## 95. ESLint results

`npm run lint` exit 0, 0 errors, 4 `@next/next/no-img-element` warnings (attendance evidence image and brand/avatar images).

## 96. Unit test results

`npm test` exit 0. Test files 23 passed, 1 skipped (24). Tests 102 passed, 10 skipped (112). Duration 1.06 s. Started 16:52:58 local. The skipped file is the rules suite when emulator hosts are unset.

## 97. Integration test results

Firestore-backed integration tests were not run. The passing tests are in-process.

## 98. Firebase security rules test results

BLOCKED. `npm run test:rules` was not re-run. Java is not installed. Emulators were not started.

## 99. API security test results

Only the unauthenticated GET probes in section 19. Broader API security tests NOT TESTED.

## 100. Database transaction test results

NOT TESTED on Firestore. In-process tests from earlier phases ran as part of `npm test`.

## 101. Browser test results

NOT TESTED this phase. No Playwright dependency. The smoke used `curl.exe`.

## 102. Accessibility test results

NOT TESTED this phase. Fix 08 is the last accessibility pass and was not repeated.

## 103. Backup and restore test results

`npm test` includes the Fix 09 logical backup tests and passed. Native backup and restore were not run.

## 104. Production smoke test results

PASS for the four checks in section 19. Authenticated smoke NOT TESTED.

## 105. Final regression comparison

Audit NO-GO items that are still open: live rules, backups, host, HTTPS, UAT. Items improved in earlier phases and still present: production audit has 0 critical and 0 high; CSP report-only is on the production response; `/api/health` now exists. Fix 04 and Fix 07 have no report files, so those phases are not closed.

## 106. Confirmed defects

- Windows Firewall profiles are disabled.
- Windows Time source is the local CMOS clock.
- There was no liveness URL. That gap is closed in source and in the smoke.
- Release evidence for rules, backup, HTTPS, and UAT is missing. Those are release blockers, not one-line code defects.

## 107. Implemented fixes

- `GET /api/health` liveness route.
- `scripts/deploy/plan.mjs` refuses to deploy and refuses a production target.

No business rule, payroll formula, attendance classification, or security rule was weakened.

## 108. Modified files

Added:

- `src/app/api/health/route.ts`
- `scripts/deploy/plan.mjs`
- `FIX_10_FINAL_PRODUCTION_READINESS_REPORT.md`
- `PRODUCTION_HOSTING_GUIDE.md`
- `PRODUCTION_DEPLOYMENT_RUNBOOK.md`
- `SERVER_OPERATIONS_GUIDE.md`
- `PRODUCTION_UAT_CHECKLIST.md`
- `PRODUCTION_RELEASE_CHECKLIST.md`

No existing business source file was edited. The production build wrote `.next`, which is gitignored.

## 109. Added or removed dependencies

None.

## 110. Remaining known limitations

Node engine mismatch, dirty tree, report-only CSP, no HSTS, ExcelJS advisory, no face-recognition provider, no offline punch, no malware scanner, health check is not a Firebase readiness check.

## 111. Required administrator configuration

- Approve an NTP source and leave the timezone at India Standard Time unless the company decides otherwise.
- Turn Windows Firewall on with an explicit rule set. Do not open the Node port publicly.
- Choose the public hostname and create the tunnel mapping to loopback. Do not reuse another application’s tunnel by assumption.
- Install a dedicated runtime user and a single Windows service.
- Build with the approved production env file, not an unreviewed `.env.local`.
- Decide Node 24 versus accepting Node 26 in writing. `engines` was not changed.
- Place service-account JSON outside the web root.

## 112. Required production approvals

- Release approval to deploy this tree.
- Backup approval before any data-touching release.
- Separate approval to deploy Firestore rules, Storage rules, and indexes.
- Separate approval for DNS and the tunnel hostname.
- Separate approval for firewall changes.
- Finance approval before real payroll.
- Physical kiosk acceptance before gate go-live.

## 113. Critical release blockers

Live Firebase rules unverified, production backup and restore unverified, no HTTPS hostname, firewall profiles off, source not pinned to a commit, authenticated and kiosk workflows not tested, UAT not signed.

## 114. Non-blocking outstanding issues

Four image lint warnings. CSP report-only until HTTPS is ready. Moderate ExcelJS advisory. Health check does not prove Firebase. npm `devdir` warning.

## 115. Final release gate matrix

| Gate | Status |
| --- | --- |
| 01 Source integrity | FAIL — dirty tree, no release tag |
| 02 Dependencies and runtime | FAIL — engine 24.x vs Node 26; production audit not clean |
| 03 Firebase authorization | BLOCKED — live rules and emulators |
| 04 Database transactions | NOT TESTED on Firestore |
| 05 Authentication and app security | NOT TESTED beyond unsigned GET probes |
| 06 Attendance and kiosk | NOT TESTED |
| 07 Leave, shift, payroll | NOT TESTED on data |
| 08 Module integration | NOT TESTED |
| 09 Browser and mobile | NOT TESTED |
| 10 Performance | NOT TESTED this build |
| 11 Backup and recovery | FAIL — no production backup or restore |
| 12 Windows Server | FAIL — firewall off, time source is CMOS |
| 13 Domain, tunnel, HTTPS | NOT TESTED |
| 14 Production configuration | NEEDS CONFIGURATION |
| 15 Monitoring | NEEDS CONFIGURATION |
| 16 Deployment and rollback | NOT TESTED — plan script only |
| 17 User acceptance | NOT TESTED |
| 18 Management approval | NOT TESTED |

## 116. Required follow-up actions

Pin a commit. Read live rules with an authorized account. Install Java only if the company wants emulator tests on this host. Take a backup and restore it into an isolated project. Set NTP and firewall with approval. Configure the tunnel and prove HTTPS from outside the server. Run authenticated UAT and a physical kiosk test. Then repeat the production build with the production env file.

## 117. Final decision

**NO-GO**

## 118. Evidence

- `npx tsc --noEmit` exit 0
- `npm run lint` exit 0, 4 warnings
- `npm test` exit 0, 102 passed, 10 skipped
- `npm audit --omit=dev` exit 1, 2 moderate
- `npm audit` exit 1, 15 (1 high in dev tooling)
- `npx next build` exit 0 in 219.1 s
- Production smoke on `127.0.0.1:3109` then process stopped
- `node scripts/deploy/plan.mjs` exit 0; production target exit 2
- Host: Server 2019 Standard 17763, 15.7 GB RAM, i7-14700, firewall profiles off, W32Time source `Local CMOS Clock`
- Reports in section 5; Fix 04 and Fix 07 files absent

No readiness percentage is assigned. A passing build is not a passing release.
