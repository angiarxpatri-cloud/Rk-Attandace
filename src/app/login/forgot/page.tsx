"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Loader2 } from "lucide-react";
import { sendPasswordResetEmail } from "firebase/auth";
import { AuthShell } from "@/components/auth-shell";
import { useAuth } from "@/components/auth-provider";
import { Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/api";
import { authErrorMessage, passwordResetWasSent } from "@/lib/auth-errors";
import { firebaseAuth } from "@/lib/firebase";

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center bg-app text-sm text-muted">Loading…</div>}>
      <ForgotPasswordScreen />
    </Suspense>
  );
}

function ForgotPasswordScreen() {
  const params = useSearchParams();
  const { configured } = useAuth();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const nextEmail = email.trim();
    try {
      await api("/api/auth/password-reset", { method: "POST", body: JSON.stringify({ email: nextEmail }) });
      await sendPasswordResetEmail(firebaseAuth(), nextEmail, {
        url: `${window.location.origin}/login?reset=1`,
        handleCodeInApp: false,
      });
      setSent(true);
    } catch (err) {
      if (passwordResetWasSent(err)) setSent(true);
      else setError(authErrorMessage(err, "Could not send the reset email."));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell
      title="Reset your password"
      description="Enter your work email. If an account exists, a reset link will arrive from Firebase."
      footer={<Link href="/login" className="font-medium text-brand">Back to sign in</Link>}
    >
      {!configured ? (
        <div className="mt-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-100">
          Firebase web keys are missing, so reset email cannot be sent.
        </div>
      ) : null}
      {sent ? (
        <p className="mt-8 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-3 text-sm text-emerald-800 dark:text-emerald-200" role="status">
          If an account exists for that email, a reset link is on its way. Open it, choose a new password, then sign in.
        </p>
      ) : (
        <form method="post" action="/login/forgot" onSubmit={onSubmit} className="mt-8 space-y-4">
          <Field label="Work email">
            <Input name="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
          {error ? <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-200" role="alert">{error}</p> : null}
          <Button className="w-full" disabled={pending || !configured}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {pending ? "Sending…" : "Send reset link"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
