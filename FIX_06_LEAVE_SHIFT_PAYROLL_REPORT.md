# Fix 06 — Leave, Shift, Holiday, and Payroll Accuracy

Date: 2026-12-03. Application: auren-hrms. No production employee, leave, attendance, or payroll records were changed. No salary was paid. No Firebase rules were deployed. `FIX_04_APPLICATION_SECURITY_REPORT.md` is not in the repository. `FIX_05_ATTENDANCE_KIOSK_REPORT.md` is present. Live company settings were not read from Firestore; the figures below are the code defaults and the synthetic fixtures.

## 1. Executive summary

Payroll still prorates a priced monthly structure by paid days divided by a configured divisor, then rounds each component to paise. Employer contributions stay out of net pay. Approved paid leave counts as a paid day and does not also count a punch. A draft recalculation was dropping saved payroll adjustments. That is repaired, and the new total is covered by a handwritten fixture. A company closed day that was not on the shift's weekly-off list was treated as an ordinary unpaid day. It is now a weekly off when the payroll policy pays weekly offs.

These checks did not run a payroll month in Firestore. Statutory PF, ESI, professional tax, and TDS rates are company records, not code. They are **NEEDS CONFIGURATION**. The gate is not a payroll sign-off.

## 2. Existing module architecture

Leave requests, balances, and attendance live in `src/lib/server/timekeeping.ts`. Day credits and structure pricing live in `src/lib/payroll-math.ts`. The payroll run is `calculatePayroll` in `src/lib/server/payroll.ts`. Holidays are matched by `holidayOn`. Shift choice for a date is `shiftIdOn`. Payslips are jsPDF output from the stored payroll record, not a second salary formula. Roles that can run payroll are `super_admin` and `hr_admin`. A kiosk is rejected by `payrollActor`.

## 3. Existing company policy inventory

Code defaults, not a live settings read:

- Working days Monday–Saturday (`workingDays` 1–6). Sunday is outside that list.
- Seeded shifts are off on Sunday and support an end time before the start time.
- Grace, break, half-day, and full-day minutes come from company settings and the shift.
- Leave types are data. Defaults mention casual 8, sick 8, earned 12, unpaid 0.
- Payroll basis defaults to `calendar` (days in the month). `fixed` defaults to 26 and `custom` to 30, and neither is used until the saved policy says so.
- Holidays and weekly offs count as paid unless the payroll policy turns that off.
- Unpaid leave is a leave type that does not deduct balance, when `deductUnpaidLeave` is on.
- Late and early rupee penalties and overtime are off until enabled.
- Currency default is INR. Pay day default is 7.
- There is no sandwich-leave rule.

Ambiguous choices are listed in sections 61 and 62. They were not given a new answer.

## 4. Leave type configuration findings

Leave types are Firestore documents with code, paid flag, allowance, accrual, carry-forward limit, max consecutive days, half-day, and document requirement. Saving a type is limited to HR. The live type list was **NOT TESTED**.

## 5. Leave allocation findings

`ensureBalance` grants a year once. A later read in the same year does not add the allowance again. A new year uses `openingAllocation`, which adds capped unused days for monthly and yearly accrual. Accrual `none` returns the annual allowance and does not add carry-forward. Repeated allocation against Firestore was **NOT TESTED**.

## 6. Leave balance calculation findings

Remaining balance is allocated minus used. Request time reserves pending and info-requested days of the same type inside `admitLeave`. Used days increase only when HR approves a type that deducts balance. Rejection does not change used days. Cancelling an approved deducting request subtracts the days once, and the result cannot go below zero. The same status submitted again does not change the balance. These branches were read from the transaction. They were **NOT TESTED** in Firestore.

## 7. Leave overlap verification

`admitLeave` rejects a date range that touches a pending, approved, or info-requested request. A rejected request does not block the date. The same client request id returns the original row. The in-process two-reader barrier still lets one overlapping request commit. That test passed again inside `npm test`. A Firestore transaction was **NOT TESTED**. Overlap protection is not marked verified in the database.

## 8. Leave approval verification

Only HR can approve or reject. An employee cannot review their own request. Approval of a deducting type checks the remaining balance inside the transaction and adds used days once. A second approval of the same status does not add them again. No approval was executed. **NOT TESTED** against stored requests.

## 9. Leave cancellation verification

Pending and info-requested requests cancel without a balance change. An approved request refunds deducted days. An employee can cancel an approved future request only when `employeeCanCancelApproved` is on, and cannot cancel a request that has already started. HR can. Finalized payroll is not opened or rewritten by cancellation. **NOT TESTED** on stored rows.

## 10. Paid and unpaid leave classification

`leaveCountsAsUnpaid` is true only when the payroll policy deducts unpaid leave and the leave type does not deduct balance. A full paid leave day credits one paid day and ignores a punch, including late minutes. A full unpaid leave day credits one unpaid day. A half-day paid leave plus a present punch credits one paid day. A half-day paid leave with no punch credits half paid and half unpaid. Unit tests passed. Payroll does not convert a short balance into unpaid leave by itself. The request is refused when the remaining balance is too small.

## 11. Shift configuration findings

A shift may end at or before its start. `scheduledMinutes` treats that as an overnight span. 22:00 to 06:00 with a 30 minute break is 450 minutes. That existing test passed. Invalid ranges were not submitted through the API. **NOT TESTED** as a saved shift.

## 12. Shift assignment findings

`shiftIdOn` picks the latest assignment whose effective date is on or before the attendance date, otherwise the employee shift. There is no assignment end date in the current record. A later assignment does not rewrite an old attendance document by itself. Assignment writes were **NOT TESTED**.

## 13. Overnight shift verification

The attendance date rule from Fix 05 still keeps an open overnight punch on the previous date, including month-end and year-end. Those unit tests passed with the suite. A stored night-shift punch was **NOT TESTED**. Payroll credits each calendar date on its own, so a night shift does not create a second paid day by itself.

## 14. Working hours verification

Worked minutes are checkout minus check-in, minus break, and never negative. An open session has no worked minutes and no early-departure minutes. A short day under the half-day floor is `absent`. Grace boundaries from Fix 05 still pass: 09:10 is not late and 09:11 is one minute late for a 09:00 shift with 10 minutes of grace. No new penalty was added.

## 15. Weekly off verification

**FIXED** for the payroll side. Leave duration already skips both the employee or shift weekly off and any weekday outside company working days. Payroll previously used only the employee or shift list. A Sunday closed by the company, while the shift listed Saturday, was an ordinary day. `paidWeeklyOff` now treats a company closed day as a weekly off when weekly offs are paid. The unit test covers Sunday closed by the company, Saturday on the shift, Monday as a working day, and the switch that turns weekly-off pay off. Default data still has Sunday in both places, so the default week does not change.

## 16. Holiday management findings

**FIXED** for a recurring 29 February. `holidayApplies` uses the real calendar. A 2024-02-29 rule does not match 2025-02-29 and does match 2028-02-29. The same audience cannot save the same month-day when either holiday repeats. Those unit tests passed. Creating a holiday in Firestore was **NOT TESTED**.

## 17. Salary structure findings

Components are fixed or percent, and percent can use basic or the other earnings. A missing structure produces a draft row with the error "No salary structure is effective for this month." That employee is not skipped silently. The row was not generated against a database. **NOT TESTED** as a stored run.

## 18. Salary component classification

`priceStructure` puts employer lines outside net. Basic 20000, HRA 50 percent of basic, employee PF 12 percent, and employer PF 12 percent price to gross 30000, deductions 2400, net 27600, and annual CTC 388800. That test passed. CTC is twelve times the full monthly gross plus employer cost. It is not take-home pay.

## 19. Salary effective-date verification

`structureEffectiveOn` uses the latest revision that has started by the date it is given. Payroll passes the last day of the month, so a revision on 1 December is not used for November and is used for the whole of December. There is no mid-month split. A structure that starts after the month returns no id. The unit test passed. Historical finalized rows are not recalculated while the run is locked.

## 20. Payroll calculation architecture

The server is the calculator. The browser does not recompute net pay. `assemblePayroll` is the shared proration step used by the payroll run. Day credits still come from `creditPayrollDay`.

## 21. Working-day calculation

Default basis is the number of calendar days in the month. February 2024 has 29 days and February 2026 has 28. Those lengths were counted with `eachDate` in the unit test. A fixed divisor and a custom divisor exist only when the saved policy selects them. A 26-day or 30-day rule is not assumed.

## 22. Payable-day calculation

Each date credits at most one paid day, except a half-day attendance status, which credits 0.5 and leaves the other half out of the unpaid counter. That behavior is locked by the existing test and was not changed. Paid holidays and paid weekly offs return before leave and punches, so they are not added twice. The attendance factor is `min(1, paid days / divisor)`.

## 23. LOP calculation

There is no separate loss-of-pay line in the default policy. Unpaid days lower the numerator. One unpaid day in a 30-day month on a 30000 earning is 29000. Two and a half unpaid days are 27500. Both were handwritten and the function matched them. Late and early amounts are extra deductions only when those policy switches are on. They are off by default, so a late day is not also fined.

On a fixed 26-day divisor, 30 paid days still produce factor 1. An absence does not reduce pay until paid days fall below 26. That is the current cap. It was tested and not changed. See the HR decision.

## 24. Salary proration

A joiner on 15 February 2026 has 14 service days in a 28-day month. Factor 14/28 of 30000 is 15000. The test passed. Days before joining are not labeled unpaid. They are simply absent from the numerator, and the divisor stays the full month. Separation uses the earlier of the separation date and the month end in the same way. A stored joining or separation payroll was **NOT TESTED**.

## 25. Earnings calculation

Earnings are the prorated earning lines, plus overtime when it is enabled and does not require a separate approval, plus earning adjustments. Overtime is off by default and requires approval by default, so extra attendance minutes are not paid automatically. No incentive or bonus engine was added.

## 26. Deduction calculation

Deductions are prorated deduction lines, optional late and early amounts, and deduction adjustments. The 2000 deduction fixture nets to 28000 from 30000. The employer line stays on the record and is not deducted again.

## 27. Statutory payroll configuration

Statutory rows are company data with a code, an effective date, a wage ceiling, and employee and employer rates. The latest row for a code replaces the priced component. No PF, ESI, professional-tax, or TDS rate is hardcoded. **NEEDS CONFIGURATION**. Compliance was not verified.

## 28. Applicable official references and effective dates

No official notification was applied and no rate was copied into the code. The ceiling test records only the current formula: the ceiling limits the full component, then the attendance factor is applied. Basic 40000, ceiling 15000, employee rate 12, factor 0.5 produces 900. Finance has to confirm whether the ceiling should instead limit the earned wage.

## 29. Gross salary verification

Gross in the settlement is the sum of prorated earning lines plus earning adjustments. It is not annual CTC. The reimbursement-style adjustment of 1500 raises gross from 30000 to 31500.

## 30. Net salary verification

Net is gross minus employee deductions. It is not clamped at zero. Earnings 1000 and a deduction 2500 produce net -1500. The 30000 earning, 2000 deduction, and 1500 earning adjustment produce net 29500. Payslip text prints the stored gross, deductions, and net. It does not calculate a second total.

## 31. Currency precision and rounding

Amounts use `Math.round(value * 100) / 100`. Three earnings of 10000 prorated by one third become 3333.33 each and sum to 9999.99. The one-paisa residue is visible. It was not hidden with an adjustment. No new decimal library was added.

## 32. Independent expected-value calculations

The expected numbers were written out before comparing them with `assemblePayroll`. The function was not used to invent the expected value.

| Fixture | Hand result | Test |
| --- | --- | --- |
| 30000 over 30 paid days | net 30000 | PASS |
| 30000, 29 paid days of 30 | net 29000 | PASS |
| 30000, 27.5 paid days of 30 | net 27500 | PASS |
| 30000 minus a 2000 employee deduction | net 28000 | PASS |
| That result plus a 1500 earning adjustment | gross 31500, net 29500 | PASS |
| 30000 for 14 of 28 February days | net 15000 | PASS |
| 30 paid days on a fixed divisor of 26 | factor 1 | PASS |
| 1000 minus 2500 | net -1500 | PASS |
| Ceiling case in section 28 | 900 | PASS |
| Three thirds of 10000 | 9999.99 | PASS |

## 33. Payroll generation verification

The run refuses a locked month and a month that still needs to be reopened. A missing structure is an error row. Generation itself was **NOT TESTED**.

## 34. Duplicate payroll prevention

`payrollCalculationClaim` still returns busy while a claim is younger than 10 minutes, locked for a finalized or paid run, and reopen for an approved run. Those unit tests passed. Two Firestore calculations were **NOT TESTED**. **FIXED** for draft adjustments: a recalculation keeps earning and deduction adjustments, including the reason and author fields, and includes them in the new gross and net. The amount path is unit-tested. The Firestore rewrite was **NOT TESTED**.

## 35. Payroll approval verification

Approval moves `PENDING_APPROVAL` to `APPROVED` and records the actor. A repeated status is a resume and does not append a second transition audit inside the transaction. A backward move is rejected. The pure status test passed. An approval click was **NOT TESTED**.

## 36. Payroll finalization verification

Finalization requires `APPROVED`. It notifies the employee that the payslip is ready and does not put the salary amount in the notification body. A finalized run is not recalculated. **NOT TESTED** on a run.

## 37. Historical payroll protection

`calculatePayroll` throws when the month is finalized or paid. `adjustPayroll` throws when the record status is finalized or paid. A salary revision after finalization does not reopen the month. Those guards were not executed against stored payroll. The status helper tests passed.

## 38. Payslip generation verification

The PDF reads the stored employee, period, divisor, paid days, lines, adjustments, gross, deductions, net, and amount in words. An employee can open only their own finalized or paid record. HR and super admin can open a record. A kiosk cannot. Download against a real record was **NOT TESTED**.

## 39. Payslip PDF quality

The PDF is A4 and starts a new page after the line list passes 760 points. Logo fetch failure still returns the PDF. Long-name layout, print, and a downloaded file were **NOT TESTED**. The layout was not redesigned.

## 40. Payroll reports

Summary totals come from the stored run. Department totals sum stored net amounts and skip error rows. No report was exported. **NOT TESTED**.

## 41. Payroll reconciliation

No payroll period was generated, so employee rows were not added up against a run total. The settlement function's gross and net are the sums of its own lines and adjustments. That identity passed for the fixtures. A multi-employee reconciliation is **NOT TESTED**.

## 42. Attendance-to-payroll reconciliation

Payroll reads approved leave and attendance for the month. A paid holiday or paid weekly off is credited before the punch, so a punch on that day does not add another paid day and does not add late pay. A full paid leave day does the same. The dashboard can still show the punch status. That difference was left as it was in Fix 05. No attendance register was compared with a payroll row. **NOT TESTED** on data.

## 43. Existing expense and advance integration

Approved expenses and travel advances have their own records. Payroll does not pull them in automatically. A reimbursement reaches payroll only as an earning adjustment. Duplicate recovery inside payroll was **NOT TESTED**. No expense was marked paid.

## 44. Existing exit settlement integration

Exit settlement totals payable lines minus deduction lines in `src/lib/exit.ts`. Payroll proration stops at the separation date. Settlement generation was **NOT TESTED**. No new settlement component was added.

## 45. Notification verification

Finalization notifies the employee that the payslip is ready, with a dedupe key, and does not include the amount. Leave and shift notifications were not sent. **NOT TESTED**.

## 46. Audit log verification

The code writes leave decisions, leave-type saves, payroll settings, payroll calculate, payroll status changes, and payroll adjustments inside the adjustment transaction. Audit rows were not read or written. **NOT TESTED**.

## 47. Payroll security findings

Payroll mutations require HR. Employees see their own finalized payslips. Kiosk payroll access is rejected in `payrollActor`. Firestore rules were not executed. The rules emulator is still skipped because its host variables are unset. **NOT TESTED** against the emulator or a signed-in browser.

## 48. UI/UX improvements

No payroll or leave screen was redesigned. No control was found broken by a browser pass, because that pass was not run.

## 49. Confirmed defects

1. Recalculating a draft payroll cleared adjustments that HR had already saved.
2. A weekday closed in company working days was not a paid weekly off unless the shift or employee list also named it.
3. A recurring 29 February could be treated as a holiday in a year that does not contain that day if that date string was supplied. Real month iterators do not produce it. The matcher now rejects it anyway.

## 50. Implemented fixes

1. Draft recalculation keeps the adjustment entries and includes them in gross, deductions, and net.
2. `paidWeeklyOff` unions the shift or employee weekly off with company closed days, and the payroll loop uses it.
3. `holidayApplies` refuses a recurring occurrence that is not a real calendar date.
4. A half-day leave flag counts as half a day only when the request starts and ends on the same date.
5. `assemblePayroll` is the single proration step, with the handwritten fixtures above.

## 51. Files modified

- `src/lib/payroll-math.ts`
- `src/lib/payroll-math.test.ts`
- `src/lib/holiday.ts`
- `src/lib/holiday.test.ts`
- `src/lib/server/policies.ts`
- `src/lib/server/payroll.ts`
- `FIX_06_LEAVE_SHIFT_PAYROLL_REPORT.md`

## 52. Automated calculation test results

`npm test` — exit 0. Vitest 4.1.12. 22 files passed, 1 skipped. 97 passed, 10 skipped. Duration 901 ms. Started 14:30:22 local. The skipped file is `security-rules`. The 97 count includes the handwritten payroll fixtures and the holiday leap-day test.

## 53. Integration test results

**NOT TESTED**. No synthetic employee, leave, or payroll run was written to Firestore or the emulator.

## 54. Browser test results

**NOT TESTED**. Leave, shift, holiday, salary, payroll, and payslip screens were not opened. No export was downloaded.

## 55. Concurrency test results

The existing in-process leave overlap barrier and the payroll claim helper passed inside the unit suite. Firestore concurrency was **NOT TESTED**.

## 56. TypeScript results

`npx tsc --noEmit` — exit 0. Completed in 6070 ms after the adjustment kind was narrowed. An earlier run in this phase exited 2 on that kind mismatch. The mismatch was corrected and this command passed.

## 57. ESLint results

`npm run lint` — exit 0. 0 errors, 4 warnings, all existing `@next/next/no-img-element` on the attendance detail page and `src/components/ui.tsx`. Elapsed 24908 ms. Ended 2026-12-03T09:00:04.184Z.

## 58. Unit test results

See section 52. 97 passed, 10 skipped, exit 0.

## 59. Production build results

`npx next build` — exit 0. Elapsed 32756 ms. Ended 2026-12-03T09:01:32.553Z. The build was not deployed.

## 60. Remaining blockers

- No payroll month was calculated in a database, so reconciliation of a real run is open.
- Emulator rules and payroll writes were not run.
- PF, ESI, professional tax, and TDS are not verified.
- The fixed-divisor cap can ignore absences until paid days fall below the divisor.
- Future days in an open month are still credited as paid.
- A half-day attendance status pays 0.5 and does not show the other half as unpaid.
- A mid-month salary change applies to the whole month once it is effective on the last day.
- Payslip layout was not opened.

## 61. Required HR decisions

- Should a fixed day divisor reduce pay for every unpaid day, or keep the current cap at a full month's pay?
- Should a payroll run before month end keep paying days that have not happened?
- Should the other half of a half-day attendance status appear as unpaid?
- Should a punch on a paid holiday or weekly off stay unpaid as extra wages, as it does now?
- Should a salary revision in the middle of a month be split, or keep using the structure in force on the last day?

## 62. Required Finance decisions

- Confirm the wage ceiling order. The code caps the full component, then multiplies by the attendance factor.
- Enter the applicable PF, ESI, professional tax, and TDS rows, or confirm that those amounts stay manual components.
- Confirm that a reimbursement posted as an earning adjustment belongs in gross.
- Confirm that a negative net should stay negative and not be clamped to zero.
- Confirm paise rounding per component, including the one-paisa residue on uneven splits.

## 63. Required administrator configuration

- Save the payroll basis the company actually uses. The default is calendar days, not 26.
- Save holiday and weekly-off pay flags to match the offer letters.
- Save statutory rows with effective dates if those deductions are required.
- Leave late, early, and overtime switches off until Finance sets the amounts and the approval rule.
- Do not recalculate a finalized month. Reopen is only available before finalization.

## 64. Manual UAT checklist

Use fictional employees in an isolated project.

- Grant a leave balance and submit the same paid request twice. Expect one row.
- Overlap a pending request. Expect a refusal.
- Approve once and approve again. Expect used days to rise once.
- Reject a second request. Expect no balance change.
- Cancel the approved future request. Expect the days returned once.
- Assign a Sunday-off shift and a company week that also closes Sunday. Expect one paid weekly off, not an absence.
- Add a recurring 29 February holiday and run a non-leap February. Expect no holiday credit on a non-existent day.
- Price 30000 for a full 30-day month, then for 29 paid days. Expect 30000 and 29000.
- Add a 2000 employee deduction and a 1500 earning adjustment. Expect net 29500.
- Recalculate the draft. Expect the adjustment to remain.
- Finalize the month and try to calculate again. Expect a refusal.
- Open the payslip as the employee and as a different employee. Expect only the owner to succeed.

## 65. Final payroll readiness status

**NOT READY** as a signed payroll run. The synthetic proration fixtures **PASS**. The adjustment loss and the company-closed-day gap are **FIXED** in code and covered by unit tests. Database payroll, payslip download, and statutory compliance were **NOT TESTED** or are **NEEDS CONFIGURATION**. No salary was paid.
