import Link from "next/link";
import { connection } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { homeForRole } from "@/lib/labels";
import { Button } from "@/components/ui";

export const instant = false;

export default async function AccessDeniedPage() {
  await connection();
  let href = "/login";
  let label = "Back to sign in";
  try {
    const user = await requireAuth();
    href = homeForRole(user.role);
    label = "Go to your workspace";
  } catch {
    href = "/login";
  }

  return (
    <main className="grid min-h-screen place-items-center bg-app px-4">
      <div className="w-full max-w-md rounded-3xl border border-line bg-card p-8 text-center shadow-[0_16px_40px_rgba(15,23,42,0.06)]">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">RK Life Care</p>
        <h1 className="mt-3 text-3xl font-semibold text-ink">Access denied</h1>
        <p className="mt-2 text-sm leading-6 text-muted">This account does not have permission to open that page. Your other workspaces are unchanged.</p>
        <Link href={href} className="mt-6 inline-flex"><Button>{label}</Button></Link>
      </div>
    </main>
  );
}
