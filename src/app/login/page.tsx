"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth-shell";
import { useAuth } from "@/components/auth-provider";
import { PasswordField } from "@/components/password-field";
import { Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { authErrorMessage } from "@/lib/auth-errors";
import { destinationForRole, homeForRole } from "@/lib/labels";

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center bg-app text-sm text-muted">Loading sign in…</div>}>
      <LoginScreen />
    </Suspense>
  );
}

function LoginScreen() {
  const { configured, signIn, user, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"login" | "setup">("login");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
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
    if (params.get("reset") === "1") toast.success("Password updated. Sign in with the new password.");
    if (params.get("password") === "1") toast.success("Password changed. Sign in again.");
  }, [params]);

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
    const nextEmail = String(form.get("email")).trim();
    try {
      if (remember) localStorage.setItem("rk-remember-email", nextEmail);
      else localStorage.removeItem("rk-remember-email");
      const session = await signIn(nextEmail, String(form.get("password")), remember);
      router.replace(destinationForRole(session.role, params.get("next")));
    } catch (err) {
      if (nextEmail.includes("@")) void api("/api/auth/denied", { method: "POST", body: JSON.stringify({ email: nextEmail }) }).catch(() => undefined);
      setError(authErrorMessage(err, "Sign in failed."));
    } finally {
      setPending(false);
    }
  }

  async function onSetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const nextEmail = String(form.get("email")).trim();
    const password = String(form.get("password"));
    try {
      await api("/api/setup/bootstrap", {
        method: "POST",
        body: JSON.stringify({
          secret: String(form.get("secret")),
          fullName: String(form.get("fullName")),
          email: nextEmail,
          password,
          companyName: String(form.get("companyName")),
        }),
      });
      await signIn(nextEmail, password, true);
      toast.success("Workspace ready");
      router.replace("/admin/dashboard");
    } catch (err) {
      setError(authErrorMessage(err, "Setup failed."));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell
      title={mode === "setup" ? "Create the workspace" : "Welcome back"}
      description={mode === "setup" ? "This creates the first super administrator, departments, and shifts." : "Sign in with the account issued to you."}
      footer={<p>Kiosk terminals use a kiosk account, then a device key issued in Settings. <Link href="/" className="font-medium text-brand">Back to the entrance</Link></p>}
    >
      {!configured ? (
        <div className="mt-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-100">
          Add the Firebase web keys in <span className="font-mono">.env.local</span> before sign-in can connect.
        </div>
      ) : null}
      {mode === "login" ? (
        <form method="post" action="/login" onSubmit={onLogin} className="mt-8 space-y-4">
          <Field label="Work email">
            <Input name="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
          <Field label="Password">
            <PasswordField name="password" autoComplete="current-password" required />
          </Field>
          <div className="flex items-center justify-between gap-3 text-sm">
            <label className="flex items-center gap-2">
              <input name="remember" type="checkbox" className="h-4 w-4 accent-brand" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
              Remember me
            </label>
            <Link href={email ? `/login/forgot?email=${encodeURIComponent(email)}` : "/login/forgot"} className="font-medium text-brand">Forgot password</Link>
          </div>
          {error ? <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-200" role="alert">{error}</p> : null}
          <Button className="w-full" disabled={pending || !configured}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {pending ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      ) : null}
      {mode === "setup" ? (
        <form method="post" action="/login" onSubmit={onSetup} className="mt-8 space-y-4">
          <Field label="Setup secret" hint="The SETUP_SECRET value from the server environment."><PasswordField name="secret" autoComplete="off" required /></Field>
          <Field label="Your name"><Input name="fullName" required /></Field>
          <Field label="Company name"><Input name="companyName" defaultValue="RK Life Care Inc" required /></Field>
          <Field label="Admin email"><Input name="email" type="email" autoComplete="username" required /></Field>
          <Field label="Admin password"><PasswordField name="password" autoComplete="new-password" minLength={8} required /></Field>
          {error ? <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-200" role="alert">{error}</p> : null}
          <Button className="w-full" disabled={pending || !configured}>{pending ? "Creating…" : "Create workspace"}</Button>
        </form>
      ) : null}
    </AuthShell>
  );
}
