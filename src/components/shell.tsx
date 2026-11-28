"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  Clock3,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Search,
  Settings,
  Sun,
  Timer,
  Users,
  X,
} from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { Avatar, Mark, Skeleton } from "@/components/ui";
import { api, patchJson } from "@/lib/api";
import { homeForRole, ROLE_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { AppNotification, UserRole } from "@/types";

const adminNav = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/employees", label: "Employees", icon: Users },
  { href: "/admin/attendance", label: "Attendance", icon: Clock3 },
  { href: "/admin/leaves", label: "Leave", icon: CalendarDays },
  { href: "/admin/shifts", label: "Shifts", icon: Timer },
  { href: "/admin/departments", label: "Organization", icon: Building2 },
  { href: "/admin/reports", label: "Reports", icon: BarChart3 },
  { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

const employeeNav = [
  { href: "/employee/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/employee/attendance", label: "Attendance", icon: Clock3 },
  { href: "/employee/leaves", label: "Leave", icon: CalendarDays },
  { href: "/employee/notifications", label: "Updates", icon: Bell },
  { href: "/employee/profile", label: "Profile", icon: Users },
];

export function AppShell({ roleGroup, children }: { roleGroup: "admin" | "employee"; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const nav = roleGroup === "admin" ? adminNav : employeeNav;
  const allowed = roleGroup === "admin" ? user?.role === "super_admin" || user?.role === "hr_admin" : user?.role === "employee";

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login");
    else if (!allowed) router.replace(homeForRole(user.role));
  }, [allowed, loading, router, user]);

  if (loading || !user || !allowed) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="w-full max-w-sm space-y-3 px-6">
          <Skeleton className="h-12 w-12 rounded-2xl" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-64" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[268px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col bg-[#07111f] text-slate-300 lg:flex">
        <SidebarBody pathname={pathname} nav={nav} user={user} onNavigate={() => undefined} onSignOut={async () => { await signOut(); router.replace("/login"); }} />
      </aside>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button className="absolute inset-0 bg-slate-950/60" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="relative flex h-full w-[280px] flex-col bg-[#07111f] text-slate-300">
            <SidebarBody pathname={pathname} nav={nav} user={user} onNavigate={() => setOpen(false)} onSignOut={async () => { await signOut(); router.replace("/login"); }} />
          </aside>
        </div>
      ) : null}
      <div className="min-w-0">
        <Topbar roleGroup={roleGroup} onMenu={() => setOpen(true)} />
        <motion.main key={pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </motion.main>
      </div>
    </div>
  );
}

function SidebarBody({ pathname, nav, user, onNavigate, onSignOut }: {
  pathname: string;
  nav: { href: string; label: string; icon: React.ComponentType<{ className?: string }> }[];
  user: { displayName: string; role: UserRole; photoURL: string };
  onNavigate: () => void;
  onSignOut: () => void;
}) {
  return (
    <>
      <div className="flex items-center gap-3 px-5 py-6">
        <Mark />
        <div>
          <p className="text-sm font-semibold text-white">RK Life Care</p>
          <p className="text-xs text-slate-400">Serving Healthier Life</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {nav.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} onClick={onNavigate} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition", active ? "bg-white/10 text-white shadow-inner" : "hover:bg-white/5 hover:text-white")}>
              <Icon className={cn("h-4 w-4", active ? "text-blue-300" : "text-slate-400")} />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="m-3 rounded-2xl bg-white/5 p-3">
        <div className="flex items-center gap-3">
          <Avatar name={user.displayName} src={user.photoURL} className="h-9 w-9" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-white">{user.displayName}</p>
            <p className="truncate text-xs text-slate-400">{ROLE_LABELS[user.role]}</p>
          </div>
        </div>
        <button onClick={onSignOut} className="mt-3 flex w-full items-center gap-2 rounded-xl px-2 py-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white">
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
    </>
  );
}

function Topbar({ roleGroup, onMenu }: { roleGroup: "admin" | "employee"; onMenu: () => void }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ id: string; fullName: string; employeeCode: string; departmentName?: string }[]>([]);
  const [notes, setNotes] = useState<{ items: AppNotification[]; unread: number }>({ items: [], unread: 0 });
  const [openNotes, setOpenNotes] = useState(false);
  const router = useRouter();

  useEffect(() => {
    api<{ items: AppNotification[]; unread: number }>("/api/notifications").then(setNotes).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (roleGroup !== "admin" || query.trim().length < 2) {
      setResults([]);
      return;
    }
    const handle = setTimeout(() => {
      api<{ items: { id: string; fullName: string; employeeCode: string; departmentName?: string }[] }>(`/api/employees?q=${encodeURIComponent(query)}&status=all`)
        .then((result) => setResults(result.items.slice(0, 6)))
        .catch(() => setResults([]));
    }, 220);
    return () => clearTimeout(handle);
  }, [query, roleGroup]);

  async function mark(id?: string) {
    const next = await patchJson<{ items: AppNotification[]; unread: number }>("/api/notifications", id ? { ids: [id] } : { all: true });
    setNotes(next);
  }

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line/80 bg-app/80 px-4 backdrop-blur-xl sm:px-6">
      <button className="rounded-xl p-2 lg:hidden" onClick={onMenu} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
      {roleGroup === "admin" ? (
        <div className="relative hidden max-w-md flex-1 md:block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search people, IDs, phones" className="h-10 w-full rounded-xl border border-line bg-card pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10" />
          {results.length ? (
            <div className="absolute mt-2 w-full overflow-hidden rounded-2xl border border-line bg-card shadow-xl">
              {results.map((person) => (
                <button key={person.id} className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-white/5" onClick={() => { setQuery(""); setResults([]); router.push(`/admin/employees/${person.id}`); }}>
                  <span>{person.fullName}<span className="ml-2 text-muted">{person.employeeCode}</span></span>
                  <span className="text-xs text-muted">{person.departmentName}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : <div className="flex-1" />}
      <button className="rounded-xl border border-line bg-card p-2" aria-label="Toggle theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
        {resolvedTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>
      <div className="relative">
        <button className="relative rounded-xl border border-line bg-card p-2" aria-label="Notifications" onClick={() => setOpenNotes((value) => !value)}>
          <Bell className="h-4 w-4" />
          {notes.unread ? <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-blue-600 px-1 text-[10px] text-white">{notes.unread}</span> : null}
        </button>
        {openNotes ? (
          <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-line bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-3 py-2">
              <p className="text-sm font-medium">Notifications</p>
              <button className="text-xs text-blue-600" onClick={() => mark().catch((error) => toast.error(error.message))}>Mark all read</button>
            </div>
            <div className="max-h-80 overflow-auto">
              {notes.items.length === 0 ? <p className="px-3 py-6 text-sm text-muted">You are all caught up.</p> : notes.items.map((note) => (
                <button key={note.id} className="block w-full px-3 py-3 text-left hover:bg-slate-50 dark:hover:bg-white/5" onClick={() => { mark(note.id).catch(() => undefined); if (note.href) router.push(note.href); setOpenNotes(false); }}>
                  <p className={cn("text-sm", note.read ? "text-muted" : "font-medium")}>{note.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted">{note.body}</p>
                </button>
              ))}
            </div>
            <button className="absolute right-2 top-2 hidden" onClick={() => setOpenNotes(false)}><X className="h-3 w-3" /></button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
