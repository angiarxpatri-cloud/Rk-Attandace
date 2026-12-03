"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { motion } from "framer-motion";
import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  Calendar,
  CalendarDays,
  ChevronLeft,
  Clock3,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Megaphone,
  ScrollText,
  Tablet,
  Target,
  Menu,
  LifeBuoy,
  Receipt,
  GraduationCap,
  UserMinus,
  Package,
  PanelLeft,
  Settings,
  ShieldCheck,
  Timer,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { PushOptIn, PwaRegistrar } from "@/components/pwa";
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
  { href: "/admin/recruitment", label: "Recruitment", icon: Briefcase },
  { href: "/admin/performance", label: "Performance", icon: Target },
  { href: "/admin/assets", label: "Assets", icon: Package },
  { href: "/admin/helpdesk", label: "Helpdesk", icon: LifeBuoy },
  { href: "/admin/expenses", label: "Expenses", icon: Receipt },
  { href: "/admin/training", label: "Training", icon: GraduationCap },
  { href: "/admin/exit", label: "Exit", icon: UserMinus },
  { href: "/admin/attendance", label: "Attendance", icon: Clock3 },
  { href: "/admin/leaves", label: "Leave Management", icon: CalendarDays },
  { href: "/admin/shifts", label: "Shift Management", icon: Timer },
  { href: "/admin/holidays", label: "Holidays", icon: Calendar },
  { href: "/admin/departments", label: "Departments", icon: Building2 },
  { href: "/admin/payroll", label: "Payroll", icon: IndianRupee },
  { href: "/admin/reports", label: "Reports", icon: BarChart3 },
  { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
  { href: "/admin/notifications", label: "Notifications", icon: Bell },
  { href: "/admin/audit-logs", label: "Audit logs", icon: ScrollText },
  { href: "/admin/kiosk-devices", label: "Kiosk devices", icon: Tablet },
  { href: "/admin/users", label: "Users", icon: ShieldCheck, roles: ["super_admin"] },
  { href: "/admin/settings", label: "Settings", icon: Settings, roles: ["super_admin"] },
];

const employeeNav: NavItem[] = [
  { href: "/employee/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/employee/attendance", label: "Attendance", icon: Clock3 },
  { href: "/employee/leaves", label: "Leave", icon: CalendarDays },
  { href: "/employee/shifts", label: "Shifts", icon: Timer },
  { href: "/employee/announcements", label: "Notices", icon: Megaphone },
  { href: "/employee/notifications", label: "Updates", icon: Bell },
  { href: "/employee/payslips", label: "Pay", icon: IndianRupee },
  { href: "/employee/profile", label: "Profile", icon: Users },
  { href: "/employee/performance", label: "Performance", icon: Target },
  { href: "/employee/assets", label: "Assets", icon: Package },
  { href: "/employee/helpdesk", label: "Helpdesk", icon: LifeBuoy },
  { href: "/employee/expenses", label: "Expenses", icon: Receipt },
  { href: "/employee/training", label: "Training", icon: GraduationCap },
  { href: "/employee/exit", label: "Exit", icon: UserMinus },
];

export function AppShell({ roleGroup, children }: { roleGroup: "admin" | "employee"; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, signOut } = useAuth();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const open = menuPath === pathname;
  const [collapsed, setCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const nav = (roleGroup === "admin" ? adminNav : employeeNav).filter((item) => !item.roles || (user ? item.roles.includes(user.role) : false));
  const mobileNav = employeeNav.filter((item) => ["/employee/dashboard", "/employee/attendance", "/employee/leaves", "/employee/shifts", "/employee/payslips", "/employee/profile"].includes(item.href));
  const allowed = roleGroup === "admin" ? user?.role === "super_admin" || user?.role === "hr_admin" : user?.role === "employee";

  useEffect(() => {
    const stored = localStorage.getItem("rk-sidebar-collapsed") === "1";
    const timer = window.setTimeout(() => {
      setMounted(true);
      setCollapsed(stored);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login");
    else if (!allowed) router.replace(homeForRole(user.role));
  }, [allowed, loading, router, user]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  function toggleCollapsed() {
    setCollapsed((value) => {
      localStorage.setItem("rk-sidebar-collapsed", value ? "0" : "1");
      return !value;
    });
  }

  const gated = !mounted || loading || !user || !allowed;

  return (
    <div className="min-h-screen md:flex">
      {!gated && user ? (
        <aside className={cn("sticky top-0 hidden h-screen shrink-0 flex-col bg-[#111827] text-slate-200 transition-[width] duration-200 print:hidden md:flex", collapsed ? "w-[76px]" : "w-[248px]")}>
          <SidebarBody collapsed={collapsed} pathname={pathname} nav={nav} user={user} showCollapse onNavigate={() => undefined} onToggle={toggleCollapsed} onSignOut={async () => { await signOut(); router.replace("/login"); }} />
        </aside>
      ) : null}
      {open && !gated && user ? (
        <div className="fixed inset-0 z-40 print:hidden md:hidden">
          <button className="absolute inset-0 bg-slate-950/50" aria-label="Close menu" onClick={() => setMenuPath(null)} />
          <aside className="relative flex h-full w-[min(260px,100%)] min-h-0 flex-col overflow-hidden bg-[#111827] text-slate-200">
            <SidebarBody collapsed={false} pathname={pathname} nav={nav} user={user} showCollapse={false} onNavigate={() => setMenuPath(null)} onToggle={toggleCollapsed} onSignOut={async () => { await signOut(); router.replace("/login"); }} />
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
        {!gated && user ? <Topbar roleGroup={roleGroup} user={user} onMenu={() => setMenuPath(pathname)} onSignOut={async () => { await signOut(); router.replace("/login"); }} /> : null}
        {!gated && user ? <OfflineNotice /> : null}
        <motion.main key={pathname} initial={{ opacity: 0 }} animate={{ opacity: gated ? 0 : 1 }} transition={{ duration: 0.16 }} className={cn("mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8", roleGroup === "employee" && "pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8", gated && "invisible")} aria-hidden={gated}>
          <Crumbs pathname={pathname} />
          {children}
        </motion.main>
        {roleGroup === "employee" && !gated && user ? (
          <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] print:hidden md:hidden">
            {mobileNav.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={cn("flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] sm:text-[11px]", active ? "text-brand" : "text-muted")}>
                  <Icon className="h-5 w-5 shrink-0" />
                  <span className="max-w-full truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        ) : null}
        {!gated && user ? <PwaRegistrar /> : null}
      </div>
    </div>
  );
}

function SidebarBody({ collapsed, pathname, nav, user, showCollapse, onNavigate, onToggle, onSignOut }: {
  collapsed: boolean;
  pathname: string;
  nav: { href: string; label: string; icon: React.ComponentType<{ className?: string }> }[];
  user: { displayName: string; role: UserRole; photoURL: string };
  showCollapse: boolean;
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
        {showCollapse ? <button className={cn("grid h-10 w-10 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white", collapsed && "hidden")} aria-label="Collapse sidebar" onClick={onToggle}><ChevronLeft className="h-4 w-4" /></button> : null}
      </div>
      {showCollapse && collapsed ? <button className="mx-auto mb-2 grid h-10 w-10 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Expand sidebar" onClick={onToggle}><PanelLeft className="h-4 w-4" /></button> : null}
      <nav className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2 py-2">
        {groupNav(nav).map((group) => (
          <div key={group.label} className="space-y-1">
            {collapsed ? null : <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">{group.label}</p>}
            {group.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <Link key={item.href} href={item.href} title={item.label} aria-current={active ? "page" : undefined} onClick={onNavigate} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition", active ? "bg-indigo-600 text-white" : "text-slate-300 hover:bg-white/10 hover:text-white", collapsed && "justify-center px-0")}>
                  <Icon className="h-4 w-4 shrink-0" />
                  {collapsed ? null : <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        ))}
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

function groupNav(nav: NavItem[]) {
  const order = ["Overview", "People", "Hiring", "Performance", "Assets", "Helpdesk", "Expenses", "Training", "Exit", "Time", "Pay", "Company"];
  const grouped = new Map<string, NavItem[]>();
  for (const item of nav) {
    const label = item.href.includes("/dashboard") ? "Overview"
      : /recruitment/.test(item.href) ? "Hiring"
      : /performance/.test(item.href) ? "Performance"
      : /assets/.test(item.href) ? "Assets"
      : /helpdesk/.test(item.href) ? "Helpdesk"
      : /expenses/.test(item.href) ? "Expenses"
      : /training/.test(item.href) ? "Training"
      : /\/exit/.test(item.href) ? "Exit"
      : /employees|departments|users|profile/.test(item.href) ? "People"
      : /attendance|leaves|shifts|holidays/.test(item.href) ? "Time"
      : /payroll|payslips/.test(item.href) ? "Pay"
      : "Company";
    grouped.set(label, [...(grouped.get(label) ?? []), item]);
  }
  return order.filter((label) => grouped.has(label)).map((label) => ({ label, items: grouped.get(label) ?? [] }));
}

function OfflineNotice() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  if (!offline) return null;
  return <p className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-800 print:hidden dark:text-amber-200">No connection. Live records are unavailable, and nothing is saved until the server accepts it.</p>;
}

function Crumbs({ pathname }: { pathname: string }) {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const items = parts.map((part, index) => {
    const label = index === 0 ? (part === "admin" ? "Admin" : "Employee") : /^[A-Za-z0-9]{16,}$/.test(part) ? "Record" : part.replaceAll("-", " ");
    const href = index === 0 ? (part === "admin" ? "/admin/dashboard" : "/employee/dashboard") : `/${parts.slice(0, index + 1).join("/")}`;
    return { label, href, current: index === parts.length - 1 };
  });
  return (
    <nav aria-label="Breadcrumb" className="mb-4 truncate text-xs capitalize text-muted print:hidden">
      {items.map((item, index) => (
        <span key={`${item.href}-${index}`}>
          {index > 0 ? " / " : null}
          {item.current ? <span aria-current="page">{item.label}</span> : <Link href={item.href} className="hover:text-ink">{item.label}</Link>}
        </span>
      ))}
    </nav>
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
  const [searched, setSearched] = useState(false);
  const ready = roleGroup === "admin" && query.trim().length >= 2;
  const results = ready ? fetched : [];
  const router = useRouter();

  useEffect(() => {
    if (roleGroup !== "admin" || query.trim().length < 2) return;
    const controller = new AbortController();
    const handle = setTimeout(() => {
      api<{ items: { id: string; fullName: string; employeeCode: string; departmentName?: string }[] }>(`/api/employees?q=${encodeURIComponent(query)}&status=all`, { signal: controller.signal })
        .then((result) => { setFetched(result.items.slice(0, 6)); setSearched(true); })
        .catch((err: unknown) => { if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) return; setFetched([]); setSearched(true); });
    }, 220);
    return () => { controller.abort(); clearTimeout(handle); };
  }, [query, roleGroup]);

  return (
    <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center gap-3 border-b border-line bg-white px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] print:hidden dark:bg-[#111827] sm:px-6">
      <button className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-card md:hidden" onClick={onMenu} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
      <div className="flex min-w-0 items-center gap-2 md:hidden">
        <Mark className="h-9 w-9" />
        <p className="truncate text-sm font-semibold">RK Life Care</p>
      </div>
      {roleGroup === "admin" ? (
        <div className="relative min-w-0 w-full max-w-md flex-1 basis-full md:basis-auto" onKeyDown={(event) => { if (event.key === "Escape") { setQuery(""); setFetched([]); setSearched(false); } }}>
          <SearchInput value={query} onChange={(value) => { setQuery(value); setSearched(false); }} placeholder="Search people, IDs, phones" />
          {ready && searched && results.length === 0 ? <p className="absolute z-40 mt-2 w-full rounded-2xl border border-line bg-card px-3 py-3 text-sm text-muted shadow-xl">No matching employees.</p> : null}
          {results.length ? (
            <div className="absolute z-40 mt-2 w-full overflow-hidden rounded-2xl border border-line bg-card shadow-xl">
              {results.map((person) => (
                <button key={person.id} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-white/5" onClick={() => { setQuery(""); setFetched([]); setSearched(false); router.push(`/admin/employees/${person.id}`); }}>
                  <span>{person.fullName}<span className="ml-2 text-muted">{person.employeeCode}</span></span>
                  <span className="text-xs text-muted">{person.departmentName}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : <div className="flex-1" />}
      <p suppressHydrationWarning className="hidden shrink-0 text-sm text-muted xl:block">{format(new Date(), "EEE, d MMM yyyy")}</p>
      <PushOptIn role={roleGroup} />
      <ThemeToggle />
      <NotificationDropdown />
      <UserProfileMenu name={user.displayName} role={user.role} photoURL={user.photoURL} onSignOut={onSignOut} />
    </header>
  );
}
