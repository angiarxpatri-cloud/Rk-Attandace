"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, PageHeader } from "@/components/ui";

type Summary = {
  total: number; available: number; allocated: number; maintenance: number; damaged: number; retired: number;
  awaitingReturn: number; warrantySoon: number; warrantyExpired: number; licenses: number; licensesSoon: number;
  categories: { name: string; count: number }[]; departments: { name: string; count: number }[]; conditions: { name: string; count: number }[];
  warranties: { id: string; code: string; name: string; expiry: string; bucket: string }[];
  maintenanceOpen: { id: string; assetCode: string; issue: string; status: string }[];
  activity: { id: string; summary: string; actor: string }[];
};

const TILES = [["total", "Registered assets"], ["available", "Available"], ["allocated", "Allocated"], ["maintenance", "Under maintenance"], ["damaged", "Damaged"], ["retired", "Retired or disposed"], ["awaitingReturn", "Awaiting return"], ["warrantySoon", "Warranty inside 60 days"], ["warrantyExpired", "Warranty expired"], ["licenses", "Software licenses"], ["licensesSoon", "Licenses expired or inside 60 days"]] as const;

export default function AssetDashboard() {
  const { data, error, loading } = useApiData<Summary>("/api/assets/summary");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="IT asset dashboard" description="Counts come from stored assets, allocations, maintenance, and licenses. Warranty windows of 30 and 60 days are display groups. Reminder messages are sent only for intervals saved in asset settings." actions={<Link className="text-sm font-medium text-brand" href="/admin/assets/register">Asset register</Link>} />
      <AssetNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading asset records…</p> : null}
      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{TILES.map(([key, label]) => <Card key={key} className="p-4"><p className="text-sm text-muted">{label}</p><p className="mt-1 text-2xl font-semibold">{data[key]}</p></Card>)}</div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Chart title="Categories" data={data.categories} />
            <Chart title="Allocation by department" data={data.departments} />
            <Chart title="Condition" data={data.conditions} />
            <Card className="p-4"><h2 className="font-semibold">Open maintenance</h2>{data.maintenanceOpen.length === 0 ? <EmptyState title="No open maintenance" body="Requests appear here until they are completed or cancelled." /> : <ul className="mt-3 space-y-2 text-sm">{data.maintenanceOpen.map((item) => <li key={item.id}>{item.assetCode}: {item.issue} · {item.status.replaceAll("_", " ")}</li>)}</ul>}</Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4"><h2 className="font-semibold">Warranty dates</h2>{data.warranties.length === 0 ? <EmptyState title="No warranty dates" body="Expiry appears when an asset has a warranty end date." /> : <ul className="mt-3 space-y-2 text-sm">{data.warranties.map((item) => <li key={item.id}><Link className="text-brand" href={`/admin/assets/${item.id}`}>{item.code}</Link> · {item.expiry} · {item.bucket.replaceAll("_", " ")}</li>)}</ul>}</Card>
            <Card className="p-4"><h2 className="font-semibold">Recent activity</h2>{data.activity.length === 0 ? <EmptyState title="No asset activity" body="Registering an asset records the first activity." /> : <ul className="mt-3 space-y-2 text-sm">{data.activity.map((item) => <li key={item.id}>{item.summary} <span className="text-muted">· {item.actor}</span></li>)}</ul>}</Card>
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
      {data.length === 0 ? <EmptyState title="No data" body="This chart fills in from stored records." /> : (
        <div className="mt-3 h-52"><ResponsiveContainer width="100%" height="100%"><BarChart data={data}><CartesianGrid strokeDasharray="3 3" stroke="#334155" /><XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 11 }} /><YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} /><Tooltip /><Bar dataKey="count" fill="#6366f1" radius={4} /></BarChart></ResponsiveContainer></div>
      )}
    </Card>
  );
}
