"use client";

import Link from "next/link";
import { useState } from "react";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Input, PageHeader, Select } from "@/components/ui";
import { JOB_EMPLOYMENT_TYPES } from "@/lib/recruitment";

type Job = { id: string; code: string; title: string; departmentId: string; departmentName: string; location: string; employmentType: string; deadline: string; openings: number };

export default function CareersPage() {
  const [q, setQ] = useState("");
  const [department, setDepartment] = useState("");
  const [location, setLocation] = useState("");
  const [type, setType] = useState("");
  const { data, error, loading } = useApiData<{ items: Job[]; departments: { id: string; name: string }[] }>(`/api/careers?q=${encodeURIComponent(q)}&department=${encodeURIComponent(department)}&location=${encodeURIComponent(location)}&type=${type}`);
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <PageHeader eyebrow="Careers" title="Open roles" description="Only published vacancies are listed. Salary and internal notes are not shown here." actions={<Link className="text-sm text-brand" href="/login">Employee sign in</Link>} />
      <div className="grid gap-3 md:grid-cols-4">
        <Input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search title" aria-label="Search jobs" />
        <Select value={department} onChange={(event) => setDepartment(event.target.value)} aria-label="Department"><option value="">All departments</option>{data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
        <Input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Location" aria-label="Location" />
        <Select value={type} onChange={(event) => setType(event.target.value)} aria-label="Employment type"><option value="">All types</option>{JOB_EMPLOYMENT_TYPES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select>
      </div>
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading vacancies…</p> : null}
      {data && !data.items.length ? <EmptyState title="No open vacancies" body="Check back when a role is published." /> : null}
      <div className="grid gap-3">
        {data?.items.map((item) => (
          <Card key={item.id} className="flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold">{item.title}</h2>
              <p className="text-sm text-muted">{item.departmentName} · {item.location} · {item.employmentType.replaceAll("_", " ")} · {item.openings} opening{item.openings === 1 ? "" : "s"}{item.deadline ? ` · Apply by ${item.deadline}` : ""}</p>
            </div>
            <Link className="text-sm font-medium text-brand" href={`/careers/${item.id}`}>View and apply</Link>
          </Card>
        ))}
      </div>
    </main>
  );
}
