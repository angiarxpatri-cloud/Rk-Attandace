# Fix 01 — Dependency security and Node.js runtime

Date: 3 December 2026.
Project: `auren-hrms` 0.1.0 at `d:\SOFTWARE DEVELOPMENT\Attandance`.
No Firebase records were changed. Nothing was deployed. `npm audit fix --force` was not run. `engines.node` was not changed.

## 1. Executive summary

The fresh audit matched the earlier report: 11 advisories (3 critical, 5 high, 3 moderate). After a Vitest upgrade and three overrides, the audit is 2 moderate advisories, both from ExcelJS pulling `uuid` 8.3.2. Critical and high counts are 0.

Node.js 24 is not installed on this machine. Checks ran on Node v26.13.1 and npm 11.20.0. The declared engine remains `24.x`.

B5 is not fully closed. The critical and high advisories are resolved. The ExcelJS/uuid advisory remains because the only audit-suggested fix is a downgrade to ExcelJS 3.4.0, which would remove current export behavior. B8 remains NEEDS CONFIGURATION.

## 2. Baseline dependency audit

Commands run before changes:

- `node -v` → `v26.13.1`
- `npm -v` → `11.20.0`
- `npm audit --json` → exit 1
- `npm audit --omit=dev --json` → exit 1
- `npm ls vitest tinypool cross-spawn @grpc/grpc-js uuid websocket-driver exceljs firebase firebase-admin --all`

| Scope | Critical | High | Moderate | Low | Total |
| --- | --- | --- | --- | --- | --- |
| All dependencies | 3 | 5 | 3 | 0 | 11 |
| Production (`--omit=dev`) | 0 | 5 | 2 | 0 | 7 |

Installed versions before the change:

| Package | Version | Parent |
| --- | --- | --- |
| vitest | 3.2.4 | direct devDependency |
| tinypool | 1.1.1 | vitest |
| cross-spawn | 7.0.6 | eslint 9.39.5 (`^7.0.6`) |
| @grpc/grpc-js | 1.9.16 | `@firebase/firestore` 4.20.0 via firebase 13.4.0 |
| @grpc/grpc-js | 1.14.7 | firebase-admin 14.5.1 via google-gax (already patched) |
| websocket-driver | 0.8.1 | faye-websocket 0.11.4 via `@firebase/database` |
| exceljs | 4.4.0 | direct dependency |
| uuid | 8.3.2 | exceljs |
| firebase | 13.4.0 | direct |
| firebase-admin | 14.5.1 | direct |

`vitest.config.ts` sets the Node test environment and path aliases. It does not enable the Vitest UI server. Tests import `describe`, `expect`, and `it` only.

## 3. Advisory-by-advisory investigation

| ID | Package | Installed | Vulnerable range | Patched | Severity | Where | Exposure in this app | Action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1139528 | vitest | 3.2.4 | `<3.2.6` | `>=3.2.6` | critical | dev | UI server file read/exec. UI is not started by `vitest run` | Removed by moving to Vitest 4.1.12 |
| 1193683 | vitest | 3.2.4 | `>=2.1.0 <4.1.11` | `>=4.1.11` | moderate | dev | Path read through the mocker. Tests do not start a network server | Removed by Vitest 4.1.12 |
| 1193684 | @vitest/mocker | via vitest 3.2.4 | `>=2.1.0 <4.1.11` | `>=4.1.11` | moderate | dev | Same mocker issue | Removed with Vitest 4.1.12 |
| 1242767 | @vitest/mocker | via vitest 3.2.4 | `>=2.1.0-beta.7 <4.1.12` | `>=4.1.12` | moderate | dev | Code injection through unauthenticated mock registration. Not used by `npm test` | Removed with Vitest 4.1.12 |
| 1241260 | tinypool | 1.1.1 | `<=2.1.0` | `>=2.1.2` | critical | dev | Prototype-pollution gadget in worker options. Only the test runner loaded it | Removed. Vitest 4.1.12 does not depend on tinypool |
| 1241261 | tinypool | 1.1.1 | `<2.1.2` | `>=2.1.2` | critical | dev | Same component, second advisory | Removed with tinypool |
| 1250823 | cross-spawn | 7.0.6 | `>=7.0.0 <7.1.0` | `>=7.1.0` | critical | dev (eslint) | Windows command injection when spawning `.bat`/`.cmd`. ESLint is not a production server dependency | Override to 7.1.2, which eslint `^7.0.6` allows |
| 1240623 | @grpc/grpc-js | 1.9.16 (client tree) | `<1.13.6` | `>=1.13.6` | high | production | Certificate check bug in some gRPC server configs. The browser client does not run a gRPC server. Admin SDK was already on 1.14.7 | Override every copy to 1.14.7 |
| 1240625 | @grpc/grpc-js | 1.9.16 | `<1.13.6` | `>=1.13.6` | low | production | Handler error text can be sent to the client. Counted inside the high grpc finding, not as its own row in the 11 | Cleared by the same override |
| 1251349 | websocket-driver | 0.8.1 | `<0.8.2` | `>=0.8.2` | high | production | Memory exhaustion from fragment frames. Pulled in by the Firebase Realtime Database client, which this HRMS does not use as its database | Override to 0.8.3. faye-websocket accepts `>=0.5.1` |
| 1119441 | uuid | 8.3.2 | `<11.1.1` | `>=11.1.1` | moderate | production | Bounds check only for v3/v5/v6 when the caller passes `buf`. ExcelJS calls `v4` in `cf-rule-ext-xform.js` | Left in place. See section 9 |

Firebase, `@firebase/firestore`, and `@firebase/firestore-compat` appeared as high findings with no advisory of their own. npm’s suggested fix was firebase 9.14.0, a downgrade marked as a semver-major change. That suggestion was rejected. Those rows were the grpc and websocket-driver issues bubbling up. They are gone after the overrides. firebase 13.4.0 and firebase-admin 14.5.1 were not changed.

## 4. Dependency paths

Before:

- `vitest@3.2.4` → `tinypool@1.1.1`
- `eslint@9.39.5` → `cross-spawn@7.0.6`
- `firebase@13.4.0` → `@firebase/firestore@4.20.0` → `@grpc/grpc-js@1.9.16`
- `firebase-admin@14.5.1` → `@google-cloud/firestore@9.4.1` → `google-gax@6.17.0` → `@grpc/grpc-js@1.14.7`
- `firebase@13.4.0` → `@firebase/database@1.1.6` → `faye-websocket@0.11.4` → `websocket-driver@0.8.1`
- `exceljs@4.4.0` → `uuid@8.3.2`

After `npm ls --all`:

- `vitest@4.1.12` (no tinypool in the tree)
- `eslint@9.39.5` → `cross-spawn@7.1.2 overridden`
- both Firebase trees → `@grpc/grpc-js@1.14.7`
- `websocket-driver@0.8.3 overridden`
- `exceljs@4.4.0` → `uuid@8.3.2` unchanged

## 5. Actual security exposure

The Vitest and Tinypool issues are development-only. `npm test` runs `vitest run` and does not open the Vitest UI. They were still patched because a later `vitest --ui` would have been exposed.

cross-spawn is on the ESLint path. Production `next start` does not spawn ESLint. The Windows batch-file bug is real for any tool that used 7.0.6, so it was patched rather than accepted.

The vulnerable gRPC copy was the Firebase client package’s Node build. The Admin SDK was already on 1.14.7. The app’s server uses the Admin SDK. Unifying the client copy on 1.14.7 removes the old copy without changing Firebase project settings.

websocket-driver is reached only if the Realtime Database client opens a socket. Firestore is the database in this app. The patched 0.8.3 build is still installed because the Firebase client depends on it.

The uuid issue is not the `v4()` call ExcelJS makes. It applies when application code passes a buffer into uuid v3, v5, or v6. This repository does not do that. npm audit still reports it.

## 6. Packages updated

| Package | Previous | New | Why |
| --- | --- | --- | --- |
| vitest | 3.2.4 | 4.1.12 | Last 4.x release that covers advisory 1242767 (`<4.1.12`). Vitest 5 was not taken |
| tinypool | 1.1.1 | removed | Vitest 4.1.12 depends on tinyexec, not tinypool |
| cross-spawn | 7.0.6 | 7.1.2 | Latest 7.x at or above 7.1.0. Not jumped to 8.0.0 |
| @grpc/grpc-js (client tree) | 1.9.16 | 1.14.7 | Same build the Admin SDK already used |
| websocket-driver | 0.8.1 | 0.8.3 | Latest 0.8.x, above the `<0.8.2` range |

## 7. Previous and new package versions

Direct `package.json` change: `vitest` from `^3.2.4` to `4.1.12`.

Overrides added:

```json
"overrides": {
  "@grpc/grpc-js": "1.14.7",
  "cross-spawn": "7.1.2",
  "websocket-driver": "0.8.3"
}
```

firebase, firebase-admin, exceljs, next, and react versions were not edited.

## 8. Lockfile changes

`npm install` updated `package-lock.json`. The installer reported: added 11 packages, removed 20, changed 16, and audited 763 packages. Lockfile integrity values were written by npm, not by hand.

`npm install` also printed `EBADENGINE` because the package asks for Node 24.x and the shell is Node v26.13.1. Install still completed.

## 9. Remaining vulnerabilities

After the install, both `npm audit --json` and `npm audit --omit=dev --json` exited 1 with the same counts: critical 0, high 0, moderate 2, low 0, total 2.

| Package | Advisory | Why it remains |
| --- | --- | --- |
| uuid 8.3.2 | 1119441, moderate, `<11.1.1` | ExcelJS 4.4.0 depends on `uuid` `^8.3.0` and calls `v4` through `require("uuid")`. uuid 11 is outside that range and is not a drop-in for that require. |
| exceljs 4.4.0 | no advisory of its own | npm attaches the uuid finding to exceljs. The suggested fix is exceljs 3.4.0, which is older than 4.4.0 and is marked as a breaking downgrade. Excel export was not removed. |

This is risk documentation, not a claim that the advisory is fixed.

## 10. Node.js compatibility assessment

| Runtime | Result |
| --- | --- |
| Declared in `package.json` | `24.x` |
| Installed and used | v26.13.1 at `C:\Program Files\nodejs\node.exe` |
| npm | 11.20.0 |
| Node 24 on PATH, nvm, or fnm | Not found |

Next.js 16.4.6, the tests, the typecheck, the linter, and the production build all completed on Node 26. That does not prove Node 24. `engines.node` was left at `24.x` so the mismatch stays visible.

## 11. Selected runtime and justification

Verification runtime: Node v26.13.1, because it is the only Node binary on this machine.

Node 24 was not selected for the test run because installing it would change the machine-wide toolchain, and that was not authorized. The engine field was not edited to match Node 26.

## 12. Windows Server compatibility findings

This host reports Windows build 17763, which is Windows Server 2019. Node v26.13.1 ran install, typecheck, lint, tests, the production build, and a short `next start` on this OS.

Node.js 24 was not installed, so it was not executed here. Current Node Windows builds target Windows 10 and later. Server 2019 is that generation, but this report does not treat an unrun Node 24 binary as verified.

No IIS site, Windows service, or Cloudflare tunnel file was changed or tested.

## 13. Files modified

- `package.json` — Vitest pin and overrides
- `package-lock.json` — npm install result
- `FIX_01_DEPENDENCY_SECURITY_REPORT.md` — this report

No application source, Firebase rules, or business logic files were edited. Temporary audit JSON files created while parsing npm output were deleted.

## 14. TypeScript results

`npx tsc --noEmit` exit 0. Elapsed 79164 ms. Ended 2026-12-03T06:26:28.589Z. The only console line was the existing npm `devdir` warning.

## 15. ESLint results

`npm run lint` exit 0. Elapsed 60165 ms. Ended 2026-12-03T06:26:09.629Z. 0 errors, 4 warnings, same image warnings as the audit:

- `src/app/admin/attendance/[employeeId]/page.tsx` line 174
- `src/components/ui.tsx` lines 117, 196, and 202

## 16. Unit test results

`npm test` exit 0. Vitest v4.1.12. 19 files passed, 69 tests passed, 0 failed, 0 skipped. Ended 2026-12-03T06:26:09.574Z.

Vitest printed a non-failing warning: `vitest.config.ts` uses ESM syntax in a file loaded as CommonJS, which a future Vite config loader will not accept. Tests still passed. The config file was not rewritten in this fix.

The same 19 test files ran, including attendance classification, payroll math, holidays, documents, recruitment, performance, assets, helpdesk, expenses, training, exit, audit shape, spreadsheet values, rate limit, and time helpers.

## 17. Production build results

`npx next build` exit 0. Next.js 16.4.6. Compiled successfully, then TypeScript finished, then page data was collected. Elapsed 465992 ms. Ended 2026-12-03T06:34:18.256Z.

## 18. Production runtime verification

`npx next start -p 3100` reported Ready in 644 ms. Local URL `http://localhost:3100`.

| Request | Result |
| --- | --- |
| `GET /login` | 200 `text/html` |
| `GET /manifest.webmanifest` | 200 `application/manifest+json` |
| `GET /icons/icon-192.png` | 200 `image/png` |
| `GET /api/settings` | 401 |

No login, punch, payroll, upload, or other write was sent. The server process was stopped after those reads. Node 24 was not used for this start. Status: PASS on Node 26 for startup and those four reads. Node 24 runtime: NOT TESTED.

## 19. Before-and-after security comparison

| Measure | Before | After |
| --- | --- | --- |
| Critical | 3 | 0 |
| High | 5 | 0 |
| Moderate | 3 | 2 |
| Total | 11 | 2 |
| Production total (`--omit=dev`) | 7 (0 critical, 5 high, 2 moderate) | 2 (both moderate) |
| Development-only findings | vitest, tinypool, @vitest/mocker, cross-spawn via eslint | none remaining in the audit |

Resolved advisory ids: 1139528, 1193683, 1193684, 1242767, 1241260, 1241261, 1250823, 1240623, 1240625, 1251349.

The firebase, `@firebase/firestore`, and `@firebase/firestore-compat` audit rows had no ids of their own and are gone.

Remaining id: 1119441 (`uuid`), still reported on `exceljs` as well.

## 20. Remaining blockers

- uuid 8.3.2 / ExcelJS 4.4.0 still fails `npm audit`. No compatible patched ExcelJS 4 release was found. Downgrading to 3.4.0 was rejected.
- Node 24 is not installed, so the declared engine was not executed.
- `vitest.config.ts` will need an `.mjs` extension or `"type": "module"` before a future Vite release makes the native config loader the default. Current tests pass.
- This fix does not change the NO-GO release call in `FINAL_SOFTWARE_AUDIT_REPORT.md`. Rules deploy, backups, and live workflows are still open.

## 21. Required administrator actions

- Install Node.js 24.x beside the current runtime, without removing Node 26, and rerun `npx tsc --noEmit`, `npm test`, and `npx next build` on that binary before production.
- Keep `engines.node` at `24.x` until that run passes, or record an explicit decision to support Node 26.
- Accept the remaining uuid advisory, or replace ExcelJS only after export tests prove a newer major still writes the same workbooks. Do not run `npm audit fix --force`.
- Do not treat this dependency pass as authorization to deploy.

## 22. Final status of B5 and B8

| Finding | Status | Meaning |
| --- | --- | --- |
| B5 critical and high advisories | FIXED | Audit counts for critical and high are 0, verified by `npm audit --json` after install |
| B5 uuid / ExcelJS moderate advisories | FAIL | Advisory 1119441 remains. Documented, not patched |
| B5 overall | FAIL | The audit command still exits 1. Two moderate findings remain |
| B8 Node 24 versus Node 26 | NEEDS CONFIGURATION | Engine still says 24.x. Only Node v26.13.1 was available and used. Node 24 was not installed and was not tested |
