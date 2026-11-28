import { AppShell } from "@/components/shell";
import { guardRole } from "@/lib/server/guard";

export const instant = false;

export default async function EmployeeLayout({ children }: { children: React.ReactNode }) {
  await guardRole(["employee"]);
  return <AppShell roleGroup="employee">{children}</AppShell>;
}
