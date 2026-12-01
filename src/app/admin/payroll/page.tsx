"use client";

import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Field, Input, PageHeader, Skeleton } from "@/components/ui";
import { localMonth } from "@/lib/time";

type Summary = {
  activeEmployees: number;
  gross: number;
  deductions: number;
  net: number;
  status: string;
  processed: number;
  pending: number;
  errors: number;
  payslips: number;
  paymentPending: number;
  currency: string;
  trend: { period: string; net: number }[];
  departments: { name: string; total: number }[];
  payDate: string;
  activity: { id: string; summary: string; actorName: string; at: string | null }[];
  upcoming: { period: string; payDate: string }[];
};

export default function PayrollDashboardPage() {
  const [period, setPeriod] = useState(localMonth);
  const { data, error, loading } = useApiData<Summary>(`/api/payroll/summary?period=${period}`);
  const money = {
    format(value: number) {
      const currency = data?.currency || "INR";
      try { return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(value); }
      catch { return `${currency} ${value.toFixed(2)}`; }
    },
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Payroll" title="Payroll" description="Figures come from salary structures and this month’s attendance, leave, holidays, and shifts." actions={<div className="flex flex-wrap gap-2">{[["Process", "/admin/payroll/process"], ["Structures", "/admin/payroll/salary-structures"], ["Payments", "/admin/payroll/payments"], ["Reports", "/admin/payroll/reports"], ["Policy", "/admin/payroll/settings"]].map(([label, href]) => <Link key={href} href={href} className="inline-flex h-10 items-center rounded-xl px-4 text-sm ring-1 ring-line">{label}</Link>)}</div>} />
      <Card className="max-w-xs p-4"><Field label="Month"><Input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} /></Field></Card>
      {loading ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-24" />)}</div> : error ? <Card><EmptyState title="Payroll unavailable" body={error} /></Card> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Active employees", data?.activeEmployees],
              ["Gross", data ? money.format(data.gross) : "—"],
              ["Deductions", data ? money.format(data.deductions) : "—"],
              ["Net payable", data ? money.format(data.net) : "—"],
              ["Processed", data?.processed],
              ["Awaiting approval", data?.pending],
              ["Payslips ready", data?.payslips],
              ["Payment not recorded", data?.paymentPending],
              ["Missing salary", data?.errors],
              ["Status", data?.status],
            ].map(([label, value]) => <Card key={String(label)} className="p-4"><p className="text-xs uppercase text-muted">{label}</p><p className="mt-2 text-2xl font-semibold">{value ?? "—"}</p></Card>)}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5"><h2 className="font-semibold">Net pay trend</h2><div className="mt-4 h-56">{(data?.trend.length ?? 0) === 0 ? <p className="text-sm text-muted">Calculate a month to start the trend.</p> : <ResponsiveContainer width="100%" height="100%"><BarChart data={data?.trend}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="period" /><YAxis /><Tooltip /><Bar dataKey="net" fill="#4F46E5" radius={6} /></BarChart></ResponsiveContainer>}</div></Card>
            <Card className="p-5"><h2 className="font-semibold">Department net pay</h2><div className="mt-4 h-56">{(data?.departments.length ?? 0) === 0 ? <p className="text-sm text-muted">No department totals for this month.</p> : <ResponsiveContainer width="100%" height="100%"><BarChart data={data?.departments}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis /><Tooltip /><Bar dataKey="total" fill="#059669" radius={6} /></BarChart></ResponsiveContainer>}</div></Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="font-semibold">Recent payroll activity</h2>
              <div className="mt-3 space-y-2 text-sm">{(data?.activity.length ?? 0) === 0 ? <p className="text-muted">No payroll changes yet.</p> : data?.activity.map((item) => <p key={item.id}>{item.summary} <span className="text-muted">· {item.actorName}</span></p>)}</div>
            </Card>
            <Card className="p-5">
              <h2 className="font-semibold">Upcoming pay dates</h2>
              <p className="mt-1 text-sm text-muted">This month pays on {data?.payDate}. Recording a payment does not send a bank transfer.</p>
              <div className="mt-3 space-y-2 text-sm">{data?.upcoming.map((item) => <p key={item.period}>{item.period} · {item.payDate}</p>)}</div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
