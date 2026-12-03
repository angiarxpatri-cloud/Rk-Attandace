"use client";

import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ExpenseNav } from "@/components/expense-nav";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";

type Summary = {
  total: number; pending: number; approved: number; rejected: number; paid: number; paymentPending: number;
  claimedAmount: number; approvedAmount: number; outstanding: number; averageApprovalMinutes: number | null; overdue: number; overdueConfigured: boolean; currency: string;
  months: { name: string; amount: number }[]; categories: { name: string; amount: number }[]; departments: { name: string; amount: number }[]; employees: { name: string; amount: number }[];
  statuses: { name: string; count: number }[]; payments: { name: string; count: number }[];
};

const TILES = [["total", "Claims"], ["pending", "Pending approval"], ["approved", "Approved"], ["rejected", "Rejected"], ["paid", "Paid"], ["paymentPending", "Payment pending"], ["claimedAmount", "Claimed"], ["approvedAmount", "Approved amount"], ["outstanding", "Outstanding"], ["overdue", "Overdue"]] as const;

export default function ExpenseDashboard() {
  const [filters, setFilters] = useState({ from: "", to: "", status: "", paymentStatus: "" });
  const query = new URLSearchParams(filters).toString();
  const { data, error, loading } = useApiData<Summary>(`/api/expenses/summary?${query}`);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Expenses" title="Expense dashboard" description="Amounts come from stored claims. The currency is the payroll policy currency. Overdue approvals stay at zero until a number of days is saved. No reimbursement limit is applied unless a category has one." actions={<Link className="text-sm font-medium text-brand" href="/admin/expenses/claims">Claims</Link>} />
      <ExpenseNav />
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="From"><Input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></Field>
        <Field label="To"><Input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></Field>
        <Field label="Claim status"><Select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All</option>{["draft", "submitted", "under_review", "approved", "partially_approved", "rejected", "paid"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
        <Field label="Payment"><Select value={filters.paymentStatus} onChange={(event) => setFilters({ ...filters, paymentStatus: event.target.value })}><option value="">All</option>{["not_paid", "processing", "paid", "failed", "on_hold"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
      </div>
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading claims…</p> : null}
      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{TILES.map(([key, label]) => <Card key={key} className="p-4"><p className="text-sm text-muted">{label}</p><p className="mt-1 text-2xl font-semibold">{typeof data[key] === "number" && ["claimedAmount", "approvedAmount", "outstanding"].includes(key) ? `${data.currency} ${data[key]}` : data[key]}</p></Card>)}</div>
          <Card className="p-4 text-sm">Average approval time: {data.averageApprovalMinutes === null ? "No decided claims yet." : `${data.averageApprovalMinutes} minutes.`} {data.overdueConfigured ? "" : "The overdue window is not configured."}</Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Chart title="Monthly claimed amount" data={data.months} dataKey="amount" />
            <Chart title="Category" data={data.categories} dataKey="amount" />
            <Chart title="Department" data={data.departments} dataKey="amount" />
            <Chart title="Employee" data={data.employees} dataKey="amount" />
            <Chart title="Claim status" data={data.statuses} dataKey="count" />
            <Chart title="Payment status" data={data.payments} dataKey="count" />
          </div>
        </>
      ) : null}
    </div>
  );
}

function Chart({ title, data, dataKey }: { title: string; data: { name: string; amount?: number; count?: number }[]; dataKey: "amount" | "count" }) {
  return (
    <Card className="p-4">
      <h2 className="font-semibold">{title}</h2>
      {data.length === 0 ? <EmptyState title="No data" body="This chart fills in from stored claims." /> : (
        <div className="mt-3 h-52"><ResponsiveContainer width="100%" height="100%"><BarChart data={data}><CartesianGrid strokeDasharray="3 3" stroke="#334155" /><XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 11 }} /><YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} /><Tooltip /><Bar dataKey={dataKey} fill="#6366f1" radius={4} /></BarChart></ResponsiveContainer></div>
      )}
    </Card>
  );
}
