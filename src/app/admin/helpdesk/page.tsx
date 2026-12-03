"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { HelpdeskNav } from "@/components/helpdesk-nav";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui";

type Summary = {
  total: number; open: number; new: number; assigned: number; inProgress: number; pending: number; resolved: number; closed: number; overdue: number; approaching: number;
  averageResolutionMinutes: number | null; approachConfigured: boolean;
  statuses: { name: string; count: number }[]; priorities: { name: string; count: number }[]; categories: { name: string; count: number }[]; departments: { name: string; count: number }[];
  workload: { name: string; count: number }[]; recent: { id: string; code: string; subject: string; status: string; priority: string }[];
  activity: { id: string; summary: string; actor: string }[]; breaches: { id: string; code: string; subject: string; status: string }[];
};

const TILES = [["total", "Total tickets"], ["open", "Open"], ["new", "New"], ["assigned", "Assigned"], ["inProgress", "In progress"], ["pending", "Pending"], ["resolved", "Resolved"], ["closed", "Closed"], ["overdue", "Overdue"], ["approaching", "Approaching SLA"]] as const;

export default function HelpdeskDashboard() {
  const { data, error, loading } = useApiData<Summary>("/api/helpdesk/summary");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Helpdesk" title="Helpdesk dashboard" description="Counts come from stored tickets. SLA approaching uses the window saved in helpdesk settings. Average resolution is shown only when at least one ticket has a resolution time." actions={<Link className="text-sm font-medium text-brand" href="/admin/helpdesk/tickets">All tickets</Link>} />
      <HelpdeskNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading tickets…</p> : null}
      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{TILES.map(([key, label]) => <Card key={key} className="p-4"><p className="text-sm text-muted">{label}</p><p className="mt-1 text-2xl font-semibold">{data[key]}</p></Card>)}</div>
          <Card className="p-4 text-sm">Average resolution: {data.averageResolutionMinutes === null ? "No resolved tickets yet." : `${data.averageResolutionMinutes} minutes.`} {data.approachConfigured ? "" : "The approaching-SLA window is not configured, so that count stays at zero."}</Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Chart title="Status" data={data.statuses} />
            <Chart title="Priority" data={data.priorities} />
            <Chart title="Category" data={data.categories} />
            <Chart title="Department" data={data.departments} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4"><h2 className="font-semibold">Agent workload</h2>{data.workload.length === 0 ? <EmptyState title="No open assignments" body="Workload counts tickets that are still open for each assignee." /> : <ul className="mt-3 space-y-1 text-sm">{data.workload.map((item) => <li key={item.name}>{item.name}: {item.count}</li>)}</ul>}</Card>
            <Card className="p-4"><h2 className="font-semibold">SLA breaches</h2>{data.breaches.length === 0 ? <EmptyState title="No breached deadlines" body="A breach appears when a saved SLA deadline has passed." /> : <ul className="mt-3 space-y-1 text-sm">{data.breaches.map((item) => <li key={item.id}><Link className="text-brand" href={`/admin/helpdesk/tickets/${item.id}`}>{item.code}</Link> {item.subject}</li>)}</ul>}</Card>
            <Card className="p-4"><h2 className="font-semibold">Recent tickets</h2>{data.recent.length === 0 ? <EmptyState title="No tickets" body="Employee requests appear here after they are submitted." /> : <ul className="mt-3 space-y-2 text-sm">{data.recent.map((item) => <li key={item.id}><Link className="text-brand" href={`/admin/helpdesk/tickets/${item.id}`}>{item.code}</Link> {item.subject} <StatusBadge value={item.status} /> <StatusBadge value={item.priority} /></li>)}</ul>}</Card>
            <Card className="p-4"><h2 className="font-semibold">Latest activity</h2>{data.activity.length === 0 ? <EmptyState title="No helpdesk activity" body="Creating a ticket records the first activity." /> : <ul className="mt-3 space-y-2 text-sm">{data.activity.map((item) => <li key={item.id}>{item.summary} <span className="text-muted">· {item.actor}</span></li>)}</ul>}</Card>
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
      {data.length === 0 ? <EmptyState title="No data" body="This chart fills in from stored tickets." /> : (
        <div className="mt-3 h-52"><ResponsiveContainer width="100%" height="100%"><BarChart data={data}><CartesianGrid strokeDasharray="3 3" stroke="#334155" /><XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 11 }} /><Tooltip /><Bar dataKey="count" fill="#6366f1" radius={4} /></BarChart></ResponsiveContainer></div>
      )}
    </Card>
  );
}
