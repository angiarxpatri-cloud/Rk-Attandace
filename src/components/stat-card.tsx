import type { LucideIcon } from "lucide-react";
import { Card, Skeleton } from "@/components/ui";

export function StatCard({
  label,
  value,
  icon: Icon,
  tone,
  loading,
}: {
  label: string;
  value: string | number | null | undefined;
  icon: LucideIcon;
  tone: string;
  loading?: boolean;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tone}`}><Icon className="h-4 w-4" /></span>
      </div>
      {loading ? <Skeleton className="mt-4 h-8 w-16" /> : <p className="mt-4 text-3xl font-semibold tracking-tight">{value ?? "—"}</p>}
    </Card>
  );
}
