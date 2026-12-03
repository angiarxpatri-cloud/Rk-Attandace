"use client";

import { useState } from "react";
import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";

type Asset = { id: string; code: string; name: string; status: string; categoryName: string; purchaseCost: number | null };
type Report = {
  register: Asset[];
  allocations: { id: string; assetCode: string; employeeName: string; displayStatus: string }[];
  overdue: { id: string; assetCode: string; employeeName: string }[];
  lowStock: { id: string; name: string; quantity: number; minimum: number }[];
  disposals: { id: string; assetCode: string; status: string; method: string }[];
  maintenance: { id: string; assetCode: string; repairCost: number | null }[];
  licenses: { id: string; software: string; licenseKey: string; assigned: number; seats: number; expiry: string; status: string }[];
  licenseAssignments: { id: string; licenseId: string; employeeId: string; assetId: string; status: string }[];
  inventory: { id: string; name: string; quantity: number }[];
};

export default function AssetReportsPage() {
  const [filters, setFilters] = useState({ from: "", to: "", status: "", categoryId: "", departmentId: "", vendorId: "" });
  const query = new URLSearchParams(filters).toString();
  const report = useApiData<Report>(`/api/assets/reports?${query}`);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="Asset reports" description="The CSV is the filtered asset register, including purchase cost for HR. License keys in the on-screen license section follow the same masking rule as the license page." actions={<Button type="button" onClick={() => window.open(`/api/assets/reports?${query}&format=csv`)}>Export CSV</Button>} />
      <AssetNav />
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Field label="From"><Input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></Field>
        <Field label="To"><Input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></Field>
        <Field label="Status"><Select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All</option>{["available", "allocated", "under_maintenance", "damaged", "lost", "retired", "disposed"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
      </Card>
      {report.error ? <p className="text-sm text-rose-600">{report.error}</p> : null}
      {report.data && report.data.register.length === 0 ? <EmptyState title="No assets in this filter" body="Register an asset or clear the filter." /> : null}
      {report.data ? (
        <div className="space-y-3 text-sm">
          <h2 className="font-semibold">Register</h2>
          <ul>{report.data.register.map((item) => <li key={item.id}>{item.code} · {item.name} · {item.categoryName} · {item.status} · {item.purchaseCost ?? "no cost"}</li>)}</ul>
          <h2 className="font-semibold">Allocations</h2>
          <ul>{report.data.allocations.map((item) => <li key={item.id}>{item.assetCode} · {item.employeeName} · {item.displayStatus}</li>)}</ul>
          <h2 className="font-semibold">Licenses</h2>
          <ul>{report.data.licenses.map((item) => <li key={item.id}>{item.software} · key {item.licenseKey || "not stored"} · seats {item.assigned}/{item.seats} · {item.expiry || "no expiry"} · {item.status}</li>)}</ul>
          <h2 className="font-semibold">License assignments</h2>
          <ul>{report.data.licenseAssignments.map((item) => <li key={item.id}>{item.status} · employee {item.employeeId || "—"} · asset {item.assetId || "—"}</li>)}</ul>
          <h2 className="font-semibold">Inventory</h2>
          <ul>{report.data.inventory.map((item) => <li key={item.id}>{item.name} · {item.quantity}</li>)}</ul>
          <h2 className="font-semibold">Overdue</h2>
          <ul>{report.data.overdue.map((item) => <li key={item.id}>{item.assetCode} · {item.employeeName}</li>)}</ul>
          <h2 className="font-semibold">Low stock</h2>
          <ul>{report.data.lowStock.map((item) => <li key={item.id}>{item.name} · {item.quantity} / minimum {item.minimum}</li>)}</ul>
          <h2 className="font-semibold">Maintenance cost</h2>
          <ul>{report.data.maintenance.map((item) => <li key={item.id}>{item.assetCode} · {item.repairCost ?? "no cost"}</li>)}</ul>
          <h2 className="font-semibold">Disposals</h2>
          <ul>{report.data.disposals.map((item) => <li key={item.id}>{item.assetCode} · {item.method} · {item.status}</li>)}</ul>
        </div>
      ) : null}
    </div>
  );
}
