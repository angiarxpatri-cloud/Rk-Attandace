"use client";

import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ExitNav } from "@/components/exit-nav";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";

type Summary = {
  total: number; pending: number; underReview: number; approved: number; rejected: number; servingNotice: number; upcoming: number; clearancePending: number; interviewsPending: number; settlementPending: number; completed: number; averageNoticeDays: number | null; averageProcessingDays: number | null;
  upcomingItems: { id: string; code: string; employeeName: string; approvedLastWorkingDay: string }[];
  months: { name: string; count: number }[]; departments: { name: string; count: number }[]; designations: { name: string; count: number }[]; reasons: { name: string; count: number }[]; clearance: { name: string; count: number }[];
};

const TILES = [["total", "Requests"], ["pending", "Pending"], ["underReview", "Under review"], ["approved", "Approved"], ["rejected", "Rejected"], ["servingNotice", "Serving notice"], ["upcoming", "Upcoming exits"], ["clearancePending", "Clearance pending"], ["interviewsPending", "Interviews pending"], ["settlementPending", "Settlements pending"], ["completed", "Exits completed"]] as const;

export default function ExitDashboard() {
  const [filters, setFilters] = useState({ from: "", to: "", status: "", departmentId: "", designationId: "", employeeId: "", notice: "", clearance: "", settlement: "" });
  const org = useApiData<{ departments: { id: string; name: string }[]; designations: { id: string; name: string }[] }>("/api/org");
  const people = useApiData<{ items: { id: string; fullName: string }[] }>("/api/employees?status=all");
  const { data, error, loading } = useApiData<Summary>(`/api/exit/summary?${new URLSearchParams(filters).toString()}`);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Exit" title="Resignation dashboard" description="Counts come from stored resignation requests. Submitting a resignation does not deactivate the employee. Average notice stays blank until a notice period is saved on a request." actions={<Link className="text-sm font-medium text-brand" href="/admin/exit/requests">Requests</Link>} />
      <ExitNav />
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="From"><Input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></Field>
        <Field label="To"><Input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></Field>
        <Field label="Employee"><Select value={filters.employeeId} onChange={(event) => setFilters({ ...filters, employeeId: event.target.value })}><option value="">All</option>{(people.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}</Select></Field>
        <Field label="Department"><Select value={filters.departmentId} onChange={(event) => setFilters({ ...filters, departmentId: event.target.value })}><option value="">All</option>{(org.data?.departments ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Designation"><Select value={filters.designationId} onChange={(event) => setFilters({ ...filters, designationId: event.target.value })}><option value="">All</option>{(org.data?.designations ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Resignation status"><Select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All</option>{["draft", "submitted", "under_review", "returned_for_correction", "approved", "notice_period", "clearance_pending", "clearance_in_progress", "settlement_pending", "exit_completed", "rejected", "withdrawn", "cancelled"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
        <Field label="Notice period"><Select value={filters.notice} onChange={(event) => setFilters({ ...filters, notice: event.target.value })}><option value="">All</option><option value="unset">Not configured</option><option value="short">Shorter than saved notice</option><option value="serving">Serving notice</option><option value="complete">Notice date reached</option></Select></Field>
        <Field label="Clearance"><Select value={filters.clearance} onChange={(event) => setFilters({ ...filters, clearance: event.target.value })}><option value="">All</option><option value="pending">Pending</option><option value="in_progress">In progress</option></Select></Field>
        <Field label="Settlement"><Select value={filters.settlement} onChange={(event) => setFilters({ ...filters, settlement: event.target.value })}><option value="">All</option><option value="pending">Pending</option></Select></Field>
      </div>
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading resignations…</p> : null}
      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{TILES.map(([key, label]) => <Card key={key} className="p-4"><p className="text-sm text-muted">{label}</p><p className="mt-1 text-2xl font-semibold">{data[key]}</p></Card>)}</div>
          <Card className="p-4 text-sm">Average notice period: {data.averageNoticeDays === null ? "No notice period is saved on these requests" : `${data.averageNoticeDays} days`}. Average exit processing time: {data.averageProcessingDays === null ? "No completed exit has both a submission date and an actual last working day." : `${data.averageProcessingDays} days`}.</Card>
          <Card className="p-4">
            <h2 className="font-semibold">Upcoming last working days</h2>
            {data.upcomingItems.length === 0 ? <EmptyState title="No upcoming exits" body="Approved last working days that are still ahead appear here." /> : <ul className="mt-3 space-y-2 text-sm">{data.upcomingItems.map((item) => <li key={item.id}><Link className="text-brand" href={`/admin/exit/${item.id}`}>{item.approvedLastWorkingDay}</Link> · {item.code} · {item.employeeName}</li>)}</ul>}
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Chart title="Monthly resignations" data={data.months} />
            <Chart title="Department" data={data.departments} />
            <Chart title="Designation" data={data.designations} />
            <Chart title="Reason" data={data.reasons} />
            <Chart title="Clearance items" data={data.clearance} />
          </div>
        </>
      ) : null}
    </div>
  );
}

function Chart({ title, data }: { title: string; data: { name: string; count: number }[] }) {
  return (
    <Card className="p-4">
      <h2 className="font-semibold">{title}</h2>
      {data.length === 0 ? <EmptyState title="No data" body="This chart fills in from stored resignations." /> : (
        <div className="mt-3 h-52"><ResponsiveContainer width="100%" height="100%"><BarChart data={data}><CartesianGrid strokeDasharray="3 3" stroke="#334155" /><XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 11 }} /><YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} /><Tooltip /><Bar dataKey="count" fill="#6366f1" radius={4} /></BarChart></ResponsiveContainer></div>
      )}
    </Card>
  );
}
