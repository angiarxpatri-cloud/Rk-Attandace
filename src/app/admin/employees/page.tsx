"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useApiData } from "@/components/use-api";
import { Avatar, Card, EmptyState, Input, PageHeader, Select, Skeleton, StatusBadge } from "@/components/ui";
import { EMPLOYMENT_LABELS } from "@/lib/labels";
import type { Department, Employee } from "@/types";

export default function EmployeesPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("active");
  const [departmentId, setDepartmentId] = useState("");
  const [sort, setSort] = useState<"name" | "code">("name");
  const org = useApiData<{ departments: Department[] }>("/api/org");
  const path = `/api/employees?status=${status}&q=${encodeURIComponent(q)}&departmentId=${departmentId}`;
  const { data, error, loading } = useApiData<{ items: Employee[] }>(path);
  const items = useMemo(() => {
    const rows = [...(data?.items ?? [])];
    rows.sort((a, b) => sort === "code" ? a.employeeCode.localeCompare(b.employeeCode) : a.fullName.localeCompare(b.fullName));
    return rows;
  }, [data, sort]);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="People" title="Employees" description="Search the directory, open a profile, or issue a new login." actions={<Link href="/admin/employees/new" className="inline-flex h-11 items-center rounded-xl bg-blue-600 px-4 text-sm font-medium text-white">Add employee</Link>} />
      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <Input placeholder="Search name, ID, phone" value={q} onChange={(event) => setQ(event.target.value)} />
          <Select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="terminated">Terminated</option>
            <option value="all">All statuses</option>
          </Select>
          <Select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
            <option value="">All departments</option>
            {org.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select>
          <Select value={sort} onChange={(event) => setSort(event.target.value as "name" | "code")}>
            <option value="name">Sort by name</option>
            <option value="code">Sort by ID</option>
          </Select>
        </div>
      </Card>
      <Card>
        {loading ? <div className="space-y-3 p-5">{Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-12" />)}</div> : error ? <EmptyState title="Could not load employees" body={error} /> : items.length === 0 ? <EmptyState title="No employees match" body="Add someone, or clear the filters." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Employee</th>
                  <th className="px-3 py-3 font-medium">Department</th>
                  <th className="px-3 py-3 font-medium">Designation</th>
                  <th className="px-3 py-3 font-medium">Shift</th>
                  <th className="px-3 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {items.map((person) => (
                  <tr key={person.id} className="border-b border-line/70 last:border-0 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]">
                    <td className="px-5 py-3">
                      <Link href={`/admin/employees/${person.id}`} className="flex items-center gap-3">
                        <Avatar name={person.fullName} src={person.photoURL} />
                        <span>
                          <span className="block font-medium">{person.fullName}</span>
                          <span className="text-xs text-muted">{person.employeeCode} · {person.email}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-3">{person.departmentName}</td>
                    <td className="px-3 py-3">{person.designationName}</td>
                    <td className="px-3 py-3">{person.shiftName}</td>
                    <td className="px-3 py-3">{EMPLOYMENT_LABELS[person.employmentType]}</td>
                    <td className="px-5 py-3"><StatusBadge value={person.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
