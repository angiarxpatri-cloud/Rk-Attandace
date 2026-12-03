"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  ["/admin/performance", "Dashboard"],
  ["/admin/performance/cycles", "Cycles"],
  ["/admin/performance/goals", "Goals"],
  ["/admin/performance/reviews", "Reviews"],
  ["/admin/performance/plans", "Plans"],
  ["/admin/performance/ratings", "Ratings"],
  ["/admin/performance/reports", "Reports"],
] as const;

export function PerformanceNav() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Performance">
      {LINKS.map(([href, label]) => {
        const active = href === "/admin/performance" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn("shrink-0 rounded-full px-3 py-1.5 text-sm", active ? "bg-brand-fill text-white" : "bg-card text-muted ring-1 ring-line")}>{label}</Link>;
      })}
    </nav>
  );
}
