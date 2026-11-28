"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { api, patchJson } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { AppNotification } from "@/types";

export function NotificationDropdown() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<{ items: AppNotification[]; unread: number }>({ items: [], unread: 0 });

  useEffect(() => {
    api<{ items: AppNotification[]; unread: number }>("/api/notifications").then(setNotes).catch(() => undefined);
  }, []);

  async function mark(id?: string) {
    const next = await patchJson<{ items: AppNotification[]; unread: number }>("/api/notifications", id ? { ids: [id] } : { all: true });
    setNotes(next);
  }

  return (
    <div className="relative">
      <button className="relative rounded-xl border border-line bg-card p-2" aria-label="Notifications" onClick={() => setOpen((value) => !value)}>
        <Bell className="h-4 w-4" />
        {notes.unread ? <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] text-white">{notes.unread}</span> : null}
      </button>
      {open ? (
        <div className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-2xl border border-line bg-card shadow-xl">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <p className="text-sm font-medium">Notifications</p>
            <button className="text-xs font-medium text-brand" onClick={() => mark().catch((error) => toast.error(error.message))}>Mark all read</button>
          </div>
          <div className="max-h-80 overflow-auto">
            {notes.items.length === 0 ? <p className="px-3 py-6 text-sm text-muted">You are all caught up.</p> : notes.items.map((note) => (
              <button key={note.id} className="block w-full px-3 py-3 text-left hover:bg-slate-50 dark:hover:bg-white/5" onClick={() => { mark(note.id).catch(() => undefined); if (note.href) router.push(note.href); setOpen(false); }}>
                <p className={cn("text-sm", note.read ? "text-muted" : "font-medium")}>{note.title}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted">{note.body}</p>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
