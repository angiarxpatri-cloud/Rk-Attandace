# Android gate terminal

The `/kiosk` page is a full-screen web app. It does not lock the Android device. System buttons, the app drawer, and settings stay available until the tablet is provisioned with one of the options below.

## What the web app already does

- Looks up an employee ID on the server.
- Asks for the front camera only after the person agrees.
- Sends the punch with a request id so a retry of the same attempt does not create a second punch.
- Shows success only after the server responds. If that response is lost, the terminal looks the employee up again and confirms the punch only when the server state has moved on.
- Refuses to save attendance while the tablet is offline.
- Returns to the welcome screen after the idle time set in Company settings (15–180 seconds).

Pair the tablet from Kiosk devices. The device key is stored in an HTTP-only cookie. Disable or revoke that device from `/admin/kiosk-devices` to stop further punches.

## Option A — Screen pinning (pilot)

1. Install Chrome and open the HRMS site.
2. Sign in with the kiosk account and pair the device key.
3. Use the browser menu and choose Add to Home screen, or use the Install app button when Chrome offers it.
4. Open the installed app, then pin it: Android Settings → Security → Pin windows / App pinning, then pin Chrome or the installed app from the recent-apps screen.
5. Unpin requires the device PIN. This only reduces accidental exits. It is not a dedicated-device policy.

## Option B — Android Enterprise dedicated device

Use a device-management product that supports dedicated devices (Android Management API, or an EMM your company already uses).

1. Factory reset the tablet.
2. Provision it as a dedicated device / fully managed device with lock task mode.
3. Allow only the approved browser or a wrapped kiosk app.
4. Set the start URL to `https://your-domain/kiosk`.
5. Disable the status bar, settings, and other apps in the device policy.
6. Enable the vendor’s auto-start after reboot if that policy supports it.

JavaScript on the page cannot apply this policy.

## Option C — Kiosk browser

1. Install a kiosk browser the company trusts (Fully Kiosk Browser, Scalefusion browser, or the browser supplied by your EMM).
2. Set the start URL to `https://your-domain/kiosk`.
3. Turn on full screen, hide the address bar, and block navigation away from that URL.
4. Set the idle or auto-reload behavior in that browser. The HRMS idle timer still returns the page to welcome.
5. Enable the browser’s start-on-boot option.

## Checks before the gate goes live

- The device is enabled in Kiosk devices and shows a recent last-active time after a test lookup.
- Camera permission is granted for the site.
- A test check-in and check-out for a non-production person returns to welcome.
- Turning the device off in Kiosk devices makes the next punch fail.
- The tablet has a device PIN so screen pinning or the EMM policy cannot be dismissed by a passer-by.
