"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { downloadBlob, filenameFromDisposition } from "@/lib/utils";
import type { Department, Employee, ReportTable } from "@/types";

const REPORTS = [
  ["daily", "Daily attendance"],
  ["monthly", "Monthly attendance"],
  ["employee", "Employee attendance"],
  ["late", "Late arrivals"],
  ["absentee", "Absentees"],
  ["overtime", "Overtime"],
  ["department", "Department"],
  ["leave", "Leave"],
] as const;

export default function ReportsPage() {
  const org = useApiData<{ departments: Department[] }>("/api/org");
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=all");
  const [type, setType] = useState("daily");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [table, setTable] = useState<ReportTable | null>(null);
  const [loading, setLoading] = useState(false);

  function query(format?: string) {
    const params = new URLSearchParams({ type, from, to, departmentId, employeeId });
    if (format) params.set("format", format);
    return `/api/reports?${params.toString()}`;
  }

  async function preview() {
    setLoading(true);
    try { setTable(await api<ReportTable>(query())); } catch (error) { toast.error(error instanceof Error ? error.message : "Report failed"); } finally { setLoading(false); }
  }

  async function download(format: "xlsx" | "pdf" | "csv") {
    const response = await fetch(query(format));
    if (!response.ok) {
      const payload = await response.json().catch(() => ({ error: "Export failed" }));
      toast.error(payload.error || "Export failed");
      return;
    }
    downloadBlob(await response.blob(), filenameFromDisposition(response.headers.get("Content-Disposition"), `report.${format}`));
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Insight" title="Reports" description="Generate a preview, then export the full result to Excel, PDF, or CSV." />
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Field label="Report"><Select value={type} onChange={(event) => setType(event.target.value)}>{REPORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="From"><Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
        <Field label="To"><Input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
        <Field label="Department"><Select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}><option value="">All</option>{org.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Employee"><Select value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}><option value="">All</option>{people.data?.items.map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}</Select></Field>
        <div className="flex items-end gap-2">
          <Button onClick={() => void preview()} disabled={loading}>{loading ? "Building…" : "Preview"}</Button>
          <Button variant="secondary" onClick={() => void download("xlsx")}>Excel</Button>
          <Button variant="secondary" onClick={() => void download("pdf")}>PDF</Button>
          <Button variant="secondary" onClick={() => void download("csv")}>CSV</Button>
        </div>
      </Card>
      <Card>
        {!table ? <EmptyState title="No preview yet" body="Choose a report and a date range. Daily and department views use the From date when a single day is enough." /> : (
          <div className="overflow-x-auto">
            <div className="flex items-center justify-between px-5 py-4"><h2 className="font-semibold">{table.title}</h2>{table.truncated ? <span className="text-xs text-amber-600">Showing a capped set. Export for the file.</span> : <span className="text-xs text-muted">{table.rows.length} rows in preview</span>}</div>
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-y border-line text-xs uppercase text-muted"><tr>{table.columns.map((column) => <th key={column} className="px-3 py-2 font-medium">{column}</th>)}</tr></thead>
              <tbody>{table.rows.map((row, index) => <tr key={index} className="border-b border-line/70">{row.map((cell, cellIndex) => <td key={cellIndex} className="px-3 py-2">{cell}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
