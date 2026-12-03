# RK Life Care

RK Life Care Inc is the workforce and attendance system for the company. HR runs employees, shifts, leave, and reports. Employees see only their own records. A mounted phone or tablet at the gate records check-in and check-out.

Attendance times are written with Firestore server timestamps inside a transaction, so a phone cannot invent the punch time or file a duplicate for the same day. A selfie is stored as an audit image. It is treated as biometric verification only when `FACE_VERIFICATION_PROVIDER=http` and that service returns both an identity match and a passed liveness check.

## Stack

Next.js App Router, TypeScript, Tailwind CSS, Firebase Authentication, Cloud Firestore, Firebase Storage, and the Firebase Admin SDK. Forms are validated with Zod. Charts use Recharts.

## Roles

| Role | Access |
| --- | --- |
| Super Admin | Full HR workspace, roles, and kiosk devices |
| HR Admin | Employees, attendance, leave, shifts, reports, announcements, settings |
| Employee | Own dashboard, attendance, leave, profile, and notifications |
| Attendance Kiosk | Full-screen gate terminal only |

People cannot change their own role. Employees cannot write attendance. All sensitive writes go through server routes that check the session cookie and the role stored in Firestore.

## Local setup

1. Create a Firebase project and enable Email/Password authentication, Cloud Firestore, and Storage.
2. In Authentication settings, add your local and production domains to authorized domains.
3. Create a service account key for the Admin SDK.
4. Copy the environment file and fill it in:

```bash
cp .env.example .env.local
```

5. Install and run:

```bash
npm install
npm run dev
```

6. Open `http://localhost:3000/login`. If no users exist, the page shows workspace setup. Enter `SETUP_SECRET`, the company name, and the first super administrator. This also creates default departments, designations, and three shifts: Morning, General, and Night.

7. Deploy security rules before real use:

```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules,firestore:indexes,storage --project YOUR_PROJECT_ID
```

## Daily use

- Add employees from **Employees**. Each new person receives an employee ID such as `EMP-0001` and a one-time password.
- Register a gate device under **Settings**. Copy the device key into the kiosk browser. It is stored only as a hash.
- Sign the mounted device in with a user whose role is Attendance Kiosk, then open `/kiosk`.
- Employees sign in at `/login` and land on their own portal.
- HR corrects a missed punch from **Attendance**. The correction is audited and the employee is notified.
- Export reports from **Reports** as Excel, PDF, or CSV.

## Face verification

`FACE_VERIFICATION_PROVIDER=none` is the default. The kiosk tells the employee that the selfie is an audit image and that identity was not matched.

To turn on a real provider, set:

```bash
FACE_VERIFICATION_PROVIDER=http
FACE_VERIFICATION_URL=https://your-verifier.example/match
FACE_VERIFICATION_API_KEY=secret
```

The app posts JSON:

```json
{
  "selfieBase64": "...",
  "contentType": "image/jpeg",
  "referenceImageUrl": "https://..."
}
```

The provider must respond with:

```json
{ "matched": true, "liveness": true, "score": 0.98, "detail": "Identity and liveness checks passed." }
```

If either boolean is false, the punch is rejected and nothing is written to attendance. The provider choice lives in server environment variables, not in the browser.

When company settings require a face in the frame, browsers that implement `FaceDetector` refuse a capture with no detected face. Other browsers still allow the capture. The check only looks for a face in the picture. It is not recognition, and the company setting is off unless an administrator turns it on.

## Security model

- Session cookies are HTTP-only. The browser never receives the Admin SDK key.
- Firestore and Storage rules deny client writes. Reads are limited by role.
- Kiosk punches require a kiosk, HR, or super-admin session plus a registered device key.
- One attendance document per employee per company date. The transaction rejects a second completed punch.
- Manual corrections are labeled as manual. They are not described as biometric verification.
- Profile photos and attendance selfies are stored in Cloud Storage. Client access to attendance evidence and employee documents is denied. The app opens them with short-lived signed links. Treat those links as sensitive.

## Deployment

The app is a standard Next.js server application. Deploy it to any Node.js host that can read the environment variables above, including Vercel or a container.

On Vercel, add the same variables in Project Settings. Paste `FIREBASE_ADMIN_PRIVATE_KEY` with escaped `\n` newlines. Do not prefix Admin variables with `NEXT_PUBLIC_`.

Firebase App Hosting can host this Next.js app as well. Keep Firestore, Auth, and Storage in the same Firebase project, and set the environment variables in the App Hosting backend.

After the first deploy, open `/login`, complete setup once, then create HR and kiosk accounts from Settings.

## Collections

`users`, `employees`, `departments`, `designations`, `shifts`, `attendance`, `leaveApplications`, `leaveBalances`, `announcements`, `notifications`, `companySettings`, `auditLogs`, `kioskDevices`, `counters`.

Documents that change include `createdAt` and `updatedAt`. Attendance IDs are `{employeeId}_{YYYY-MM-DD}` in the company timezone.
