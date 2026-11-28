"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, Check, Delete } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { BrandLogo, Mark } from "@/components/ui";
import { api, postJson } from "@/lib/api";
import { homeForRole } from "@/lib/labels";
import { formatCompanyTime } from "@/lib/time";
import type { VerificationResult } from "@/types";

type Lookup = {
  companyName: string;
  logoURL: string;
  timezone: string;
  serverTime: string;
  requireSelfie: boolean;
  requireFacePresence: boolean;
  nextAction: "check_in" | "check_out" | "completed";
  employee: { fullName: string; employeeCode: string; photoURL: string; departmentName: string; designationName: string; shiftName: string };
  today: { checkInAt: string | null; checkOutAt: string | null } | null;
};

type Result = {
  action: "check_in" | "check_out";
  record: { employeeName: string; employeeCode: string; status: string; checkInAt: string | null; checkOutAt: string | null; workMinutes: number | null };
  verification: VerificationResult;
  serverTime: string | null;
  photo: string;
};

const KEY = "auren-kiosk-key";

export default function KioskPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [deviceKey, setDeviceKey] = useState("");
  const [ready, setReady] = useState(false);
  const [company, setCompany] = useState<{ companyName: string; logoURL: string; timezone: string } | null>(null);
  const [now, setNow] = useState(new Date());
  const [code, setCode] = useState("");
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [phase, setPhase] = useState<"welcome" | "person" | "camera" | "success" | "error">("welcome");
  const [message, setMessage] = useState("");
  const [photo, setPhoto] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login?next=/kiosk");
    else if (!["kiosk", "hr_admin", "super_admin"].includes(user.role)) router.replace(homeForRole(user.role));
  }, [loading, router, user]);

  useEffect(() => {
    const stored = localStorage.getItem(KEY) || "";
    setDeviceKey(stored);
    setReady(true);
    api<{ settings: { companyName: string; logoURL: string; timezone: string } }>("/api/settings")
      .then((payload) => setCompany(payload.settings))
      .catch(() => undefined);
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (phase !== "success") return;
    const timer = setTimeout(reset, 6500);
    return () => clearTimeout(timer);
  }, [phase]);

  function reset() {
    stopCamera();
    setCode("");
    setLookup(null);
    setPhoto("");
    setResult(null);
    setMessage("");
    setPhase("welcome");
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  async function findEmployee(event?: React.FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const payload = await postJson<Lookup>("/api/kiosk/lookup", { employeeCode: code, deviceKey });
      if (payload.nextAction === "completed") {
        setPhase("error");
        setMessage("Today's attendance is already complete.");
        return;
      }
      setLookup(payload);
      setPhase("person");
    } catch (error) {
      setPhase("error");
      setMessage(error instanceof Error ? error.message : "Employee not found.");
    } finally {
      setBusy(false);
    }
  }

  async function openCamera() {
    setPhase("camera");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      setPhase("error");
      setMessage("The camera could not be opened. Allow camera access on this terminal.");
    }
  }

  async function capture() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 960 / (video.videoWidth || 960));
    canvas.width = Math.round((video.videoWidth || 960) * scale);
    canvas.height = Math.round((video.videoHeight || 720) * scale);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const presence = await facePresence(canvas);
    if (presence === "absent") {
      setMessage("Center your face in the frame. This checks that a face is visible. It does not verify identity.");
      return;
    }
    if (presence === "unsupported" && lookup?.requireFacePresence) {
      setMessage("This browser cannot run the face-presence check required by HR.");
      return;
    }
    setPhoto(canvas.toDataURL("image/jpeg", 0.85));
    setMessage(presence === "unsupported" ? "This browser cannot check face presence. The selfie will be stored for audit only." : "");
  }

  async function confirm() {
    if (!lookup) return;
    setBusy(true);
    try {
      const payload = await postJson<Omit<Result, "photo">>("/api/kiosk/punch", {
        employeeCode: lookup.employee.employeeCode,
        deviceKey,
        imageBase64: photo,
        expectedAction: lookup.nextAction,
      });
      stopCamera();
      setResult({ ...payload, photo });
      setPhase("success");
    } catch (error) {
      setPhase("error");
      setMessage(error instanceof Error ? error.message : "Attendance was not recorded.");
    } finally {
      setBusy(false);
    }
  }

  if (!ready || loading || !user) return <main className="grid min-h-screen place-items-center bg-[#07111f] text-white">Opening terminal…</main>;
  if (!["kiosk", "hr_admin", "super_admin"].includes(user.role)) return null;

  const clock = new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(now);
  const dateLabel = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "2-digit", month: "long" }).format(now);

  if (!deviceKey) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#07111f] px-6 text-white">
        <form className="w-full max-w-md" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); const key = String(data.get("key")); localStorage.setItem(KEY, key); setDeviceKey(key); }}>
          <BrandLogo className="h-16 rounded-xl" />
          <h1 className="mt-6 text-3xl font-semibold">Register this terminal</h1>
          <p className="mt-2 text-sm text-slate-400">Paste the device key from HR settings. It stays on this device and is checked on every punch.</p>
          <input name="key" required className="mt-6 h-14 w-full rounded-2xl border border-white/10 bg-white/5 px-4 text-lg outline-none" placeholder="kiosk_…" />
          <button className="mt-4 h-12 w-full rounded-2xl bg-blue-600 font-medium">Save terminal</button>
        </form>
      </main>
    );
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#07111f] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_10%,rgba(37,99,235,0.35),transparent_28%),radial-gradient(circle_at_90%_80%,rgba(14,165,233,0.18),transparent_26%)]" />
      <div className="relative mx-auto flex min-h-screen max-w-5xl flex-col px-5 py-6">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {company?.logoURL ? <img src={company.logoURL} alt="RK Life Care Inc" className="h-14 w-auto max-w-[220px] rounded-xl bg-white object-contain p-1" /> : <Mark />}
            <div>
              <p className="text-lg font-semibold">{company?.companyName || "RK Life Care Inc"}</p>
              <p className="text-xs text-slate-400">Serving Healthier Life</p>
            </div>
          </div>
          <div className="text-right">
            <p className="font-mono text-3xl font-semibold tracking-tight">{clock}</p>
            <p className="text-sm text-slate-400">{dateLabel}</p>
          </div>
        </header>
        <section className="flex flex-1 items-center justify-center py-8">
          <AnimatePresence mode="wait">
            {phase === "welcome" ? (
              <motion.form key="welcome" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} onSubmit={findEmployee} className="w-full max-w-xl text-center">
                <p className="text-sm uppercase tracking-[0.2em] text-blue-200">Welcome</p>
                <h1 className="mt-3 text-4xl font-semibold sm:text-5xl">Enter your employee ID</h1>
                <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} autoFocus className="mt-8 h-16 w-full rounded-3xl border border-white/10 bg-white/5 text-center font-mono text-3xl tracking-[0.2em] outline-none focus:border-blue-400" placeholder="EMP-0001" />
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9", "E", "0", "⌫"].map((key) => (
                    <button type="button" key={key} className="h-14 rounded-2xl bg-white/5 text-xl" onClick={() => setCode((value) => key === "⌫" ? value.slice(0, -1) : key === "E" ? `${value}EMP-`.replace("EMPEMP-", "EMP-") : value + key)}>{key === "⌫" ? <Delete className="mx-auto h-5 w-5" /> : key}</button>
                  ))}
                </div>
                <button disabled={busy || code.length < 4} className="mt-4 h-14 w-full rounded-2xl bg-blue-600 text-lg font-medium disabled:opacity-50">{busy ? "Looking up…" : "Continue"}</button>
              </motion.form>
            ) : null}
            {phase === "person" && lookup ? (
              <motion.div key="person" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-lg rounded-[32px] bg-white p-6 text-slate-900">
                <div className="flex items-center gap-4">
                  {lookup.employee.photoURL ? <img src={lookup.employee.photoURL} alt="" className="h-20 w-20 rounded-3xl object-cover" /> : <div className="grid h-20 w-20 place-items-center rounded-3xl bg-slate-100 text-xl font-semibold">{lookup.employee.fullName.slice(0, 1)}</div>}
                  <div>
                    <h2 className="text-2xl font-semibold">{lookup.employee.fullName}</h2>
                    <p className="text-sm text-slate-500">{lookup.employee.employeeCode} · {lookup.employee.departmentName}</p>
                    <p className="text-sm text-slate-500">{lookup.employee.designationName} · {lookup.employee.shiftName}</p>
                  </div>
                </div>
                <p className="mt-5 rounded-2xl bg-blue-50 px-4 py-3 text-sm text-blue-800">{lookup.nextAction === "check_in" ? "This will record a check-in." : `Checked in at ${formatCompanyTime(lookup.today?.checkInAt, lookup.timezone)}. This will record a check-out.`}</p>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <button onClick={reset} className="h-12 rounded-2xl border">Cancel</button>
                  <button onClick={() => void (lookup && !lookup.requireSelfie ? confirm() : openCamera())} className="h-12 rounded-2xl bg-blue-600 text-white">{lookup.requireSelfie ? "Open camera" : "Record attendance"}</button>
                </div>
              </motion.div>
            ) : null}
            {phase === "camera" ? (
              <motion.div key="camera" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="w-full max-w-xl">
                <div className="relative overflow-hidden rounded-[32px] bg-black">
                  <video ref={videoRef} autoPlay playsInline muted className="aspect-[4/3] w-full object-cover" />
                  <div className="pointer-events-none absolute inset-8 rounded-[40%] border-2 border-white/70" />
                </div>
                <p className="mt-3 text-center text-sm text-slate-300">Face presence is a framing check on supported browsers. It is not identity verification.</p>
                {message ? <p className="mt-2 text-center text-sm text-amber-200">{message}</p> : null}
                {photo ? <img src={photo} alt="Captured selfie" className="mx-auto mt-4 h-24 w-24 rounded-2xl object-cover" /> : null}
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <button onClick={capture} className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-white text-slate-900"><Camera className="h-5 w-5" /> Capture</button>
                  <button disabled={!photo || busy} onClick={() => void confirm()} className="h-14 rounded-2xl bg-blue-600 font-medium disabled:opacity-40">{busy ? "Recording…" : lookup?.nextAction === "check_out" ? "Check out" : "Check in"}</button>
                </div>
              </motion.div>
            ) : null}
            {phase === "success" && result ? (
              <motion.div key="success" initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="w-full max-w-lg rounded-[32px] bg-white p-6 text-center text-slate-900">
                <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-white"><Check className="h-8 w-8" /></div>
                <h2 className="mt-4 text-3xl font-semibold">{result.record.employeeName}</h2>
                <p className="text-slate-500">{result.record.employeeCode}</p>
                <p className="mt-4 text-lg">{result.action === "check_in" ? "Checked in" : "Checked out"} at {formatCompanyTime(result.serverTime, company?.timezone || "Asia/Kolkata")}</p>
                <p className="capitalize text-slate-500">{result.record.status.replaceAll("_", " ")}{result.record.workMinutes != null ? ` · ${Math.floor(result.record.workMinutes / 60)}h ${result.record.workMinutes % 60}m` : ""}</p>
                {result.photo ? <img src={result.photo} alt="Attendance selfie" className="mx-auto mt-4 h-28 w-28 rounded-3xl object-cover" /> : null}
                <p className={`mt-4 rounded-2xl px-4 py-3 text-sm ${result.verification.identityMatched && result.verification.livenessPassed ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
                  {result.verification.identityMatched && result.verification.livenessPassed ? "Identity and liveness checks passed." : result.verification.detail}
                </p>
              </motion.div>
            ) : null}
            {phase === "error" ? (
              <motion.div key="error" initial={{ x: -8 }} animate={{ x: [0, -8, 8, 0] }} className="w-full max-w-md rounded-[32px] bg-white p-6 text-center text-slate-900">
                <h2 className="text-2xl font-semibold">Not recorded</h2>
                <p className="mt-2 text-sm text-slate-600">{message}</p>
                <button onClick={reset} className="mt-6 h-12 w-full rounded-2xl bg-slate-900 text-white">Back to start</button>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </section>
      </div>
    </main>
  );
}

async function facePresence(canvas: HTMLCanvasElement): Promise<"present" | "absent" | "unsupported"> {
  const Detector = (window as unknown as { FaceDetector?: new () => { detect: (source: CanvasImageSource) => Promise<unknown[]> } }).FaceDetector;
  if (!Detector) return "unsupported";
  try {
    const faces = await new Detector().detect(canvas);
    return faces.length > 0 ? "present" : "absent";
  } catch {
    return "unsupported";
  }
}
