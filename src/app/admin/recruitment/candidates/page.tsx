"use client";

import Link from "next/link";
import { useState } from "react";
import { RecruitmentNav } from "@/components/recruitment-nav";
import { useApiData } from "@/components/use-api";
import { EmptyState, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { APPLICATION_SOURCES, APPLICATION_STATUSES } from "@/lib/recruitment";

type Row = { id: string; code: string; fullName: string; email: string; jobTitle: string; source: string; status: string; assignedRecruiterName: string; appliedAt: string | null };
type Response = { items: Row[]; total: number; page: number; pageSize: number };

export default function CandidatesPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const [sort, setSort] = useState("appliedAt");
  const [page, setPage] = useState(0);
  const query = `/api/recruitment/applications?q=${encodeURIComponent(q)}&status=${status}&source=${source}&sort=${sort}&page=${page}`;
  const { data, error, loading } = useApiData<Response>(query);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hiring" title="Candidates" description="Each row is one application. Pay fields and internal notes stay on the detail page for HR." />
      <RecruitmentNav />
      <div className="grid gap-3 md:grid-cols-4">
        <Input placeholder="Search name, email, job" value={q} onChange={(event) => { setPage(0); setQ(event.target.value); }} aria-label="Search candidates" />
        <Select value={status} onChange={(event) => { setPage(0); setStatus(event.target.value); }} aria-label="Status"><option value="">All statuses</option>{APPLICATION_STATUSES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select>
        <Select value={source} onChange={(event) => { setPage(0); setSource(event.target.value); }} aria-label="Source"><option value="">All sources</option>{APPLICATION_SOURCES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select>
        <Select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort"><option value="appliedAt">Application date</option><option value="fullName">Name</option><option value="status">Status</option></Select>
      </div>
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading candidates…</p> : null}
      {data && !data.items.length ? <EmptyState title="No applications" body="Applications appear here after someone applies on the careers page." /> : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-xs uppercase text-muted"><tr><th className="py-2">Candidate</th><th>Job</th><th>Source</th><th>Recruiter</th><th>Status</th></tr></thead>
          <tbody>
            {data?.items.map((item) => (
              <tr key={item.id} className="border-t border-line">
                <td className="py-3"><Link className="font-medium" href={`/admin/recruitment/candidates/${item.id}`}>{item.fullName}</Link><p className="text-xs text-muted">{item.code} · {item.email}</p></td>
                <td>{item.jobTitle}</td>
                <td className="capitalize">{item.source.replaceAll("_", " ")}</td>
                <td>{item.assignedRecruiterName || "—"}</td>
                <td><StatusBadge value={item.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data ? <div className="flex items-center justify-between text-sm"><span>{data.total} applications</span><div className="flex gap-2"><button className="rounded-xl border border-line px-3 py-2 disabled:opacity-40" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>Previous</button><button className="rounded-xl border border-line px-3 py-2 disabled:opacity-40" disabled={(page + 1) * data.pageSize >= data.total} onClick={() => setPage((current) => current + 1)}>Next</button></div></div> : null}
    </div>
  );
}
