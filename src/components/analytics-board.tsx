"use client";

import { useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Field, Input, Select, Skeleton, StatusBadge } from "@/components/ui";
import { ATTENDANCE_LABELS } from "@/lib/labels";

type Point = { name?: string; label?: string; month?: string; period?: string; present?: number; absent?: number; leave?: number; late?: number; early?: number; overtime?: number; count?: number; total?: number; joined?: number; net?: number; value?: number };
type Analytics = {
  range?: { from: string; to: string };
  message?: string;
  source?: string;
  note?: string;
  capped?: boolean;
  insights?: { title: string; detail: string }[];
  daily?: Point[];
  distribution?: Point[];
  departments?: Point[];
  designations?: Point[];
  employment?: Point[];
  types?: Point[];
  trend?: Point[];
  revisions?: Point[];
  live?: { employeeName: string; employeeCode: string; department: string; checkIn: string; checkOut: string; status: string }[];
  upcoming?: { name: string; code: string; type: string; from: string; to: string }[];
  totals?: { overtimeHours: number };
  total?: number;
  active?: number;
  inactive?: number;
  joined?: number;
  exited?: number;
  approved?: number;
  pending?: number;
  rejected?: number;
  unpaidDays?: number;
  gross?: number;
  net?: number;
  deductions?: number;
  employer?: number;
  paid?: number;
};

const VIEWS = [["attendance", "Attendance"], ["workforce", "People"], ["leave", "Leave"], ["payroll", "Payroll"], ["insights", "Insights"]];

export function AnalyticsBoard({ departmentId }: { departmentId: string }) {
  const [view, setView] = useState("attendance");
  const [preset, setPreset] = useState("7");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const params = new URLSearchParams({ view, preset, departmentId });
  if (preset === "custom" && from && to) {
    params.set("from", from);
    params.set("to", to);
  }
  const ready = preset !== "custom" || (Boolean(from) && Boolean(to));
  const { data, error, loading } = useApiData<Analytics>(ready ? `/api/analytics?${params.toString()}` : null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Analytics</h2>
          <p className="text-sm text-muted">{data?.range ? `${data.range.from} to ${data.range.to}` : "Choose a range. Day-level charts cover at most 31 days."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {VIEWS.map(([value, label]) => <button key={value} className={`rounded-full px-3 py-1 text-sm ${view === value ? "bg-brand-fill text-white" : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300"}`} onClick={() => setView(value)}>{label}</button>)}
        </div>
      </div>
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Field label="Range"><Select value={preset} onChange={(event) => setPreset(event.target.value)}><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="month">This month</option><option value="previous">Previous month</option><option value="custom">Custom</option></Select></Field>
        {preset === "custom" ? <Field label="From"><Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field> : null}
        {preset === "custom" ? <Field label="To"><Input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field> : null}
      </Card>
      {loading ? <Skeleton className="h-64" /> : error ? <Card><EmptyState title="Analytics unavailable" body={error} /></Card> : (
        <>
          {data?.capped ? <p className="text-xs text-amber-600">This view is capped. Export a report for the full file.</p> : null}
          {view === "attendance" ? <AttendanceCharts data={data} /> : null}
          {view === "workforce" ? <PeopleCharts data={data} /> : null}
          {view === "leave" ? <LeaveCharts data={data} /> : null}
          {view === "payroll" ? <PayrollCharts data={data} /> : null}
          {view === "insights" ? <Card className="p-5"><h3 className="font-semibold">What the records show</h3><div className="mt-3 space-y-3">{(data?.insights?.length ?? 0) === 0 ? <p className="text-sm text-muted">{data?.message}</p> : data?.insights?.map((item) => <div key={item.title}><p className="font-medium">{item.title}</p><p className="text-sm text-muted">{item.detail}</p></div>)}</div></Card> : null}
        </>
      )}
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return <Card className="p-5"><h3 className="font-semibold">{title}</h3><div className="mt-4 h-64 min-h-64 w-full min-w-0">{children}</div></Card>;
}

function AttendanceCharts({ data }: { data: Analytics | null }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Daily attendance"><ResponsiveContainer width="100%" height="100%"><LineChart data={data?.daily ?? []}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} /><Tooltip /><Legend /><Line dataKey="present" stroke="#4f46e5" dot={false} /><Line dataKey="absent" stroke="#f43f5e" dot={false} /><Line dataKey="leave" stroke="#8b5cf6" dot={false} /></LineChart></ResponsiveContainer></ChartCard>
        <ChartCard title="Late arrivals and early departures"><ResponsiveContainer width="100%" height="100%"><BarChart data={data?.daily ?? []}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} /><Tooltip /><Legend /><Bar dataKey="late" fill="#f59e0b" /><Bar dataKey="early" fill="#2563eb" /><Bar dataKey="half" name="Half day" fill="#f97316" /></BarChart></ResponsiveContainer></ChartCard>
      </div>
      <ChartCard title="Department attendance"><ResponsiveContainer width="100%" height="100%"><BarChart data={data?.departments ?? []}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} /><Tooltip /><Legend /><Bar dataKey="present" fill="#4f46e5" /><Bar dataKey="late" fill="#f59e0b" /><Bar dataKey="half" name="Half day" fill="#f97316" /><Bar dataKey="absent" fill="#f43f5e" /></BarChart></ResponsiveContainer></ChartCard>
      <Card className="p-5">
        <h3 className="font-semibold">Attendance on {data?.live?.length ? "the selected end date" : "this range"}</h3>
        <p className="text-sm text-muted">Overtime hours in range: {data?.totals?.overtimeHours ?? 0}</p>
        {(data?.live?.length ?? 0) === 0 ? <p className="mt-3 text-sm text-muted">No scheduled attendance rows for that day.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-muted"><tr><th className="py-2">Employee</th><th>Department</th><th>In</th><th>Out</th><th>Status</th></tr></thead><tbody>{data?.live?.map((row) => <tr key={row.employeeCode} className="border-t border-line"><td className="py-2">{row.employeeName}<span className="block text-xs text-muted">{row.employeeCode}</span></td><td>{row.department}</td><td>{row.checkIn}</td><td>{row.checkOut}</td><td><StatusBadge value={row.status} label={ATTENDANCE_LABELS[row.status as keyof typeof ATTENDANCE_LABELS] ?? row.status} /></td></tr>)}</tbody></table>
          </div>
        )}
      </Card>
    </div>
  );
}

function PeopleCharts({ data }: { data: Analytics | null }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[["Workforce", data?.total], ["Active", data?.active], ["Inactive", data?.inactive], ["Joined in range", data?.joined], ["Terminated", data?.exited]].map(([label, value]) => <Card key={String(label)} className="p-4"><p className="text-xs uppercase text-muted">{label}</p><p className="mt-2 text-2xl font-semibold">{value ?? "—"}</p></Card>)}</div>
      <p className="text-sm text-muted">{data?.note}</p>
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Department"><ResponsiveContainer width="100%" height="100%"><BarChart data={data?.departments ?? []}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#4f46e5" /></BarChart></ResponsiveContainer></ChartCard>
        <ChartCard title="Designation"><ResponsiveContainer width="100%" height="100%"><BarChart data={data?.designations ?? []}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#2563eb" /></BarChart></ResponsiveContainer></ChartCard>
      </div>
      <ChartCard title="Joining months in this range"><ResponsiveContainer width="100%" height="100%"><BarChart data={data?.trend ?? []}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="joined" fill="#10b981" /></BarChart></ResponsiveContainer></ChartCard>
    </div>
  );
}

function LeaveCharts({ data }: { data: Analytics | null }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[["Applications", data?.total], ["Approved", data?.approved], ["Pending", data?.pending], ["Rejected", data?.rejected], ["Unpaid days", data?.unpaidDays]].map(([label, value]) => <Card key={String(label)} className="p-4"><p className="text-xs uppercase text-muted">{label}</p><p className="mt-2 text-2xl font-semibold">{value ?? "—"}</p></Card>)}</div>
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Leave types"><ResponsiveContainer width="100%" height="100%"><BarChart data={data?.types ?? []}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#8b5cf6" /></BarChart></ResponsiveContainer></ChartCard>
        <ChartCard title="Department leave"><ResponsiveContainer width="100%" height="100%"><BarChart data={data?.departments ?? []}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#4f46e5" /></BarChart></ResponsiveContainer></ChartCard>
      </div>
      <Card className="p-5"><h3 className="font-semibold">Upcoming approved leave</h3><div className="mt-3 space-y-2 text-sm">{(data?.upcoming?.length ?? 0) === 0 ? <p className="text-muted">No approved leave overlaps this range and today.</p> : data?.upcoming?.map((item) => <p key={`${item.code}-${item.from}`}>{item.name} · {item.type} · {item.from} to {item.to}</p>)}</div></Card>
    </div>
  );
}

function PayrollCharts({ data }: { data: Analytics | null }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{data?.source}</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[["Gross", data?.gross], ["Net", data?.net], ["Deductions", data?.deductions], ["Awaiting approval", data?.pending], ["Paid records", data?.paid]].map(([label, value]) => <Card key={String(label)} className="p-4"><p className="text-xs uppercase text-muted">{label}</p><p className="mt-2 text-2xl font-semibold">{value ?? "—"}</p></Card>)}</div>
      <ChartCard title="Stored monthly net pay"><ResponsiveContainer width="100%" height="100%"><BarChart data={data?.trend ?? []}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="period" /><YAxis /><Tooltip /><Bar dataKey="net" fill="#4f46e5" /></BarChart></ResponsiveContainer></ChartCard>
      <ChartCard title="Salary revisions by month"><ResponsiveContainer width="100%" height="100%"><BarChart data={data?.revisions ?? []}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#059669" /></BarChart></ResponsiveContainer></ChartCard>
    </div>
  );
}
