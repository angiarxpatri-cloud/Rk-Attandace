"use client";

import { useState } from "react";
import { PerformanceNav } from "@/components/performance-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";

type Review = { id: string; employeeName: string; departmentName: string; cycleName: string; selfStatus: string; managerStatus: string; hrStatus: string; overallScore: number | null; finalRatingLabel: string };
type Report = { reviews: Review[]; goals: { id: string; title: string; employeeName: string; progress: number; status: string }[]; training: { id: string; employeeName: string; recommendation: string }[]; plans: { id: string; employeeName: string; planType: string; progress: number; status: string }[]; pending: Review[] };

export default function PerformanceReportsPage() {
  const options = useApiData<{ departments: { id: string; name: string }[]; designations: { id: string; name: string }[]; employees: { id: string; name: string }[] }>("/api/performance/options");
  const cycles = useApiData<{ items: { id: string; name: string }[] }>("/api/performance/cycles");
  const [filters, setFilters] = useState({ from: "", to: "", departmentId: "", designationId: "", cycleId: "", managerId: "" });
  const query = new URLSearchParams(filters).toString();
  const report = useApiData<Report>(`/api/performance/reports?${query}`);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Performance" title="Performance reports" description="Scores appear only where a saved scoring method produced one. Salary amounts are not included in this export." actions={<Button type="button" onClick={() => window.open(`/api/performance/reports?${query}&format=csv`)}>Export CSV</Button>} />
      <PerformanceNav />
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Field label="From"><Input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></Field>
        <Field label="To"><Input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></Field>
        <Field label="Department"><Select value={filters.departmentId} onChange={(event) => setFilters({ ...filters, departmentId: event.target.value })}><option value="">All</option>{(options.data?.departments ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Designation"><Select value={filters.designationId} onChange={(event) => setFilters({ ...filters, designationId: event.target.value })}><option value="">All</option>{(options.data?.designations ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Cycle"><Select value={filters.cycleId} onChange={(event) => setFilters({ ...filters, cycleId: event.target.value })}><option value="">All</option>{(cycles.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Reviewer"><Select value={filters.managerId} onChange={(event) => setFilters({ ...filters, managerId: event.target.value })}><option value="">All</option>{(options.data?.employees ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
      </Card>
      {report.error ? <p className="text-sm text-rose-600">{report.error}</p> : null}
      {report.data && report.data.reviews.length === 0 ? <EmptyState title="No matching appraisals" body="Change the filters or activate a review cycle." /> : null}
      {report.data && report.data.reviews.length > 0 ? (
        <div className="space-y-4 text-sm">
          <h2 className="font-semibold">Appraisals</h2>
          <ul>{report.data.reviews.map((item) => <li key={item.id}>{item.employeeName} · {item.departmentName} · {item.cycleName} · {item.hrStatus} · {item.overallScore ?? "no score"} {item.finalRatingLabel}</li>)}</ul>
          <h2 className="font-semibold">Pending</h2>
          <p>{report.data.pending.length} appraisals are not finalized or rejected.</p>
          <h2 className="font-semibold">Goals</h2>
          <ul>{report.data.goals.map((item) => <li key={item.id}>{item.employeeName}: {item.title} · {item.progress}% · {item.status}</li>)}</ul>
          <h2 className="font-semibold">Training recommendations</h2>
          <ul>{report.data.training.map((item) => <li key={item.id}>{item.employeeName}: {item.recommendation}</li>)}</ul>
          <h2 className="font-semibold">Plans</h2>
          <ul>{report.data.plans.map((item) => <li key={item.id}>{item.employeeName}: {item.planType} · {item.progress}% · {item.status}</li>)}</ul>
        </div>
      ) : null}
    </div>
  );
}
