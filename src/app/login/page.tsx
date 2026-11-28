"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { BrandLogo, Button, Field, Input } from "@/components/ui";
import { useAuth } from "@/components/auth-provider";
import { api } from "@/lib/api";
import { homeForRole } from "@/lib/labels";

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
      const session = await signIn(String(form.get("email")), String(form.get("password")));
      router.replace(params.get("next") || homeForRole(session.role));
    } catch (err) {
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
      <section className="relative hidden overflow-hidden bg-[#07111f] text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(59,130,246,0.35),transparent_32%),radial-gradient(circle_at_80%_0%,rgba(99,102,241,0.28),transparent_28%),radial-gradient(circle_at_70%_80%,rgba(14,165,233,0.18),transparent_30%)]" />
        <div className="relative z-10 p-10">
          <div className="inline-flex rounded-2xl bg-white p-3"><BrandLogo className="h-16" /></div>
        </div>
        <div className="relative z-10 max-w-xl p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-200">Pharmaceutical operations</p>
          <h1 className="mt-4 text-5xl font-semibold leading-tight tracking-tight">Attendance, people, and shifts in one calm system.</h1>
          <ul className="mt-8 space-y-3 text-sm text-slate-300">
            <li>Gate punches are stamped on the server, with duplicate check-in blocked.</li>
            <li>Selfies are an audit trail unless a real verification provider is configured.</li>
            <li>Leave, shifts, and corrections stay with HR — employees cannot edit their own attendance.</li>
          </ul>
        </div>
        <p className="relative z-10 p-10 text-xs text-slate-500">Authorized company personnel only.</p>
      </section>
      <section className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden"><BrandLogo className="h-14" /></div>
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
              <Field label="Work email"><Input name="email" type="email" autoComplete="username" required /></Field>
              <Field label="Password"><Input name="password" type="password" autoComplete="current-password" required /></Field>
              {error ? <p className="text-sm text-rose-600">{error}</p> : null}
              <Button className="w-full" disabled={pending || !configured}>{pending ? "Signing in…" : "Sign in"}</Button>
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
          <Link href="/" className="mt-4 inline-block text-sm text-blue-600">Back to the entrance</Link>
        </div>
      </section>
    </div>
  );
}
