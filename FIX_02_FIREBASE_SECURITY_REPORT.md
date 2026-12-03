# FIX 02 — Firebase Security, Role-Based Authorization, and Data Privacy

Date: 3 December 2026  
Application: auren-hrms (RK Life Care HRMS)  
Project directory: `d:\SOFTWARE DEVELOPMENT\Attandance`  
Firebase project alias in `.firebaserc`: `rk-attandance` (not changed)  
Scope: Firebase rules, server authorization, employee isolation, confidential files, and isolated security tests. No new business module. No production deploy. No production data change.

Status words used below: PASS, FIXED, FAIL, BLOCKED, NEEDS CONFIGURATION, NOT TESTED, NOT APPLICABLE.

## 1. Executive summary

The application keeps client Firestore and Storage writes closed. Protected business data is read and written through the Firebase Admin SDK after `requireUser` checks the `hrms_session` cookie, revocation, the `users/{uid}` role, and the active-account flags. Layouts call `guardRole`. The proxy only checks that the cookie exists.

One local Storage rule was tightened. The legacy prefix `attendance/{employeeId}/{date}/{file}` no longer allows a client read. Current attendance selfies are stored under `attendance-evidence` and were already denied to clients. Server-side HR review still accepts both prefixes and still issues a 10-minute signed URL. That local rule change is not deployed. Whether old objects exist in the live bucket was not inspected, so finding B9 is not closed.

Firebase Emulator configuration and a 10-test rules suite were added. The suite is skipped unless both emulator hosts are set, so `npm test` does not touch production. `npm run test:rules` failed because Java is not installed. Firestore and Storage rule behavior was therefore not executed. Live deployed rules were not retrieved, so finding B6 is not closed.

No confirmed missing authorization check was found on the payroll, payslip, salary-profile, kiosk punch, password, role-change, or evidence paths that were read. A static scan covered all 338 handlers. That scan is not a runtime test of every route.

No P0 issue was confirmed in source. Production exposure of the legacy Storage prefix remains unknown.

## 2. Actual Firebase architecture

| Layer | What the repository does |
| --- | --- |
| Client | `src/lib/firebase/client.ts` initializes the web app from `NEXT_PUBLIC_FIREBASE_*`. Firestore is used by the notification dropdown and the admin live-attendance listener. `firebaseStorage()` is defined and has no caller. |
| Session | `createSession` sets `hrms_session` (`httpOnly`, `SameSite=lax`, `Secure` only when `NODE_ENV=production`). `verifySession` calls `verifySessionCookie(session, true)`. |
| Role source | `requireUser` loads `users/{uid}` from Admin Firestore. The role is not taken from the cookie alone. `active === false` or `isActive === false` returns 403. |
| Admin SDK | `src/lib/firebase/admin.ts` uses `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, and `FIREBASE_ADMIN_PRIVATE_KEY`. Admin SDK bypasses security rules. |
| Rules | `firestore.rules` and `storage.rules`. Client writes are `if false` on every inspected match. |
| Project alias | `.firebaserc` default project remains `rk-attandance`. Emulator tests are pinned to `demo-hrms`. |
| Downloads | Confidential files use `signedReadUrl` (read, expires in 10 minutes). Profile photos and the company logo use `uploadImage`, which stores a Firebase download token. |

`.env.example` names the variables and does not contain live secrets. This report does not print private keys, session cookies, or tokens. Whether `.env.local` is populated was not printed. The production build loaded `.env.local` and completed, which shows the file is present. Values were not read for this report.

Missing runtime pieces for the security tests, by variable or tool name only:

- A Java runtime on `PATH` (required by the Firebase emulators). A search under `C:\Program Files`, `C:\Program Files (x86)`, Eclipse Adoptium, Java, and Microsoft returned no `java.exe`.
- `FIRESTORE_EMULATOR_HOST` and `FIREBASE_STORAGE_EMULATOR_HOST` are set only by `firebase emulators:exec`. They were not set for ordinary `npm test`.

## 3. Firestore collection inventory

`firestore.rules` contains the database match plus **105 collection matches**. There is no recursive wildcard and no catch-all allow. Unmatched paths are denied by Firestore's default. Rule matches are not a count of live documents. Live document counts were not queried.

Client writes are denied on every collection below. Server modules use the Admin SDK and must authorize first. There is no field-level read filter: a document that is readable is readable in full.

### Readable by a signed-in client, under the conditions shown

| Collection | Sensitivity | Readers | Ownership | Gap |
| --- | --- | --- | --- | --- |
| `users` | Account, role, employee link | Own uid, or `super_admin` | Document id is the auth uid | `hr_admin` cannot read other user docs from the client |
| `employees` | Profile. Full document | `hr_admin`, `super_admin`, or employee whose `authUid` matches | `authUid` | No department filter. Bank and salary are not the client payroll path; see section 13 |
| `attendance` | Punch times, evidence paths | HR roles, or employee whose `authUid` matches | `authUid` | Admin live listener queries by date only. That query is valid for HR because HR may read every attendance doc. An employee query of that shape would be rejected |
| `leaveApplications` | Leave | HR roles, or own `authUid` | `authUid` | Client write denied |
| `leaveBalances` | Balances | HR roles, or employee whose employee doc `authUid` matches the balance id | Employee document id | Client write denied |
| `shiftAssignments` | Shift | HR roles, or `employeeId` equal to the user doc's `employeeId` | `employeeId` | Client write denied |
| `departments`, `designations`, `shifts`, `leaveTypes` | Org reference | HR roles or any active employee | None | Not employee-private |
| `holidays` | Calendar | HR roles, or employee when the holiday is not department-scoped or the department matches | Department on the employee doc | Client write denied |
| `announcements` | Notices | HR roles, or an active employee when published and audience is all, their department, or their employee id | Audience fields | Client write denied |
| `announcementReads` | Read receipts | HR roles, or own `userId` | `userId` | Client write denied |
| `notifications` | Notices | `userId == auth.uid`, or HR roles | `userId` | The owner branch does not repeat the active-account check. `isHR()` does. See P3-02 |
| `companySettings` | Operational settings | HR roles | Single settings doc | The API filters by role. A direct client read is not filtered. No client reader was found. See P2-03 |
| `attendanceCorrections` | Corrections | HR roles | HR scope | Employees cannot read this collection from the client |
| `auditLogs` | Audit | `super_admin` only | None | Client write denied. The API additionally lets `hr_admin` read, with auth and password events hidden |

### Client read and write denied

These collections are reachable only through Admin SDK server code: `kioskDevices`, `employeeDocuments`, `counters`, `salaryStructures`, `employeeSalaryProfiles`, `payrollRuns`, `payrollRecords`, `payrollSettings`, `statutorySettings`, `pushTokens`, `jobOpenings`, `candidates`, `jobApplications`, `interviews`, `interviewFeedback`, `jobOffers`, `recruitmentDocuments`, `recruitmentActivities`, `performancePolicy`, `performanceCycles`, `performanceReviews`, `employeeGoals`, `developmentPlans`, `trainingRecommendations`, `appraisalProposals`, `appraisalRecords`, `performanceDocuments`, `performanceActivities`, `assetCategories`, `assets`, `assetAllocations`, `assetReturns`, `assetMaintenance`, `assetVendors`, `softwareLicenses`, `licenseAssignments`, `inventoryItems`, `inventoryTransactions`, `assetAudits`, `assetAuditLines`, `assetDisposals`, `assetFiles`, `assetActivities`, `assetSettings`, `supportCategories`, `supportTickets`, `ticketComments`, `ticketAttachments`, `ticketAssignments`, `ticketStatusHistory`, `supportTeams`, `supportSlaPolicies`, `ticketEscalations`, `ticketFeedback`, `knowledgeBaseArticles`, `helpdeskActivities`, `helpdeskSettings`, `expenseCategories`, `expenseClaims`, `expenseApprovals`, `expenseFiles`, `reimbursementPayments`, `travelAdvances`, `expenseActivities`, `expenseSettings`, `trainingCategories`, `trainingCourses`, `trainingFiles`, `trainingEnrollments`, `trainingAssessments`, `trainingAttempts`, `trainingCertificates`, `trainingSessions`, `trainingActivities`, `trainingSettings`, `exitSettings`, `exitReasons`, `resignationRequests`, `resignationApprovals`, `exitClearanceTemplates`, `exitClearanceTasks`, `exitInterviews`, `handoverTasks`, `finalSettlements`, `exitDocuments`, `exitOffboarding`, `exitFiles`, `exitActivities`.

Purpose of each group: kiosk registration and key hashes; identity and HR documents; employee-code counters; salary, payroll, and statutory settings; push tokens; recruitment; performance; assets and inventory; helpdesk; expenses; training; resignation and exit. Sensitivity is confidential. Authorized readers and writers are the server functions that call `requireUser` with the role that module already uses. Employee ownership is enforced in those server functions, not by a client rule, because the client cannot read the documents.

No overlapping allow was found. A second match cannot grant access that these matches deny, because there is no `/{document=**}` allow.

## 4. Storage path inventory

`storage.rules` has the bucket match plus 15 object prefixes. Client writes are denied on every prefix. There is no public match.

| Prefix | Client read | Client write | Who actually moves bytes |
| --- | --- | --- | --- |
| `company/{file}` | Any signed-in active user | Deny | Admin upload of the logo |
| `employee-photos/{employeeId}/{file}` | HR roles, or the employee who owns that id | Deny | Admin upload. Owner or HR |
| `employees/{employeeId}/{file}` | HR roles, or the owning employee | Deny | No current client caller found |
| `employee-documents/{employeeId}/{file}` | Deny | Deny | Admin signed URL after a server ownership check |
| `attendance-evidence/{employeeId}/{date}/{kind}/{file}` | Deny | Deny | Kiosk upload through Admin SDK. HR opens a signed URL |
| `attendance/{employeeId}/{date}/{file}` | Deny, after this fix | Deny | Legacy. Server evidence code still accepts the prefix for an already stored path |
| `payslips/{employeeId}/{file}` | Deny | Deny | Admin signed URL after payslip authorization |
| `announcements`, `recruitment`, `performance`, `assets`, `helpdesk`, `expenses`, `training`, `exit` | Deny | Deny | Admin signed URL from the matching module |

`getDownloadURL` is not used. `uploadImage` writes `firebaseStorageDownloadTokens` for `company/logo-*` and `employee-photos/{id}/profile.*`. Those bearer URLs keep working after a rules change until the token is removed. Confidential module files use `signedReadUrl` (10 minutes) and do not use that token helper.

## 5. Role-permission matrix

Role identifiers are unchanged: `super_admin`, `hr_admin`, `employee`, `kiosk`. `isHR()` in the rules means `hr_admin` or `super_admin`, plus both active flags not false. There is no department or location restriction in the current authorization helpers. None was added.

| Capability | super_admin | hr_admin | employee | kiosk |
| --- | --- | --- | --- | --- |
| Page shell | `/admin` via `guardRole` | `/admin` | `/employee` only | `/kiosk` layout also allows HR roles |
| User create, role change, deactivate | Yes. Cannot change own role. Cannot remove the last super admin | No | No | No |
| Company settings write, logo | Yes | Read a reduced API payload. Client rule can read the stored settings doc | No | Kiosk API payload is name, logo, timezone, idle seconds |
| Kiosk create, enable, disable | Yes, with `hr_admin` | Yes, with `super_admin` | No | No |
| Audit log client read | Yes | No | No | No |
| Audit log API read | Yes | Yes, except actions starting with `auth.` or `user.password` | No | No |
| Audit client write | No | No | No | No |
| Employee directory and other employees | Yes | Yes | Own `authUid` only | Client employee read denied |
| Attendance read | Yes | Yes | Own `authUid` only | Through punch API, not a client collection read |
| Attendance client write | No | No | No | No |
| Leave approval and HR corrections | Yes | Yes | Own applications only, through APIs | No |
| Payroll, salary, payslip collections | Client deny. API: HR roles | Same | Own profile and finalized or paid payslip, checked on the server | API 403 |
| Documents and identity files | Server, HR | Server, HR | Own file through the server check | No |
| Reports | HR roles on `/api/reports` and payroll reports | Same | Own data through employee APIs | No |
| Module collections (recruitment through exit) | Client deny. Server role checks | Server role checks | Own records through server checks | No |

`src/proxy.ts` redirects `/admin`, `/employee`, and `/kiosk` to `/login` when `hrms_session` is absent. It does not read the role. `guardRole` on the layouts does. Direct API calls do not use the proxy matcher; they use `requireUser`.

## 6. API route authorization inventory

Recounted from `src/app/api/**/route.ts` on 3 December 2026:

| Item | Count |
| --- | --- |
| Route files | 252 |
| HTTP handlers | 338 |
| GET | 128 |
| POST | 146 |
| PATCH | 41 |
| PUT | 8 |
| DELETE | 15 |
| Page files | 120 |

A static scan split each file on `export function` / `export const` for GET, POST, PATCH, PUT, and DELETE. **327 handlers call `requireUser`, `requireAuth`, `requireRole`, `requireAdmin`, `requireEmployee`, or `changeOwnPassword` inside that handler.** `changeOwnPassword` calls `requireUser` before it changes the password.

Handlers that do not call those helpers, and why:

| Handler | Classification |
| --- | --- |
| `POST /api/auth/session` | Public sign-in. `establishSession` verifies the Firebase ID token, rejects a missing or disabled profile, and revokes refresh tokens on that failure |
| `POST /api/auth/password-reset` | Public acknowledgement. Rate limited. Does not return whether the account exists |
| `POST /api/auth/denied` | Public failed-sign-in audit. Rate limited. Returns `{ ok: true }` |
| `GET /api/careers` and `GET /api/careers/[id]` | Public published openings |
| `POST /api/careers/[id]/apply` | Public application. Rate limited. Resume goes through the server upload path |
| `POST /api/setup/bootstrap` | Public only until the first user exists. Requires `SETUP_SECRET`. Returns 409 if any user document exists |
| `GET /api/setup/status` | Public. Returns whether setup is needed and whether Admin SDK env is present. Does not return employee records |
| `POST`, `PATCH`, `DELETE /api/audit` | Return 405. They do not write an audit document |

This is a source scan. It is not a runtime proof that every helper result is used correctly. Importing a helper and calling it was distinguished. Routes were not marked secure merely because the file imports `requireUser`.

Representative server checks that were read in this phase:

- `GET /api/payroll/payslips/[id]` rejects a kiosk and calls `payslipPdf`, which allows an employee only when `employeeId` matches and status is `FINALIZED` or `PAID`.
- `GET /api/payroll/profiles/[employeeId]` rejects a kiosk and a mismatched employee id inside `getSalaryProfile`.
- `POST /api/kiosk/punch` requires role `kiosk`, `hr_admin`, or `super_admin`, then `requireDevice`. A missing key is 401. `active === false` is 403.
- `POST /api/employees/[id]/photo` rejects an employee whose `employeeId` is not the path id, then checks again in `setEmployeePhoto`.
- `GET` and `POST /api/attendance/evidence` were previously confirmed to require `super_admin` or `hr_admin`. `openAttendanceEvidence` checks that role again and rejects a path that is not `attendance-evidence/{employeeId}/{date}/{folder}/` or `attendance/{employeeId}/{date}/`, including `..`.

Final verification status of the 338 handlers as executed requests: **NOT TESTED**, except the source classification above.

## 7. Server action authorization inventory

Search for `"use server"` under `src` returned no files. Next.js server actions are **NOT APPLICABLE**. Server entry points are the route handlers in section 6 and the server functions they call.

## 8. Firestore rules findings

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| F-01 | — | Unauthenticated reads of employees, payroll, documents, and audit logs are not granted. Writes are denied. | Source PASS. Emulator NOT TESTED |
| F-02 | — | Employee read of another employee's employee or attendance document is not granted. Listing a collection does not bypass the per-document condition. | Source PASS. Emulator NOT TESTED |
| F-03 | — | `kiosk` is not `isHR()` or `isEmployee()`, so a kiosk client cannot read employees, payroll, or documents. | Source PASS. Emulator NOT TESTED |
| F-04 | — | Disabled employees fail `isEmployee()` when either active flag is false. | Source PASS. Emulator NOT TESTED |
| F-05 | — | No recursive allow overlaps a narrower deny. | Source PASS |
| P2-03 | P2 | `companySettings` client read is the whole document for every HR role. `settingsForActor` filters the API. No client query of this collection was found. | Open. Not changed, because a client reader does not exist and the stored field set was not migrated |
| P3-02 | P3 | `notifications` owner read checks `signedIn` and `userId`, not the active flags. HR reads use `isHR()`, which does check them. | Open. Not changed in this phase because the emulator could not run |

## 9. Storage rules findings

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| B9 / S-01 | P2 | Legacy `attendance/{employeeId}/{date}/{file}` allowed `isHR() \|\| ownsEmployee`. No client Storage caller exists. Current punches use `attendance-evidence/...`, which was already `read, write: if false`. | Local rule now denies read and write. See section 14. Not deployed |
| S-02 | — | Payslips, employee documents, attendance evidence, announcements, recruitment, performance, assets, helpdesk, expenses, training, and exit are client deny. | Source PASS. Emulator NOT TESTED |
| S-03 | — | `employee-photos` and `employees/{id}` require HR or the owning employee, and an active account. | Source PASS. Emulator NOT TESTED |
| S-04 | — | `company` requires a signed-in active account. | Source PASS. Emulator NOT TESTED |
| P2-02 | P2 | Profile photos and the company logo carry a long-lived download token. A rules change does not revoke it. | Open. Tokens were not revoked. See section 14 |

## 10. Firebase Admin SDK findings

Every Admin read or write bypasses rules. The paths read in this phase authorize before the protected operation:

- Session and role: `requireUser` loads the user doc before returning a caller.
- Role change and staff creation: `super_admin` only. A super admin cannot change their own role.
- Password reset of another account: a non-super admin cannot reset `super_admin` or `hr_admin`.
- Kiosk punch: role, then device-key hash, then `active === false` rejection, then employee status.
- Evidence open: HR role, then path prefix check, then a 10-minute signed URL.
- Payslip and salary profile: ownership or HR role checked before the document is returned.
- Audit writes: server `audit()` only. Client POST, PATCH, and DELETE return 405. `scrubAudit` redacts password, token, secret, credential, device key, hash, OTP, Aadhaar, IFSC, account number, bank, photo URL, and download URL field names.

No server function was found that trusts a client-supplied role as the caller's role. Request bodies that include a role are applied only after the super-admin check in the user-update function.

A line-by-line reading of every Admin call site was not completed. Status of the unread call sites: source pattern reviewed by scan, runtime **NOT TESTED**.

## 11. IDOR findings

Parameters that were read against server ownership checks:

| Parameter | Where | Result |
| --- | --- | --- |
| `employeeId` on salary profile | `getSalaryProfile` | Employee must match `actor.employeeId`. Other roles must be HR or super admin |
| Payslip record id | `payslipPdf` | Employee must match `data.employeeId` and a finalized or paid status |
| `id` on employee photo | Route and `setEmployeePhoto` | Employee must match `actor.employeeId` |
| Evidence attendance id | `openAttendanceEvidence` | HR only. Path must match that attendance document's employee and date |
| Kiosk `employeeCode` | `punchKiosk` | Does not trust a client uid. Resolves the employee on the server. Requires a live device |

No new IDOR was confirmed in those functions. Cross-employee HTTP tests with two synthetic accounts were **NOT TESTED**. No production accounts were used.

## 12. Privilege escalation findings

Source review, not an executed attack:

| Action | Server behavior |
| --- | --- |
| Employee sets `role` | User update requires `super_admin` |
| Super admin changes own role | Rejected |
| HR creates a super admin | `createStaffAccount` allows only `hr_admin` or `kiosk`, and only a super admin may call it |
| Employee approves leave or edits payroll | Those routes call `requireUser` with HR roles. Not re-executed |
| Employee writes audit logs | Client rules deny writes. API mutations return 405 |
| Kiosk edits an employee | Kiosk is not in the employee-update role list on the paths reviewed |
| Disabled kiosk punches | `requireDevice` returns 403 when `active === false` |

Runtime privilege-escalation tests: **NOT TESTED**.

## 13. Employee privacy findings

| Data | Protection observed | Residual risk |
| --- | --- | --- |
| Bank name, IFSC, salary | Stored on `employeeSalaryProfiles` and payroll collections. Client rules deny them. API checks the caller | Server responses still return the fields to the authorized caller. That is expected |
| Aadhaar, PAN, resumes | `employeeDocuments` metadata is client-denied. Storage `employee-documents` is client-denied. Server signed URL lasts 10 minutes | A leaked signed URL works until it expires. Tokens were not listed |
| Profile photo | Storage rule limits client reads. The stored URL is a download-token URL | Token outlives a later permission change. P2-02 |
| Attendance selfie | Current path is client-denied. Open endpoint is HR-only | Legacy prefix assessed in section 14 |
| Employee profile document | Owner and HR can read the whole document | Rules cannot hide a field inside a readable document. No schema split was performed |
| Audit events | Secret-like keys are scrubbed before write | Historical rows were not rewritten |
| Logs | Device keys are hashed with `hashKey` before storage. This report does not print them | Existing application logs were not scraped |

No schema migration was run. A future split of confidential employee fields into a client-denied collection would be backward compatible only if every reader moves to the server API first. That migration was not started.

## 14. Legacy attendance Storage assessment (B9)

| Question | Evidence | Status |
| --- | --- | --- |
| Is the legacy path still referenced? | `timekeeping.ts` writes `attendance-evidence/{employeeId}/{date}/{check-in\|check-out}/{timestamp}.jpg`. `evidence.ts` still allows a stored path under `attendance/{employeeId}/{date}/` | Code still accepts historical paths |
| Do historical objects exist? | Live bucket was not listed | NOT TESTED |
| Was employee client access intentional? | The old rule allowed the owning employee or HR. No client uses the Storage SDK | Client read removed locally |
| Is HR access still possible? | Yes, through `openAttendanceEvidence` and Admin signed URLs, for a path already stored on the attendance document | Preserved |
| Is current evidence protected from clients? | `attendance-evidence` is `read, write: if false` | Source PASS |
| Do old download links still work? | Not inspected. A Firebase download token is independent of the new deny | NOT TESTED |
| Do reports depend on the legacy path? | No report query of that Storage prefix was found. Evidence open still accepts it | Server compatibility kept |
| Were objects deleted? | No | — |
| Were rules deployed? | No | B6 remains separate |

B9 overall: **NOT TESTED** for live objects. The local client rule is updated and is not marked FIXED, because historical exposure is unknown and the rule is not deployed.

## 15. Firebase Emulator configuration

`firebase.json` now contains, without changing rules paths or the `.firebaserc` alias:

```json
"emulators": {
  "auth": { "port": 9099 },
  "firestore": { "port": 8080 },
  "storage": { "port": 9199 },
  "ui": { "enabled": false },
  "singleProjectMode": true }
```

`npm run test:rules` runs `firebase emulators:exec --only auth,firestore,storage --project demo-hrms`. The demo project id is not `rk-attandance`.

Dev dependencies added: `@firebase/rules-unit-testing` 6.0.0 and `firebase-tools` 15.38.0. Nothing was deployed. Java was not installed.

The emulator needs a JRE on `PATH`. It is not installed on this machine. Installing one was not authorized.

## 16. Firestore security test results

File: `src/lib/security-rules.test.ts`. Ten tests. They load `firestore.rules` and `storage.rules` from disk and seed synthetic users `empA`, `empB`, `hr`, `super`, `kiosk`, and `disabled`, plus employees `e1`–`e3`. No real employee data.

`npm test` (Vitest 4.1.12), because the emulator hosts were unset:

- Test files: 19 passed, 1 skipped (20)
- Tests: 69 passed, 10 skipped (79)
- Duration: 28.88s
- Exit code: 0
- Ended: 2026-12-03T06:43:47.979Z

`npm run test:rules`:

- Exit code: 1
- Elapsed: 123376 ms
- Ended: 2026-12-03T06:44:14.496Z
- Error: `Could not spawn java -version. Please make sure Java is installed and on your system PATH.`
- The emulators shut down. No test assertion ran.

Firestore rule tests: **BLOCKED**.

The skipped tests would cover: unauthenticated deny of employees, payroll, documents, and audit; employee A allow of own employee and attendance and deny of employee B; employee deny of payroll, documents, audit, and client write; HR allow of an employee doc and deny of audit and client write; super admin allow of audit read and deny of client write; kiosk deny of payroll, documents, and employees; disabled employee deny of own profile.

## 17. Storage security test results

The same suite and the same Java failure cover Storage. No Storage assertion ran.

The skipped tests would cover: employee A can read their own photo and cannot read employee B's photo, attendance evidence, the legacy attendance object, a payslip, or an identity document, and cannot upload; a kiosk cannot read a payslip or an identity document and can read `company/logo.png`; an unauthenticated caller cannot read the logo.

Storage rule tests: **BLOCKED**.

Positive authorized access was not treated as success, because the negative cases did not run either.

## 18. API authorization test results

No isolated application server was started for Fix 02. No synthetic login was created. No 401, 403, or 404 matrix was executed in this phase.

API authorization runtime tests: **NOT TESTED**.

The earlier unsigned probes from the system-wide audit are not repeated here and are not used as evidence for this fix.

## 19. Confirmed vulnerabilities

| ID | Severity | Confirmed in | Production impact |
| --- | --- | --- | --- |
| B9 / S-01 | P2 | Local `storage.rules` before this change | Live bucket contents not verified. If old objects exist and were readable by the owning employee, that client path is closed only after an authorized deploy |
| P2-02 | P2 | `uploadImage` token metadata | A profile-photo or logo URL remains usable after the reader's role changes, until the token is removed |
| P2-03 | P2 | `companySettings` client read versus API filtering | An HR client can read the stored settings document directly. No such client call exists today |
| P3-02 | P3 | `notifications` owner rule | A disabled account with a still-valid ID token can read its own notification documents until that token expires |
| B6 | — | Deployed rules were not read | Local files may differ from `rk-attandance`. This is a verification gap, not a proven rule defect |
| Audit 405 | P3 | `/api/audit` mutations | Unauthenticated callers receive 405. No document is written |

No P0 item was confirmed. No P1 missing server check was confirmed on the routes read in this phase. Absence of a runtime test is not a claim that every other route is safe.

## 20. Implemented fixes

| Finding | Root cause | Change | Compatibility |
| --- | --- | --- | --- |
| B9 local client read | Legacy Storage match allowed the owning employee or HR | `match /attendance/{employeeId}/{date}/{file}` is now `allow read, write: if false` | Current selfies never used this prefix. Historical HR review still goes through Admin SDK. Employees never called the Storage SDK. Not deployed |
| Missing emulator | `firebase.json` had rules only | Auth 9099, Firestore 8080, Storage 9199, UI off, `singleProjectMode` | Default project alias unchanged. Tests use `demo-hrms` |
| Missing rules tests | No rules suite | `src/lib/security-rules.test.ts` skips unless both emulator hosts are set. `npm run test:rules` starts the emulators | `npm test` stays at 69 passing tests and skips the new file |

No API helper was replaced. No second auth system was added. No payroll, attendance, or leave calculation was changed. No record, selfie, document, or audit row was deleted.

## 21. Files modified

- `storage.rules` — legacy attendance prefix denied to clients
- `firebase.json` — emulator ports
- `package.json` — `test:rules` script; dev dependencies `@firebase/rules-unit-testing` and `firebase-tools`
- `package-lock.json` — lockfile for those dev dependencies
- `src/lib/security-rules.test.ts` — new emulator suite
- `FIX_02_FIREBASE_SECURITY_REPORT.md` — this report

`.firebaserc` was not modified. `firestore.rules` was not modified. `firestore.indexes.json` was not modified.

## 22. Before-and-after security comparison

These rows are not a percentage.

| Area | Before this fix | After this fix | How it was checked |
| --- | --- | --- | --- |
| Firestore client writes | Denied | Denied | Source inspection. Emulator BLOCKED |
| Firestore collection matches | 105 | 105 | Count of `match /` collection paths |
| Storage legacy attendance client read | HR or owning employee | Denied | Source diff. Emulator BLOCKED. Live bucket NOT TESTED |
| Storage confidential prefixes | Client deny | Client deny | Source inspection |
| API handler count | 338 | 338 | Static recount |
| Handlers with a direct auth call | Not previously counted this way | 327, plus 11 explained public or 405 handlers | Static scan. Runtime NOT TESTED |
| Server actions | None | None | Search |
| Kiosk device gate | `requireDevice` rejects `active === false` | Unchanged | Source |
| Emulator config | Absent | Present, not started | `test:rules` FAIL on missing Java |
| Rules regression tests | Absent | Written, 10 skipped, 0 executed | Vitest output |
| Live rules versus local | Unknown | Unknown | Not retrieved |
| Download tokens | Long-lived on photos and logo | Unchanged. Not revoked | Source |

## 23. Live Firebase rules verification status (B6)

| Check | Status |
| --- | --- |
| Local project id in `.firebaserc` | `rk-attandance` |
| Deployed Firestore rules | NOT TESTED |
| Deployed Storage rules | NOT TESTED |
| Deployed indexes | NOT TESTED |
| Difference versus local files | NOT TESTED |
| Deploy executed | No |

`firebase deploy` was not run. An unsupported or interactive console scrape was not used. An authorized administrator can compare rules in the Firebase console for project `rk-attandance`, or with a logged-in CLI that is explicitly aimed at that project. This report does not mark B6 as FIXED.

B6 status: **NOT TESTED**.

## 24. Required indexes

`firestore.indexes.json` already defines composite indexes for attendance (`employeeId` + `date`, `departmentId` + `date`), leave applications (`employeeId` + `createdAt`, `status` + `createdAt`), and notifications (`userId` + `createdAt`). The Storage rule change does not need an index. No index file was edited. Whether those indexes are already deployed is **NOT TESTED**.

## 25. Deployment preparation

Do not run these commands until an administrator has approved them. They are documentation only. They were not executed.

1. Confirm the CLI project is `rk-attandance` and not `demo-hrms` (`firebase use`, or pass `--project`).
2. In the Firebase console, copy or export the currently deployed Firestore rules, Storage rules, and indexes. Store that backup outside the repo.
3. Review the local `storage.rules` legacy match. It is the only rule change in this phase.
4. Install a JRE and run `npm run test:rules`. Do not deploy on the current BLOCKED result.
5. Expected impact: client reads of `attendance/{employeeId}/{date}/{file}` start failing. The app does not issue those reads. HR evidence review uses the Admin SDK and keeps working. Existing download-token URLs, if any object has one, keep working.
6. No index deploy is required for this change.
7. After approval:

```bash
firebase deploy --only storage --project rk-attandance
```

Firestore rules and indexes were not changed. Do not deploy them as part of this fix unless a later diff says so.

8. After deploy, sign in as an employee and as HR in a non-production check if one exists, and confirm profile load, attendance history, and HR evidence open. Do not use a production employee selfie as a test fixture.

## 26. Rollback procedure

1. Restore the previous `storage.rules` legacy match:

```
match /attendance/{employeeId}/{date}/{file} {
  allow read: if isHR() || ownsEmployee(employeeId);
  allow write: if false;
}
```

2. Deploy only Storage rules to `rk-attandance` after the same project check as section 25.
3. Leave objects in place. This rollback does not delete files and does not restore a revoked download token, because no token was revoked.
4. If the emulator config is unwanted, remove the `emulators` block from `firebase.json`. That block is local tooling and is not deployed by `--only storage`.

## 27. TypeScript results

Command: `npx tsc --noEmit`  
Exit code: 0  
Elapsed: 104583 ms  
Ended: 2026-12-03T06:43:55.456Z  
Status: **PASS**

The Next.js production build also ran its own TypeScript step and finished it in 18.8s with no reported error.

## 28. ESLint results

Command: `npm run lint`  
Exit code: 0  
Errors: 0  
Warnings: 4, all `@next/next/no-img-element`  
Elapsed: 92198 ms  
Ended: 2026-12-03T06:43:42.999Z  
Status: **PASS** (warnings unchanged, not introduced as security defects)

Warning locations:

- `src/app/admin/attendance/[employeeId]/page.tsx` line 174
- `src/components/ui.tsx` lines 117, 196, and 202

## 29. Unit test results

Command: `npm test` (`vitest run`, Vitest 4.1.12)  
Exit code: 0  
Test files: 19 passed, 1 skipped (20)  
Tests: 69 passed, 10 skipped (79)  
Duration: 28.88s  
Ended: 2026-12-03T06:43:47.979Z  
Status: existing unit tests **PASS**. New rules file **BLOCKED** (skipped here, failed to start under `npm run test:rules`).

Vitest warned that `vitest.config.ts` is ESM syntax loaded as CommonJS. The run still exited 0. The config was not rewritten.

`npm run test:rules` exit code 1. Status: **BLOCKED** / **FAIL** to start. No assertion failed, because no assertion ran.

## 30. Production build results

Command: `npx next build`  
Next.js 16.4.6 (Turbopack)  
Exit code: 0  
Compiled successfully in 2.9 min  
TypeScript finished in 18.8s  
Static pages generated: 252/252  
Elapsed: 256686 ms  
Ended: 2026-12-03T07:14:17.982Z  
Status: **PASS**

The build printed `Environments: .env.local`. Values from that file are not included here.

## 31. Remaining security blockers

| Item | Status | What is blocked |
| --- | --- | --- |
| Java runtime missing | BLOCKED | Firestore and Storage emulator tests |
| Rules not deployed | NEEDS CONFIGURATION | Production clients still have the previous Storage rules until an administrator deploys |
| Live rules and live bucket not read | NOT TESTED | B6 and the historical half of B9 |
| API matrix not executed | NOT TESTED | Cross-employee, expired session, and privilege-escalation HTTP tests |
| Download tokens not rotated | Open P2 | Profile photos and logo |
| `firebase-tools` dev audit | Separate from production | Full `npm audit` is 15 (14 moderate, 1 high). The high is `tar` `<=8.0.1`, pulled in by the CLI. `npm audit --omit=dev` remains 2 moderate, 0 high, 0 critical (the existing `uuid` advisory through `exceljs`). `npm audit fix --force` was not run |
| Node engine | NEEDS CONFIGURATION | `package.json` still says `24.x`. This machine is Node v26.13.1. The engine field was not changed |

## 32. Required administrator actions

1. Install a JRE on the developer machine and run `npm run test:rules`. Do not point that command at `rk-attandance`.
2. In the Firebase console for `rk-attandance`, compare deployed Storage rules with local `storage.rules`, and compare deployed Firestore rules with local `firestore.rules`.
3. Decide whether any object under `attendance/{employeeId}/{date}/` must remain client-readable. The application code does not need that client read. If none must, approve `firebase deploy --only storage --project rk-attandance` after the backup in section 25.
4. Do not delete those objects as part of the deploy.
5. If profile-photo URLs must die when access is removed, plan a move from download tokens to short-lived signed URLs or a server download route. Do not bulk-revoke tokens without checking which employee records store those URLs.
6. Optional: add the active-account check to the notification owner rule, then rerun the emulator suite.
7. Optional: review `companySettings` and move any secret field into server-only storage. None was confirmed in this pass.
8. Keep production `npm audit --omit=dev` in view. The two moderate findings are unchanged from Fix 01. The new high finding is in the dev CLI tree.

## 33. Final status of B6 and B9

| Finding | Status | Why |
| --- | --- | --- |
| B6 Live rules versus local rules | **NOT TESTED** | Deployed rules were not retrieved. Emulator tests did not run. Local files were not deployed. Passing a future emulator run would still not close B6 |
| B9 Legacy attendance Storage path | **NOT TESTED** for live exposure. Local client rule **updated and not deployed** | Historical objects and old download URLs were not inspected. Server HR access to a stored legacy path was kept. B9 is not marked FIXED |

Overall Fix 02: source remediation of the legacy client rule is in the repo; emulator proof, API proof, and live proof are not. Release of the Storage rule to production remains an administrator decision.
