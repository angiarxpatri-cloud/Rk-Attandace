"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  ["/admin/helpdesk", "Dashboard"],
  ["/admin/helpdesk/tickets", "All tickets"],
  ["/admin/helpdesk/pipeline", "Pipeline"],
  ["/admin/helpdesk/assigned", "Assigned to me"],
  ["/admin/helpdesk/teams", "Teams"],
  ["/admin/helpdesk/sla", "SLA"],
  ["/admin/helpdesk/escalations", "Escalations"],
  ["/admin/helpdesk/knowledge", "Knowledge"],
  ["/admin/helpdesk/reports", "Reports"],
  ["/admin/helpdesk/settings", "Settings"],
] as const;

export function HelpdeskNav() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-2 overflow-x-auto pb-1 text-sm" aria-label="Helpdesk">
      {LINKS.map(([href, label]) => {
        const active = href === "/admin/helpdesk" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        return <Link key={href} href={href} className={cn("shrink-0 rounded-full px-3 py-1.5", active ? "bg-brand-fill text-white" : "bg-white/5 text-muted")}>{label}</Link>;
      })}
    </nav>
  );
}
