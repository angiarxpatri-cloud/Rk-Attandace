"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { motion } from "framer-motion";
import {
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  ChevronLeft,
  Clock3,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Tablet,
  Menu,
  PanelLeft,
  Settings,
  ShieldCheck,
  Timer,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { NotificationDropdown } from "@/components/notification-dropdown";
import { SearchInput } from "@/components/search-input";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserProfileMenu } from "@/components/user-profile-menu";
import { Avatar, Mark, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { homeForRole, ROLE_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types";

type NavItem = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; roles?: UserRole[] };

const adminNav: NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/employees", label: "Employees", icon: Users },
  { href: "/admin/attendance", label: "Attendance", icon: Clock3 },
  { href: "/admin/leaves", label: "Leave Management", icon: CalendarDays },
  { href: "/admin/shifts", label: "Shift Management", icon: Timer },
  { href: "/admin/departments", label: "Departments", icon: Building2 },
  { href: "/admin/reports", label: "Reports", icon: BarChart3 },
  { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
  { href: "/admin/kiosk-devices", label: "Kiosk devices", icon: Tablet },
  { href: "/admin/users", label: "Users", icon: ShieldCheck, roles: ["super_admin"] },
  { href: "/admin/settings", label: "Settings", icon: Settings, roles: ["super_admin"] },
];

const employeeNav: NavItem[] = [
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
  const [collapsed, setCollapsed] = useState(false);
  const nav = (roleGroup === "admin" ? adminNav : employeeNav).filter((item) => !item.roles || (user ? item.roles.includes(user.role) : false));
  const allowed = roleGroup === "admin" ? user?.role === "super_admin" || user?.role === "hr_admin" : user?.role === "employee";

  useEffect(() => {
    const stored = localStorage.getItem("rk-sidebar-collapsed") === "1";
    const timer = window.setTimeout(() => setCollapsed(stored), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login");
    else if (!allowed) router.replace(homeForRole(user.role));
  }, [allowed, loading, router, user]);

  function toggleCollapsed() {
    setCollapsed((value) => {
      localStorage.setItem("rk-sidebar-collapsed", value ? "0" : "1");
      return !value;
    });
  }

  const gated = loading || !user || !allowed;

  return (
    <div className="min-h-screen md:flex">
      {!gated && user ? (
        <aside className={cn("sticky top-0 hidden h-screen shrink-0 flex-col bg-[#111827] text-slate-200 transition-[width] duration-200 md:flex", collapsed ? "w-[76px]" : "w-[248px]")}>
          <SidebarBody collapsed={collapsed} pathname={pathname} nav={nav} user={user} onNavigate={() => undefined} onToggle={toggleCollapsed} onSignOut={async () => { await signOut(); router.replace("/login"); }} />
        </aside>
      ) : null}
      {open && !gated && user ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button className="absolute inset-0 bg-slate-950/50" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="relative flex h-full w-[260px] flex-col bg-[#111827] text-slate-200">
            <SidebarBody collapsed={false} pathname={pathname} nav={nav} user={user} onNavigate={() => setOpen(false)} onToggle={toggleCollapsed} onSignOut={async () => { await signOut(); router.replace("/login"); }} />
          </aside>
        </div>
      ) : null}
      <div className="relative min-w-0 flex-1">
        {gated ? (
          <div className="absolute inset-0 z-20 grid place-items-center bg-app">
            <div className="w-full max-w-sm space-y-3 px-6">
              <Skeleton className="h-12 w-12 rounded-2xl" />
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-64" />
            </div>
          </div>
        ) : null}
        {!gated && user ? <Topbar roleGroup={roleGroup} user={user} onMenu={() => setOpen(true)} onSignOut={async () => { await signOut(); router.replace("/login"); }} /> : null}
        <motion.main key={pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: gated ? 0 : 1, y: 0 }} transition={{ duration: 0.22 }} className={cn("mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8", roleGroup === "employee" && "pb-24 md:pb-8", gated && "invisible")} aria-hidden={gated}>
          {children}
        </motion.main>
        {roleGroup === "employee" && !gated && user ? (
          <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-card md:hidden">
            {nav.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link key={item.href} href={item.href} className={cn("flex flex-col items-center gap-1 px-1 py-2 text-[11px]", active ? "text-brand" : "text-muted")}>
                  <Icon className="h-5 w-5" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        ) : null}
      </div>
    </div>
  );
}

function SidebarBody({ collapsed, pathname, nav, user, onNavigate, onToggle, onSignOut }: {
  collapsed: boolean;
  pathname: string;
  nav: { href: string; label: string; icon: React.ComponentType<{ className?: string }> }[];
  user: { displayName: string; role: UserRole; photoURL: string };
  onNavigate: () => void;
  onToggle: () => void;
  onSignOut: () => void;
}) {
  return (
    <>
      <div className={cn("flex items-center gap-3 px-3 py-4", collapsed ? "justify-center" : "px-4")}>
        <Mark className="h-11 w-11 shrink-0" />
        {collapsed ? null : (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">RK Life Care</p>
            <p className="truncate text-[11px] text-slate-400">Serving Healthier Life</p>
          </div>
        )}
        <button className={cn("rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white", collapsed && "hidden")} aria-label="Collapse sidebar" onClick={onToggle}><ChevronLeft className="h-4 w-4" /></button>
      </div>
      {collapsed ? <button className="mx-auto mb-2 rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Expand sidebar" onClick={onToggle}><PanelLeft className="h-4 w-4" /></button> : null}
      <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-2">
        {nav.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} title={item.label} onClick={onNavigate} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition", active ? "bg-indigo-500 text-white" : "text-slate-300 hover:bg-white/10 hover:text-white", collapsed && "justify-center px-0")}>
              <Icon className="h-4 w-4 shrink-0" />
              {collapsed ? null : <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>
      <div className={cn("m-2 rounded-2xl bg-white/5 p-3", collapsed && "px-2")}>
        <div className={cn("flex items-center gap-3", collapsed && "justify-center")}>
          <Avatar name={user.displayName} src={user.photoURL} className="h-9 w-9" />
          {collapsed ? null : (
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">{user.displayName}</p>
              <p className="truncate text-xs text-slate-400">{ROLE_LABELS[user.role]}</p>
            </div>
          )}
        </div>
        <button onClick={onSignOut} className={cn("mt-3 flex w-full items-center gap-2 rounded-xl px-2 py-2 text-sm text-slate-300 hover:bg-white/10 hover:text-white", collapsed && "justify-center px-0")}>
          <LogOut className="h-4 w-4" /> {collapsed ? null : "Sign out"}
        </button>
      </div>
    </>
  );
}

function Topbar({ roleGroup, user, onMenu, onSignOut }: {
  roleGroup: "admin" | "employee";
  user: { displayName: string; role: UserRole; photoURL: string };
  onMenu: () => void;
  onSignOut: () => void;
}) {
  const [query, setQuery] = useState("");
  const [fetched, setFetched] = useState<{ id: string; fullName: string; employeeCode: string; departmentName?: string }[]>([]);
  const results = roleGroup === "admin" && query.trim().length >= 2 ? fetched : [];
  const router = useRouter();

  useEffect(() => {
    if (roleGroup !== "admin" || query.trim().length < 2) return;
    const handle = setTimeout(() => {
      api<{ items: { id: string; fullName: string; employeeCode: string; departmentName?: string }[] }>(`/api/employees?q=${encodeURIComponent(query)}&status=all`)
        .then((result) => setFetched(result.items.slice(0, 6)))
        .catch(() => setFetched([]));
    }, 220);
    return () => clearTimeout(handle);
  }, [query, roleGroup]);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-white px-4 dark:bg-[#111827] sm:px-6">
      <button className="rounded-xl border border-line bg-card p-2 md:hidden" onClick={onMenu} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
      <div className="flex min-w-0 items-center gap-2 md:hidden">
        <Mark className="h-9 w-9" />
        <p className="truncate text-sm font-semibold">RK Life Care</p>
      </div>
      {roleGroup === "admin" ? (
        <div className="relative hidden min-w-0 max-w-md flex-1 md:block">
          <SearchInput value={query} onChange={setQuery} placeholder="Search people, IDs, phones" />
          {results.length ? (
            <div className="absolute z-40 mt-2 w-full overflow-hidden rounded-2xl border border-line bg-card shadow-xl">
              {results.map((person) => (
                <button key={person.id} className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-white/5" onClick={() => { setQuery(""); setFetched([]); router.push(`/admin/employees/${person.id}`); }}>
                  <span>{person.fullName}<span className="ml-2 text-muted">{person.employeeCode}</span></span>
                  <span className="text-xs text-muted">{person.departmentName}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : <div className="flex-1" />}
      <p suppressHydrationWarning className="hidden shrink-0 text-sm text-muted xl:block">{format(new Date(), "EEE, d MMM yyyy")}</p>
      <ThemeToggle />
      <NotificationDropdown />
      <UserProfileMenu name={user.displayName} role={user.role} photoURL={user.photoURL} onSignOut={onSignOut} />
    </header>
  );
}
