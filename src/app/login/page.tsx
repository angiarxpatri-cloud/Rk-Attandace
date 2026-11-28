"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { sendPasswordResetEmail } from "firebase/auth";
import { toast } from "sonner";
import { BrandLogo, Button, Field, Input } from "@/components/ui";
import { useAuth } from "@/components/auth-provider";
import { api } from "@/lib/api";
import { firebaseAuth } from "@/lib/firebase";
import { destinationForRole, homeForRole } from "@/lib/labels";

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center text-sm text-muted">Loading sign in…</div>}>
      <LoginScreen />
    </Suspense>
  );
}

function LoginScreen() {
  const { configured, signIn, user, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"login" | "setup" | "checking">("checking");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [remember, setRemember] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("rk-remember-email");
    if (!saved) return;
    const timer = window.setTimeout(() => {
      setEmail(saved);
      setRemember(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (user) router.replace(homeForRole(user.role));
  }, [loading, router, user]);

  useEffect(() => {
    api<{ needsSetup: boolean; adminConfigured: boolean }>("/api/setup/status")
      .then((status) => setMode(status.adminConfigured && status.needsSetup ? "setup" : "login"))
      .catch(() => setMode("login"));
  }, []);

  async function onLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const nextEmail = String(form.get("email"));
      if (form.get("remember") === "on") localStorage.setItem("rk-remember-email", nextEmail);
      else localStorage.removeItem("rk-remember-email");
      const session = await signIn(nextEmail, String(form.get("password")));
      router.replace(destinationForRole(session.role, params.get("next")));
    } catch (err) {
      const nextEmail = String(form.get("email"));
      if (nextEmail.includes("@")) void api("/api/auth/denied", { method: "POST", body: JSON.stringify({ email: nextEmail }) }).catch(() => undefined);
      setError(err instanceof Error ? err.message.replace("Firebase:", "").trim() : "Sign in failed.");
    } finally {
      setPending(false);
    }
  }

  async function onSetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    try {
      await api("/api/setup/bootstrap", {
        method: "POST",
        body: JSON.stringify({
          secret: String(form.get("secret")),
          fullName: String(form.get("fullName")),
          email,
          password,
          companyName: String(form.get("companyName")),
        }),
      });
      await signIn(email, password);
      toast.success("Workspace ready");
      router.replace("/admin/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Setup failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden overflow-hidden bg-[#111827] text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -left-16 top-16 h-56 w-56 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute bottom-10 right-10 h-40 w-40 rotate-12 rounded-3xl border border-indigo-400/30" />
        <div className="pointer-events-none absolute right-24 top-24 h-24 w-24 rounded-full border border-indigo-300/20" />
        <div className="relative z-10 p-10">
          <div className="inline-flex rounded-2xl bg-white p-3 shadow-lg"><BrandLogo className="h-16" /></div>
        </div>
        <div className="relative z-10 max-w-xl p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-200">RK Life Care HRMS</p>
          <h1 className="mt-4 text-5xl font-semibold leading-tight tracking-tight">People, attendance, and shifts for the plant.</h1>
          <ul className="mt-8 space-y-3 text-sm text-slate-300">
            <li>Gate punches are stamped on the server, with duplicate check-in blocked.</li>
            <li>Selfies stay an audit trail unless a real verification provider is configured.</li>
            <li>Leave, shifts, and corrections stay with HR.</li>
          </ul>
        </div>
        <p className="relative z-10 p-10 text-xs text-slate-400">RK LIFE CARE INC · Manufacturer & Exporter of Dry And Liquid Injections</p>
      </section>
      <section className="flex items-center justify-center bg-[#F8FAFC] px-6 py-16 dark:bg-[#0b1220]">
        <div className="w-full max-w-md rounded-3xl border border-line bg-white p-8 shadow-[0_20px_50px_rgba(15,23,42,0.08)] dark:bg-[#111827]">
          <BrandLogo className="mb-8 h-14 lg:hidden" />
          <h2 className="text-3xl font-semibold tracking-tight">{mode === "setup" ? "Create the workspace" : "Welcome back"}</h2>
          <p className="mt-2 text-sm text-muted">{mode === "setup" ? "This creates the first super administrator, departments, and shifts." : "Sign in with the account HR issued to you."}</p>
          {!configured ? (
            <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              Add the Firebase web keys in `.env.local` before sign-in can connect. See `.env.example`.
            </div>
          ) : null}
          {mode === "checking" ? <p className="mt-8 text-sm text-muted">Checking workspace…</p> : null}
          {mode === "login" ? (
            <form onSubmit={onLogin} className="mt-8 space-y-4">
              <Field label="Work email"><Input name="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
              <Field label="Password">
                <div className="relative">
                  <Input name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required className="pr-11" />
                  <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((value) => !value)}>
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </Field>
              <div className="flex items-center justify-between text-sm">
                <label className="flex items-center gap-2"><input name="remember" type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /> Remember me</label>
                <button type="button" className="font-medium text-brand" onClick={async () => {
                  if (!email) { setError("Enter your work email first."); return; }
                  try {
                    await sendPasswordResetEmail(firebaseAuth(), email);
                    toast.success("Password reset email sent");
                  } catch (err) {
                    setError(err instanceof Error ? err.message.replace("Firebase:", "").trim() : "Could not send reset email.");
                  }
                }}>Forgot password</button>
              </div>
              {error ? <p className="text-sm text-rose-600">{error}</p> : null}
              <Button className="w-full" disabled={pending || !configured}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{pending ? "Signing in…" : "Sign in"}</Button>
            </form>
          ) : null}
          {mode === "setup" ? (
            <form onSubmit={onSetup} className="mt-8 space-y-4">
              <Field label="Setup secret" hint="The SETUP_SECRET value from the server environment."><Input name="secret" type="password" required /></Field>
              <Field label="Your name"><Input name="fullName" required /></Field>
              <Field label="Company name"><Input name="companyName" defaultValue="RK Life Care Inc" required /></Field>
              <Field label="Admin email"><Input name="email" type="email" required /></Field>
              <Field label="Admin password"><Input name="password" type="password" minLength={8} required /></Field>
              {error ? <p className="text-sm text-rose-600">{error}</p> : null}
              <Button className="w-full" disabled={pending || !configured}>{pending ? "Creating…" : "Create workspace"}</Button>
            </form>
          ) : null}
          <p className="mt-6 text-sm text-muted">Kiosk terminals use a kiosk account, then a device key issued in Settings.</p>
          <Link href="/" className="mt-4 inline-block text-sm font-medium text-brand">Back to the entrance</Link>
        </div>
      </section>
    </div>
  );
}
