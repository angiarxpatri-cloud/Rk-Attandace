# Production hosting guide

Application: auren-hrms 0.1.0  
Date: 2026-12-03  
This guide matches the repository and the Windows Server 2019 host that was inspected. It does not deploy anything. Commands that change the server, DNS, firewall, tunnel, or Firebase are marked and need a separate approval.

## Architecture

Selected path: Cloudflare Tunnel to Next.js listening on loopback. IIS is installed and serves other sites. Do not put this application behind IIS unless a later review finds a real need. Firebase Authentication, Firestore, and Storage stay in Google Cloud. The Node process must not be published on the public internet.

## Server prerequisites already observed

- Windows Server 2019 Standard, build 17763
- 15.7 GB RAM, Intel Core i7-14700 (20 cores / 28 threads)
- Node v26.13.1 and npm 11.20.0 are installed
- `package.json` `engines.node` is still `24.x`
- IIS, `cloudflared.exe`, and `wbadmin` exist
- Windows Firewall profiles were **disabled**
- Windows Time source was **Local CMOS Clock**
- Timezone is India Standard Time (`Asia/Kolkata`)

Do not change the timezone, firewall, or time source until that change is approved.

## Directory layout to create later

Do not move the current development checkout.

```
C:\WebHosting\AurenHRMS\releases\<version>\
C:\WebHosting\AurenHRMS\shared\        # env file and service account, not in git
C:\WebHosting\AurenHRMS\logs\
C:\WebHosting\AurenHRMS\backups\
C:\WebHosting\AurenHRMS\current\       # junction to the live release
```

The runtime user should be able to read the release and the shared env, and write only `logs`. It should not be Administrator.

## Install and build

From a clean release directory, after approval:

```
npm ci
npx tsc --noEmit
npm test
npx next build
```

`npm ci` was not run during the readiness check because it deletes `node_modules` in the development checkout.

Build with the production env file. The readiness build logged `Environments: .env.local`. Public `NEXT_PUBLIC_*` values are fixed at build time. Server secrets (`FIREBASE_ADMIN_PRIVATE_KEY`, `SETUP_SECRET`, face API key) must not be committed. Variable names are listed in `.env.example`.

## Start

Development uses `npm run dev` on port 3000. Production is:

```
npx next start -H 127.0.0.1 -p 3000
```

Use another port if 3000 is taken. The readiness smoke used port 3109 and was stopped. Bind to `127.0.0.1` when the tunnel runs on the same server.

Liveness: `GET /api/health` returns `{"status":"ok","service":"auren-hrms"}`. It does not check Firebase.

## Windows service

Not installed. After approval, register one service only (NSSM or a supported service wrapper). Suggested name `AurenHRMS`, startup Automatic, delay 10 seconds on failure, reset the failure counter daily. Do not register `node.exe` by itself without a wrapper that understands stop signals.

## IIS

No change. Existing sites on ports 80, 8080, 8530, and 8531 stay as they are.

## Cloudflare Tunnel

Not configured for this application. After approval, map the approved hostname to `http://127.0.0.1:<port>`. Do not invent a tunnel id. Do not print the tunnel token. Connector service startup should be Automatic.

## DNS and HTTPS

Not verified. Add the hostname through the tunnel’s routing. Do not point DNS at a private IP. Do not edit mail records. Confirm the certificate and an HTTPS load of `/login` from outside the server before kiosk cameras are expected to work. HSTS is intentionally off until that HTTPS check passes. Do not preload HSTS.

## Firewall

Profiles are off. After approval, enable them. Do not add a public inbound rule for the Node port, RDP, SMB, or WinRM. Outbound HTTPS to Firebase and Cloudflare is required.

## Health, monitoring, troubleshooting

- Local: `curl.exe -sS http://127.0.0.1:3000/api/health`
- If this returns connection refused, the Node process is down.
- If the tunnel returns 502, the process is down or the origin port is wrong.
- If the tunnel is offline, the public name fails even when local health is ok.
- If login works locally and not on the hostname, check the tunnel mapping and the Firebase authorized domain. Do not disable auth to test.

See `SERVER_OPERATIONS_GUIDE.md` for start, stop, and escalation.
