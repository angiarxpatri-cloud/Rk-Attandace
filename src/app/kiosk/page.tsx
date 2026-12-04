"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Delete, Wifi, WifiOff } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { KioskCamera } from "@/components/kiosk-camera";
import { BrandLogo, Mark } from "@/components/ui";
import { api, postJson } from "@/lib/api";
import { punchAlreadyRecorded } from "@/lib/kiosk-flow";
import { homeForRole } from "@/lib/labels";
import { formatCompanyTime } from "@/lib/time";
import type { VerificationInfo, VerificationResult } from "@/types";

type Lookup = {
  companyName: string;
  logoURL: string;
  timezone: string;
  serverTime: string;
  requireSelfie: boolean;
  requireFacePresence: boolean;
  manualFallback: boolean;
  verification: VerificationInfo;
  nextAction: "check_in" | "check_out" | "completed";
  employee: { fullName: string; employeeCode: string; photoURL: string; departmentName: string; designationName: string; shiftName: string };
  today: { checkInAt: string | null; checkOutAt: string | null } | null;
};

type Result = {
  action: "check_in" | "check_out";
  record: { employeeName: string; employeeCode: string; status: string; checkInAt: string | null; checkOutAt: string | null; workMinutes: number | null };
  verification: VerificationResult;
  serverTime: string | null;
};

type Phase = "welcome" | "person" | "consent" | "camera" | "preview" | "processing" | "success" | "error";

export default function KioskPage() {
  const { user, loading, signOut } = useAuth();
  const router = useRouter();
  const [paired, setPaired] = useState<boolean | null>(null);
  const [terminal, setTerminal] = useState("");
  const [company, setCompany] = useState<{ companyName: string; logoURL: string; timezone: string } | null>(null);
  const [now, setNow] = useState(new Date());
  const [online, setOnline] = useState(true);
  const [code, setCode] = useState("");
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [phase, setPhase] = useState<Phase>("welcome");
  const [message, setMessage] = useState("");
  const [photo, setPhoto] = useState("");
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [idleSeconds, setIdleSeconds] = useState(60);
  const requestId = useRef("");

  const reset = useCallback(() => {
    setCode("");
    setLookup(null);
    setPhoto("");
    setConsent(false);
    setResult(null);
    setMessage("");
    setPhase("welcome");
    requestId.current = "";
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login?next=/kiosk");
    else if (!["kiosk", "hr_admin", "super_admin"].includes(user.role)) router.replace(homeForRole(user.role));
  }, [loading, router, user]);

  useEffect(() => {
    if (!user) return;
    api<{ paired: boolean; name?: string }>("/api/kiosk/device")
      .then((payload) => { setPaired(payload.paired); setTerminal(payload.name || ""); })
      .catch(() => setPaired(false));
    api<{ settings: { companyName: string; logoURL: string; timezone: string; attendanceDevice?: { kioskIdleSeconds?: number } } }>("/api/settings")
      .then((payload) => {
        setCompany(payload.settings);
        const idle = payload.settings.attendanceDevice?.kioskIdleSeconds;
        if (idle) setIdleSeconds(idle);
      })
      .catch(() => undefined);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    const clock = window.setInterval(() => setNow(new Date()), 1000);
    const onlineListener = () => setOnline(navigator.onLine);
    onlineListener();
    window.addEventListener("online", onlineListener);
    window.addEventListener("offline", onlineListener);
    return () => {
      window.clearInterval(clock);
      window.removeEventListener("online", onlineListener);
      window.removeEventListener("offline", onlineListener);
    };
  }, [user]);

  useEffect(() => {
    if (phase !== "success") return;
    const timer = window.setTimeout(reset, 5000);
    return () => window.clearTimeout(timer);
  }, [phase, reset]);

  useEffect(() => {
    if (phase === "welcome" || phase === "success" || phase === "processing") return;
    const timer = window.setTimeout(reset, idleSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [phase, code, photo, reset, idleSeconds]);

  async function findEmployee(event?: React.FormEvent) {
    event?.preventDefault();
    if (!online) { setPhase("error"); setMessage("Network connection error. Attendance is not saved while this terminal is offline."); return; }
    setBusy(true);
    setMessage("");
    try {
      const payload = await api<Lookup>("/api/kiosk/lookup", { method: "POST", body: JSON.stringify({ employeeCode: code }), signal: AbortSignal.timeout(20000) });
      if (payload.nextAction === "completed") {
        setPhase("error");
        setMessage("Attendance already recorded. Check-in and check-out are both complete for this shift.");
        return;
      }
      setLookup(payload);
      setPhase("person");
    } catch (error) {
      setPhase("error");
      const timedOut = error instanceof DOMException && error.name === "TimeoutError";
      setMessage(timedOut ? "The terminal did not get a response in time. Nothing was recorded." : error instanceof Error ? error.message : "Employee not found.");
    } finally {
      setBusy(false);
    }
  }

  const onCameraError = useCallback((text: string) => {
    setPhase("error");
    setMessage(text);
  }, []);

  async function confirm(image = photo) {
    if (!lookup || busy) return;
    if (!online) { setPhase("error"); setMessage("Network connection error. The punch was not sent."); return; }
    if (lookup.requireSelfie && !image) { setMessage("Capture a selfie before recording attendance."); return; }
    setBusy(true);
    setPhase("processing");
    try {
      if (!requestId.current) requestId.current = crypto.randomUUID();
      const payload = await api<Result>("/api/kiosk/punch", {
        method: "POST",
        body: JSON.stringify({
          employeeCode: lookup.employee.employeeCode,
          imageBase64: image,
          expectedAction: lookup.nextAction,
          requestId: requestId.current,
        }),
        signal: AbortSignal.timeout(20000),
      });
      setResult(payload);
      setPhase("success");
    } catch (error) {
      const unconfirmed = error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError");
      if (unconfirmed) {
        try {
          const again = await api<Lookup>("/api/kiosk/lookup", { method: "POST", body: JSON.stringify({ employeeCode: lookup.employee.employeeCode }) });
          if (punchAlreadyRecorded(lookup.nextAction === "check_out" ? "check_out" : "check_in", again.nextAction)) {
            const action = lookup.nextAction === "check_out" ? "check_out" : "check_in";
            setResult({
              action,
              record: {
                employeeName: again.employee.fullName,
                employeeCode: again.employee.employeeCode,
                status: "recorded",
                checkInAt: again.today?.checkInAt ?? null,
                checkOutAt: again.today?.checkOutAt ?? null,
                workMinutes: null,
              },
              verification: { provider: again.verification.provider, identityMatched: null, livenessPassed: null, score: null, detail: "The first response was lost. The server already has this punch." },
              serverTime: action === "check_out" ? again.today?.checkOutAt ?? again.serverTime : again.today?.checkInAt ?? again.serverTime,
            });
            setPhase("success");
            return;
          }
        } catch {
          // The follow-up lookup failed too. Fall through to the unknown-outcome message.
        }
      }
      setPhase("error");
      setMessage(unconfirmed
        ? "The server did not confirm this punch. It may still be processing. Look up the same employee ID before capturing again."
        : error instanceof Error ? error.message : "Attendance was not recorded.");
    } finally {
      setBusy(false);
    }
  }

  if (loading || !user || paired == null) return <main className="grid min-h-screen place-items-center bg-[#111827] text-white">Opening terminal…</main>;
  if (!["kiosk", "hr_admin", "super_admin"].includes(user.role)) return null;

  const zone = company?.timezone || "Asia/Kolkata";
  const clock = new Intl.DateTimeFormat("en-IN", { timeZone: zone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(now);
  const dateLabel = new Intl.DateTimeFormat("en-IN", { timeZone: zone, weekday: "long", day: "2-digit", month: "long" }).format(now);
  const companyName = company?.companyName || "RK Life Care Inc";

  if (!paired) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#111827] px-6 text-white">
        <form className="w-full max-w-md" onSubmit={async (event) => {
          event.preventDefault();
          const key = String(new FormData(event.currentTarget).get("key"));
          try {
            const payload = await postJson<{ name: string }>("/api/kiosk/device", { deviceKey: key });
            setTerminal(payload.name);
            setPaired(true);
          } catch (error) {
            setMessage(error instanceof Error ? error.message : "This key was not accepted.");
          }
        }}>
          <BrandLogo className="h-16 rounded-xl" />
          <h1 className="mt-6 text-3xl font-semibold">Pair this terminal</h1>
          <p className="mt-2 text-sm text-slate-400">Paste the key from Kiosk devices. It starts with kiosk_. The short terminal id on that page is not the key.</p>
          <input name="key" required autoComplete="off" className="mt-6 h-14 w-full rounded-2xl border border-white/10 bg-white/5 px-4 text-lg outline-none" placeholder="kiosk_…" />
          {message ? <p className="mt-3 text-sm text-amber-200">{message}</p> : null}
          <button className="mt-4 h-16 w-full rounded-2xl bg-brand-fill text-lg font-medium text-white">Pair terminal</button>
        </form>
      </main>
    );
  }

  return (
    <main className="relative min-h-screen overflow-x-hidden overflow-y-auto bg-[#111827] text-white">
      <div className="relative mx-auto flex min-h-screen max-w-5xl flex-col px-5 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {company?.logoURL ? (
              // eslint-disable-next-line @next/next/no-img-element -- the logo host is chosen in company settings
              <img src={company.logoURL} alt="" className="h-14 w-auto max-w-[180px] rounded-xl bg-white object-contain p-1" />
            ) : <Mark />}
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{companyName}</p>
              <p className="text-xs text-slate-400">{terminal || "Gate terminal"}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="font-mono text-2xl font-semibold tracking-tight sm:text-4xl" suppressHydrationWarning>{clock}</p>
            <p className="text-sm text-slate-400">{dateLabel}</p>
            <p className={`mt-1 inline-flex items-center justify-end gap-1 text-xs ${online ? "text-emerald-300" : "text-rose-300"}`}>{online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}{online ? "Network available" : "No network"}</p>
            <button type="button" className="mt-1 text-xs text-slate-400 underline-offset-2 hover:underline" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen().catch(() => undefined); }}>Full screen</button>
          </div>
        </header>
        <section className="flex flex-1 items-center justify-center py-8">
          <AnimatePresence mode="wait">
            {phase === "welcome" ? (
              <motion.form key="welcome" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} onSubmit={findEmployee} className="w-full max-w-xl text-center">
                <p className="text-sm uppercase tracking-[0.2em] text-indigo-200">Welcome to {companyName}</p>
                <h1 className="mt-3 text-3xl font-semibold sm:text-5xl landscape:text-4xl">Please enter your Employee ID to mark attendance.</h1>
                <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} autoFocus autoComplete="off" inputMode="text" enterKeyHint="go" className="mt-8 h-16 w-full rounded-3xl border border-white/10 bg-white/5 text-center font-mono text-3xl tracking-[0.14em] outline-none focus:border-indigo-300" placeholder="EMP-0001" />
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9", "E", "0", "⌫"].map((key) => (
                    <button type="button" key={key} className="h-16 rounded-2xl bg-white/10 text-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-200 active:bg-white/20 landscape:h-12" onClick={() => setCode((value) => key === "⌫" ? value.slice(0, -1) : key === "E" ? (value.startsWith("EMP-") ? value : "EMP-") : value + key)}>{key === "⌫" ? <Delete className="mx-auto h-5 w-5" /> : key}</button>
                  ))}
                </div>
                <button disabled={busy || code.trim().length < 3 || !online} className="mt-4 h-16 w-full rounded-2xl bg-brand-fill text-lg font-medium text-white disabled:opacity-50">{busy ? "Looking up…" : "Continue"}</button>
                <p className="mt-4 text-sm text-slate-400">The next step uses the front camera. Allow camera access when the browser asks. This terminal does not lock the Android device.</p>
              </motion.form>
            ) : null}
            {phase === "person" && lookup ? (
              <motion.div key="person" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-lg rounded-[32px] bg-white p-6 text-slate-900">
                <p className="text-sm text-slate-500">{lookup.nextAction === "check_out" ? `Welcome back, ${lookup.employee.fullName}` : "Employee found"}</p>
                <div className="mt-3 flex items-center gap-4">
                  {lookup.employee.photoURL ? (
                    // eslint-disable-next-line @next/next/no-img-element -- profile photos are stored outside the image optimizer
                    <img src={lookup.employee.photoURL} alt="" className="h-20 w-20 rounded-3xl object-cover" />
                  ) : <div className="grid h-20 w-20 place-items-center rounded-3xl bg-slate-100 text-xl font-semibold">{lookup.employee.fullName.slice(0, 1)}</div>}
                  <div>
                    <h2 className="text-2xl font-semibold">{lookup.employee.fullName}</h2>
                    <p className="text-sm text-slate-500">{lookup.employee.employeeCode} · {lookup.employee.departmentName}</p>
                    <p className="text-sm text-slate-500">{lookup.employee.designationName} · {lookup.employee.shiftName}</p>
                  </div>
                </div>
                <p className="mt-5 rounded-2xl bg-brand-soft px-4 py-3 text-sm text-brand-ink">
                  {lookup.nextAction === "check_in" ? "This will record a check-in." : `Previous check-in ${formatCompanyTime(lookup.today?.checkInAt, lookup.timezone)}. This will record a check-out.`}
                </p>
                <p className="mt-3 text-sm text-slate-600">{lookup.verification.configured ? "The next step compares the live selfie with the registered photo and runs the provider's liveness check." : lookup.manualFallback ? "Face matching is unavailable. The selfie stays private for HR to review. It is not marked face-verified unless HR confirms it." : "Face matching is unavailable. The selfie is stored as private audit evidence and is not marked as face-verified."}</p>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <button onClick={reset} className="h-14 rounded-2xl border">Cancel</button>
                  <button onClick={() => { if (lookup.requireSelfie) setPhase("consent"); else void confirm(""); }} className="h-14 rounded-2xl bg-brand-fill text-white">{lookup.requireSelfie ? "Continue" : "Record attendance"}</button>
                </div>
              </motion.div>
            ) : null}
            {phase === "consent" && lookup ? (
              <motion.div key="consent" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-lg rounded-[32px] bg-white p-6 text-slate-900">
                <h2 className="text-2xl font-semibold">Camera and privacy</h2>
                <p className="mt-3 text-sm text-slate-600">The front camera captures one selfie for this punch. It is stored privately for HR review. {lookup.verification.configured ? "An external provider compares it with your profile photo and checks liveness." : "No face-recognition provider is configured, so this image is not an identity match."}</p>
                <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /> I agree to this selfie being used for this attendance record.</label>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <button onClick={() => setPhase("person")} className="h-14 rounded-2xl border">Back</button>
                  <button disabled={!consent} onClick={() => setPhase("camera")} className="h-14 rounded-2xl bg-brand-fill text-white disabled:opacity-40">Open camera</button>
                </div>
              </motion.div>
            ) : null}
            {phase === "camera" ? (
              <motion.div key="camera" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="w-full max-w-xl">
                <KioskCamera requireFace={lookup?.requireFacePresence === true} onError={onCameraError} onCapture={(image) => { setPhoto(image); setPhase("preview"); }} />
                <button type="button" onClick={() => setPhase("consent")} className="mt-3 h-14 w-full rounded-2xl bg-white/10">Back</button>
              </motion.div>
            ) : null}
            {phase === "preview" && photo ? (
              <motion.div key="preview" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md text-center">
                <h2 className="text-2xl font-semibold">Check this selfie</h2>
                <p className="mt-2 text-sm text-slate-300">Retake it if your face is not clear. Confirming sends this image and records {lookup?.nextAction === "check_out" ? "a check-out" : "a check-in"}.</p>
                {/* eslint-disable-next-line @next/next/no-img-element -- the preview is a local camera data URL */}
                <img src={photo} alt="Captured selfie preview" className="mx-auto mt-4 h-64 w-48 rounded-[28px] object-cover" />
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <button type="button" onClick={() => { setPhoto(""); setPhase("camera"); }} className="h-16 rounded-2xl bg-white/10 text-lg">Retake</button>
                  <button type="button" disabled={busy} onClick={() => void confirm()} className="h-16 rounded-2xl bg-brand-fill text-lg font-medium text-white disabled:opacity-40">{lookup?.nextAction === "check_out" ? "Check out" : "Check in"}</button>
                </div>
              </motion.div>
            ) : null}
            {phase === "processing" ? (
              <motion.div key="processing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center">
                <p className="text-2xl font-semibold">Recording attendance…</p>
                <p className="mt-2 text-sm text-slate-400">Waiting for the server. This is not saved until the confirmation appears.</p>
              </motion.div>
            ) : null}
            {phase === "success" && result ? (
              <motion.div key="success" initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="w-full max-w-lg rounded-[32px] bg-white p-6 text-center text-slate-900">
                <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-white"><Check className="h-8 w-8" /></div>
                <h2 className="mt-4 text-3xl font-semibold">{result.record.employeeName}</h2>
                <p className="text-slate-500">{result.record.employeeCode}</p>
                <p className="mt-4 text-lg">Your attendance has been successfully recorded.</p>
                <p className="text-slate-600">{result.action === "check_in" ? "Check-in" : "Check-out"} at {formatCompanyTime(result.serverTime, company?.timezone || "Asia/Kolkata")}</p>
                <p className="capitalize text-slate-500">{result.record.status.replaceAll("_", " ")}{result.record.workMinutes != null ? ` · ${Math.floor(result.record.workMinutes / 60)}h ${result.record.workMinutes % 60}m` : ""}</p>
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the confirmation image is a local camera data URL
                  <img src={photo} alt="Attendance selfie" className="mx-auto mt-4 h-28 w-28 rounded-3xl object-cover" />
                ) : null}
                <p className={`mt-4 rounded-2xl px-4 py-3 text-sm ${result.verification.identityMatched && result.verification.livenessPassed ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
                  {result.verification.identityMatched && result.verification.livenessPassed ? "Identity and liveness checks passed." : result.verification.detail || "Face verification is unavailable. This punch is not marked as face-verified."}
                </p>
                <p className="mt-3 text-xs text-slate-400">Returning to the welcome screen in 5 seconds.</p>
              </motion.div>
            ) : null}
            {phase === "error" ? (
              <motion.div key="error" initial={{ x: -8 }} animate={{ x: [0, -8, 8, 0] }} className="w-full max-w-md rounded-[32px] bg-white p-6 text-center text-slate-900">
                <h2 className="text-2xl font-semibold">Not recorded</h2>
                <p className="mt-2 text-sm text-slate-600">{message}</p>
                <p className="mt-2 text-xs text-slate-400">This screen returns to the welcome screen if it is left idle.</p>
                <button onClick={reset} className="mt-6 h-16 w-full rounded-2xl bg-slate-900 text-lg text-white">Try again</button>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </section>
        {phase === "processing" ? null : <button type="button" className="self-center text-xs text-slate-300" onClick={() => void signOut().then(() => router.replace("/login"))}>Sign out of this terminal</button>}
      </div>
    </main>
  );
}
