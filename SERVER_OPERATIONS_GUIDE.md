# Server operations guide

Application: auren-hrms  
Date: 2026-12-03  
No Windows service is installed. Names below are the recommended names, not existing services. Do not invent a running service from this page.

## Start, stop, status

Until a service exists, from the release directory:

```
npx next start -H 127.0.0.1 -p 3000
```

Stop that process from the same console with Ctrl+C. Do not kill the development server on port 3000 if someone is using `npm run dev`. The readiness smoke used port 3109 and was stopped.

After a service named `AurenHRMS` is approved and installed:

```
Get-Service AurenHRMS
Start-Service AurenHRMS
Stop-Service AurenHRMS
Restart-Service AurenHRMS
```

Those commands will fail today because the service does not exist.

## Health

```
curl.exe -sS http://127.0.0.1:3000/api/health
```

Expected body: `{"status":"ok","service":"auren-hrms"}`. This does not prove Firebase, the tunnel, or HTTPS.

## Logs

No application log directory is configured. The process writes to its console. After the service exists, send stdout and stderr to `C:\WebHosting\AurenHRMS\logs` and rotate by size. Do not log passwords, session cookies, or documents. Do not delete old logs until a retention period is approved.

## Host checks that were read

- Timezone: India Standard Time. Do not change it without approval.
- Time service: running. Source was `Local CMOS Clock`. An NTP source still needs approval.
- Firewall profiles: disabled. Do not enable them without an approved rule set, and do not open the Node port to the internet.
- Disk and RAM: recheck before a release. On 2026-12-03, RAM was 15.7 GB with 7.6 GB free.

Useful read-only commands:

```
Get-CimInstance Win32_OperatingSystem | Select-Object FreePhysicalMemory,TotalVisibleMemorySize
Get-PSDrive -PSProvider FileSystem
Get-Service W32Time
w32tm /query /source
Get-NetFirewallProfile | Select-Object Name,Enabled
```

## Tunnel

`cloudflared` is installed. This account could not list tunnels in Fix 09. After a tunnel exists, the vendor’s status command is the check. A healthy connector with a stopped Node process still looks like a bad gateway to users.

## Backup check

`wbadmin get versions` reported no Windows backup in Fix 09. There is no Firestore export schedule. Do not start `wbadmin` or a cloud backup from this guide.

## Common failures

| What you see | What to check first |
| --- | --- |
| Connection refused on the health URL | Node process is not running, or the port differs |
| 502 on the public name | Origin port in the tunnel does not match the listener |
| Public name does not resolve | Tunnel hostname or DNS, not the Node process |
| Login page loads and camera does not | The kiosk is not on a trusted HTTPS origin |
| 401 on `/api/auth/me` while signed out | Expected |
| Redirect from `/admin` to `/login` while signed out | Expected |

Do not turn off authentication, authorization, or Firebase rules to get past these.

## Escalation

1. Operator confirms health, service status, disk, and tunnel.
2. If data may have been exposed or payroll totals changed, stop the service and call the release approver before restarting.
3. Restore only into an isolated project, never over the production project id `rk-attandance`, and only with the backup owner present.
