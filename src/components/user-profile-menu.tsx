"use client";

import { useState } from "react";
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { FormDialog } from "@/components/form-dialog";
import { Avatar, Button, Field, Input } from "@/components/ui";
import { postJson } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/labels";
import type { UserRole } from "@/types";

export function UserProfileMenu({
  name,
  role,
  photoURL,
  onSignOut,
}: {
  name: string;
  role: UserRole;
  photoURL: string;
  onSignOut: () => void;
}) {
  const { firebaseUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  return (
    <div className="relative">
      <button className="flex items-center gap-2 rounded-xl border border-line bg-card py-1 pl-1 pr-3" aria-label="Account menu" onClick={() => setOpen((value) => !value)}>
        <Avatar name={name} src={photoURL} className="h-8 w-8" />
        <span className="hidden max-w-28 truncate text-sm font-medium sm:block">{name}</span>
      </button>
      {open ? (
        <div className="absolute right-0 z-40 mt-2 w-56 rounded-2xl border border-line bg-card p-2 shadow-xl">
          <p className="px-2 py-1.5 text-sm font-medium">{name}</p>
          <p className="px-2 pb-2 text-xs text-muted">{ROLE_LABELS[role]}</p>
          <button className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-sm hover:bg-slate-50 dark:hover:bg-white/5" onClick={() => { setOpen(false); setPasswordOpen(true); }}>
            Change password
          </button>
          <button className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-sm hover:bg-slate-50 dark:hover:bg-white/5" onClick={onSignOut}>
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      ) : null}
      <FormDialog open={passwordOpen} title="Change password" description="Use the password you sign in with today." onClose={() => setPasswordOpen(false)}>
        <form className="grid gap-3" onSubmit={async (event) => {
          event.preventDefault();
          if (!firebaseUser?.email) { toast.error("Sign in again to change your password."); return; }
          const form = new FormData(event.currentTarget);
          const credential = EmailAuthProvider.credential(firebaseUser.email, String(form.get("current")));
          await reauthenticateWithCredential(firebaseUser, credential);
          await updatePassword(firebaseUser, String(form.get("next")));
          await postJson("/api/account/password", {});
          toast.success("Password updated");
          setPasswordOpen(false);
        }}>
          <Field label="Current password"><Input name="current" type="password" required /></Field>
          <Field label="New password"><Input name="next" type="password" minLength={8} required /></Field>
          <Button type="submit">Update password</Button>
        </form>
      </FormDialog>
    </div>
  );
}
