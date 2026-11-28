"use client";

import { AppShell } from "@/components/shell";

export default function EmployeeLayout({ children }: { children: React.ReactNode }) {
  return <AppShell roleGroup="employee">{children}</AppShell>;
}
