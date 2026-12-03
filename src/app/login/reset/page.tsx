"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { confirmPasswordReset, verifyPasswordResetCode } from "firebase/auth";
import { AuthShell } from "@/components/auth-shell";
import { PasswordField } from "@/components/password-field";
import { Button, Field } from "@/components/ui";
import { authErrorMessage } from "@/lib/auth-errors";
import { PASSWORD_CREATE_MIN } from "@/lib/content-security";
import { firebaseAuth } from "@/lib/firebase";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center bg-app text-sm text-muted">Loading…</div>}>
      <ResetPasswordScreen />
    </Suspense>
  );
}

function ResetPasswordScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const code = params.get("oobCode") ?? "";
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(Boolean(code));
  const [error, setError] = useState("");
  const [minLength, setMinLength] = useState(PASSWORD_CREATE_MIN);

  useEffect(() => {
    if (!code) return;
    let active = true;
    verifyPasswordResetCode(firebaseAuth(), code)
      .then((account) => {
        if (active) setEmail(account);
      })
      .catch((err) => {
        if (active) setError(authErrorMessage(err, "This reset link is invalid or has expired."));
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  useEffect(() => {
    let active = true;
    fetch("/api/setup/status")
      .then((response) => response.json())
      .then((body: { passwordMinLength?: number }) => {
        const length = Number(body.passwordMinLength);
        if (active && Number.isInteger(length) && length >= PASSWORD_CREATE_MIN && length <= 64) setMinLength(length);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const next = String(form.get("next"));
    if (next !== String(form.get("confirm"))) {
      setError("New passwords do not match.");
      return;
    }
    if (next.length < minLength) {
      setError(`Use at least ${minLength} characters.`);
      return;
    }
    setPending(true);
    try {
      await confirmPasswordReset(firebaseAuth(), code, next);
      router.replace("/login?reset=1");
    } catch (err) {
      setError(authErrorMessage(err, "Could not reset the password."));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell
      title="Choose a new password"
      description={email ? `This reset is for ${email}.` : "Use the link from your reset email to set a new password."}
      footer={<Link href="/login/forgot" className="font-medium text-brand">Request a new link</Link>}
    >
      {!code ? (
        <p className="mt-8 text-sm leading-6 text-muted">This page opens from the reset link. If the email used Firebase’s own page, finish there and you will return to sign in.</p>
      ) : null}
      {checking ? <p className="mt-8 text-sm text-muted">Checking the reset link…</p> : null}
      {code && !checking && !error ? (
        <form method="post" action="/login/reset" onSubmit={onSubmit} className="mt-8 space-y-4">
          <Field label="New password"><PasswordField name="next" autoComplete="new-password" minLength={minLength} required /></Field>
          <Field label="Confirm new password"><PasswordField name="confirm" autoComplete="new-password" minLength={minLength} required /></Field>
          <Button className="w-full" disabled={pending}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {pending ? "Saving…" : "Update password"}
          </Button>
        </form>
      ) : null}
      {error ? <p className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-200" role="alert">{error}</p> : null}
    </AuthShell>
  );
}
