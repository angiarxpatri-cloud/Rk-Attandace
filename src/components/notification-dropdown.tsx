"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { api, patchJson } from "@/lib/api";
import { firebaseDb, isFirebaseConfigured } from "@/lib/firebase/client";
import { cn, internalPath } from "@/lib/utils";
import type { AppNotification } from "@/types";

export function NotificationDropdown() {
  const router = useRouter();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState<{ items: AppNotification[]; unread: number }>({ items: [], unread: 0 });

  useEffect(() => {
    if (!user) return;
    if (!isFirebaseConfigured()) {
      api<{ items: AppNotification[]; unread: number }>("/api/notifications").then(setNotes).catch(() => undefined);
      return;
    }
    const rows = query(collection(firebaseDb(), "notifications"), where("userId", "==", user.uid), orderBy("createdAt", "desc"), limit(30));
    const unsubscribe = onSnapshot(rows, (snap) => {
      const items = snap.docs.map((doc) => {
        const data = doc.data();
        const created = data.createdAt && typeof data.createdAt.toDate === "function" ? data.createdAt.toDate().toISOString() : null;
        return { id: doc.id, userId: user.uid, title: String(data.title ?? ""), body: String(data.body ?? ""), type: String(data.type ?? ""), href: String(data.href ?? ""), read: data.read === true, createdAt: created };
      });
      setNotes({ items, unread: items.filter((item) => !item.read).length });
      api<{ unread: number }>("/api/notifications").then((data) => setNotes((current) => ({ ...current, unread: data.unread }))).catch(() => undefined);
    }, () => {
      api<{ items: AppNotification[]; unread: number }>("/api/notifications").then(setNotes).catch(() => undefined);
    });
    return () => unsubscribe();
  }, [user]);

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

  async function mark(id?: string) {
    const next = await patchJson<{ items: AppNotification[]; unread: number }>("/api/notifications", id ? { ids: [id] } : { all: true });
    setNotes(next);
  }

  return (
    <div className="relative" ref={panel}>
      <button className="relative grid h-10 w-10 place-items-center rounded-xl border border-line bg-card" aria-label="Notifications" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <Bell className="h-4 w-4" />
        {user && notes.unread ? <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand-fill px-1 text-[10px] text-white">{notes.unread > 99 ? "99+" : notes.unread}</span> : null}
      </button>
      {open ? (
        <div className="absolute right-0 z-40 mt-2 w-[min(20rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-line bg-card shadow-xl">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <p className="text-sm font-medium">Notifications</p>
            <div className="flex gap-3">
              <Link href={user?.role === "employee" ? "/employee/notifications" : "/admin/notifications"} className="text-xs font-medium text-brand" onClick={() => setOpen(false)}>View all</Link>
              <button className="text-xs font-medium text-brand" onClick={() => mark().catch((error) => toast.error(error.message))}>Mark all read</button>
            </div>
          </div>
          <div className="max-h-80 overflow-auto">
            {!user || notes.items.length === 0 ? <p className="px-3 py-6 text-sm text-muted">You are all caught up.</p> : notes.items.map((note) => (
              <button key={note.id} className="block w-full px-3 py-3 text-left hover:bg-slate-50 dark:hover:bg-white/5" onClick={() => { mark(note.id).catch(() => undefined); const href = internalPath(note.href); if (href && (user?.role !== "employee" || href.startsWith("/employee/"))) router.push(href); setOpen(false); }}>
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
