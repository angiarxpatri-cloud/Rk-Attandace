# Fix 05 — Smart Gate Attendance and Kiosk Verification

Date: 2026-12-03. Application: auren-hrms. No production attendance records were written, deleted, or corrected. No Firebase rules or indexes were deployed. No Android device was used. `FIX_04_APPLICATION_SECURITY_REPORT.md` is not in the repository; this phase did not treat that report as evidence.

## 1. Executive summary

The gate flow is still the existing kiosk: employee code lookup, optional selfie, server punch, private Storage evidence, and an attendance document keyed by employee and company date. Check-in and check-out were not executed against Firestore in this phase, so they are not marked successful.

Three defects in the current code were repaired and covered by unit tests:

- Company setting `requireFacePresence` could be skipped when the browser had no `FaceDetector`, or when that detector threw.
- A punch whose response timed out was described as unconfirmed and the next attempt could start over, without first asking the server whether the punch had already landed.
- Employee lookup returned the device record and the full attendance document, including fields the terminal does not show.

Face detection remains a presence check only. It is not identity verification and it is not liveness. No face-recognition provider was added. Offline punch submission remains unsupported. Physical camera, portrait/landscape hardware, and a real check-in/check-out cycle are **NOT TESTED**.

## 2. Existing attendance architecture

Browser kiosk at `src/app/kiosk/page.tsx` calls:

- `GET/POST/DELETE /api/kiosk/device` for the HTTP-only `hrms_kiosk` cookie.
- `POST /api/kiosk/lookup` for the employee and the next action.
- `POST /api/kiosk/punch` for the commit.

The server path is `src/lib/server/timekeeping.ts` (`lookupKiosk`, `punchKiosk`, `finalizeRecord`). Device keys are stored as a hash and checked in `requireDevice`. Evidence goes to `attendance-evidence/{employeeId}/{date}/{check-in|check-out}/` through `uploadPrivate`. Attendance documents are `attendance/{employeeId}_{date}`. Classification uses `src/lib/attendance-calc.ts`. HR reads `/api/attendance` and `/admin/attendance`. Employees read their own rows because `listAttendance` replaces `employeeId` for the employee role. Evidence open/confirm/delete is limited to `super_admin` and `hr_admin`.

## 3. Complete attendance workflow

Intended path: kiosk session, paired device, employee code, identity confirmation, consent, front camera, preview, server punch, confirmation, idle reset. HR register and the employee portal read the same attendance documents. Payroll reads those documents through `creditPayrollDay`, but a paid holiday or weekly off returns before the punch status is applied.

Disconnected pieces that were left as they are:

- Dashboard `classify` shows a punch status when a record exists, and shows holiday, weekly off, or leave only when no record exists.
- Payroll credits a paid holiday or weekly off even if a punch exists, and does not add a second paid day for that punch.
- `expectedToWork` used by the punch writer considers company working days and weekly off. It does not read the holiday calendar.

Those differences were not changed. Changing them would change payroll inputs, which this phase does not do.

## 4. Kiosk device management findings

`createDevice` writes `kiosk_{random}` once, stores `keyHash`, and audits `kiosk.create`. `setDeviceActive` audits enable and disable. `requireDevice` rejects an unknown hash and a device with `active === false`, then stamps `lastSeenAt`. Registration routes were not called. **NOT TESTED** against Firestore. Source review: only an authenticated administrator path should call `createDevice`; this phase did not add a second device module.

## 5. Kiosk authorization findings

Punch and lookup require a session role of `kiosk`, `hr_admin`, or `super_admin`, then the device cookie. Cookie presence is not the device check. The kiosk layout uses `guardRole` for the same three roles. `GET /api/attendance` returns 403 for a kiosk role before listing records. Settings for a kiosk return company name, logo, timezone, and idle seconds only. Live role probes were **NOT TESTED** in this phase. An unsigned browser request to `http://localhost:3000/kiosk` redirected to `/login?next=%2Fkiosk` (**PASS** for the anonymous redirect only).

## 6. Employee lookup findings

Lookup trims and uppercases the code, requires an active employee, and resolves the shift for the company business date. The response now returns the name, code, profile photo, department, designation, shift name, next action, and only `checkInAt` / `checkOutAt` for today. It no longer returns the device object, the employee document id, `authUid`, photo storage paths, or verification scores. Unknown, inactive, and separated employees were **NOT TESTED** against a database. The inactive branch throws 403 before a punch. Duplicate codes still use `limit(1)`.

## 7. Camera initialization findings

`KioskCamera` calls `getUserMedia` with `facingMode: { ideal: "user" }`, then switches to a labeled front camera if the first track reports `environment`. It rejects a non-secure context, a missing media API, permission denial, a missing camera, and a 12 second start. Tracks are stopped on unmount and when a late stream arrives after cancel. No camera was opened in this phase. **NOT TESTED**.

## 8. Selfie capture findings

Capture waits for `videoWidth`, scales the long edge to at most 960 pixels, and encodes JPEG at 0.82. The preview is mirrored with CSS. The stored frame is the unmirrored video frame. Empty frames are rejected in the browser before upload, and `assertImage` rejects buffers under 800 bytes or over 1.5 MB that are not JPEG, PNG, or WebP. A live capture was **NOT TESTED**.

## 9. FaceDetector compatibility findings

**FIXED** for the silent bypass. `requireFacePresence` defaults to false in `src/lib/defaults.ts`. When it is true, capture now stops if `FaceDetector` is missing, throws, or finds no face. The capture button is disabled when the browser cannot run the required check. When the setting is false, the check is skipped and the punch is not described as face-verified. Unit tests cover those branches. A browser with and without `FaceDetector` was **NOT TESTED**.

## 10. Face verification limitations

`FACE_VERIFICATION_PROVIDER=http` plus an allowed HTTPS URL is the only identity and liveness path. Otherwise the server stores the selfie as `unverified` and says it is not an identity match. `FaceDetector` only answers whether a face shape was found. This phase did not call an external provider and does not claim recognition or liveness.

## 11. Check-in verification

Source: the transaction writes `checkInAt: FieldValue.serverTimestamp()` and returns success only after commit and `finalizeRecord`. The kiosk shows success only after that JSON, or after a follow-up lookup shows the server moved past check-in. No check-in was committed. **NOT TESTED**.

## 12. Check-out verification

Source: check-out requires an open check-in on the selected attendance document, writes `checkOutAt` with a server timestamp, and `workedMinutes` clamps a reversed interval to zero. An overnight duration of 22:00 to 06:00 with a 30 minute break is 450 minutes in the unit test (**PASS** for that calculation). A server check-out was **NOT TESTED**.

## 13. Duplicate punch prevention

The transaction treats the same `requestId` as a replay and rejects a second check-in or a second check-out once both timestamps exist. The button is disabled while `busy` is true. A lost response now keeps the same request id and looks the employee up before telling the operator to start over. `punchAlreadyRecorded` unit tests passed. Two concurrent Firestore transactions were **NOT TESTED**. Java is not available for the emulator, and this phase did not install it.

## 14. Server timestamp verification

Normal punches use `FieldValue.serverTimestamp()`. The attendance date comes from `companyBusinessDate` on the server. Client-supplied timestamps are not the punch clock. Manual HR correction still accepts a clock time and converts it with `zonedDateTimeToUtc`. A device with a wrong clock was **NOT TESTED**.

## 15. Timezone verification

Calculations in the unit tests use `Asia/Kolkata`. 2026-11-30T03:40:00Z is 09:10 and is not late for a 09:00 shift with 10 minutes of grace. 03:41:00Z is 1 minute late. Display on the kiosk uses the company timezone from settings, falling back to `Asia/Kolkata` only for the clock label. The live company document was not read.

## 16. Shift integration

`loadShift` uses the assignment effective on that date, then the employee shift, then office hours. `finalizeRecord` classifies with that shift. Historical rows keep the shift id written at punch time. Retroactive reclassification was not added. Assignment lookup against Firestore was **NOT TESTED**.

## 17. Overnight shift verification

`punchAttendanceDate` keeps yesterday when the shift crosses midnight, today has no check-in, and yesterday is still open. It uses today when today already has a check-in or the shift does not cross midnight. Unit cases include 2026-12-01 → 2026-11-30 and 2027-01-01 → 2026-12-31 (**PASS**). The Firestore read that feeds this function was **NOT TESTED**.

## 18. Late arrival and early departure verification

Grace boundary: 0 minutes at 09:10 and 1 minute at 09:11 for a 09:00 shift with 10 minutes of grace (**PASS**). Existing tests still expect 20 late minutes at 09:30 and 50 early minutes for a 17:00 departure against an 18:00 end. No new penalty amounts were added.

## 19. Working hours verification

`workedMinutes` is check-out minus check-in, minus break, and never negative. A same-day short punch remains `absent` when worked time is under the half-day floor. An open session has null work minutes and zero early minutes. Those existing tests still pass. Break entry and a new overtime module were not added.

## 20. Missing checkout behavior

`classify` returns `incomplete` when a record is `openSession` and the shift has ended or the date is before today. The next overnight punch stays on the open document instead of opening a new day. No checkout time is invented. Payroll treatment of an open record was not executed. **NOT TESTED** on stored rows.

## 21. Holiday and weekly off integration

A punch on a weekly off sets `onWeeklyOff` and does not apply late or early marks. A holiday with no punch is `holiday` on the dashboard and a paid holiday in payroll when policy says so. A punch on that holiday is stored with the normal present/late status. Payroll still returns the holiday credit first and does not also pay the punch. This phase did not change that rule.

## 22. Leave integration

Approved full-day leave is skipped by payroll before the attendance record is read, so a punch does not add a second paid or unpaid day. The dashboard shows the punch status when a record exists, and `on_leave` only when no record exists. Pending, rejected, and cancelled leave were not executed. Leave rows were not modified.

## 23. Attendance evidence consistency

The punch uploads first, then commits Firestore. If the transaction throws, `discardUnreferencedEvidence` deletes the new object only when the attendance document does not reference that path. After a successful commit the same helper sees the path and keeps the file. Storage and Firestore are not one transaction. A forced upload failure was **NOT TESTED**.

## 24. Attendance evidence privacy

Evidence routes require HR or super admin. Signed read URLs expire in 10 minutes. The kiosk lookup no longer returns storage paths. Client Storage rules from Fix 02 still deny client writes; they were not redeployed and the emulator was not run. Cross-employee download was **NOT TESTED**.

## 25. Network failure recovery

**FIXED** in the client for a lost punch response. Timeout and abort now call lookup again. Success is shown only when the next action has moved past the action that was sent. The confirmation says the first response was lost and does not claim a face match. If lookup still shows the old action, the message says the punch was not confirmed and the same employee should be looked up before another capture. Offline `navigator.onLine === false` still refuses the request. A dropped network was **NOT TESTED** in a browser.

## 26. Offline behavior

The service worker does not cache `/api` or navigations. Navigations that fail fall back to `offline.html`. The kiosk does not queue a punch or store the selfie in localStorage. Offline submission remains unsupported. Service-worker runtime behavior was **NOT TESTED** in this phase.

## 27. Kiosk automatic reset

Success resets after 5 seconds. Other non-welcome phases reset after `kioskIdleSeconds` (15–180, default 60). Reset clears the code, name, photo, result, and request id. The camera component unmounts when the phase leaves `camera`, which stops the tracks. The idle timer and the 5 second timer were **NOT TESTED** in a browser.

## 28. Kiosk UI/UX improvements

The lost-response message no longer says to try the same punch again. The required face check explains that it is not an identity match, and the capture control is disabled when the browser cannot run a required check. The existing dark gate layout, large keypad, and 64px actions were kept. Unrelated pages were not redesigned.

## 29. Mobile and tablet verification

Widths 320, 360, 390, 412, 768, and 1024 were **NOT TESTED**. The automated browser had no kiosk session, so the terminal UI never rendered. Source layout uses `overflow-x-hidden`, `max-w-5xl`, safe-area bottom padding, and shorter keypad rows in landscape. That is not a viewport test.

## 30. PWA verification

`src/app/manifest.ts` starts at `/login`, `display: standalone`, with the existing 192 and 512 icons. The kiosk page still registers `/sw.js`. Install, update, and standalone launch were **NOT TESTED**.

## 31. Android lockdown limitations

`docs/ANDROID-KIOSK.md` already states that the page cannot lock Android. Full screen is a browser request only. Screen pinning, Android Enterprise lock task, and a kiosk browser remain external options. No native app was added. Hardware lockdown is **NOT APPLICABLE** to this web app and was **NOT TESTED**.

## 32. HR attendance register verification

`/api/attendance` filters by date, department, and status and caps at 500 rows. The admin pages were not opened against live data. **NOT TESTED**.

## 33. Employee attendance portal verification

The employee page calls `/api/attendance` without an employee id. The server forces the signed-in employee id. Another employee's id in the query is ignored for that role. This was read from source and **NOT TESTED** with two accounts.

## 34. Attendance correction verification

`POST /api/attendance/correct` requires an HR role. There is no separate employee correction queue in the API tree. Approval, rejection, and a finalized payroll lock were **NOT TESTED**. Original photo fields are copied forward on correction rather than deleted.

## 35. Reports and exports verification

The employee page can request `/api/portal/attendance/export` for CSV or PDF after a date range is chosen. No export file was generated. **NOT TESTED**.

## 36. Payroll attendance integration

`creditPayrollDay` still applies holiday, weekly off, then leave, then the attendance status. This phase did not change statutory calculations. A payroll run was not executed. Detailed payroll checks remain for Fix 06. The overnight and late helpers that payroll shares were unit-tested.

## 37. Audit log verification

Source writes `attendance.check_in`, `attendance.check_out`, `attendance.rejected`, `attendance.evidence_cleanup_failed`, `kiosk.create`, and `kiosk.enable` / `kiosk.disable`. Audit documents were not read or written. Selfies and device keys are not part of those summaries. **NOT TESTED**.

## 38. Confirmed bugs

1. Required face-in-frame validation was skipped when `FaceDetector` was missing, and a detector exception was ignored.
2. A timed-out punch told the operator to try again without checking whether the server had already committed it.
3. Lookup JSON included the device record and the full attendance document.

## 39. Implemented fixes

1. `facePresenceResult` rejects a required check when the detector is missing, throws, or finds no face.
2. After a timeout or abort, the kiosk looks the employee up again and confirms only if the server action has advanced.
3. Lookup returns the display fields and the two punch times.
4. `punchAttendanceDate` is the shared rule for an open overnight shift, including month-end and year-end dates.

## 40. Files modified

- `src/lib/kiosk-flow.ts`
- `src/lib/attendance-flow.test.ts`
- `src/lib/attendance-calc.ts`
- `src/lib/server/timekeeping.ts`
- `src/components/kiosk-camera.tsx`
- `src/app/kiosk/page.tsx`
- `docs/ANDROID-KIOSK.md`
- `FIX_05_ATTENDANCE_KIOSK_REPORT.md`

## 41. Automated attendance test results

`npx vitest run src/lib/attendance-flow.test.ts src/lib/payroll-math.test.ts` — exit 0. 2 files, 22 tests passed. Started 14:08:58 local.

`npm test` — exit 0. Vitest 4.1.12. 22 files passed, 1 skipped (`security-rules`, emulator hosts are not set). 85 passed, 10 skipped. Duration 5.96s. Ended 2026-12-03T08:39:15.898Z.

The skipped file is the Firestore and Storage rules suite. It did not run. Emulator punch tests were **BLOCKED** because this phase did not start the Firebase emulators.

## 42. Browser end-to-end test results

The automation browser opened `http://localhost:3000/kiosk` and landed on `http://localhost:3000/login?next=%2Fkiosk`. The login form rendered. No credentials were entered. Pairing, lookup, capture, check-in, check-out, reset, and the HR register were **NOT TESTED**.

## 43. Simulated camera test results

**NOT TESTED**. No fake camera stream was injected. The face-presence branches were unit-tested without a video element.

## 44. Physical Android device test results

**NOT TESTED**. No phone or tablet was connected. No HTTPS tunnel was opened.

## 45. Performance measurements

**NOT TESTED**. No lookup, upload, or punch was timed.

## 46. TypeScript results

`npx tsc --noEmit` — exit 0. Completed in 7206 ms after the final lookup cleanup.

## 47. ESLint results

`npm run lint` — exit 0. 0 errors, 4 warnings, all existing `@next/next/no-img-element` on `src/app/admin/attendance/[employeeId]/page.tsx` and `src/components/ui.tsx`. Elapsed 13375 ms. Ended 2026-12-03T08:40:19.884Z. An earlier lint in this phase also warned that `device` was unused in lookup; that binding was removed and this lint run does not report it.

## 48. Unit test results

See section 41. 85 passed, 10 skipped, exit 0.

## 49. Production build results

`npx next build` — exit 0. Next.js 16.4.6. Elapsed 76136 ms. Ended 2026-12-03T08:41:22.843Z. The build was not deployed and was not started as a server for a punch.

## 50. Remaining blockers

- No physical camera or Android device test.
- No committed check-in or check-out, so duplicate protection inside Firestore is unproven in this phase.
- Firebase emulators were not run.
- `requireFacePresence` still depends on Chromium `FaceDetector`. Browsers without it cannot punch while that company setting is on.
- Identity and liveness still require an approved HTTPS provider. None was configured or called here.
- A browser PWA still cannot lock the Android device.
- Dashboard classification and payroll credit still disagree when a punch exists on a holiday, weekly off, or approved leave day. Left unchanged on purpose.

## 51. Required administrator actions

- Mount the terminal on HTTPS. A private HTTP address will not open the camera.
- Pair a device key from Kiosk devices. Disabling that device stops further punches.
- Leave `requireFacePresence` off unless the gate browser is Chrome and a failed face-in-frame check should block the punch. That check is not recognition.
- Do not describe the selfie as a biometric match unless `FACE_VERIFICATION_PROVIDER` and an allowed `FACE_VERIFICATION_URL` are configured and reviewed.
- For a locked entrance tablet, use Android Enterprise lock task or a kiosk browser, as `docs/ANDROID-KIOSK.md` describes.
- Run one supervised check-in and check-out on the real gate device before relying on this build. This phase did not do that.

## 52. Manual physical-device testing checklist

Use an isolated test employee, not a production attendance history, if a later phase is allowed to write.

- Open the site on HTTPS, not plain HTTP on the LAN.
- Install the PWA and confirm it opens at login, then the kiosk.
- Sign in with the kiosk account and pair the device key.
- Refresh and confirm the device stays paired without putting the key in page storage.
- Disable the device and confirm the next lookup is rejected.
- Enter a valid employee code and confirm only name, code, department, designation, and shift are shown.
- Enter an unknown code and an inactive code.
- Deny camera permission and confirm the terminal leaves the loading state with a recovery message.
- Allow the camera and confirm the front camera preview.
- Capture, retake, and cancel.
- Check in and confirm the attendance document and the private evidence object only after the success screen.
- Confirm the welcome screen returns and the previous name and photo are gone.
- Check out and confirm one open record was updated, including a night shift that crosses midnight.
- Turn the network off during submit and confirm there is no success screen.
- Restore the network and look the employee up before punching again.
- Rotate portrait and landscape at 360px and 768px widths.
- Background the app, lock the screen, and reopen it. Confirm the camera is not left running and the session still requires the kiosk login.
- Sign in as HR and confirm the register row. Sign in as the employee and confirm only that employee's row.

## 53. Final attendance and kiosk readiness status

**NOT READY** for unverified gate use. The three code defects above are **FIXED** and covered by unit tests. Check-in, check-out, the camera, and Android hardware are **NOT TESTED**. Offline punch remains unsupported. Face recognition and liveness are **NEEDS CONFIGURATION** and were not claimed. Android lockdown is outside this web application.
