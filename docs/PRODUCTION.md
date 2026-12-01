# Production readiness

This file records what is configured in the repository and what still has to be done in Firebase and hosting. Nothing here starts a backup job or a deployment by itself.

## Environments

Use a separate Firebase project for production. Do not point production at `rk-attandance` until you intend this company workspace to be the live system.

Copy `.env.example` to `.env.local` for development. Production secrets belong in the host’s secret store, not in git. `.env.local` is gitignored. Never commit `FIREBASE_ADMIN_PRIVATE_KEY`.

Required variables:

- `NEXT_PUBLIC_FIREBASE_*` for the web SDK
- `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`
- `SETUP_SECRET` before the first super admin is created, then rotate it
- `FACE_VERIFICATION_PROVIDER=none` until a real provider returns both a match and liveness

Authorized domains for Firebase Authentication must include the production hostname and `localhost`.

## Rules and indexes

Client Firestore writes are denied. Payroll, payslips, kiosk devices, counters, and private documents are denied to the web SDK. Employees can read a published announcement, not a draft. Storage uploads go through the Admin SDK. Payslips, announcement files, employee documents, and attendance evidence are not publicly readable.

Publish rules only when you choose to:

```
npx firebase-tools deploy --only firestore:rules
npx firebase-tools deploy --only storage
```

`firestore.indexes.json` lists the composite indexes the attendance, leave, notification, and announcement queries use. Deploy them with:

```
npx firebase-tools deploy --only firestore:indexes
```

These rules have not been re-validated in the Firebase Emulator. Unexpected API failures return “Something went wrong. Try again.” The server log keeps the error name and a redacted message. Passwords, tokens, and private keys are not written into that response.

## Hosting

This repository has no `vercel.json`, Dockerfile, Firebase Hosting block, or CI workflow. `firebase.json` covers Firestore rules, indexes, and Storage rules only. The production process is a Node 24 server:

```
npm run build
npm start
```

`package.json` sets `"engines": { "node": "24.x" }`. `next start` sets `NODE_ENV=production`, which marks `hrms_session` and `hrms_kiosk` as Secure, HTTP-only, SameSite=lax cookies. Put every variable from `.env.example` in the host secret store. Do not deploy until you explicitly decide to.

The host must terminate HTTPS. Add the hostname to Firebase Authentication authorized domains. Send HSTS from the TLS proxy. The app sets `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, and a camera permission limited to this origin. It does not set HSTS itself.

After the hostname exists:

1. Add it to Firebase Authentication authorized domains.
2. Sign in as super admin, HR, employee, and kiosk on that hostname.
3. Confirm Storage billing is enabled before expecting photo, document, or payslip file uploads. The API returns a clear storage-not-ready error while billing is off.

Session length follows Company settings, from 1 hour through 14 days. Firebase rejects a session cookie longer than 14 days, so 336 hours is the ceiling.

## Backups

No Firestore export schedule and no Storage backup job is configured in this repository or verified in Google Cloud. Do not treat backups as running.

When you choose to configure them, use a locked Cloud Storage bucket that only backup operators and the Firestore service agent can write. Do not put that bucket on a public website.

Recommended schedule, after the bucket exists:

- Firestore: daily managed export of the whole database, retain 30 days.
- Storage: a separate daily copy or bucket lifecycle of `employee-documents/`, `attendance-evidence/`, `payslips/`, `announcements/`, and `employee-photos/`.
- Configuration: keep `firestore.rules`, `storage.rules`, `firestore.indexes.json`, and `.env.example` in git. The live private key stays in the host secret store, with an offline copy held by the super administrator.

Restore:

1. Import the Firestore export into a non-production project first.
2. Sign in there and check one employee, one attendance day, one leave request, and one payroll record.
3. Copy a sample document and a sample payslip from the backup bucket and open them with a signed URL.
4. Only then import into production, and only with explicit approval. An import overwrites documents with the same IDs.

Access: backup operators only. Application users, the kiosk, and the web SDK do not get that bucket.

## Face verification

`FACE_VERIFICATION_PROVIDER=none` stores a selfie for audit and does not match identity or liveness. Do not describe that as face recognition.
