"use client";

import Link from "next/link";
import { toast } from "sonner";
import { RecruitmentNav } from "@/components/recruitment-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { api } from "@/lib/api";

type Opening = { id: string; code: string; title: string; departmentName: string; location: string; employmentType: string; status: string; openings: number; deadline: string };

export default function OpeningsPage() {
  const { data, error, loading, reload } = useApiData<{ items: Opening[] }>("/api/recruitment/openings");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hiring" title="Job openings" description="Draft vacancies stay off the public careers page until you publish them." actions={<Link href="/admin/recruitment/openings/new"><Button>New vacancy</Button></Link>} />
      <RecruitmentNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading vacancies…</p> : null}
      {data && !data.items.length ? <EmptyState title="No vacancies" body="Create a draft, then publish it when applications should open." /> : null}
      <div className="grid gap-3">
        {data?.items.map((item) => (
          <Card key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <Link className="font-semibold" href={`/admin/recruitment/openings/${item.id}`}>{item.title}</Link>
              <p className="text-sm text-muted">{item.code} · {item.departmentName} · {item.location} · {item.openings} opening{item.openings === 1 ? "" : "s"}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={item.status} />
              <Button size="sm" variant="secondary" onClick={async () => { await api(`/api/recruitment/openings/${item.id}`, { method: "POST" }); toast.success("Draft copy created"); reload(); }}>Duplicate</Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
