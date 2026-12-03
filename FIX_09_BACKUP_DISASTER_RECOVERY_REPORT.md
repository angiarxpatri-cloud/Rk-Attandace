# FIX 09 — Backup and Disaster Recovery

Date: 2026-12-03  
Application: auren-hrms (RK Life Care Inc)  
Project: `d:\SOFTWARE DEVELOPMENT\Attandance`  
Firebase project named in `.firebaserc`: `rk-attandance`  
Company timezone in `.env.example`: `Asia/Kolkata`

No production database, Storage object, authentication account, Windows task, IIS site, DNS record, or paid Google Cloud feature was changed. No backup schedule was activated. Nothing was deployed.

## 1. Executive summary

There is no application backup today. The repository has no Firestore export, Storage copy, or authentication export. `docs/PRODUCTION.md` already says not to treat backups as running. On this Windows Server 2019 host, `wbadmin get versions` returned “No backup was found.” `cloudflared.exe` is installed, but this account has no tunnel certificate and `cloudflared tunnel list` failed. IIS is running the default site, WSUS, and a site named TestSite. None of those is the HRMS.

A fail-closed logical backup utility was added and tested with fictional records in a temporary directory. It preserves timestamps, geopoints, document references, and file checksums. It refuses the production project and refuses a restore into the source project. It does not call Firebase. That test is not a native Firestore backup and does not prove production data can be restored.

Disaster recovery readiness is NOT READY.

## 2. Existing backup architecture

| Item | Evidence | Status |
| --- | --- | --- |
| Firestore export script | none in the repository before this phase | unavailable |
| Storage backup script | none | unavailable |
| Authentication export | none | unavailable |
| Scheduled HRMS backup task | scheduled-task search found only Windows `RegIdleBackup` and `Backup Scan` | unavailable |
| Windows Server Backup versions | `wbadmin get versions` → no backup | unavailable |
| Git remote for source | `origin` `https://github.com/angiarxpatri-cloud/Rk-Attandace.git`, branch `main`, tip `5fe035c` | source only, and the working tree has a large uncommitted set |
| Environment backup | `.env.example` is in git. `.env*` is ignored | definitions only |
| Disaster recovery document | `docs/PRODUCTION.md` section “Backups” | documentation, not a job |

## 3. Existing infrastructure assessment

Read-only inspection of this computer:

- Operating system: Microsoft Windows Server 2019 Standard, version 10.0.17763.0.
- Node.js v26.13.1 and npm 11.20.0. `package.json` still asks for Node 24.x.
- `gcloud` and `firebase` were not on `PATH`.
- IIS `appcmd` is present. Sites: Default Web Site on port 80, WSUS Administration on 8530/8531, TestSite on port 8080. No HRMS site or application pool was listed.
- `cloudflared.exe` is at `C:\Program Files (x86)\cloudflared\cloudflared.exe`. No origin certificate was found for this account. Tunnel list failed with “client didn't specify origincert path.”
- Disk: C has about 292 GB free. D has about 7,273 GB free. E is empty. D was not identified as a backup volume.
- The Next.js app is started with `npm start` after `npm run build`, per `docs/PRODUCTION.md`. No Windows service definition for it was found in this inspection.

This repository is on the server that was inspected. That does not prove this process is the published production instance.

## 4. Complete data inventory

Collection names were taken from `.collection("...")` calls in `src`. This is a source inventory, not a live database listing. 106 names are in `src/lib/backup/inventory.ts`. They include employees, users, departments, designations, attendance, attendance corrections, leave types, leave balances, leave applications, shifts, shift assignments, holidays, salary structures, employee salary profiles, payroll runs, payroll records, payroll settings, statutory settings, employee documents, announcements, notifications, audit logs, kiosk devices, company settings, and the recruitment, performance, asset, expense, helpdesk, training, and exit collections.

Storage prefixes in `storage.rules`: `company/`, `employee-photos/`, `employee-documents/`, `employees/`, `attendance-evidence/`, `payslips/`, `announcements/`, `recruitment/`, `performance/`, `assets/`, `helpdesk/`, `expenses/`, `training/`, `exit/`, and legacy `attendance/`.

Authentication stores UID, email, display name, disabled flag, and custom claims `role` and `employeeId` (`src/lib/server/auth.ts`). Password hashes were not read.

No live document counts or byte sizes were collected.

## 5. Data classification

Critical: employees, users, attendance, finalized `payrollRecords`, salary structures, employee salary profiles, leave balances, audit logs, kiosk device records.

Highly confidential: identity files under `employee-documents/`, salary fields, payslip files, attendance photographs, performance reviews, authentication exports, `FIREBASE_ADMIN_PRIVATE_KEY`.

Operational: departments, designations, shifts, holidays, assets, helpdesk, announcements, training, expenses.

Application configuration: source tree, `package-lock.json`, `firestore.rules`, `storage.rules`, `firestore.indexes.json`, `firebase.json`, `.firebaserc`, `.env.example`.

## 6. Backup dependency mapping

These have to come back together:

- Authentication UID ↔ `users` and `employees.authUid`.
- Employee ↔ department, designation, shift assignment, leave balance, attendance, payroll, documents, assets.
- Attendance document ↔ object under `attendance-evidence/{employeeId}/{date}/{kind}/`.
- Finalized `payrollRecords` ↔ payslip object under `payslips/{employeeId}/`. Do not rebuild finalized amounts from today’s salary structure.
- Leave application ↔ leave balance.
- Audit log actor ↔ user UID.
- Kiosk device record ↔ device cookie. A restored device record does not recreate a browser cookie.

## 7. Single points of failure

| Failure | Impact seen from this inspection | Recovery that exists now |
| --- | --- | --- |
| This server’s SSD | Application directory and any local-only secret would be lost | No Windows backup version |
| Firebase project `rk-attandance` | All live HR data | No verified export |
| Google account that owns the project | Cannot administer Firebase | No second administrator was verified |
| Service account key | Server cannot sign Admin SDK calls | Key must stay in the host secret store; it was not copied |
| GitHub remote | Source history at `5fe035c` only | Uncommitted work is not on the remote |
| Internet or Cloudflare | Portal and kiosk cannot reach Firebase | Tunnel is not configured for this account |
| DNS and domain account | Hostname can be lost | Registrar was not identified |
| One kiosk device | That gate cannot punch | Device record can be re-paired; punches already stored stay in Firestore if Firestore is healthy |
| One folder on C: | Not an independent copy | Not counted as a backup |

## 8. Firestore backup capability assessment

`gcloud` is not installed here, and production was not queried. Database location, edition, billing, PITR, and backup schedules are NOT TESTED. Required administrator check, read-only:

```
gcloud firestore databases describe --project=rk-attandance --database="(default)"
gcloud firestore backups schedules list --project=rk-attandance --database="(default)"
```

Do not run a restore from those commands.

## 9. Managed Firestore backup strategy

From Google Cloud documentation retrieved 2026-12-03 ([Back up and restore data](https://cloud.google.com/firestore/docs/backups), [pricing](https://cloud.google.com/firestore/pricing)):

- A backup is a consistent database copy, including index configuration, in the same location as the database. It does not include TTL policies.
- One daily schedule and one weekly schedule per database. The exact hour is not configurable.
- Maximum retention is 14 weeks.
- Restore creates a new database in the same project. It does not merge into the live database.
- Backup storage is billed. There is no free tier for backup data.
- Creating a backup does not slow live reads and writes, per Google’s document.

This was not enabled. NEEDS CONFIGURATION and explicit approval.

## 10. Point-in-time recovery assessment

From [Point-in-time recovery](https://firebase.google.com/docs/firestore/pitr), last updated 2026-12-02, and [Plan disaster recovery](https://cloud.google.com/firestore/docs/disaster-recovery):

- Retention window is 7 days. Reads are at a whole-minute timestamp.
- It is off by default. Billing must be enabled. PITR storage is billed separately and has no free tier.
- It can recover an accidental delete or bad write inside the window without restoring the whole database.
- It is not a long-term archive. Google’s disaster-recovery page says retention beyond 14 weeks needs an export to Cloud Storage.
- A daily backup does not provide a 15-minute recovery point. PITR’s published recovery point is about 1 minute, and only after it has been enabled and the window has filled.

Not activated.

## 11. Firestore export strategy

Managed export (`gcloud firestore export`) writes a specific timestamp to a Cloud Storage bucket. It is not the same thing as a scheduled backup. An export can be imported. Google notes that recovering from an export is generally more expensive than restoring a scheduled backup.

Required before any production export: billing, the Firestore API, a bucket that is not public, and a service agent that can write only to that bucket. Bucket location should be chosen deliberately. This phase did not create a bucket or start an export.

## 12. Logical backup assessment

`src/lib/backup/codec.ts` encodes timestamps, geopoints, document references, and bytes with explicit type tags. Numbers that are not finite are rejected. A logical JSON file is not a native Firestore backup. Concurrent writes during a home-grown walk are not a single point in time. The utility does not walk a live database.

## 13. Firestore backup completeness

The 106 names are the collections referenced in source. A live database may contain extra documents or collections that the source no longer mentions. Subcollection paths that are not written as `.collection("name")` would be missed by this inventory. Completeness against production is NOT TESTED. Do not describe the inventory as a completed backup.

## 14. Firestore integrity verification

`writeLogicalBackup` stores `payload.json` and `manifest.json`. The manifest holds the SHA-256 of the payload. `readLogicalBackup` rejects a payload that does not match, and rejects a file whose bytes do not match the hash stored beside it. A unit test flipped a name in the payload and the read threw. That check was on a synthetic file, not a Google export operation.

## 15. Firebase Storage inventory

Prefixes are listed in section 4. Object counts, bytes, and generations were not listed. No employee file was downloaded.

## 16. Storage backup strategy

Preferred path, after approval: a second bucket in the same region or an approved separate project, not public, with object versioning. Copy by a backup identity that can read the source and write the destination. The application server’s Admin SDK key should not be the identity that can delete every backup generation.

The logical bundle can carry file bytes and a SHA-256 for a test set. It was not pointed at the live bucket.

## 17. Incremental backup strategy

Not implemented. A production design should copy objects whose generation or CRC32C changed, and should not delete destination generations just because the source object was deleted. That protects an accidental delete. No incremental job was run.

## 18. Storage versioning and soft delete assessment

Live bucket flags were not read. NOT TESTED. Do not turn on a retention lock in this phase. Versioning and soft delete have a storage cost and need a billing account. Confirm both in the Cloud console before enabling either.

## 19. Attendance evidence protection

Rules place evidence at `attendance-evidence/{employeeId}/{date}/{kind}/{file}`. The synthetic test stored that style of path, a document reference to it, and the file bytes. Check-in and check-out timestamps survived the round trip. Access rules were not weakened. This does not show that production photographs exist in a backup.

## 20. Employee document protection

The synthetic bundle included `employee-documents/emp-a/id.txt`. Ownership is the path prefix plus the employee document id. Restored files stayed inside the temp directory, which was deleted after the test. They were not written to a public folder or to Firebase Storage.

## 21. Payslip protection

The synthetic payroll record kept gross 30000, deductions 2000, net 28000, and status `finalized`. The payslip file was `payslips/emp-a/2026-11.txt`. Finalized numbers were copied, not recalculated. Production payslips were not read.

## 22. Storage integrity verification

Each synthetic file stores SHA-256 of its decoded bytes. The reader recomputes it. Comparing only names is not treated as success. CRC32C of live Cloud Storage objects was not read.

## 23. Authentication backup strategy

Supported production mechanism is the Firebase Auth export, which can include password hashes. That file is highly confidential. This phase did not export users. The logical sample stored a fake hash string only to prove redaction. Plaintext passwords are not a field this application keeps.

Custom claims to preserve: `role`, `employeeId`. Also preserve `disabled`.

## 24. Authentication restore strategy

A restore must keep the same UID or employee links break. Password hashes import only with the matching hash configuration, and only through the supported import tool. Sessions and refresh tokens should be treated as dead after a restore. People sign in again. Disabled accounts must stay disabled. Kiosk device cookies are separate and will need the device to pair again if the cookie secret or the device record does not match.

The emulator was not started. Java is not installed (`java` is not recognized), so Auth emulator import was BLOCKED.

## 25. Authentication backup security

`.gitignore` ignores `.env*`, `*.pem`, `/backups/`, `*.firestore-backup.json`, and `*.auth-export.json`. The new scripts do not write an auth export. Logs pass through `redactSecrets`, which removes private-key blocks and JSON fields named like `passwordHash`, `private_key`, `apiKey`, `token`, and `secret`. A unit test confirmed the synthetic hash and a private-key block are removed.

## 26. Git repository assessment

- Repository: yes. Branch: `main`.
- Remote: `https://github.com/angiarxpatri-cloud/Rk-Attandace.git`. The URL contains no token.
- Recent commits: `5fe035c`, `26cc6a7`, `b614d7f`, `c5f64d7`.
- No release tags were requested and none were created.
- `git status` shows a large modified and untracked set, including the Fix reports and the modules added in earlier work. That work is not on the remote until someone commits and pushes it. This phase did not commit.

## 27. Source code backup strategy

Recovery of source is `git clone` of a commit that actually contains the version you want, then `npm ci`, then the host secret store, then `npm run build` and `npm start`. The current remote tip is not a complete copy of this working tree. An offsite copy of the working tree was not created.

Generated `.next/` is gitignored and is not a recovery source by itself.

## 28. Release versioning strategy

`package.json` version is `0.1.0`. No release tag, changelog entry, or version bump was made. A future release record should name the git commit, the lockfile, Node 24.x as declared, the rules files, and whether a database backup was taken first. Do not roll code back and assume payroll documents roll back with it.

## 29. Configuration backup strategy

Keep these in git: `firebase.json`, `firestore.rules`, `storage.rules`, `firestore.indexes.json`, `.firebaserc`, `.env.example`, `next.config.ts`. The deployed rules in Google Cloud were not downloaded in this phase. `docs/PRODUCTION.md` already warns that local rules may differ from deployed rules. A console export of the live rules is still required before the first backup approval.

## 30. Secret recovery strategy

Names only:

- `FIREBASE_ADMIN_PRIVATE_KEY`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PROJECT_ID`
- `SETUP_SECRET`
- `FACE_VERIFICATION_API_KEY` when a provider is enabled
- `NEXT_PUBLIC_FIREBASE_*` and `NEXT_PUBLIC_FIREBASE_VAPID_KEY` (client-visible; still not a reason to publish the admin key)
- Cloudflare tunnel credential file, when a tunnel is actually created

Store the admin key in the host secret store and in one offline copy held by the company, not in git, not in `public/`, and not in a backup manifest. This phase did not print or duplicate the key.

## 31. Encryption key recovery

No application-level encryption key was found. Firestore and Cloud Storage use Google-managed encryption. A customer-managed key was not identified and none was created. If a tunnel or Auth export is later encrypted with a passphrase, losing that passphrase makes the copy unreadable. Do not invent a second key now.

## 32. Windows Server backup assessment

`wbadmin` is installed. It has no backup versions. Windows Server Backup was not installed further and no job was created. A weekly system-state or bare-metal job, plus a copy of the application directory before a Windows or Node upgrade, is the right shape. It needs an administrator decision and a destination that is not the only SSD.

## 33. Application directory recovery

The application directory is `d:\SOFTWARE DEVELOPMENT\Attandance`. Recovery is the git commit plus secrets, not a copy of `node_modules` or `.next`. Those can be rebuilt with `npm ci` and `npm run build`. Do not copy the directory with a live log file and call that consistent.

## 34. IIS recovery procedure

IIS is on this server, but the HRMS is not an IIS site in the listing from this phase. If a later approved design puts IIS in front of Node, back up with:

```
%windir%\system32\inetsrv\appcmd.exe list site
%windir%\system32\inetsrv\appcmd.exe add backup hrms-prechange
```

`appcmd add backup` was not run. Restore of an IIS backup would be a separate approval. Current sites to leave alone: Default Web Site, WSUS Administration, TestSite.

## 35. Node.js service recovery

There is no service manager in the repository. Recovery command, from the application directory, after secrets are present:

```
npm ci
npm run build
npm start
```

The process must listen on the port the reverse proxy expects. `next start` defaults to port 3000. Restart policy is whatever Windows is given later. None was configured here. Do not introduce a new service manager without approval.

## 36. Cloudflare Tunnel recovery

Not recoverable from this account, because there is no origin certificate and no config file in the user profile. A future runbook, after a tunnel exists, needs the tunnel name, the hostname, the local URL, and the credential file from the offline secret store. The token must not be written into this report. An installed `cloudflared.exe` does not mean the HRMS is reachable.

## 37. DNS and domain recovery

NOT TESTED. Registrar, nameservers, and the public hostname were not identified. Do not change DNS. Account recovery belongs to the company owner of the registrar and the Cloudflare account.

## 38. Server hardware failure recovery

Not tested on a second machine. The documented path is: install Windows Server 2019 or a company-approved replacement, install the Node version that matches `engines`, clone the chosen git commit, restore secrets, build, start, then point DNS or the tunnel at the new host only after smoke tests. A same-server SSD failure is not covered by a backup that lives only on that SSD.

## 39. 3-2-1-1-0 backup strategy

Not met.

- Three copies: the live Firebase project is the only verified data copy. GitHub is a partial source copy.
- Two media: not established for data.
- One offsite: GitHub for an old source commit only.
- One offline or immutable copy: none found.
- Zero verification errors: no production backup exists to verify.

Folders on C: and D: were not counted as independent backups.

## 40. Local backup storage assessment

C: has about 292 GB free and D: about 7.2 TB free. Either could hold a backup, and either can be encrypted by ransomware running as this server’s administrator. Local disk is useful for a fast copy and is not sufficient alone. No external drive or NAS was identified.

## 41. Offsite backup storage assessment

Not purchased. A locked Cloud Storage bucket, or a second Google project, is the natural offsite copy for Firestore exports and Storage objects. Cost and region have to be approved first. No bucket was created.

## 42. Backup account isolation

Not configured. The application Admin SDK key should not gain permission to delete backups. A separate backup operator, with MFA on the Google account, should create backups. Restore permission should be a second, rarer grant. This was not applied in Google Cloud.

## 43. Ransomware protection

The server can write the application directory and, if the Admin key is present, the live Firebase project. There is no immutable copy and no offline copy. Do not restore onto a machine that is still compromised. Isolate it, keep the damaged disk for evidence, and restore into a clean project or a clean server from a backup the application identity cannot delete. No such copy exists yet.

## 44. Backup automation architecture

Use Google’s scheduled Firestore backups for the database once approved. Use a Storage transfer that does not delete destination history for files. Keep authentication export as a restricted scheduled job only after the hash file has a locked destination. Windows Task Scheduler is appropriate for the server-side file copy and for `wbadmin`, not for a second copy of a job Google already runs. The scripts added here do not replace those services and do not run on a timer.

## 45. Implemented backup scripts

| Path | What it does |
| --- | --- |
| `scripts/backup/plan.mjs` | Dry run. Prints collection and prefix counts. Cloud calls: 0. Exit 0. |
| `scripts/backup/guard.mjs` | Shared fail-closed checks. |
| `scripts/backup/export-guard.mjs` | Exits 2 for production, a missing project, a missing emulator host, or a restore into production. Even a passing guard exits 2, because the command never talks to Firebase. |

Executed `node scripts/backup/plan.mjs` with no project set. Result: exit 0, `cloudCalls` 0, `collections` 106, `storagePrefixes` 15, guard blocked with “Set the Firebase project explicitly. Production is not a fallback.”

Executed `node scripts/backup/export-guard.mjs` with `BACKUP_PROJECT_ID=rk-attandance` and an emulator host. Exit 2: “This utility does not read or write the production project.”

Executed with `--restore` and destination `rk-attandance`. Exit 2: “Restore into the production project is blocked.”

## 46. Implemented restore scripts

There is no script that imports into Firestore or Auth. `export-guard.mjs --restore` only checks the destination and then refuses to perform a cloud write. The in-memory restore is `readLogicalBackup` in `src/lib/backup/bundle.ts`, covered by unit tests.

## 47. Backup manifest design

`BackupManifest` records backup id, kind `logical-synthetic`, status, start and completion time, source project, destination project, collection count, document count, file count, payload SHA-256, and limitations. It has no secrets and no employee records. The synthetic manifest’s limitations line says it is not a native backup.

## 48. Backup completion verification

A logical backup is `complete` only after the payload and manifest are written and the hash matches on read. A native Google operation would additionally need the operation state `SUCCESSFUL` before anyone marks it complete. That operation was not started. The guard’s exit code 2 means “not a successful cloud backup.”

## 49. Windows Task Scheduler configuration proposal

Do not create the task until the cloud backup exists. Proposed task, not installed:

- Name: `RK-HRMS-Backup-Plan` is the wrong task to schedule, because `plan.mjs` does not copy data.
- A future task should run the approved `gcloud` export, as a dedicated user, working directory `d:\SOFTWARE DEVELOPMENT\Attandance`, “do not start a new instance,” stop after 4 hours, and write to a log outside the web root.
- Removal: `Unregister-ScheduledTask -TaskName <name> -Confirm:$false` after approval.

No task was registered.

## 50. Proposed backup schedule

Timezone: Asia/Kolkata. Not activated.

- Firestore scheduled backup: daily, plus a weekly schedule if retention beyond a few days is required. Google allows one of each.
- Storage: daily incremental copy.
- Authentication export: daily, only after the destination is locked down.
- Source: every approved release, including the uncommitted tree before the first release.
- Configuration: after any rules or environment change.
- Windows: weekly, and again before a Windows or Node upgrade.
- Restore test: monthly, in a non-production project.
- Full exercise: quarterly.

A daily job does not meet a 15-minute recovery point for attendance. Use PITR as well if that point is required, and accept its 7-day window and its cost.

## 51. Proposed retention policy

Starting point, not a legal conclusion:

- Daily Firestore backups: 14 days, inside Google’s 14-week maximum.
- Weekly: 8 weeks.
- Monthly exports to Cloud Storage: 12 months, if the company wants history beyond 14 weeks.
- Annual: only if the company sets a policy.
- Pre-release exports: keep until the release is accepted.

This is not a judgment that the period satisfies the DPDP Act or any other law. Employee-record retention and backup retention are different decisions. Nothing was deleted.

## 52. Backup cleanup safeguards

No cleanup job exists. If one is approved later it needs a dry run, a minimum of two successful backups kept, a deny list of backup ids, and a refusal to delete an object that a restore is reading. It must not delete the last good copy.

## 53. Backup logging

The plan script prints one JSON object and no document bodies. `redactSecrets` is available for any later log line. The unit test checks redaction. Production backup logs do not exist.

## 54. Backup health monitoring

Not built as an application screen, and no new HR module was added. An administrator check is: last successful backup time, last failure, age greater than the schedule, sudden size drop, and free space on the backup disk. None of those signals exist until a job exists.

## 55. Backup failure notifications

No mail, SMS, or chat integration was added. Until a job exists there is nothing to notify. Do not send a test alert to employees.

## 56. Backup audit trail

The synthetic manifest is the only audit record produced. It has no operator name because it was a unit test, not a production operation. A future cloud job should record the operator, the backup id, source, destination, and result outside the employee-facing audit log.

## 57. Proposed RPO targets

These are proposals, not measured guarantees.

| Data | Proposal | Why |
| --- | --- | --- |
| Attendance | 1 minute only if PITR is enabled; otherwise up to 24 hours | A daily backup cannot do better |
| Employees, leave balances, documents | 24 hours with a daily backup | No shorter copy exists |
| Finalized payroll | 24 hours, and the backup must store the finalized numbers | Recalculation is not a restore |
| Authentication | 24 hours | Export cadence |
| Application config | at each approved change | Git |
| This Windows server | 7 days until a weekly `wbadmin` exists | No version exists now |

## 58. Proposed RTO targets

Not measured on production. Proposed targets for planning only:

- Process restart: under 30 minutes once the server and secrets are intact.
- Full server rebuild: one business day, untested.
- Firestore restore to a new database: depends on database size, which was not measured. Google bills the restore by GiB.
- Storage copy-back: depends on evidence volume, which was not measured.

Do not publish these as achieved.

## 59. Recovery priority matrix

1. Clean environment and a backup the attacker cannot delete.
2. Administrator access to Google, the server, and DNS.
3. Secrets and rules.
4. Authentication users with the same UIDs.
5. Firestore into a new database, not over the live one.
6. Storage objects, matched by checksum.
7. Application build and start against that new project.
8. Rules and authorized domains.
9. Employee and kiosk sign-in.
10. One attendance day and its photograph.
11. One finalized payroll record and its payslip, compared to the backup, not recomputed.
12. Remaining modules.
13. Written approval before any cutover.

## 60. Employee record recovery

Synthetic employee `emp-a` / `EMP-TEST-A` / “Asha Test” round-tripped with department, designation, and `authUid`. Production was not touched. NOT a production restore.

## 61. Attendance recovery

Synthetic attendance `emp-a_2026-12-01` kept status `present`, check-in and check-out timestamps, and a reference to the evidence path. Timestamps are restored as typed values. Seconds are stored as decimal strings so large integers are not rounded. The test accepted that form. Duplicate punches were not created because nothing was written to Firestore.

## 62. Payroll recovery

Synthetic finalized record kept gross 30000, deductions 2000, net 28000, period `2026-11`. Values were not passed through `assemblePayroll`. No payment was made.

## 63. Document recovery

Synthetic `employee-documents/emp-a/id.txt` matched after checksum verification. It was not placed on a public path.

## 64. Attendance evidence recovery

Synthetic evidence bytes `synthetic-evidence` matched the stored hash and the attendance reference. Production photographs were not copied.

## 65. Authentication recovery

NOT TESTED against Auth. The sample user document carried `role` and `disabled`. The fake hash was redacted in logs. UID preservation on a real import remains NOT TESTED. Java is absent, so the emulator path is BLOCKED.

## 66. Application source recovery

NOT TESTED by deleting a directory. The recovery command remains clone, `npm ci`, secrets, build, start. The remote does not contain the uncommitted tree.

## 67. Application rollback procedure

Check out the previous commit, install from that lockfile, build, and smoke-test. Database documents written by the new version remain until a separate, approved data restore. Code rollback was not executed.

## 68. Windows Server disaster recovery

Procedure only. Not executed. See sections 32, 35, and 38. `wbadmin` has nothing to restore.

## 69. Firebase project recovery

A replacement project would need Auth import with the same UIDs, a Firestore import or backup restore, a Storage copy, rules, indexes, authorized domains, and new Admin SDK credentials in the host. Storage URLs and Auth UIDs inside documents must still match. This was not done. No project was created.

## 70. Ransomware recovery

1. Disconnect the server from the network.
2. Do not pay and do not log on with the backup operator if that operator is on the same compromised host.
3. Keep the disk.
4. Pick the newest backup that was stored where this server cannot delete it. None exists yet.
5. Restore into a new project and a new server.
6. Rotate the Admin SDK key, `SETUP_SECRET`, and tunnel credential after approval.
7. Compare one employee, one attendance day, and one finalized payroll record before cutover.

## 71. Internet failure continuity procedure

The kiosk already refuses a punch when the network is down. Do not add offline punching. If the site link is down, record attendance on paper and enter it later through the existing correction workflow, with an audit entry. Firebase and the tunnel both need the internet. This server cannot serve live attendance without them.

## 72. Administrator account recovery

No break-glass account was created. The company needs a second owner on Google, GitHub, Cloudflare, the registrar, and the Windows server, each with MFA. That is an account process, not an application bypass. It was not configured here.

## 73. Isolated recovery environment

The Firebase emulators are configured in `firebase.json` (Auth 9099, Firestore 8080, Storage 9199) but were not started. Java is not installed. The synthetic exercise used a temporary directory from `os.tmpdir()` and then deleted it. Production was not the fallback.

## 74. Synthetic recovery dataset

Fictional records only: employee Asha Test `EMP-TEST-A`, one attendance day, one leave balance, one finalized payroll record, one evidence file, one document, one payslip. No real employee, photograph, or salary.

## 75. Actual backup execution results

| Run | Result |
| --- | --- |
| `node scripts/backup/plan.mjs` | PASS as a dry run. Exit 0. Zero cloud calls. |
| Unit-test `writeLogicalBackup` of the synthetic set | PASS. Manifest status `complete`. SHA-256 stored. |
| Native Firestore export | NOT TESTED |
| Storage copy | NOT TESTED |
| Auth export | NOT TESTED |
| `wbadmin` | No versions. Not a successful backup. |

## 76. Actual restore execution results

| Run | Result |
| --- | --- |
| `readLogicalBackup` of the synthetic set | PASS inside the unit test |
| Tampered payload | PASS for the safety check: read threw on checksum mismatch |
| Restore into `rk-attandance` | Blocked. Exit 2 |
| Restore into the source project | Blocked by `assertTarget` |
| Native Firestore restore | NOT TESTED |
| Auth import | BLOCKED |

## 77. Restore data integrity results

Synthetic document ids, payroll numbers, attendance status, timestamp type, geopoint, document reference, and three file checksums matched. Production data was not compared.

## 78. Cross-service consistency results

Inside the synthetic bundle, the attendance reference path equals the evidence file path, the payroll employee id equals the employee id, and the payslip path uses that same id. Authentication UID was a field on the employee document, not a real Auth user. Live cross-service consistency is NOT TESTED.

## 79. Backup failure simulation results

| Case | Result |
| --- | --- |
| Missing project | `BackupSafetyError` code path covered by unit test |
| Production project id | unit test and `export-guard.mjs` exit 2 |
| Missing emulator host | unit test throws |
| Tampered payload | read throws |
| Overlapping lock | second acquire throws |
| Stale lock older than the limit | a new acquire succeeds |
| Disk full, network drop, permission denied on Google | NOT TESTED |

## 80. Restore failure simulation results

Production destination and same-project destination throw before any write. A bad checksum stops the read. Invalid backup id against Google was NOT TESTED because no cloud restore exists. A partial cloud restore cannot be reported complete by these scripts, because they never report a cloud success.

## 81. Measured recovery duration

The synthetic write and read are inside `src/lib/backup/backup.test.ts`, which asserts the pair finishes in under 5 seconds. The backup test file’s own Vitest duration on the first run was about 12 ms of test time. That figure is a temp-file round trip of a few small documents on this server. It is not a production recovery time. Native backup duration was not measured.

## 82. Encryption assessment

The synthetic files were not encrypted; they lived in the temp directory only for the test and were deleted. A production Auth export and any disk copy need encryption at rest. Google-managed encryption covers Firestore and Cloud Storage if those products are used. No custom cipher was added.

## 83. Backup access control assessment

The new commands are not HTTP routes. An employee or kiosk session cannot invoke them through the app. They still run as whoever launches Node on the server, so the server administrator can run them. They refuse the production project even then. Ordinary application roles were not given backup rights.

## 84. Confidential data exposure assessment

Backup artifacts are gitignored. The scripts do not write into `public/`. The manifest has no personal data. The unit test does not leave the temp directory in the repository. `.env.local` was not printed.

## 85. Data retention and privacy considerations

Attendance photographs, salary figures, and identity documents would sit inside any real backup. Retention has to be chosen by the company. This report does not claim GDPR, DPDP, GxP, or 21 CFR Part 11 compliance. Backup retention is not a substitute for the application’s own record retention.

## 86. Backup operations runbook

1. Confirm billing and the database location in the Google console. Do not enable a schedule in this step.
2. Create a non-public bucket or accept Google’s managed backup storage. Separate the backup operator from the application key.
3. Run `node scripts/backup/plan.mjs` and confirm `cloudCalls` is 0 and the production id is `rk-attandance`.
4. Only with written approval, create one daily Firestore backup schedule. Do not set this repository’s guard script as that schedule.
5. Export Auth only into the locked destination. Do not open the hash file in chat or email.
6. Copy Storage with versioning on the destination.
7. Record the backup id, time, and operator outside the HR audit screen.
8. If the command is the guard script, exit 2 is expected. It is not a successful cloud backup.

## 87. Disaster recovery runbook

All cloud commands below require a separate approval. None were run.

1. Stop and record the incident. Do not import into `rk-attandance`.
2. Choose a backup id whose operation state is successful, or a logical bundle whose SHA-256 matches.
3. Create or select an empty destination project. Set `BACKUP_PROJECT_ID` to the source and `BACKUP_DESTINATION_PROJECT_ID` to the new project. `node scripts/backup/export-guard.mjs --restore` must not name `rk-attandance`.
4. Restore Firestore to a new database with the official restore or import command for that backup type.
5. Import Auth with the supported hash import if UIDs must stay stable.
6. Copy Storage objects. Check CRC32C or the bundle SHA-256.
7. Deploy the rules and indexes that match the source commit.
8. Put new Admin credentials in the host secret store.
9. `npm ci`, `npm run build`, `npm start` against the destination project.
10. Sign in as a test admin and open one employee, one attendance day, one payslip.
11. Get written approval before changing DNS or the tunnel.

## 88. Administrator responsibility matrix

Roles, not named people:

| Duty | Role |
| --- | --- |
| Watch that a backup finished | IT administrator |
| Approve enabling a paid backup | Company management |
| Approve a restore | Company management and IT |
| Check one employee and one leave balance after a test restore | HR |
| Check one finalized payroll record against the backup | Finance |
| Confirm rules and access after restore | Security reviewer |
| Keep the offline key | Backup administrator, not the kiosk account |

## 89. Daily backup checklist

Until a schedule exists, the honest daily result is “no backup job.” After approval:

- Last success time is within the schedule.
- Firestore, Storage, and Auth each have a result, or the missing one is explained.
- No failure in the log.
- Destination is not public.
- Free space is enough for the next copy.
- Size did not collapse without a known reason.
- Escalate the same day if any of those fail.

## 90. Monthly recovery checklist

- Use a non-production project.
- Restore one backup that already passed its checksum or operation state.
- Compare employee, attendance, document, payroll, and an audit record to the source backup.
- Time the exercise.
- Write down what failed.
- Do not point the live hostname at the test project.

## 91. Pre-deployment backup checklist

Before any future release, and not done for this phase:

- Commit or otherwise copy the exact source that will ship.
- Record the commit id.
- Take a Firestore backup and confirm it finished.
- Copy Storage or confirm the managed copy finished.
- Export Auth to the locked store.
- Copy `.env.example` and confirm the host secret store is unchanged or updated on purpose.
- Know which database changes the new code will not undo.
- Name the previous commit as the rollback.

## 92. Backup capacity assessment

Not measured. Firestore bytes, Storage bytes, and daily evidence growth are unknown. Do not invent a gigabyte figure. Capacity needed is roughly database size times retained backups, plus Storage size times retained generations, plus a small Auth export. Fill the numbers from the console before buying disk or approving a bucket.

## 93. Backup cost assessment

Published Firestore Standard list prices retrieved 2026-12-03, USD, before tax, and not a quote:

- Backup data: $0.000041096 per GiB.
- PITR data: $0.000205479 per GiB.
- Restore or clone: $0.20 per GiB.
- No free tier for those three.

A monthly amount cannot be calculated because the database size and the Storage size were not measured. Storage operation and egress prices were not recalculated. No paid feature was turned on. Confirm the price card in the billing account before approval, especially if the database is Enterprise edition. The Enterprise price page uses a different PITR unit.

## 94. Recommended backup strategy

Option B, not activated.

Option A is the minimum that would actually be a backup: scheduled or scripted exports, a locked Storage copy, an Auth export, a private git push of the real source, an encrypted local copy, and an offsite copy. Option A still lacks PITR and a tested restore.

Option B adds Google’s daily and weekly Firestore backups, PITR if attendance cannot lose a day, Storage versioning, a separate backup identity, and a monthly restore test. That matches the gap in this report. It costs money and needs approval.

Option C adds immutable retention and a rehearsed second server. It is not justified until Option B has run once and a restore has been timed.

## 95. Implemented fixes

No production backup gap was closed. The new code makes a future operator fail closed, and it proves a type-preserving round trip on fictional data. The absence of a backup is still open.

## 96. Modified files

- `.gitignore`
- `src/lib/backup/inventory.ts`
- `src/lib/backup/safety.ts`
- `src/lib/backup/codec.ts`
- `src/lib/backup/bundle.ts`
- `src/lib/backup/lock.ts`
- `src/lib/backup/backup.test.ts`
- `scripts/backup/guard.mjs`
- `scripts/backup/plan.mjs`
- `scripts/backup/export-guard.mjs`
- `FIX_09_BACKUP_DISASTER_RECOVERY_REPORT.md`

## 97. Added dependencies and justification

None.

## 98. Technical verification results

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | Exit 0, about 4.2 s |
| `npm run lint` | Exit 0, 0 errors, 4 existing image warnings |
| `npm test` | Exit 0. 23 files passed, 1 skipped. 102 passed, 10 skipped. About 2.5 s wall time on the final run |
| `node scripts/backup/plan.mjs` | Exit 0. Dry run. 0 cloud calls |
| `node scripts/backup/export-guard.mjs` against `rk-attandance` | Exit 2 |
| `npx next build` | NOT TESTED in this phase. The backup library is not imported by the application. A local production compile was not completed. |
| `npm run test:rules` | BLOCKED. Java is not installed. |
| Playwright | NOT APPLICABLE. Not a project dependency. |

## 99. Application regression results

The existing unit suite passed, including payroll, leave, and attendance calculations. No request path calls the backup library. Browser flows were not re-run. Authentication, kiosk, and payroll screens were not opened.

## 100. Security regression results

Rules files were not edited. The new commands are not routes. Production ids are rejected. Secret redaction was unit-tested. Rules emulator tests remain skipped. No rule was weakened.

## 101. Remaining blockers

- No production backup of any kind.
- Database size, location, edition, billing, PITR, and schedules are unread.
- `gcloud` is not installed.
- Java is not installed, so emulators did not run.
- Git remote does not contain the current uncommitted tree.
- Windows Server Backup has no versions.
- Cloudflare tunnel is not configured for this account.
- IIS does not host this application.
- Node on the server is v26 while `engines` says 24.x.
- A production build was not run after these files were added.

## 102. Required cloud configuration

After approval only:

- Billing on the Firebase project.
- Confirm Standard versus Enterprise edition and the database location.
- One daily and, if wanted, one weekly Firestore backup schedule.
- PITR only if a sub-day recovery point is required.
- A non-public bucket if exports or Storage copies are required beyond 14 weeks.
- A backup identity that cannot be the application’s delete key.
- An Auth export destination with tight IAM.
- A second Google owner with MFA.

## 103. Required Windows Server configuration

After approval only:

- A `wbadmin` target that is not the only copy.
- A service or scheduled start for `npm start`, if this server is the host that should come back after reboot.
- Node aligned with the declared 24.x engine before the next release.
- Leave Default Web Site, WSUS, and TestSite unchanged unless a separate IIS design is approved.

## 104. Required administrator approvals

- Enable paid Firestore backups and, separately, PITR.
- Create any bucket or second project.
- Export authentication hashes.
- Register a scheduled task.
- Run `wbadmin`.
- Change IIS, DNS, or Cloudflare.
- Restore anything, especially into `rk-attandance`.
- Commit and push the source that is still only on this disk.
- Deploy the application.

## 105. Final backup and disaster recovery readiness status

NOT READY.

The live data has one copy. This phase proved a fail-closed synthetic round trip and wrote the runbooks. It did not take a production backup, did not restore one, and did not turn on a schedule.
