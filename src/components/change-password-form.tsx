"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { PasswordField } from "@/components/password-field";
import { Button, Field } from "@/components/ui";
import { postJson } from "@/lib/api";

export function ChangePasswordForm({ onDone }: { onDone?: () => void }) {
  const { signOut } = useAuth();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const next = String(form.get("next"));
    if (next !== String(form.get("confirm"))) {
      setError("New passwords do not match.");
      return;
    }
    setPending(true);
    try {
      await postJson("/api/account/password", {
        currentPassword: String(form.get("current")),
        newPassword: next,
      });
      toast.success("Password updated. Sign in again.");
      onDone?.();
      await signOut();
      router.replace("/login?password=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the password.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form method="post" className="grid gap-3" onSubmit={onSubmit}>
      <Field label="Current password"><PasswordField name="current" autoComplete="current-password" required /></Field>
      <Field label="New password" hint="At least 8 characters, or the length set in company settings."><PasswordField name="next" autoComplete="new-password" minLength={8} required /></Field>
      <Field label="Confirm new password"><PasswordField name="confirm" autoComplete="new-password" minLength={8} required /></Field>
      {error ? <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-200" role="alert">{error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Updating…" : "Update password"}</Button>
    </form>
  );
}
