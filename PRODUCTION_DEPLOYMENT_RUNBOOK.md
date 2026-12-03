# Production deployment runbook

Application: auren-hrms 0.1.0  
Date: 2026-12-03  
This runbook was not executed. The plan script refuses a production target.

## Prerequisites

1. Written release approval.
2. A maintenance window.
3. A verified backup identifier for Firestore, Storage, and the env file. Backup creation during Fix 09 and Fix 10 does not meet this.
4. The git commit that will ship, recorded before the build. `5fe035c` is not that artifact: the tree is dirty.
5. Node version decision (declared `24.x`, host currently v26.13.1).
6. Production env file reviewed. No secrets in the ticket.
7. Firebase rule, index, and DNS changes approved separately. This release’s health route needs none of those.

## Plan script

`scripts/deploy/plan.mjs`

- No `DEPLOY_TARGET`: prints a plan and exits 0. Verified 2026-12-03.
- `DEPLOY_TARGET=production` or `DEPLOY_EXECUTE=1`: prints a refusal and exits 2. Verified for the production target.

The script does not install, build, copy, or restart anything.

## Sequence, after approval

1. Confirm the backup identifier and a restore owner.
2. Confirm disk free on the host (C had about 292 GB free on 2026-12-03; recheck).
3. Copy the approved commit into `C:\WebHosting\AurenHRMS\releases\<id>`.
4. Put the env file in `shared`. Do not overwrite it with a development file.
5. `npm ci`
6. `npx tsc --noEmit` and `npm test` must exit 0.
7. `npx next build` must exit 0. Confirm the log names the production env file.
8. Point `current` at the new release only after the build succeeds.
9. Start or restart the one Windows service. Bind `127.0.0.1`.
10. `curl.exe -sS http://127.0.0.1:<port>/api/health` must return `"status":"ok"`.
11. Open `/login` through the approved HTTPS hostname.
12. Confirm `/admin/dashboard` redirects to login when signed out.
13. Run the smoke list in `PRODUCTION_UAT_CHECKLIST.md` with real roles in the window.
14. Watch CPU, RAM, disk, and the tunnel for the agreed period.
15. Record acceptance. Do not mark the release live without that name.

Stop the sequence if the build fails, tests fail, health fails, or the backup identifier is missing.

## Database

Fix 10 adds no migration. Do not run a data rewrite as part of copying files. If a later commit changes rules or indexes, deploy those only under their own approval, after the backup.

## Rollback

1. Stop the service.
2. Point `current` at the previous release directory.
3. Start the service.
4. Check `/api/health` and a signed-out login page.
5. Tell the approver the data was not rolled back. Code rollback does not undo Firestore writes made by the new version.

Rollback was not tested.

## Rollback triggers

Any of these, if they persist after one restart: process will not stay up, `/api/health` fails, sign-in is broken, a role can read another employee’s pay, attendance writes the wrong day, payroll totals change for a finalized run, or secrets appear in a response or the browser bundle.

Do not roll back automatically. Do not turn off authentication to recover.
