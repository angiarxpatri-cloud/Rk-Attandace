"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { RecruitmentNav } from "@/components/recruitment-nav";
import { useApiData } from "@/components/use-api";
import { PageHeader, Select, StatusBadge } from "@/components/ui";
import { postJson } from "@/lib/api";
import { PIPELINE_STAGES } from "@/lib/recruitment";

type Row = { id: string; fullName: string; jobTitle: string; jobId: string; status: string; assignedRecruiterId: string; assignedRecruiterName: string };
const OUTCOMES = ["rejected", "withdrawn", "offer_declined"];

export default function PipelinePage() {
  const [jobId, setJobId] = useState("");
  const [recruiterId, setRecruiterId] = useState("");
  const [dragged, setDragged] = useState("");
  const applications = useApiData<{ items: Row[] }>(`/api/recruitment/applications?jobId=${jobId}&recruiterId=${recruiterId}&pageSize=100`);
  const jobs = useApiData<{ items: { id: string; title: string }[] }>("/api/recruitment/openings");
  const team = useApiData<{ items: { id: string; name: string }[] }>("/api/recruitment/team");
  const columns = [...PIPELINE_STAGES, ...OUTCOMES];
  async function drop(status: string) {
    const id = dragged;
    setDragged("");
    if (!id) return;
    try {
      await postJson(`/api/recruitment/applications/${id}/stage`, { status });
      toast.success("Stage saved");
      applications.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The stage was not changed.");
    }
  }
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hiring" title="Pipeline" description="A card moves only after the server accepts the stage. Joined and offer accepted are recorded by offer response and employee conversion." />
      <RecruitmentNav />
      <div className="grid gap-3 md:grid-cols-2">
        <Select value={jobId} onChange={(event) => setJobId(event.target.value)} aria-label="Vacancy"><option value="">All vacancies</option>{jobs.data?.items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</Select>
        <Select value={recruiterId} onChange={(event) => setRecruiterId(event.target.value)} aria-label="Recruiter"><option value="">All recruiters</option>{team.data?.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {columns.map((status) => {
          const cards = (applications.data?.items ?? []).filter((item) => item.status === status);
          return (
            <section key={status} className="w-64 shrink-0 rounded-2xl bg-slate-50 p-3 dark:bg-white/5" onDragOver={(event) => event.preventDefault()} onDrop={() => drop(status)}>
              <div className="mb-3 flex items-center justify-between"><StatusBadge value={status} /><span className="text-xs text-muted">{cards.length}</span></div>
              <div className="space-y-2">
                {cards.map((card) => (
                  <article key={card.id} draggable onDragStart={() => setDragged(card.id)} className="cursor-grab rounded-xl border border-line bg-card p-3 text-sm">
                    <Link className="font-medium" href={`/admin/recruitment/candidates/${card.id}`}>{card.fullName}</Link>
                    <p className="text-xs text-muted">{card.jobTitle}</p>
                    <p className="text-xs text-muted">{card.assignedRecruiterName || "Unassigned"}</p>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
