import { guardRole } from "@/lib/server/guard";

export const instant = false;

export default async function KioskLayout({ children }: { children: React.ReactNode }) {
  await guardRole(["kiosk", "hr_admin", "super_admin"]);
  return children;
}
