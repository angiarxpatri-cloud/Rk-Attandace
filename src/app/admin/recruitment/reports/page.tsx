"use client";

import { useState } from "react";
import { RecruitmentNav } from "@/components/recruitment-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, Input, PageHeader, Select } from "@/components/ui";
import type { Department } from "@/types";

type Report = {
  applicationsByJob: { name: string; total: number }[];
  applicationsByDepartment: { name: string; total: number }[];
  sources: { name: string; total: number }[];
  funnel: { name: string; total: number }[];
  interviewRecommendationRate: number | null;
  feedbackCount: number;
  offerAcceptanceRate: number | null;
  decidedOffers: number;
  timeToHireDays: number | null;
  timeToHireCount: number;
  vacancies: { status: string; title: string }[];
  joining: { name: string; job: string; employeeId: string; joinedAt: string | null }[];
};

export default function RecruitmentReportsPage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [jobId, setJobId] = useState("");
  const [recruiterId, setRecruiterId] = useState("");
  const query = `/api/recruitment/reports?from=${from}&to=${to}&departmentId=${departmentId}&jobId=${jobId}&recruiterId=${recruiterId}`;
  const report = useApiData<Report>(query);
  const org = useApiData<{ departments: Department[] }>("/api/org");
  const jobs = useApiData<{ items: { id: string; title: string }[] }>("/api/recruitment/openings");
  const team = useApiData<{ items: { id: string; name: string }[] }>("/api/recruitment/team");
  const vacancyCounts = new Map<string, number>();
  report.data?.vacancies.forEach((item) => vacancyCounts.set(item.status, (vacancyCounts.get(item.status) ?? 0) + 1));
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hiring" title="Recruitment reports" description="Offer acceptance uses accepted and declined offers only. Time to hire averages joined applications that have both dates. A blank rate means there is no decided data." actions={<Button variant="secondary" onClick={() => window.open(`${query}&format=csv`, "_blank", "noopener")}>Export CSV</Button>} />
      <RecruitmentNav />
      <div className="grid gap-3 md:grid-cols-5">
        <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="From" />
        <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label="To" />
        <Select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} aria-label="Department"><option value="">All departments</option>{org.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
        <Select value={jobId} onChange={(event) => setJobId(event.target.value)} aria-label="Job"><option value="">All jobs</option>{jobs.data?.items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</Select>
        <Select value={recruiterId} onChange={(event) => setRecruiterId(event.target.value)} aria-label="Recruiter"><option value="">All recruiters</option>{team.data?.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
      </div>
      {report.error ? <p className="text-sm text-rose-600">{report.error}</p> : null}
      {report.data ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5"><h2 className="font-semibold">Rates</h2><p className="mt-3 text-sm">Hire recommendations: {report.data.interviewRecommendationRate == null ? "No feedback yet" : `${report.data.interviewRecommendationRate}% of ${report.data.feedbackCount} feedback forms`}</p><p className="text-sm">Offer acceptance: {report.data.offerAcceptanceRate == null ? "No decided offers" : `${report.data.offerAcceptanceRate}% of ${report.data.decidedOffers} decided offers`}</p><p className="text-sm">Average time to hire: {report.data.timeToHireDays == null ? "No completed joins in this filter" : `${report.data.timeToHireDays} days across ${report.data.timeToHireCount} joins`}</p></Card>
          <CountCard title="Vacancy status" items={[...vacancyCounts.entries()].map(([name, total]) => ({ name, total }))} />
          <CountCard title="Applications by job" items={report.data.applicationsByJob} />
          <CountCard title="Applications by department" items={report.data.applicationsByDepartment} />
          <CountCard title="Sources" items={report.data.sources} />
          <CountCard title="Funnel" items={report.data.funnel} />
          <Card className="p-5 lg:col-span-2"><h2 className="font-semibold">Joining</h2><ul className="mt-3 space-y-2 text-sm">{report.data.joining.map((item) => <li key={`${item.employeeId}-${item.joinedAt}`}>{item.name} · {item.job}</li>)}{!report.data.joining.length ? <li className="text-muted">No joined candidates in this filter.</li> : null}</ul></Card>
        </div>
      ) : null}
    </div>
  );
}

function CountCard({ title, items }: { title: string; items: { name: string; total: number }[] }) {
  return <Card className="p-5"><h2 className="font-semibold">{title}</h2><ul className="mt-3 space-y-2 text-sm">{items.map((item) => <li key={item.name} className="flex justify-between gap-3"><span className="capitalize">{item.name.replaceAll("_", " ")}</span><span>{item.total}</span></li>)}{!items.length ? <li className="text-muted">No rows.</li> : null}</ul></Card>;
}
