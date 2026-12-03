"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  ["/admin/expenses", "Dashboard"],
  ["/admin/expenses/claims", "Claims"],
  ["/admin/expenses/advances", "Advances"],
  ["/admin/expenses/reports", "Reports"],
  ["/admin/expenses/settings", "Settings"],
] as const;

export function ExpenseNav() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-2 overflow-x-auto pb-1 text-sm" aria-label="Expenses">
      {LINKS.map(([href, label]) => {
        const active = href === "/admin/expenses" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        return <Link key={href} href={href} className={cn("shrink-0 rounded-full px-3 py-1.5", active ? "bg-brand-fill text-white" : "bg-white/5 text-muted")}>{label}</Link>;
      })}
    </nav>
  );
}
