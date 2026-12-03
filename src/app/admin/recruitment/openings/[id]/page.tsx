"use client";

import { useParams } from "next/navigation";
import { toast } from "sonner";
import { OpeningForm, type OpeningValues } from "@/components/opening-form";
import { RecruitmentNav } from "@/components/recruitment-nav";
import { useApiData } from "@/components/use-api";
import { Card, PageHeader } from "@/components/ui";
import { patchJson } from "@/lib/api";
import type { Department, Designation } from "@/types";

export default function EditOpeningPage() {
  const id = String(useParams().id || "");
  const org = useApiData<{ departments: Department[]; designations: Designation[] }>("/api/org");
  const openings = useApiData<{ items: Array<OpeningValues & { id: string; code: string }> }>("/api/recruitment/openings");
  const current = openings.data?.items.find((item) => item.id === id);
  async function onSubmit(values: OpeningValues) {
    await patchJson(`/api/recruitment/openings/${id}`, values);
    toast.success("Vacancy updated");
    openings.reload();
  }
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hiring" title={current ? `${current.code} · ${current.title}` : "Vacancy"} description="Publish makes it visible on the careers page. On hold, closed, and archived vacancies are hidden from the public." />
      <RecruitmentNav />
      <Card className="p-6">{org.data && current ? <OpeningForm initial={current} departments={org.data.departments} designations={org.data.designations} onSubmit={onSubmit} /> : <p className="text-sm text-muted">{openings.error || "Loading vacancy…"}</p>}</Card>
    </div>
  );
}
