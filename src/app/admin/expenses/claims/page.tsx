"use client";

import Link from "next/link";
import { useState } from "react";
import { ExpenseNav } from "@/components/expense-nav";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";

type Row = { id: string; code: string; title: string; employeeName: string; claimedAmount: number; currency: string; status: string; paymentStatus: string; duplicateOf: string };

export default function ClaimsPage() {
  const [filters, setFilters] = useState({ q: "", status: "", paymentStatus: "" });
  const query = new URLSearchParams(filters).toString();
  const { data, error, loading } = useApiData<{ items: Row[]; total: number }>(`/api/expenses/claims?${query}`);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Expenses" title="Expense claims" description="A similar claim is flagged for review. It is not rejected automatically." />
      <ExpenseNav />
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Field label="Search"><Input value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} /></Field>
        <Field label="Status"><Select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All</option>{["submitted", "under_review", "returned_for_correction", "approved", "partially_approved", "rejected", "paid", "on_hold"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
        <Field label="Payment"><Select value={filters.paymentStatus} onChange={(event) => setFilters({ ...filters, paymentStatus: event.target.value })}><option value="">All</option>{["not_paid", "processing", "paid", "failed", "on_hold"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
      </Card>
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading claims…</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No claims" body="Submitted employee claims appear here." /> : (
        <ul className="space-y-2 text-sm">{(data?.items ?? []).map((item) => <li key={item.id}><Link className="text-brand" href={`/admin/expenses/${item.id}`}>{item.code}</Link> {item.title} · {item.employeeName} · {item.currency} {item.claimedAmount} <StatusBadge value={item.status} /> <StatusBadge value={item.paymentStatus} /> {item.duplicateOf ? <span className="text-amber-600">Similar claim flagged</span> : null}</li>)}</ul>
      )}
    </div>
  );
}
