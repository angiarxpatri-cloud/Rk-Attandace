# Production release checklist

Application: auren-hrms 0.1.0  
Date: 2026-12-03  
Commit inspected: `5fe035c` (working tree is ahead of this commit and was not committed)

| Item | Status |
| --- | --- |
| Previous reports reviewed | PASS for files that exist. `FIX_04_APPLICATION_SECURITY_REPORT.md` and `FIX_07_BROWSER_MODULE_TESTING_REPORT.md` are absent |
| Critical defects from the audit closed | FAIL — rules, backup, HTTPS, and UAT remain open |
| Dependency security | Production audit exit 1, 2 moderate (`uuid` via `exceljs`). Full tree 15, including 1 high in `firebase-tools` only. Force-fix not run |
| Node runtime matches `engines` | FAIL — host v26.13.1, engines `24.x`. Not changed |
| `npx tsc --noEmit` | PASS, exit 0 |
| `npm run lint` | PASS, exit 0, 4 image warnings |
| `npm test` | PASS, 102 passed, 10 skipped |
| Firebase rules tests | BLOCKED — Java is not installed |
| Production build `npx next build` | PASS, exit 0, 219.1 s. Loaded `.env.local` |
| Isolated `next start` smoke | PASS on `127.0.0.1:3109`, then stopped. Health 200, login 200, admin 307, `/api/auth/me` 401 |
| `npm ci` from the lockfile | NOT TESTED |
| Firebase rules deployed and compared | NOT TESTED. Not deployed |
| Indexes deployed | NOT TESTED. Not deployed |
| Production env file validated | NEEDS CONFIGURATION |
| HTTPS hostname | NOT TESTED |
| Domain and tunnel | NOT TESTED |
| Physical kiosk | NOT TESTED |
| Payroll acceptance | NOT TESTED |
| Backup verified | FAIL — no Windows backup version; no Firestore export |
| Restore verified | NOT TESTED for production data |
| Monitoring | NEEDS CONFIGURATION |
| Rollback drilled | NOT TESTED |
| Administrator approval | NOT TESTED |
| Management release approval | NOT TESTED |

Release decision: **NO-GO**. Do not deploy from this checklist.
