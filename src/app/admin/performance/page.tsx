"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PerformanceNav } from "@/components/performance-nav";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, PageHeader } from "@/components/ui";

type Summary = {
  policyConfigured: boolean;
  scoringMethod: string;
  eligible: number;
  pending: number;
  inProgress: number;
  completed: number;
  awaitingManager: number;
  awaitingHr: number;
  averageScore: number | null;
  top: { id: string; name: string; department: string; score: number | null; rating: string }[];
  departments: { name: string; score: number; count: number }[];
  deadlines: { id: string; name: string; selfDeadline: string; managerDeadline: string; hrDeadline: string }[];
  distribution: { name: string; count: number }[];
  completion: { name: string; count: number }[];
  goalCompletion: number | null;
  goals: number;
  activity: { id: string; summary: string; at: string | null; actor: string }[];
};

const TILES = [
  ["eligible", "Eligible employees"],
  ["pending", "Reviews pending"],
  ["inProgress", "Reviews in progress"],
  ["completed", "Reviews completed"],
  ["awaitingManager", "Awaiting manager"],
  ["awaitingHr", "Awaiting HR"],
] as const;

export default function PerformanceDashboard() {
  const { data, error, loading } = useApiData<Summary>("/api/performance/summary");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Performance" title="Performance dashboard" description="Counts come from stored review cycles, appraisals, and goals. The average uses only appraisals that already have a calculated score." actions={<Link className="text-sm font-medium text-brand" href="/admin/performance/ratings">Rating policy</Link>} />
      <PerformanceNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading performance records…</p> : null}
      {data && !data.policyConfigured ? <Card className="p-4 text-sm">No scoring method is saved yet. Reviews can still be assigned. Overall scores stay blank until HR saves a rating scale and a scoring method.</Card> : null}
      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {TILES.map(([key, label]) => <Card key={key} className="p-4"><p className="text-sm text-muted">{label}</p><p className="mt-1 text-2xl font-semibold">{data[key]}</p></Card>)}
            <Card className="p-4"><p className="text-sm text-muted">Average score</p><p className="mt-1 text-2xl font-semibold">{data.averageScore ?? "—"}</p></Card>
            <Card className="p-4"><p className="text-sm text-muted">Goal completion</p><p className="mt-1 text-2xl font-semibold">{data.goalCompletion == null ? "—" : `${data.goalCompletion}%`}</p><p className="text-xs text-muted">{data.goals} goals that are not cancelled</p></Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Performance distribution" empty={data.distribution.length === 0} data={data.distribution} x="name" y="count" />
            <ChartCard title="Department average" empty={data.departments.length === 0} data={data.departments} x="name" y="score" />
            <ChartCard title="Review completion" empty={data.completion.every((item) => item.count === 0)} data={data.completion} x="name" y="count" />
            <Card className="p-4">
              <h2 className="font-semibold">Top scores</h2>
              {data.top.length === 0 ? <EmptyState title="No scored appraisals" body="Final ratings appear after a saved scoring method produces a score." /> : (
                <ul className="mt-3 space-y-2 text-sm">{data.top.map((item) => <li key={item.id}><Link className="font-medium text-brand" href={`/admin/performance/reviews/${item.id}`}>{item.name}</Link> · {item.department || "No department"} · {item.score} {item.rating}</li>)}</ul>
              )}
            </Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="font-semibold">Upcoming deadlines</h2>
              {data.deadlines.length === 0 ? <EmptyState title="No active deadlines" body="Deadlines appear when a review cycle is active." /> : (
                <ul className="mt-3 space-y-2 text-sm">{data.deadlines.map((item) => <li key={item.id}>{item.name}: self {item.selfDeadline}, manager {item.managerDeadline}, HR {item.hrDeadline}</li>)}</ul>
              )}
            </Card>
            <Card className="p-4">
              <h2 className="font-semibold">Recent activity</h2>
              {data.activity.length === 0 ? <EmptyState title="No performance activity" body="Creating a review cycle records the first activity." /> : (
                <ul className="mt-3 space-y-2 text-sm">{data.activity.map((item) => <li key={item.id}>{item.summary} <span className="text-muted">· {item.actor}</span></li>)}</ul>
              )}
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}

function ChartCard({ title, empty, data, x, y }: { title: string; empty: boolean; data: Record<string, string | number>[]; x: string; y: string }) {
  return (
    <Card className="p-4">
      <h2 className="font-semibold">{title}</h2>
      {empty ? <EmptyState title="No chart data" body="This chart fills in from stored appraisals." /> : (
        <div className="mt-3 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey={x} tick={{ fill: "#94a3b8", fontSize: 12 }} />
              <YAxis tick={{ fill: "#94a3b8", fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey={y} fill="#6366f1" radius={4} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
