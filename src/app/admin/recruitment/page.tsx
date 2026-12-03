"use client";

import Link from "next/link";
import { RecruitmentNav } from "@/components/recruitment-nav";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui";

type Summary = {
  stats: Record<string, number>;
  funnel: { status: string; count: number }[];
  byDepartment: { name: string; total: number }[];
  byJob: { name: string; total: number }[];
  recent: { id: string; fullName: string; jobTitle: string; status: string; appliedAt: string | null }[];
  upcoming: { id: string; date: string; startTime: string; candidateName: string; jobTitle: string; round: string }[];
  activity: { id: string; summary: string; actorName: string; createdAt: string | null }[];
};

const TILES = [
  ["openings", "Job openings"],
  ["active", "Active vacancies"],
  ["applicants", "Applicants"],
  ["newApplications", "New applications"],
  ["shortlisted", "Shortlisted"],
  ["interviewsScheduled", "Interviews scheduled"],
  ["selected", "Selected"],
  ["rejected", "Rejected"],
  ["offersPending", "Offers pending"],
  ["offersAccepted", "Offers accepted"],
  ["joined", "Joined"],
] as const;

export default function RecruitmentDashboard() {
  const { data, error, loading } = useApiData<Summary>("/api/recruitment/summary");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hiring" title="Recruitment" description="Counts come from stored vacancies, applications, interviews, and offers. Offers pending means approval, approved, or released, and not yet accepted or declined." actions={<Link className="text-sm font-medium text-brand" href="/careers">Public careers page</Link>} />
      <RecruitmentNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading recruitment records…</p> : null}
      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {TILES.map(([key, label]) => <Card key={key} className="p-4"><p className="text-xs uppercase tracking-wide text-muted">{label}</p><p className="mt-2 text-2xl font-semibold">{data.stats[key] ?? 0}</p></Card>)}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5"><h2 className="font-semibold">Funnel</h2><ul className="mt-3 space-y-2">{data.funnel.map((item) => <li key={item.status} className="flex items-center justify-between text-sm"><StatusBadge value={item.status} /><span>{item.count}</span></li>)}</ul></Card>
            <Card className="p-5"><h2 className="font-semibold">By department</h2>{data.byDepartment.length ? <ul className="mt-3 space-y-2 text-sm">{data.byDepartment.map((item) => <li key={item.name} className="flex justify-between"><span>{item.name}</span><span>{item.total}</span></li>)}</ul> : <EmptyState title="No applications" body="Department totals appear after the first application." />}</Card>
            <Card className="p-5"><h2 className="font-semibold">By position</h2>{data.byJob.length ? <ul className="mt-3 space-y-2 text-sm">{data.byJob.map((item) => <li key={item.name} className="flex justify-between gap-3"><span className="truncate">{item.name}</span><span>{item.total}</span></li>)}</ul> : <EmptyState title="No applications" body="Position totals appear after the first application." />}</Card>
            <Card className="p-5"><h2 className="font-semibold">Recent applicants</h2>{data.recent.length ? <ul className="mt-3 space-y-2 text-sm">{data.recent.map((item) => <li key={item.id}><Link className="font-medium" href={`/admin/recruitment/candidates/${item.id}`}>{item.fullName}</Link><span className="text-muted"> · {item.jobTitle}</span></li>)}</ul> : <EmptyState title="No applicants yet" body="Published vacancies receive applications from the careers page." />}</Card>
            <Card className="p-5"><h2 className="font-semibold">Upcoming interviews</h2>{data.upcoming.length ? <ul className="mt-3 space-y-2 text-sm">{data.upcoming.map((item) => <li key={item.id}>{item.date} {item.startTime} · {item.candidateName} · {item.round}</li>)}</ul> : <EmptyState title="No upcoming interviews" body="Scheduled interviews for today and later appear here." />}</Card>
            <Card className="p-5"><h2 className="font-semibold">Recent activity</h2>{data.activity.length ? <ul className="mt-3 space-y-2 text-sm">{data.activity.map((item) => <li key={item.id}>{item.summary} <span className="text-muted">· {item.actorName}</span></li>)}</ul> : <EmptyState title="No recruitment activity" body="Creating a vacancy records the first activity." />}</Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
