# FIX 03 — Database Transaction Safety, Data Integrity, and Audit Consistency

Date: 3 December 2026  
Application: auren-hrms (RK Life Care HRMS)  
Project directory: `d:\SOFTWARE DEVELOPMENT\Attandance`  
Scope: concurrent writes, duplicate submissions, partial updates, and audit consistency. No new business module. No production data change. No deploy.

Status words: PASS, FIXED, FAIL, BLOCKED, NEEDS CONFIGURATION, NOT TESTED, NOT APPLICABLE.

## 1. Executive summary

Finding B1 is real in the current source. `applyLeave` used to read existing leave and the balance, then write the request in a later step. Two overlapping requests could both pass. The check now runs inside a Firestore transaction that also writes `leaveGates/{employeeId}`. A query alone cannot serialize two new documents, so both attempts must touch that shared gate. Balance is still reserved at request time and deducted only on approval.

The admission rule was executed under a two-reader barrier in Vitest. One request commits and the other is rejected. The Firestore transaction itself was not executed. Java is not installed, so the Firebase emulators did not start. Under the rule that B1 is not FIXED until the database transaction is shown under contention, B1 is **not marked FIXED**.

Leave decisions, payroll status changes, and payroll adjustments now write their audit document in the same transaction as the business change. A payroll calculation takes a short claim so two runs do not interleave batches. A repeated finalize can finish record-status updates without a second status change. A punch that fails after the selfie upload deletes only that attempt's object when the attendance document does not reference it. Employee and staff creation still remove the authentication user they just created if the Firestore batch fails, and they now surface a clear error if that removal fails.

No production records were read or repaired. Historical cleanliness is **NOT TESTED**.

## 2. Existing database architecture

Firestore is accessed from the server with the Firebase Admin SDK. Client writes stay denied. There are no `"use server"` actions. Business dates use the company timezone from settings, with `Asia/Kolkata` as the code default when settings have not supplied one (`COMPANY_TIMEZONE` in `.env.example`).

Firestore transactions cannot include Firebase Authentication, Storage uploads, email, or notifications. Those stay outside the transaction. Notifications keep their existing `dedupeKey` and are not sent from inside a transaction callback.

`leaveGates/{employeeId}` is a coordination document. It stores a revision number. Clients cannot read or write it: `firestore.rules` now matches it with `allow read, write: if false`. That rule is local and was not deployed. Admin SDK access does not depend on the deploy.

## 3. Complete business write inventory

Writes live in `src/lib/server/*` and a few route files. This inventory is from reading the high-risk operations and counting `runTransaction` call sites. It is not a line-by-line listing of every `set`, `update`, `add`, and `delete`.

| Module | File | Operation | Transaction | Main risk found |
| --- | --- | --- | --- | --- |
| Leave apply | `timekeeping.ts` `applyLeave` | Creates `leaveApplications`, bumps `leaveGates` | Yes, after this fix | B1. Overlap and reserved balance were outside the write |
| Leave decision | `timekeeping.ts` `decideLeave` | Updates the request and `leaveBalances` on approve or cancel of approved paid leave | Already yes | Repeated approve of the same status could 409 after a lost response. Balance was already applied once |
| Leave balance edit | `api/leave-balances/route.ts` POST | Sets allocated amount and appends an adjustment | Yes | Audit write stays after the transaction |
| Attendance punch | `timekeeping.ts` `punchKiosk` | One attendance doc per employee and date | Yes | Selfie upload cannot join the transaction. A lost response can upload a second object |
| Attendance correction | `timekeeping.ts` `correctAttendance` | Overwrites the attendance doc, then adds `attendanceCorrections` | No | Two HR corrections can interleave. History is a separate add |
| Employee code | `people.ts` `nextEmployeeCode` | Increments `counters/employee`, then checks `employees` | Counter only | Concurrent creates receive different sequence values. The employee-code query is outside the transaction |
| Employee create | `people.ts` `createEmployee` | Auth user, then a batch of employee, user, and opening balance | Batch after Auth | Auth and Firestore are not one transaction. Compensation deletes only the user this call created |
| Payroll calculate | `payroll.ts` `calculatePayroll` | Upserts `payrollRecords/{employeeId}_{period}` in batches of 400 | Claim on `payrollRuns/{period}` | Two calculations could interleave batches. Document ids are stable, so this overwrites rather than inserting a second row |
| Payroll status | `payroll.ts` `setRunStatus` | Run document, then record status fields | Run document | Record updates are chunked and are not one atomic unit with the run |
| Payroll adjust | `payroll.ts` `adjustPayroll` | One record | Yes | Locked `FINALIZED` and `PAID` records are rejected |
| Assets | `assets.ts` `allocateAsset` | Allocation plus asset status | Yes | The shared asset document serializes two allocations. Audit is after the commit and errors are swallowed |
| Expenses | `expenses.ts` | Approval and payment records | Yes for the decision and the payment insert | Audit after commit is swallowed |
| Exit | `exit.ts` `decideResignation` | Request plus approval row | Yes | Audit after commit is swallowed. Login is not deleted |
| Recruitment, performance, helpdesk, training | matching server files | Counters and selected state changes | Some | Activity and audit writes use `.catch(() => undefined)` |
| Notifications | `notify.ts` | `notifications` | No | Sent after the business commit. Failures on leave and punch are swallowed so they do not repeat the business write |

Server timestamps (`FieldValue.serverTimestamp`) are the punch clock. Manual corrections use `zonedDateTimeToUtc` with the company timezone and record the actor, reason, and previous values.

## 4. Existing transaction inventory

`runTransaction` call sites after this change: payroll 4, timekeeping 3, assets 6, training 3, expenses 3, exit 2, performance 2, recruitment 2, people 1, helpdesk 1, leave-balances route 1.

Reads in the leave and payroll transactions happen before writes. Audit staging is a `set` on a new `auditLogs` document inside the callback, so a retry does not commit the failed attempt. Notifications, Storage uploads, and Authentication calls are outside the callback.

Payroll calculation writes are chunked at 400 documents. Those batches are not globally atomic. The claim only stops a second calculation from starting while the first claim is fresh.

## 5. Finding B1 root cause

`applyLeave` loaded `leaveApplications` for the employee and the balance document, decided there was no overlap and enough remaining balance, then called `ref.set` later. Nothing both requests had to write was read inside one transaction. Firestore does not lock a query against documents that do not exist yet. Both requests could create a pending row for the same dates, and both could pass the reserved-balance check.

Rejected and cancelled requests do not block dates. Pending, approved, and `info_requested` requests do. Pending and `info_requested` days of the same type count as reserved. `used` increases only when a paid request is approved, and decreases when that approved request is cancelled. That accounting was left as it is.

## 6. Leave concurrency remediation

`src/lib/leave-admission.ts` holds the pure rule. `applyLeave` calls it inside `runTransaction` after reading:

- `leaveGates/{employeeId}`
- `leaveBalances/{employeeId}`
- every `leaveApplications` document with that `employeeId`

On success the transaction creates the request, increments the gate revision, and stages `leave.apply`. A repeated `clientRequestId` for the same employee returns the existing id and does not write again or notify again. The employee leave page already sends `crypto.randomUUID()` as `clientRequestId` and now disables the submit button while the request is in flight. The button is not the integrity control.

The same-status approve, reject, or cancel returns the saved request and does not change the balance again.

## 7. Leave balance integrity findings

| Check | Result |
| --- | --- |
| When balance is deducted | On approval, for paid types (`deductsBalance`) |
| When it is reserved | At submission, by counting pending and `info_requested` days. The balance document is not reduced yet |
| Refund | Once, when an approved paid request is cancelled, inside the same transaction |
| Negative balance | Approval throws 409 when remaining is below the request. Cancel uses `Math.max(0, used - days)` |
| Manual allowance edit | HR transaction on `leaveBalances`. It does not change `used` |
| Year opening | `ensureBalance` still runs before the transaction so a missing year document exists. The transaction re-reads the balance |

Concurrent over-reservation is what the gate is for. It was not executed against Firestore.

## 8. Employee ID uniqueness findings

`nextEmployeeCode` increments `counters/employee` inside a transaction, formats `PREFIX-0001`, then queries `employees` for that code. A collision retries, up to 20 times, without resetting the counter. Two concurrent creates cannot take the same counter value. The follow-up query is not inside the transaction, so a code typed onto another document between the increment and the employee write can still collide. No manual code field is allocated in `createEmployee`; the server assigns the code. Existing employees were not renumbered. Uniqueness against live data is **NOT TESTED**.

## 9. Employee account mapping findings

`createEmployee` links `employees.authUid` and `users/{uid}.employeeId` in one batch after `createUser`. If the batch fails, only that new uid is deleted. If the delete fails, the API returns 500 and tells the administrator to disable that login before retrying. A pre-existing account is not deleted. Duplicate email is rejected before create. No production mapping scan was run.

## 10. Attendance transaction findings

`punchKiosk` re-reads the attendance document inside a transaction. A second check-in, a check-out before check-in, and a punch after both times exist are rejected. The same `requestId` returns the saved punch. Times written on that path are server timestamps. The company business date and shift come from server settings, not from the device clock. `requireDevice` still rejects a disabled kiosk before the write.

## 11. Duplicate submission findings

| Operation | Behavior |
| --- | --- |
| Leave with the same `clientRequestId` | Returns the first request |
| Leave with a new id and overlapping dates | Second transaction must fail the admission rule |
| Punch with the same `requestId` | Returns the first punch |
| Punch without that id after completion | 409 |
| Payroll finalize repeated | `payrollStatusStep` returns `resume` and only restamps record status |
| Payroll calculate while one is running | 409 for 10 minutes, then a stale claim can be taken |
| Expense payment | Transaction rejects an existing payment document |
| Asset allocation | Second attempt sees the asset status inside the retried transaction |

These rows are from source inspection plus the pure tests in section 24. They are not HTTP concurrency runs.

## 12. Attendance evidence consistency findings

Order today: validate device and employee, upload the selfie to `attendance-evidence/{employeeId}/{date}/{check-in|check-out}/{timestamp}.jpg`, then commit the attendance transaction. Storage and Firestore cannot share a transaction.

If the transaction throws, or if it commits as a replay that did not store this path, the server deletes that path only when `checkInPhotoPath` and `checkOutPhotoPath` are different. A failed delete writes `attendance.evidence_cleanup_failed` when it can. It does not scan or delete historical objects. A committed punch keeps its file.

## 13. Payroll transaction findings

`payrollRecords` ids are `{employeeId}_{period}`, so a second calculation replaces the draft row instead of inserting another liability. Finalized and paid runs are refused by `payrollCalculationClaim`. Approved and pending runs must be reopened before calculation. `adjustPayroll` refuses `FINALIZED` and `PAID`.

`setRunStatus` used to move the run, then update every record, then audit. A crash after the run update left records behind, and the retry received 409. A retry whose status is already the target now skips a second transition and still writes the record status field. Amounts are not recalculated on that path. The audit row for a real transition is in the run transaction. The record updates remain chunked and are not atomic with the run.

## 14. Existing module integrity findings

Source inspection only. No module concurrency test was executed.

- Assets: allocation of a non-shared asset updates the asset document in the same transaction as the allocation. Shared assets are allowed by `shared === true`.
- Expenses: a decision checks status and stage inside a transaction. Payment insert fails if the payment document exists.
- Exit: resignation decision checks status inside a transaction. Completion does not delete the employee account on the path that was read.
- Helpdesk, training, recruitment, and performance keep their existing duplicate and state checks. Their audit writers still swallow errors.
- Holiday, shift, and reference deletes were not given new cascade behavior.

## 15. Audit log consistency findings

`stageAudit` writes one `auditLogs` document with the same scrubbed shape as `audit()`. Leave apply, leave decisions, payroll status transitions, and payroll adjustments use it inside the business transaction. A retried callback does not leave an extra committed audit row.

These still call `audit()` after the business commit, or swallow the error:

- Attendance punch and correction
- Employee create and update
- Payroll calculate
- Leave balance adjustment
- Assets, expenses, exit, helpdesk, training, performance, and recruitment helpers that end in `.catch(() => undefined)`

A swallowed audit does not roll back the business write. That is unchanged for those modules. Required leave and payroll-status audits now fail the transaction instead of committing the business row alone.

`scrubAudit` still drops password, token, secret, credential, device key, bank, Aadhaar, and download URL field names. Punch selfies are not copied into the audit summary.

## 16. Notification consistency findings

Leave approval, rejection, and new requests notify only after the transaction commits, and only when this attempt created or changed the record. An idempotent replay does not notify again. Notification failures are still caught so they do not cause a second leave or punch. Payroll payslip notices still use `dedupeKey: payslip:{recordId}`. No notification is sent from inside a transaction callback.

## 17. Idempotency implementation details

No new collection or product area was added.

- Leave: existing `clientRequestId`, compared inside the transaction, scoped by `employeeId`. A different payload with the same key returns the first request and does not apply the new dates. That matches the previous replay behavior.
- Punch: existing `punchRequestId` inside the attendance transaction.
- Payroll status: same target status is a resume, not a second transition.
- Keys are not expired by this change. Leave and punch keys live on the business document.

## 18. Cross-service failure recovery

| Failure | Recovery |
| --- | --- |
| Auth user created, employee batch fails, delete succeeds | The new user is removed. The error from the batch is returned |
| Auth user created, employee batch fails, delete fails | 500. Administrator must disable that login. No other user is deleted |
| Selfie uploaded, attendance transaction fails | That object is deleted if the attendance document does not reference it |
| Transaction commits, HTTP response is lost, client retries with the same leave or punch key | The first document is returned. An extra selfie from the retry is deleted if it is not the stored path |
| Payroll calculation throws after the claim | The claim is cleared only when `calculationNonce` is still this attempt |
| Audit service outside Firestore | Not applicable. Audit rows are Firestore documents |

There is no background worker for permanently pending events. Leave and payroll-status audits are in the same commit as the change, so they are not left pending.

## 19. Required Firestore indexes

The new leave transaction queries `leaveApplications` where `employeeId` is equal to one value. That is a single-field query and does not need a new composite index. `firestore.indexes.json` was not changed. No index deploy is required for this fix.

## 20. Historical data integrity findings

No production query was run. Duplicate employee codes, overlapping leave, wrong balances, duplicate payroll rows, missing selfies, and orphaned files in `rk-attandance` are **NOT TESTED**. This report does not say those records are clean.

## 21. Proposed historical repair actions

Do not run a repair from this change. If an administrator later authorizes a read-only pass, the useful checks are:

- More than one `employees` document with the same `employeeCode`
- More than one active `leaveApplications` row for the same employee with overlapping dates
- `leaveBalances.used` that does not match approved paid days minus cancelled refunds
- Two `payrollRecords` for the same employee and period (the id pattern makes this unlikely)
- `payrollRuns.status` of `FINALIZED` or `PAID` with records still on an earlier status
- Attendance photo paths whose objects are missing
- Storage objects under `attendance-evidence` with no attendance reference

Any repair needs a backup, a dry run, and a separate approval. This phase did not merge, recalculate, or delete anything.

## 22. Implemented fixes

| Item | Change |
| --- | --- |
| B1 | Overlap, reserved balance, and `clientRequestId` replay run inside a transaction with `leaveGates/{employeeId}` |
| Leave decision | Same status does not adjust balance again. Audit is in the transaction |
| Payroll calculate | Claim document fields `calculating`, `calculationNonce`, and `calculationStartedAtMs` |
| Payroll status | Resume when the run is already at the target status. Audit is in the transition transaction |
| Payroll adjust | Audit is in the adjustment transaction. Locked rows still cannot be changed |
| Punch evidence | Delete only the unreferenced object from the current attempt |
| Employee and staff create | Failed compensation is reported instead of hidden |
| Leave submit button | Disabled while the employee request is sending |

## 23. Files modified

- `src/lib/leave-admission.ts` — admission rule
- `src/lib/leave-admission.test.ts` — overlap, replay, contention barrier, payroll lock
- `src/lib/payroll-lock.ts` — calculation claim and status step
- `src/lib/server/timekeeping.ts` — leave transaction, decision audit, evidence cleanup
- `src/lib/server/audit.ts` — `stageAudit`
- `src/lib/server/payroll.ts` — calculation claim, status resume, adjustment audit
- `src/lib/server/people.ts` — create compensation errors
- `src/app/employee/leaves/page.tsx` — submit button state
- `firestore.rules` — explicit deny for `leaveGates`
- `FIX_03_DATABASE_INTEGRITY_REPORT.md` — this report

## 24. Concurrency test results

Command: `npm test` (`vitest run`, Vitest 4.1.12)  
Exit code: 0  
Test files: 20 passed, 1 skipped (21)  
Tests: 74 passed, 10 skipped (84)  
Duration: 1.49s  
Ended: 2026-12-03T07:36:24.703Z

The skipped file is `src/lib/security-rules.test.ts`, because `FIRESTORE_EMULATOR_HOST` and `FIREBASE_STORAGE_EMULATOR_HOST` are unset. That is the same skip as Fix 02.

An earlier full run in this phase exited 1. One new assertion expected a one-day request to pass while one casual day was already pending and only one day remained. That contradicts the existing reservation rule. The assertion was corrected to give the first request two days of remaining balance. The suite above is the run after that correction. The contention test was already passing in the failed run.

The contention test starts two readers against an empty store, releases them together, and lets the shared revision reject the second overlapping write. It passed. It does not open a Firestore connection.

`npm run test:rules` was not re-run. Fix 02 already recorded exit 1: `Could not spawn java -version`. Java is still absent. Firestore and Storage emulator tests remain **BLOCKED**.

## 25. Failure injection test results

| Scenario | How it was tested | Status |
| --- | --- | --- |
| Two leave reads before either write | Vitest barrier in `leave-admission.test.ts` | PASS |
| Same leave client key | Unit assertion | PASS |
| Payroll claim while `calculating` is fresh, and after 10 minutes | Unit assertion | PASS |
| Finalize when the run is already `FINALIZED` | `payrollStatusStep` unit assertion | PASS |
| Firestore transaction abort, Storage failure, lost HTTP response, audit outage | Not injected against Firestore or Storage | NOT TESTED |

## 26. Security regression test results

`firestore.rules` gained a deny rule for `leaveGates`. It does not grant any new read or write. Role checks on leave, payroll, punch, and employee create were not removed.

The Fix 02 rules suite did not execute. Status: **BLOCKED** (no Java). Existing unit tests, which include audit scrubbing, passed in the suite above.

## 27. TypeScript results

Command: `npx tsc --noEmit`  
Exit code: 0  
Elapsed: 186082 ms  
Ended: 2026-12-03T07:36:01.139Z  
Status: **PASS**

## 28. ESLint results

Command: `npm run lint`  
Exit code: 0  
Errors: 0  
Warnings: 4, all `@next/next/no-img-element`  
Elapsed: 114605 ms  
Ended: 2026-12-03T07:34:49.433Z  
Status: **PASS**

Warning locations are unchanged: `src/app/admin/attendance/[employeeId]/page.tsx` line 174, and `src/components/ui.tsx` lines 117, 196, and 202.

## 29. Existing unit test results

See section 24. Previous 69 tests are still present. Five tests were added. None of the older tests were removed or skipped to obtain the pass. The rules file remains skipped for lack of emulator hosts.

## 30. Production build results

Command: `npx next build`  
Next.js 16.4.6  
Exit code: 0  
Elapsed: 273307 ms  
Ended: 2026-12-03T07:40:55.774Z  
Status: **PASS**

The build loaded `.env.local`. Values from that file are not included here.

## 31. Before-and-after integrity comparison

| Area | Before | After | Evidence |
| --- | --- | --- | --- |
| Leave overlap | Read, then a separate write | Check and insert in one transaction with `leaveGates` | Source. Rule test PASS. Firestore NOT TESTED |
| Leave balance | Deduct on approval inside a transaction | Same. Replay of the same decision does not deduct again | Source |
| Employee codes | Counter transaction plus a later query | Unchanged | Source |
| Employee mapping | Auth create, batch, delete user on batch failure | Delete failure is now a 500 instead of a hidden failure | Source |
| Attendance punch | Transaction on the day document | Same, plus cleanup of an unreferenced selfie from this attempt | Source. NOT TESTED against Storage |
| Payroll duplicates | Stable document ids, no calculation claim | Claim blocks a second run for 10 minutes | Unit test of the claim rule. Firestore NOT TESTED |
| Finalized payroll | Status transaction refused locked runs and adjustments | Same, plus a resume path that does not change amounts | Unit test of the status step |
| Asset, expense, exit | Already transactional on the state change | Unchanged | Source |
| Leave and payroll-status audit | Separate write after commit | Same transaction as the business document | Source. NOT TESTED against Firestore |
| Other module audits | Errors swallowed | Unchanged | Source |
| Notifications | After commit, deduped, failures swallowed | Leave replay no longer sends a second notice | Source |
| Historical scan | Not done | Not done | NOT TESTED |
| Emulator concurrency | Not run | Not run | BLOCKED |

## 32. Remaining blockers

| Item | Status |
| --- | --- |
| Java runtime missing | BLOCKED. Firestore transaction tests and Fix 02 rules tests cannot run |
| `leaveGates` rule not deployed | NEEDS CONFIGURATION. Admin SDK works without the deploy. A client still cannot read an unmatched or denied collection |
| Live duplicate and balance inspection | NOT TESTED. Needs an authorized read-only pass |
| Attendance correction versus its history row | Not atomic. Left in place because `finalizeRecord` recalculates the day outside the write |
| Module audit `.catch` | Still best-effort for assets, expenses, exit, helpdesk, training, recruitment, and performance |
| Payroll record status versus the run document | Still two steps. Resume covers a retry. It is not one atomic batch for a large month |
| Stale payroll claim | After 10 minutes a second calculation may start. Do not treat that window as a global lock |

## 33. Required administrator decisions

1. Install a JRE and run the leave transaction against the emulator project `demo-hrms` before treating B1 as closed in production.
2. Deploy `firestore.rules` only after comparing it with the live rules. The new match is a deny for `leaveGates`. Do not deploy it as part of an unapproved rules push.
3. Do not scan or repair production leave, payroll, or Storage until a separate approval names the checks in section 21.
4. If an employee create returns the new 500, disable the login that was just attempted before retrying. Do not delete an older account to compensate.

## 34. Final status of B1

**Not FIXED.**

The race is repaired in `applyLeave`, and the admission rule passed a two-reader contention test (section 24). The Firestore transaction was not run, because the emulator cannot start without Java. Section 55 of the request forbids marking B1 FIXED on the code change alone.

## 35. Final audit log consistency status

**Partial. Not a full PASS.**

Leave apply, leave decisions, payroll status changes, and payroll adjustments commit the audit row with the business write. That path was typechecked and covered by the pure status tests. It was not executed on Firestore.

Punch, correction, employee, payroll calculate, and the later modules still audit after the commit or swallow the audit error. Those events can be missing when the business row exists. Historical logs were not rewritten and were not checked for gaps.
