# Final master software audit

Date: 2026-12-03  
Application: auren-hrms 0.1.0  
Directory: `d:\SOFTWARE DEVELOPMENT\Attandance`  
Commit: `5c304a6` (full `5c304a62ff978a2aca2e8e02dced5deb018c4d17`) on `main`  
Remote was previously `origin` → `https://github.com/angiarxpatri-cloud/Rk-Attandace.git`. This pass did not push.

This report was created because the bug-closure phase stopped on a missing master audit. The incoming recovery request was cut off during the Node.js section. Sections below cover every instruction that was actually present: report recovery, repository baseline, security and browser recovery, Java and emulators, local Firebase rules, firewall, time sync, and Node compatibility. No application source was modified. Nothing was deployed.

Status words: PASS, FIXED, FAIL, BLOCKED, NEEDS CONFIGURATION, NOT TESTED, NOT APPLICABLE.

## 1. Why the previous phase stopped

`FINAL_BUG_CLOSURE_REPORT.md` (2026-12-03) stopped before any code change because `FINAL_MASTER_SOFTWARE_AUDIT_REPORT.md` and `FINAL_EXECUTIVE_SUMMARY.md` were absent. It also recorded that `FIX_04_APPLICATION_SECURITY_REPORT.md` and `FIX_07_BROWSER_MODULE_TESTING_REPORT.md` were absent. It ran no tests. It treated Fix 10 as the last baseline and did not claim remediation. That description matches the files that existed before this audit.

## 2. Report search

Searched the project tree, `FINAL_*.md`, `FIX_*.md`, and `git log --all` plus `git ls-files` for the four missing names. No committed or renamed copy was found. `src/lib/server/audit.ts` is application code, not an audit report.

| File | Availability | Notes |
| --- | --- | --- |
| `FINAL_SOFTWARE_AUDIT_REPORT.md` | Present at repo root | 3 December 2026, version 0.1.0, NO-GO. Written against an older dirty tree. Its test counts (69 tests) are stale relative to the current suite |
| `FIX_01_DEPENDENCY_SECURITY_REPORT.md` | Present | 3 December 2026. Production critical and high advisories cleared. ExcelJS/`uuid` moderate left in place. Engine left at `24.x` |
| `FIX_02_FIREBASE_SECURITY_REPORT.md` | Present | 3 December 2026. Local rules tightened. Not deployed. Emulator cases not run |
| `FIX_03_DATABASE_INTEGRITY_REPORT.md` | Present | 3 December 2026. Leave overlap gate covered in process. Firestore transaction not run. B1 not marked FIXED |
| `FIX_04_APPLICATION_SECURITY_REPORT.md` | Was missing. Recovery file written this pass | Not the original remediation report |
| `FIX_05_ATTENDANCE_KIOSK_REPORT.md` | Present | 2026-12-03. Camera and physical device NOT TESTED. Readiness not ready |
| `FIX_06_LEAVE_SHIFT_PAYROLL_REPORT.md` | Present | 2026-12-03. Formula fixtures only. Live payroll not run. Readiness not ready |
| `FIX_07_BROWSER_MODULE_TESTING_REPORT.md` | Was missing. Recovery file written this pass | HTTP status checks only |
| `FIX_08_UI_UX_PERFORMANCE_REPORT.md` | Present | 2026-12-03. One earlier Lighthouse run. Not repeated |
| `FIX_09_BACKUP_DISASTER_RECOVERY_REPORT.md` | Present | 2026-12-03. Synthetic logical backup tests only. No production backup |
| `FIX_10_FINAL_PRODUCTION_READINESS_REPORT.md` | Untracked, present | 2026-12-03. NO-GO. Cited commit `5fe035c`, which is no longer HEAD |
| `FINAL_BUG_CLOSURE_REPORT.md` | Untracked, present | Stopped. No fixes |
| `FINAL_MASTER_SOFTWARE_AUDIT_REPORT.md` | Created this pass | This file |
| `FINAL_EXECUTIVE_SUMMARY.md` | Created this pass | Short NO-GO summary |

A report filename is not evidence. Counts and commits inside older reports were not copied forward when this pass measured something else.

## 3. Repository baseline

| Item | Value |
| --- | --- |
| Branch | `main` |
| HEAD | `5c304a6`, 2026-12-03 16:56:53 +0530, subject `attandance` |
| Previous commit | `5fe035c` |
| Working tree | 7 untracked paths, all documents from Fix 10 and the bug-closure stop. No modified tracked source in `git status --short` |
| Version | 0.1.0 |
| Node | v26.13.1 |
| npm | 11.20.0 |
| `engines.node` | `24.x` |
| Scripts | `dev`, `build`, `start`, `lint`, `test`, `test:rules` |
| Test runner | Vitest 4.1.12. Rules file skips unless emulator hosts are set |
| Tags | none listed |

Untracked, left in place: `FINAL_BUG_CLOSURE_REPORT.md`, `FIX_10_FINAL_PRODUCTION_READINESS_REPORT.md`, `PRODUCTION_DEPLOYMENT_RUNBOOK.md`, `PRODUCTION_HOSTING_GUIDE.md`, `PRODUCTION_RELEASE_CHECKLIST.md`, `PRODUCTION_UAT_CHECKLIST.md`, `SERVER_OPERATIONS_GUIDE.md`.

This pass added the two recovery reports, this master audit, and the executive summary. Nothing was committed.

## 4. Fresh verification

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | Exit 0, about 26 s |
| `npm test` | Exit 0. 23 files passed, 1 skipped. 102 tests passed, 10 skipped. Started 17:08:22. Duration 4.01 s |
| `npm run test:rules` | NOT RUN. Java is absent, so the emulator cannot start |
| `npm run lint` | NOT RUN this pass |
| `npx next build` | NOT RUN this pass. Fix 10 recorded exit 0 on an earlier tree in 219.1 s. That build is not evidence for `5c304a6` |
| Dev server probes | Nine unsigned URLs, recorded in the Fix 07 recovery report |

The Vitest ESM-as-CJS warning appeared and did not fail the run.

## 5. Security recovery

See `FIX_04_APPLICATION_SECURITY_REPORT.md`. Short form: unsigned routes behave as gated. Session cookie code sets HttpOnly and SameSite=Lax, and Secure only in production. Local rules contain no open write. The 10 rule tests did not execute. Live deployed rules were not read. CSP is report-only in source. No new security defect was confirmed in source during this pass, and none was marked FIXED.

## 6. Browser and modules

See `FIX_07_BROWSER_MODULE_TESTING_REPORT.md`. Playwright is not installed. Signed-in module tests were not run. Public pages and signed-out redirects responded on the development server.

## 7. Java and the Firebase emulator

| Check | Result |
| --- | --- |
| `java -version` | The `java` command is not recognized |
| `where.exe java` | Not found |
| `JAVA_HOME` | Empty |
| `firebase` on PATH | Not found |
| Local CLI | `node_modules/firebase-tools` version 15.38.0, the devDependency in the lockfile |
| Emulator config | `firebase.json`: Auth 9099, Firestore 8080, Storage 9199, UI disabled, `singleProjectMode` true, project for the script is `demo-hrms` |
| Tool's own Java message | `downloadableEmulators.js` warns "make sure java --version reports 1.8 or higher" only after `java.lang.UnsupportedClassVersionError` |

That warning is the compatibility text shipped in this package. It does not prove a downloaded emulator jar still accepts Java 8, because the jar was not on this machine to inspect. Do not install Java until an administrator approves the package.

Approved later steps, not performed:

1. Install a JDK from an official vendor build (Eclipse Temurin or the Microsoft Build of OpenJDK).
2. Set `JAVA_HOME` to that install and add its `bin` to the system PATH.
3. Open a new shell and run `java -version` and `npx firebase --version`.
4. If the emulator then throws `UnsupportedClassVersionError`, install the newer LTS the error names. The installed CLI text starts at 1.8.
5. Run `npm run test:rules`. The script uses project `demo-hrms`, not `rk-attandance`.

Rules tests remain BLOCKED. They are not PASS.

## 8. Firebase rules

Inspected local `firestore.rules` and `storage.rules`. Client writes on the matched business paths are false. There is no `allow write: if true`. Employee reads of employees, attendance, and leave are tied to `authUid`. Payroll, documents, and audit paths are not granted to a normal employee in the rules the skipped tests describe. Storage denies attendance evidence, payslips, and identity documents to the client. The legacy `attendance/` prefix is deny-all in the current local file.

Deployed rules: NOT TESTED. No deploy was performed. Admin SDK routes bypass these rules; API authorization is a separate server check and was not re-executed handler by handler.

The rules test file refuses to run unless `FIRESTORE_EMULATOR_HOST` and `FIREBASE_STORAGE_EMULATOR_HOST` are set, so a normal `npm test` does not fall through to the production project. Backup scripts from Fix 09 still refuse project id `rk-attandance`. That refusal was not re-run as a script in this pass; the unit suite that contains those cases passed.

## 9. Windows Firewall

Read-only, this host, this pass:

| Profile | Enabled | DefaultInboundAction | DefaultOutboundAction |
| --- | --- | --- | --- |
| Domain | False | NotConfigured | NotConfigured |
| Private | False | NotConfigured | NotConfigured |
| Public | False | NotConfigured | NotConfigured |

Profiles were not enabled and no rule was added.

This computer is a domain controller (`PartOfDomain` true, domain `RKLIFECAREINC.COM`, `DomainRole` 5, primary domain controller). Turning the firewall on with empty defaults can break directory service, DNS, and existing IIS or WSUS sites. That is why this audit does not include a one-click enable.

Least-privilege plan for a later change window:

- Keep the Node process on `127.0.0.1`. Do not add a public inbound rule for port 3000.
- Before any profile is enabled, inventory existing listeners (HTTP 80, the TestSite port 8080, WSUS 8530/8531, SMB 445, DNS, Kerberos, LDAP, RPC) and allow only what this domain controller and the other company sites already need.
- Outbound HTTPS is required for Firebase and, if a tunnel is approved, for Cloudflare.
- Do not expose RDP or SMB to the internet.
- Rollback: disable the profile that was just enabled, or remove only the rules added in that window. Do not disable the firewall as a routine troubleshooting step after a reviewed configuration exists.
- Have console or out-of-band access before changing a domain controller.

Status: NEEDS CONFIGURATION. Current state reconfirmed, not remediated.

## 10. Time synchronization

| Check | Result |
| --- | --- |
| Timezone | India Standard Time, UTC+05:30 |
| W32Time | Running, Automatic |
| `w32tm /query /source` | Local CMOS Clock |
| Status | Stratum 1, source name `LOCL`, last successful sync 03-Dec-26 10:47:29 AM |
| Configuration | NtpClient enabled, Type `NT5DS` |
| Server role | Primary domain controller |

`NT5DS` means "follow the domain hierarchy." On the PDC there is no parent authority, so the clock falls back to CMOS. That matches the source reading. It is not an external NTP peer.

Application expectation remains `Asia/Kolkata` and server timestamps for attendance, not the kiosk device clock. The timezone already matches that region. The time source was not changed.

Later approved change, not performed: configure an external NTP peer on this PDC only, then let other domain members keep `NT5DS`. Verify with `w32tm /query /source` showing that peer. Do not change the timezone.

Status: NEEDS CONFIGURATION.

## 11. Node.js

Host Node v26.13.1 and npm 11.20.0 ran `tsc` and `npm test` successfully. `package.json` still declares `24.x`. Node 24 is not installed here. The engine field was not edited and the global Node install was not changed. Accepting Node 26 for production is a written decision that has not been made. Status: NEEDS CONFIGURATION. The mismatch did not fail today's typecheck or unit tests.

## 12. Confirmed remaining issues

These are confirmed by this pass or by a cited report whose underlying proof was not overturned. They are not all software defects.

| ID | Class | Evidence | Status |
| --- | --- | --- | --- |
| M-1 | Host | Firewall profiles disabled on a domain controller | NEEDS CONFIGURATION |
| M-2 | Host | PDC time source is the CMOS clock under `NT5DS` | NEEDS CONFIGURATION |
| M-3 | Test gap | Java missing, 10 rules tests skipped | BLOCKED |
| M-4 | Release | Live Firebase rules not read or deployed | NOT TESTED |
| M-5 | Release | No production backup or restore proven (Fix 09; `wbadmin` not re-queried today) | NOT TESTED this pass; prior result stands until a backup exists |
| M-6 | Runtime | Node 26 vs engines `24.x` | NEEDS CONFIGURATION |
| M-7 | Product | Authenticated modules, kiosk device, payroll run | NOT TESTED |
| M-8 | Dependency | ExcelJS/`uuid` moderate in the production tree, from Fix 01 and re-audited in Fix 10. Not re-audited today | Known residual. Not force-fixed |
| M-9 | Evidence | Fix 10 build and smoke were on a pre-`5c304a6` tree | That build is not this commit's build |

No P0 authentication bypass was reproduced. No payroll formula was found newly wrong. No source edit was made, so nothing is marked FIXED.

## 13. Release decision

**NO-GO.**

Unit tests and a typecheck passed. Signed-out pages redirect. That does not clear rules execution, backup, firewall, time source, HTTPS, authenticated UAT, or a physical kiosk. CONDITIONAL GO is not used to skip those gates.

## 14. Required next actions

1. Administrator approves a JDK install, then `npm run test:rules` is run.
2. An authorized read compares local rules with the deployed `rk-attandance` rules. No deploy until that review is approved.
3. A backup is taken and restored into an isolated project before any production release.
4. NTP and firewall changes are designed for this domain controller and applied only in an approved window with a rollback path.
5. A production build of commit `5c304a6` (or a later chosen commit) is run with the production env file.
6. Signed UAT and a physical kiosk test are completed.

Vercel is not part of this hosting design. `.vercel/project.json` is not present, so this repository is not linked to Vercel.
