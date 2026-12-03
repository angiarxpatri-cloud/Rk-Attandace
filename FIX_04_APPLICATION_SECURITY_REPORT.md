# FIX 04 — Application security recovery verification

Date: 2026-12-03  
Application: auren-hrms 0.1.0  
Commit inspected: `5c304a6` on `main`  
This file is a new recovery audit. The original Fix 04 remediation report was not in the working tree, in nested folders, or in git history (`git log --all` for this filename returned nothing). Do not treat this file as proof that an earlier Fix 04 change set was executed under that name.

No application source was edited. No Firebase rules were deployed. No account was signed in or signed out.

Status words: PASS, FIXED, FAIL, BLOCKED, NEEDS CONFIGURATION, NOT TESTED, NOT APPLICABLE.

## 1. What was recovered

Security controls that are in the current source were inspected. A few unsigned HTTP checks were run against the already running development server at `http://localhost:3000`. Emulator rule tests did not run.

## 2. Executable checks

| Check | Result |
| --- | --- |
| `GET /api/health` | 200 |
| `GET /login` | 200 |
| `GET /login/forgot` | 200 |
| `GET /login/reset` | 200 |
| `GET /admin/dashboard` with no session | 307 to `/login?next=%2Fadmin%2Fdashboard` |
| `GET /employee` with no session | 307 to `/login?next=%2Femployee` |
| `GET /kiosk` with no session | 307 to `/login?next=%2Fkiosk` |
| `GET /api/auth/me` with no session | 401 |

These requests did not submit a password. They show that the proxy still requires a session cookie for admin, employee, and kiosk pages. They do not prove role checks, logout, or revocation.

## 3. Source inspection

| Control | Where | What the code does | This audit |
| --- | --- | --- | --- |
| Session cookie | `src/lib/server/auth.ts` | `hrms_session` is HttpOnly, SameSite=Lax, Secure only when `NODE_ENV` is production, path `/` | Source only. Cookie flags were not observed in a browser |
| Session lifetime | `createSession` | Uses company `sessionTimeoutHours`, otherwise 120 minutes | NOT TESTED against a live session |
| Disabled account | `establishSession` | Inactive profile returns 403 and revokes refresh tokens | NOT TESTED with a real disabled user |
| Invalid token | `establishSession` | 401, rate limit key `session:invalid` (40 / 15 minutes), audit `auth.login_failed` | NOT TESTED |
| Password change | `changeOwnPassword` | Rate limit 5 / 15 minutes, company minimum length, revokes refresh tokens, clears the cookie | NOT TESTED |
| Logout | `clearSession` | Deletes the session cookie. Prior notes say logout also revokes refresh tokens; this pass did not re-read that call path end to end | NOT TESTED |
| Route gate | `src/proxy.ts` | Cookie presence for `/admin`, `/employee`, `/kiosk`. Mutating `/api` rejected when cross-site or when Origin host does not match | Cookie gate observed. CSRF probe NOT TESTED |
| Headers | `next.config.ts` | nosniff, referrer policy, SAMEORIGIN, camera self, CSP report-only | Header values were not re-dumped on the dev server. Fix 10 recorded them on a production process that has since been stopped |
| Rules tests | `src/lib/security-rules.test.ts` | 10 cases, skipped unless emulator hosts are set | SKIPPED. Java is not installed. See the master audit |
| Service worker | `public/sw.js` | Does not cache `/api`. Navigation is network-only with an offline page fallback | Source only |
| Client writes | `firestore.rules`, `storage.rules` | No `allow write: if true`. Client writes on matched business documents are `false` | Source only. Not executed and not compared with deployed rules |

## 4. Local rules the skipped tests would cover

The skipped file asserts, against the emulator only: unauthenticated reads fail; an employee reads only their own profile and attendance; payroll, documents, and audit logs are denied to an employee; HR cannot read audit logs or write from the client; a super admin can read audit logs but not write them from the client; a kiosk cannot read payroll, documents, or employee profiles; a disabled account cannot read its profile; attendance evidence, legacy `attendance/` objects, payslips, and identity documents are denied to the client; an employee can read their own photo and not another employee's. None of those assertions ran.

## 5. Not verified

Login success, logout, password reset delivery, session expiry, IDOR on API handlers, upload type checks, signed download URLs, rate-limit enforcement under load, HSTS, production Secure cookies, and live deployed rules.

## 6. Finding

No new source defect was opened in this recovery pass. The release gap is unchanged: authorization that matters is implemented on the server and in local rules, and it was not executed here. CSP remains report-only. HSTS is not set.

## 7. Status

Recovery report: written. Original Fix 04 report: still not found. Security execution: NOT TESTED beyond the unsigned route list. Rules suite: BLOCKED.
