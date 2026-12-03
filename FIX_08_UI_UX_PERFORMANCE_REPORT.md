# FIX 08 — UI/UX, Responsive Design, and Performance

Date: 2026-12-03  
Application: auren-hrms (RK Life Care Inc)  
Project: `d:\SOFTWARE DEVELOPMENT\Attandance`  
Scope: existing interface, responsiveness, accessibility, and performance. No new business module. No deployment. No production data changes.

`FIX_04_APPLICATION_SECURITY_REPORT.md` and `FIX_07_BROWSER_MODULE_TESTING_REPORT.md` are not in the repository. Findings below come from this phase’s inspection, the development server on port 3000, one production build, and one production smoke server on port 3108. That production server was stopped after the checks.

## 1. Executive summary

The application already had a shared dark-first design system: CSS tokens, Geist fonts, a sidebar shell, tables with horizontal wrappers, reduced-motion CSS, and focus outlines. This phase did not restyle the product.

Two defects were measured in the browser before editing. The default-theme Sign in button was white text on `rgb(129, 140, 248)`, about 2.96:1. The Show password control was 16 by 16 pixels. Both were repaired and remeasured: the button is now `rgb(79, 70, 229)` with white text, and the control is 44 by 44 pixels. The same fill token was applied to other white-on-brand controls, including kiosk actions. A Lighthouse run of the production login page then scored color contrast 1 and found one accessibility failure: no `main` landmark. The sign-in column was changed to `main`. The development page then contained exactly one `main`. Lighthouse was not run again after that change.

One default mobile Lighthouse run of production `/login` scored performance 55, accessibility 98, and best practices 92. Largest Contentful Paint was 5.0 s and Total Blocking Time was 1,610 ms. Cumulative Layout Shift was 0. There is no before-and-after Lighthouse pair, so no improvement percentage is claimed. The largest production chunk is the Firebase client at 669,375 bytes. It was not split.

Authenticated dashboards, module screens, physical devices, Firefox, WebKit, load tests, and Firebase billing were not tested. Java is not installed, so the Firebase emulators did not run. Readiness is NOT READY for a claimed performance or full UI sign-off.

## 2. Existing frontend architecture

- Next.js 16.4.6 App Router, React 19.3.0, TypeScript, Tailwind CSS 4.3.3.
- Shared UI in `src/components/ui.tsx`: Button, Card, Field, Input, Textarea, Select, StatusBadge, Avatar, Skeleton, EmptyState, PageHeader, Dialog, Mark, BrandLogo.
- Shell, header, sidebar, breadcrumbs, and employee mobile bar in `src/components/shell.tsx`.
- Auth layout in `src/components/auth-shell.tsx`. Admin and employee layouts render `AppShell`. Kiosk has its own layout and page.
- Tokens and global table, focus, and reduced-motion rules in `src/app/globals.css`.
- Charts use Recharts, imported directly by the admin dashboard, attendance, payroll, expenses, helpdesk, assets, performance, training, exit, and `analytics-board.tsx`.
- Motion is limited to the shell page fade and the kiosk step transitions. `framer-motion` is a dependency and is used.
- Fonts are `next/font` Geist and Geist Mono. The root `html` element carries the `dark` class.
- PWA: `src/app/manifest.ts` and `public/sw.js` (`rk-static-v2`).
- 120 `page.tsx` files. 252 API `route.ts` files. 338 handlers: GET 128, POST 146, PATCH 41, PUT 8, DELETE 15.
- No Playwright dependency. No Lighthouse dependency in `package.json`. Lighthouse was executed with `npx` and was not added to the project.

## 3. Baseline performance measurements

There is no pre-change Lighthouse baseline. The only laboratory run was after the contrast and control-size edits, and before the `main` landmark edit.

Measured on the development login page before the color edit, viewport about 797 by 307:

- Sign in background `rgb(129, 140, 248)`, text `rgb(255, 255, 255)`.
- Show password bounding box 16 by 16.

After the edit, same page:

- Sign in background `rgb(79, 70, 229)`, text `rgb(255, 255, 255)`.
- Show password bounding box 44 by 44.
- Description text `rgb(148, 163, 184)` in the default dark theme.

Production build `npx next build` exited 0 in 94,875 ms (Next.js 16.4.6, Turbopack, Cache Components). Static generation finished 252/252. The log does not print per-route JavaScript sizes. Largest files under `.next/static` after that build:

| Bytes | File |
| --- | ---: |
| 669,375 | `14pefu5uz_x9k.js` (Firebase client, including Auth) |
| 434,449 | `1_dgnq7-3n8hf.js` |
| 234,455 | `13jwx93ue3ztq.js` |
| 160,944 | `208hyjm25-j0-.js` |
| 61,021 | `22ry4et6yjia8.css` |

These sizes are after the shared UI edits and before the final landmark edit. They are uncompressed chunk sizes, not transfer sizes, and they are not a before/after comparison.

Production server `npx next start -p 3108` was ready in 428 ms. Smoke results: `/login` 200, HTML 10,846 bytes; `/admin/dashboard` 307 to `/login?next=%2Fadmin%2Fdashboard`; `/careers` 200; `/api/auth/me` 401. The response included `Content-Security-Policy-Report-Only`. The server was then stopped.

Lighthouse  default mobile simulation, one run, Headless Chrome 158, `http://localhost:3108/login`, fetch time 2026-12-03T10:26:05.149Z, benchmark index 2859:

| Metric | Result |
| --- | --- |
| Performance | 55 |
| Accessibility | 98 |
| Best practices | 92 |
| First Contentful Paint | 0.8 s |
| Largest Contentful Paint | 5.0 s |
| Cumulative Layout Shift | 0 |
| Total Blocking Time | 1,610 ms |
| Time to Interactive | 6.7 s |
| Speed Index | 0.9 s |
| Total byte weight | 682 KiB |
| Main-thread work | 3.7 s |
| Boot-up time | 1.8 s |

This is one laboratory run. It is not a field Core Web Vitals result and Total Blocking Time is not Interaction to Next Paint. No CPU, memory, or API p95 figures were collected. No authenticated page was measured, because an unauthenticated Lighthouse session would have scored the login redirect instead of the dashboard.

## 4. Design system findings

The existing system is consistent enough to keep. Buttons, inputs, cards, badges, empty states, and page headers already share `ui.tsx`. Light and dark tokens already exist. A second copy of the light tokens lives on `.marketing`. That duplication was left in place.

Confirmed gaps were contrast for white text on the dark-theme brand color, small hit targets, and the missing login landmark. Those were the edits. The visual language, branding, and layout grid were not replaced.

## 5. Design token improvements

`src/app/globals.css` now has `--brand-fill: #4f46e5` in the light root, `.marketing`, and `.dark`. `--brand` in dark mode stays `#818cf8` so links and icons on the dark background keep a light indigo. Tailwind exposes `bg-brand-fill`.

Light `--muted` changed from `#64748b` to `#475569`. Dark `--muted` stays `#94a3b8`.

Calculated ratios, not a second browser sample of the light theme:

- White on `#818cf8`: about 2.96:1. This matches the measured Sign in color before the edit.
- White on `#4f46e5`: about 6.29:1.
- `#64748b` on `#f8fafc`: about 4.57:1.
- `#475569` on `#f8fafc`: about 7.3:1.
- `#64748b` on `#111827`: about 3.81:1.
- `#94a3b8` on `#111827`: about 7.2:1.

The light-theme muted change was not switched on in the browser. The default theme is dark.

## 6. Typography improvements

Geist and Geist Mono remain the only application fonts, loaded through `next/font`. No family or weight was added. Tables now use `font-variant-numeric: tabular-nums` so attendance and money columns keep a stable width. Page titles, labels, and helper text already come from `PageHeader` and `Field`. No further type scale was introduced.

## 7. Color and contrast findings

Browser evidence:

- Before: Sign in failed the 4.5:1 target for 14 px white text.
- After: computed fill is `rgb(79, 70, 229)`. The production Lighthouse `color-contrast` audit scored 1 on `/login`. That run did not include the later landmark-only edit, which does not change colors.

Source edits that were not rechecked in a signed-in browser:

- Active sidebar item moved from `bg-indigo-500` to `bg-indigo-600`.
- Sidebar group labels and the auth-panel footer moved off `text-slate-500` onto `text-slate-400`.
- White-on-brand chips, nav pills, kiosk actions, the install button, the unread badge, and the letter avatar use `bg-brand-fill`.

Status badges already include a text label, not color alone. Chart axis text is forced to `var(--ink)` because Recharts’ default tick fill is dark gray and is weak on the dark card. Chart screens were not opened.

## 8. Shared component improvements

- Primary button uses `bg-brand-fill` and a 2 px brand focus ring with an app-colored offset.
- Password visibility control is a 44 by 44 pixel target inside the existing 44 pixel input. The input already has `pr-11`.
- Dialog locks body scroll while open, focuses the panel, closes on Escape, and cycles Tab inside the panel. This was not opened in the browser.
- Avatar fallback uses the darker fill.
- Card, Field, Input, Select, Badge, Skeleton, EmptyState, and PageHeader behavior was not redesigned.

## 9. Admin layout improvements

No admin page was opened while signed in. The shell still uses a sticky sidebar, a sticky header, and `main` content capped at `max-w-7xl`. A global `overflow-x: auto` on `main` was tried and removed, because it also forces vertical overflow clipping and can cut off menus. Wide tables already sit in `overflow-x-auto` wrappers, including `DataTable`.

## 10. Sidebar improvements

Role filters are unchanged. Users and Settings stay limited to `super_admin`. No new links were added.

Hit area for collapse and expand is now 40 by 40 pixels. Active item color and group-label color changed as in section 7. Collapsed mode, mobile drawer, and long-label truncation already existed and were not exercised without a session.

## 11. Header improvements

The header already contains the menu button, mark, admin search, date, theme toggle, notifications, and profile menu. Search still waits 220 ms. An in-flight search is now aborted when the query changes, so an older response does not replace a newer one. That race was not reproduced in the browser. Header height and actions were not redesigned.

## 12. Dashboard improvements

Not tested in the browser. Source review shows the admin dashboard loads `/api` summary data through `useApiData` and does not hardcode the statistic values in the component. No dashboard number was changed. Employee dashboard data paths were not opened.

## 13. Chart improvements

Axis and legend text now use the ink token so labels stay visible on dark cards. Chart data, series, and calculations were not changed. Recharts remains a static import on each chart page. It was not lazy-loaded, because moving those charts behind `dynamic()` would be a wide refactor and the authenticated charts were not available to retest.

## 14. Employee portal improvements

`/employee/dashboard` without a session redirected to `/login?next=%2Femployee%2Fdashboard`. The mobile six-item bar, safe-area padding, and portal pages were not used. No employee-portal layout change was made beyond the shared tokens, table numerals, and list-request cancellation.

## 15. Module-wise UI/UX improvements

Shared fill, focus, numeral, and request-cancellation changes apply wherever those components are used. Individual module screens were not opened.

| Module | This phase |
| --- | --- |
| Authentication | Login, forgot, and reset render. Contrast, hit target, and landmark fixed. |
| Public careers | Empty state “No open vacancies” rendered after `/api/careers` returned `{ items: [], departments: [] }`. |
| Kiosk | Classes updated. Unauthenticated `/kiosk` redirected to login. Terminal UI not opened. |
| Admin and employee modules | Not opened. No module-specific layout rewrite. |
| Onboarding as its own module | NOT APPLICABLE. Employee creation is `/admin/employees/new`. |
| Designations | API routes exist. No standalone designation page was found. |

## 16. Table improvements

Global table rule adds tabular numerals. Header size, padding, and hover treatment are unchanged. Attendance and employee directories already switch to a non-table layout below the `md` breakpoint and scroll inside `overflow-x-auto` on wider screens. Those screens were not opened.

## 17. Form improvements

Login fields keep visible labels, `required`, and email/password types. Empty Sign in kept the page on `/login` and focused the email field. Invalid credentials were not submitted. No production password was entered. Other forms were not opened. Server validation was not changed.

## 18. Search and filter improvements

Header employee search and `useApiData` now pass an `AbortSignal`. A superseded response does not write state. Careers filters rendered: search, department, location, and employment type. Filtering against published jobs was not possible because the public list was empty. Debounce timing was already 220 ms in the header and was not changed.

## 19. Dialog improvements

Focus return, Escape, Tab cycle, and body-scroll lock were added in `Dialog`. No dialog was opened, so keyboard behavior is NOT TESTED. Confirmation copy was not removed.

## 20. Loading state improvements

The shell still shows skeletons while the session is unresolved. Careers showed “Loading vacancies…” and then the empty state. Skeletons were not redesigned. The earlier careers snapshot that stayed on “Loading vacancies…” did not request `/api/careers` while the browser tool was rewriting the DOM. A later load requested the API and finished. That was not treated as an application defect.

## 21. Empty state improvements

Careers empty copy was already present and was shown. No fake vacancies were inserted. Other empty states were not opened.

## 22. Error state improvements

No new error component. Unauthenticated `/api/auth/me` returned 401 on both servers. Login validation for an empty form stayed on the page. Network-failure UI was not simulated.

## 23. Mobile responsiveness results

Development login, emulated:

| Width | Result |
| --- | --- |
| 320 | `scrollWidth` 320. Email and password inputs 238 px. No page overflow. |
| 390 | `scrollWidth` 390. Form width 308 px. Logo and “Welcome back” visible. |
| 1280 | `scrollWidth` 1280. Hero heading width 464 px. |

360, 375, 412, 430, 768, 820, 1024, 1440, 1920, and 2560 were not measured. Portrait versus landscape was not compared. Authenticated tables, dialogs, and the kiosk were not measured.

## 24. Tablet responsiveness results

NOT TESTED. No 768 or 1024 measurement was taken.

## 25. Desktop responsiveness results

Login at 1280 px did not overflow the document. 1440, 1920, and 2560 were not measured. Signed-in desktop layouts were not opened.

## 26. Kiosk interface improvements

Punch logic, camera rules, offline refusal, and the Fix 05 flow were not changed. Primary kiosk buttons that used the light indigo fill now use `bg-brand-fill` with explicit white text. The terminal sign-out control uses `text-slate-300` instead of `text-slate-500`. The keypad is already 64 px tall in portrait. Unauthenticated `/kiosk` redirected to login, so the paired terminal was NOT TESTED.

## 27. Animation optimization

The shell no longer moves the page 8 px on every route. It fades opacity over 160 ms. Kiosk step motion was left as it is, because those transitions do not block the punch request and the terminal was not retested. Existing reduced-motion CSS already collapses animation and transition duration.

## 28. Reduced motion verification

`globals.css` already contains `prefers-reduced-motion: reduce` for animations, transitions, and scroll behavior. It was not toggled in the browser. Status is NOT TESTED for the live media query. The rule remains in force.

## 29. Accessibility findings

Lighthouse accessibility on production `/login` scored 98. The only failed audit was `landmark-one-main`. `color-contrast` and `label` scored 1. This is one automated page, not a WCAG 2.2 AA conformance claim.

After that run, the sign-in column in `AuthShell` was changed from `section` to `main`. The development login document then had one `main` element. Lighthouse was not repeated.

The password control meets a 44 px target on the measured login page. Sidebar icon buttons are 40 px in source and were not measured in the browser.

## 30. Keyboard navigation results

Login controls expose names: Work email, Password, Show password, Remember me, Forgot password, Sign in, Back to the entrance. Tab order was not walked. Dialog Tab cycling is implemented and NOT TESTED. Escape on a dialog is NOT TESTED.

## 31. Screen reader testing results

NOT TESTED with a screen reader. The login accessibility tree exposed labels and headings. The `main` landmark was confirmed by DOM count only.

## 32. Server/client component findings

Login, shell, dashboards, and most module pages are client components because they use session state, forms, and `useApiData`. Auth and Firestore Admin code stay on the server. No client component was converted. Doing so without an authenticated regression pass would risk breaking interactive pages. Firebase Admin is not imported by the edited client files.

## 33. JavaScript bundle analysis

See section 3. The largest chunk contains the Firebase client. `exceljs` is already listed in `serverExternalPackages`. Recharts and `jspdf` were not removed. No bundle analyzer package was added. No before/after byte delta is available.

## 34. Code splitting improvements

None. Chart pages still import Recharts at the top. A dynamic split without a signed-in visual check was not justified.

## 35. React rendering improvements

None beyond the existing structure. `useMemo` and `React.memo` were not added. No React profiler trace was captured.

## 36. React effect findings

`useApiData` and the header search could apply a slow response after a newer request had started. Both now abort the previous request. Abort errors do not surface as page errors. The fix was not exercised with a delayed response.

## 37. Memory leak findings

No leak was measured. No heap snapshot was taken. Existing camera, listener, and timer cleanup was not retested. Kiosk cycles were not run.

## 38. Image optimization

ESLint still reports four `@next/next/no-img-element` warnings: employee attendance evidence, Avatar, Mark, and BrandLogo. They were left as `<img>`. Attendance evidence and profile photos must not go through a public image optimizer. Brand logos were not converted because a wrong width or height would shift the login layout, and LCP was already 5.0 s without a proven image-only cause. Login LCP element details were not present in the Lighthouse audit payload.

## 39. Font optimization

Geist and Geist Mono are local through `next/font`. No extra weights or families were added. Font impact on the 5.0 s LCP was not isolated.

## 40. CSS optimization

Token, numeral, chart-label, and focus rules were added. Unused CSS was not deleted. Production CSS chunk observed at 61,021 bytes. No before size was recorded.

## 41. Hydration error findings

A development overlay on `/login` pointed at `auth-shell.tsx` and the diff was `data-cursor-ref` attributes inserted by the browser tool. That is not an application mismatch. A later login load did not show the overlay. No application hydration fix was made. The shell date already uses `suppressHydrationWarning`.

## 42. Firestore query inventory

Not re-audited in this phase. No production collection was read. Query behavior from Fix 02 and Fix 03 was not rerun. Status for a fresh inventory: NOT TESTED.

## 43. Firestore read optimization

No query was changed. Dashboard and list reads are unchanged. Duplicate-read reduction was not measured.

## 44. Firestore write optimization

No write path was changed. No production write was made.

## 45. Firestore pagination findings

NOT TESTED against a database. Existing list pages still use their current APIs. Client code was not switched to a new pagination model.

## 46. Firestore index requirements

`firestore.indexes.json` was not changed and was not deployed. Emulator index checks are BLOCKED because Java is not installed (`java` is not recognized).

## 47. Firestore listener optimization

No `onSnapshot` usage was changed. Listener cleanup was not profiled.

## 48. Firebase Storage optimization

No upload, compression, or download path was changed. Evidence and document authorization was not weakened.

## 49. Firebase resource usage assessment

No billing export and no emulator counters were available. No read, write, byte, or cost figure is claimed. Estimated savings are not stated.

## 50. API performance measurements

Isolated samples only, not medians or p95:

- Development `/api/careers` returned 200 with an empty list in about 2.4 s on one call while the dev server was already warm.
- Production `/api/auth/me` returned 401.
- Production `/login` HTML was 10,846 bytes.
- No authenticated employee, attendance, leave, payroll, or report endpoint was called.

## 51. API payload optimization

No response shape was changed.

## 52. Backend query optimization

No server query was rewritten.

## 53. Report generation performance

NOT TESTED. CSV, Excel, and PDF generators were not run.

## 54. Caching audit

`public/sw.js` still ignores non-GET requests and every `/api/` request. Navigations are network-only with `/offline.html` as the fallback. Precache is only `offline.html`, `icon-192.png`, and `icon-512.png`. Authenticated HTML and payroll responses are not added to the cache by this worker. Next cache behavior for protected data was not separately measured. The login shell can still be statically generated, which is public content.

## 55. Service worker findings

Cache name remains `rk-static-v2`. Activate deletes other cache names. Push notification copy is generic and does not include payroll amounts. The worker was read, not installed or updated in a browser profile during this phase. Offline attendance submission was not added.

## 56. PWA manifest verification

`src/app/manifest.ts` sets name “RK Life Care HRMS”, short name “RK HRMS”, `start_url` `/login`, `scope` `/`, `display` standalone, background `#111827`, theme `#0b1220`, and 192 and 512 icons with purpose `any`. A maskable icon is not declared. The manifest was not installed on a device.

## 57. PWA update verification

NOT TESTED. `skip-waiting` exists for a message from the page. No update cycle was run. The production smoke did not include a service-worker installation check.

## 58. Confidential cache protection

NOT TESTED with two accounts. The worker’s exclusion of `/api/` and network-only navigations is the current protection. Logout and account switching were not performed. The signed-in user in the other browser was not signed out.

## 59. Core Web Vitals laboratory results

From the single login run in section 3:

- LCP 5.0 s, above the 2.5 s lab reference.
- CLS 0, within the 0.1 reference.
- INP was not measured. TBT 1,610 ms is a lab proxy only.

These are not 75th-percentile field values.

## 60. Lighthouse results

One run, production login only, default mobile simulation, Headless Chrome 158. Performance 55, accessibility 98, best practices 92. SEO was not requested. Protected routes were not measured because they redirect. The score is not 100. A second run after the landmark fix was not executed. Variability is unknown.

## 61. Browser performance profiling

Not captured. No Performance panel trace, long-task log, or memory timeline was saved. Lighthouse main-thread work of 3.7 s and boot-up of 1.8 s are the only main-thread figures.

## 62. Synthetic dataset results

NOT TESTED. No synthetic employees were written. Emulators are BLOCKED. Production records were not copied or modified.

## 63. Controlled load testing results

NOT TESTED. Production was not load-tested. No concurrency, CPU, or memory series was recorded.

## 64. Kiosk performance results

NOT TESTED. The terminal requires a session. Camera timing was not measured. No physical gate device was used.

## 65. Slow network testing results

NOT TESTED. No throttling profile was applied outside Lighthouse’s own simulated mobile run.

## 66. Browser compatibility results

Chromium only, through the IDE browser (development) and Headless Chrome 158 (Lighthouse). Firefox and WebKit were not installed for this run and were not tested. WebKit was not treated as Safari or iOS.

## 67. Physical-device testing results

NOT TESTED. No Android phone, Android tablet, or iOS device was used. Viewport emulation is not device certification. Windows desktop was the host for the IDE browser and headless Chrome.

## 68. Visual regression results

One development screenshot of the login page at 390 px showed the RK Life Care logo and the “Welcome back” heading without a horizontal page overflow. There is no stored baseline image from before the edit, so this is not a visual-regression suite. Authenticated screenshots were not taken.

## 69. Functional regression results

Executed:

- Login page renders and names its controls.
- Empty submit stays on `/login`.
- Forgot-password page renders “Reset your password” and does not send mail.
- Reset page without a code explains that the email link is required.
- Careers empty state matches the empty API payload.
- `/admin/dashboard`, `/employee/dashboard`, and `/kiosk` redirect to login when signed out.
- Production smoke matches those redirects and the 401 on `/api/auth/me`.
- `npm test`: 22 files passed, 1 skipped, 97 tests passed, 10 skipped, exit 0, about 21 s. The skipped file is the Firebase rules test.

Not executed: sign-in, employee create, punch, leave approval, payroll, payslip, documents, exports, notifications, and audit writes. Payroll formulas and attendance classification were not modified.

## 70. Security regression results

No authentication, authorization, rule, or session change was made. Production `/admin/dashboard` still returns 307 to login. `/api/auth/me` still returns 401. CSP remains report-only, as already configured. Rules tests remain skipped because Java is absent. Security was not weakened to chase the Lighthouse score.

## 71. Database consistency regression results

The unit suite, including the existing payroll and leave calculations, passed. No Firestore transaction was executed. Emulators are BLOCKED. No production document was written.

## 72. Before-and-after performance comparison

| Item | Before | After | Comparable |
| --- | --- | --- | --- |
| Sign in fill | `rgb(129, 140, 248)` | `rgb(79, 70, 229)` | Yes, same login page |
| Show password size | 16 × 16 | 44 × 44 | Yes |
| Lighthouse performance | not measured | 55 | No |
| LCP | not measured | 5.0 s | No |
| CLS | not measured | 0 | No |
| TBT | not measured | 1,610 ms | No |
| Chunk sizes | not measured | largest 669,375 bytes | No |

No percentage improvement is calculated.

## 73. Before-and-after UI/UX comparison

Measured or checked in the browser: stronger primary-button fill, larger password control, login still fits 320, 390, and 1280 without document overflow, careers empty state still correct, protected routes still redirect.

Changed in source and not reopened in an authenticated session: sidebar active color, group labels, brand-fill chips, kiosk button fill, chart label color, table numerals, shell fade without a vertical shift, dialog focus trap, aborted stale reads.

Not claimed: a new visual system, faster dashboards, or better module layouts.

## 74. Confirmed defects

| ID | Severity | Evidence | Status |
| --- | --- | --- | --- |
| UI-01 | High for readability | White 14 px text on `rgb(129, 140, 248)` | FIXED and remeasured |
| UI-02 | Medium | Show password was 16 × 16 | FIXED and remeasured |
| UI-03 | Medium | Lighthouse `landmark-one-main` score 0 on production login | FIXED in source; one `main` confirmed on the dev login page; Lighthouse not rerun |
| UI-04 | Medium | Active nav `bg-indigo-500` with white text is about 4.47:1 | FIXED in source; NOT TESTED signed in |
| UI-05 | Low | Sidebar group labels and auth footer used `text-slate-500` on navy | FIXED in source; NOT TESTED on a wide signed-in screen |
| UI-06 | Low | Light `--muted` `#64748b` on `#f8fafc` is about 4.57:1 | Token updated; light theme NOT TESTED |
| UI-07 | Medium | Header search and `useApiData` could commit a stale response | Abort added; race NOT TESTED |
| UI-08 | Low | Shell entrance offset the page by 8 px | Offset removed; CLS of that shell was not measured |
| UI-09 | Low | Recharts default tick color is weak on dark cards | CSS override added; charts NOT TESTED |

The hydration overlay caused by `data-cursor-ref` is a tool artifact, not a product defect.

## 75. Implemented fixes

- Added `--brand-fill` and pointed white-label fills at it, including primary buttons, kiosk actions, selected chips, avatar initials, the install button, and the unread count.
- Darkened light-theme muted text.
- Enlarged the password visibility control and the sidebar collapse controls.
- Strengthened the button focus ring.
- Raised sidebar active and group-label contrast.
- Stopped the shell’s vertical entrance offset.
- Aborted superseded list and header-search requests.
- Trapped dialog focus and locked body scroll while a dialog is open.
- Set tabular numerals on tables and ink-colored chart labels.
- Gave the auth form column a `main` landmark and lightened the dark-panel footer text.

Payroll math, attendance classification, Firebase rules, session cookies, and API contracts were not changed.

## 76. Modified files

- `src/app/globals.css`
- `src/components/ui.tsx`
- `src/components/password-field.tsx`
- `src/components/use-api.ts`
- `src/components/shell.tsx`
- `src/components/auth-shell.tsx`
- `src/components/pwa.tsx`
- `src/components/notification-dropdown.tsx`
- `src/app/kiosk/page.tsx`
- `src/app/admin/employees/[id]/page.tsx`
- `src/app/admin/leaves/page.tsx`
- `src/app/admin/settings/page.tsx`
- `src/components/analytics-board.tsx`
- `src/components/asset-nav.tsx`
- `src/components/employee-form.tsx`
- `src/components/exit-nav.tsx`
- `src/components/expense-nav.tsx`
- `src/components/helpdesk-nav.tsx`
- `src/components/performance-nav.tsx`
- `src/components/recruitment-nav.tsx`
- `src/components/training-nav.tsx`

## 77. Added or removed dependencies and justification

None. Lighthouse ran through `npx` and was not added to `package.json`.

## 78. TypeScript results

`npx tsc --noEmit` exited 0 in 16,903 ms. That run was before the final `main` landmark edit. The edit only renames a JSX tag and does not change types. It was not typechecked again.

## 79. ESLint results

`npm run lint` exited 0 with 0 errors and 4 existing `@next/next/no-img-element` warnings, listed in section 38. The landmark edit was after this lint run. A tag rename does not affect those warnings.

## 80. Unit test results

`npm test` (`vitest run` 4.1.12) exited 0. 22 files passed, 1 skipped, 97 tests passed, 10 skipped. Duration about 21 s wall time, 9.43 s reported by Vitest. The skip is `security-rules` when emulator hosts are absent.

## 81. Integration test results

Firebase emulator integration is BLOCKED. `java` is not installed, and it was not installed for this phase. No Firestore or Storage emulator operation ran.

## 82. Browser test results

IDE browser on the development server, 2026-12-03:

- Login, forgot password, reset-without-code, and careers empty state rendered.
- Empty login submit stayed on the page.
- Signed-out admin, employee, and kiosk routes redirected to login.
- Login overflow checked at 320, 390, and 1280.
- One `main` element after the landmark edit.
- No credentials were entered.

Production Headless Chrome was used only for Lighthouse and the HTTP smoke, not for an interactive session.

## 83. Production build results

`npx next build` exited 0. Compile 68 s, TypeScript 8.4 s, static generation 1,392 ms, total 94,875 ms. The build does not include the later `auth-shell.tsx` landmark change. `npx next start -p 3108` served that build and was stopped. Nothing was deployed.

## 84. Remaining performance bottlenecks

- Login LCP 5.0 s and TBT 1,610 ms on one mobile lab run.
- Firebase client chunk of 669,375 bytes.
- Recharts imported on every chart page.
- Four unoptimized `<img>` tags, two of which are intentional for private images.
- No measured gain for dashboards, reports, or kiosk capture.

## 85. Remaining accessibility limitations

- No screen reader pass.
- No full keyboard pass.
- Dialog trap not used in the browser.
- Light theme contrast not viewed.
- Signed-in tables, charts, and icon buttons not viewed.
- Lighthouse was one public page and was not repeated after the landmark fix.
- Manifest has no maskable icon.
- This is not a WCAG conformance statement.

## 86. Required administrator actions

- Restart the development server if it was disturbed by the production build using `.next`.
- Do not deploy these UI edits until an authenticated pass is accepted.
- Java is required before `npm run test:rules` can run. It was not installed.
- No index deploy, rule deploy, or hosting deploy is requested.

## 87. Required physical-device testing

Still required, and not done here:

- Android phone and tablet for the employee portal and the gate kiosk, including the camera.
- Windows desktop browsers used by HR, beyond the one Chromium session.
- iOS only if the company supports it. WebKit was not run.

## 88. Final UI/UX and performance readiness status

NOT READY.

The default-theme primary action contrast and the password hit target are fixed and were remeasured. Login, careers, and signed-out redirects work. The production build of the earlier edit succeeds, and one login Lighthouse run is recorded. LCP and main-thread time remain outside the lab reference. Authenticated UI, charts, kiosk hardware, load, Firebase cost, and a before/after performance comparison were not verified. No business rule, payroll formula, or security control was changed.
