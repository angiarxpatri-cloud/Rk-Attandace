"use client";

import { useEffect, useRef, useState } from "react";
import { LogOut } from "lucide-react";
import { ChangePasswordForm } from "@/components/change-password-form";
import { FormDialog } from "@/components/form-dialog";
import { Avatar } from "@/components/ui";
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
  const [open, setOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const onPointer = (event: MouseEvent) => { if (!panel.current?.contains(event.target as Node)) setOpen(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [open]);
  return (
    <div className="relative" ref={panel}>
      <button className="flex h-10 items-center gap-2 rounded-xl border border-line bg-card py-1 pl-1 pr-3" aria-label="Account menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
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
      <FormDialog open={passwordOpen} title="Change password" description="You will be signed out and must sign in with the new password." onClose={() => setPasswordOpen(false)}>
        <ChangePasswordForm onDone={() => setPasswordOpen(false)} />
      </FormDialog>
    </div>
  );
}
