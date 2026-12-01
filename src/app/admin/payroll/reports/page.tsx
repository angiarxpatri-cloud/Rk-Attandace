"use client";

import { useState } from "react";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { localMonth } from "@/lib/time";
import type { Department, Employee } from "@/types";

export default function PayrollReportsPage() {
  const [period, setPeriod] = useState(localMonth);
  const [kind, setKind] = useState("register");
  const [departmentId, setDepartmentId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const org = useApiData<{ departments: Department[] }>("/api/org");
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=all");
  const report = useApiData<{ columns: string[]; rows: (string | number)[][] }>(`/api/payroll/reports?period=${period}&kind=${kind}&departmentId=${departmentId}&employeeId=${employeeId}`);
  const href = `/api/payroll/reports?period=${period}&kind=${kind}&departmentId=${departmentId}&employeeId=${employeeId}`;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Payroll" title="Payroll reports" description="Stored salary figures for one month. A payment date is included only when that row's status is Paid." actions={<div className="flex gap-3 text-sm"><a className="text-brand" href={`${href}&format=csv`}>CSV</a><a className="text-brand" href={`${href}&format=xlsx`}>Excel</a><button className="text-brand" onClick={() => window.print()}>Print</button></div>} />
      <Card className="grid gap-3 p-4 md:grid-cols-4">
        <Field label="Month"><Input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} /></Field>
        <Field label="Report"><Select value={kind} onChange={(event) => setKind(event.target.value)}><option value="register">Salary register</option><option value="earnings">Earnings</option><option value="deductions">Deductions</option><option value="unpaid">Unpaid leave</option><option value="overtime">Overtime</option><option value="payment">Payments</option><option value="revisions">Salary revisions</option></Select></Field>
        <Field label="Department"><Select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}><option value="">All</option>{org.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Employee"><Select value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}><option value="">All</option>{people.data?.items.map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.employeeCode}</option>)}</Select></Field>
      </Card>
      <Card>
        {report.loading ? <p className="p-6 text-sm text-muted">Loading…</p> : report.error ? <EmptyState title="Unavailable" body={report.error} /> : (report.data?.rows.length ?? 0) === 0 ? <EmptyState title="No rows" body="Calculate the month before running a report." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr>{report.data?.columns.map((column) => <th key={column} className="px-4 py-3">{column}</th>)}</tr></thead>
              <tbody>{report.data?.rows.map((row, index) => <tr key={index} className="border-t border-line">{row.map((cell, cellIndex) => <td key={cellIndex} className="px-4 py-3">{cell}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
