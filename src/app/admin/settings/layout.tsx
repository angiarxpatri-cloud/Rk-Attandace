import { guardRole } from "@/lib/server/guard";

export const instant = false;

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  await guardRole(["super_admin"]);
  return children;
}
