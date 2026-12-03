# Production UAT checklist

Application: auren-hrms 0.1.0  
Date prepared: 2026-12-03  
No box below was executed in Fix 10. Do not sign for a test that was not done. Synthetic employees only, until finance accepts a real payroll run.

## Administrator

- [ ] Sign in as super admin
- [ ] Dashboard loads company data for this environment
- [ ] Create a synthetic employee and see a new employee id
- [ ] Update that profile
- [ ] Deactivate that account and confirm sign-in fails
- [ ] Open the attendance register
- [ ] Pair a kiosk device and revoke it
- [ ] Approve and reject a synthetic leave
- [ ] Save a shift and a holiday
- [ ] Open payroll review without finalizing production pay
- [ ] Export a report the role is allowed to see
- [ ] Open audit log and confirm the test actions are listed
- [ ] Sign out and confirm `/admin` returns to login

Name, date, result:

## HR

- [ ] Sign in as hr_admin
- [ ] Employee record edit that HR is allowed to perform
- [ ] Attendance correction on a synthetic day
- [ ] Leave balance matches the request that was approved
- [ ] Shift assignment effective date is the date that was saved
- [ ] HR cannot open another role’s secrets or the service account

Name, date, result:

## Employee

- [ ] Sign in as a synthetic employee
- [ ] Own attendance, leave balance, and own payslip only
- [ ] Submit a leave request
- [ ] Confirm another employee’s pay URL is denied
- [ ] Sign out

Name, date, result:

## Finance

- [ ] Salary structure matches the approved fixture
- [ ] Paid leave and loss of pay match the approved example
- [ ] Net pay matches the approved example
- [ ] Finalized payroll cannot be recalculated
- [ ] No real payment was sent by the application

Name, date, result:

## Kiosk (physical device)

- [ ] Approved HTTPS hostname, trusted certificate
- [ ] Front camera permission
- [ ] Employee id lookup
- [ ] Check-in and check-out on a synthetic employee
- [ ] Second punch in the same slot is rejected
- [ ] Screen resets for the next person
- [ ] Network loss does not show a false success
- [ ] After device reboot, the paired terminal comes back

Name, date, result:

## Security

- [ ] Signed-out API that requires a session returns 401
- [ ] Employee token cannot read payroll for someone else
- [ ] Kiosk token cannot open admin pages
- [ ] Disabled user cannot sign in

Name, date, result:

## Backup and infrastructure

- [ ] Backup id recorded
- [ ] Restore of that backup into an isolated project succeeded
- [ ] `/api/health` ok on the server
- [ ] Public HTTPS login page ok from outside the server
- [ ] Firewall change, if any, was the approved set

Name, date, result:

## Outstanding issues

## Final approval

Approver name, role, date, decision (go or no-go):

Fix 10 decision remains NO-GO until this page is completed for real.
