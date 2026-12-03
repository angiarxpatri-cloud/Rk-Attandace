"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  ["/admin/assets", "Dashboard"],
  ["/admin/assets/register", "Register"],
  ["/admin/assets/categories", "Categories"],
  ["/admin/assets/allocations", "Allocations"],
  ["/admin/assets/maintenance", "Maintenance"],
  ["/admin/assets/vendors", "Vendors"],
  ["/admin/assets/licenses", "Licenses"],
  ["/admin/assets/inventory", "Inventory"],
  ["/admin/assets/audits", "Audits"],
  ["/admin/assets/scan", "QR"],
  ["/admin/assets/clearance", "Clearance"],
  ["/admin/assets/reports", "Reports"],
  ["/admin/assets/settings", "Settings"],
] as const;

export function AssetNav() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Assets">
      {LINKS.map(([href, label]) => {
        const active = href === "/admin/assets" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn("shrink-0 rounded-full px-3 py-1.5 text-sm", active ? "bg-brand-fill text-white" : "bg-card text-muted ring-1 ring-line")}>{label}</Link>;
      })}
    </nav>
  );
}
