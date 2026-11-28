import { AppShell } from "@/components/shell";
import { guardRole } from "@/lib/server/guard";

export const instant = false;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await guardRole(["super_admin", "hr_admin"]);
  return <AppShell roleGroup="admin">{children}</AppShell>;
}
