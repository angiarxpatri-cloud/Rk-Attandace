"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { OpeningForm, type OpeningValues } from "@/components/opening-form";
import { RecruitmentNav } from "@/components/recruitment-nav";
import { useApiData } from "@/components/use-api";
import { Card, PageHeader } from "@/components/ui";
import { postJson } from "@/lib/api";
import type { Department, Designation } from "@/types";

export default function NewOpeningPage() {
  const router = useRouter();
  const org = useApiData<{ departments: Department[]; designations: Designation[] }>("/api/org");
  async function onSubmit(values: OpeningValues) {
    const saved = await postJson<{ id: string }>("/api/recruitment/openings", values);
    toast.success("Vacancy saved");
    router.push(`/admin/recruitment/openings/${saved.id}`);
  }
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hiring" title="New vacancy" description="Required fields are checked on the server. Salary stays visible only to HR." />
      <RecruitmentNav />
      <Card className="p-6">{org.data ? <OpeningForm departments={org.data.departments} designations={org.data.designations} onSubmit={onSubmit} /> : <p className="text-sm text-muted">Loading departments…</p>}</Card>
    </div>
  );
}
