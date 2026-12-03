"use client";

import { RecruitmentNav } from "@/components/recruitment-nav";
import { useApiData } from "@/components/use-api";
import { EmptyState, PageHeader } from "@/components/ui";

type Row = { id: string; name: string; assigned: number; screened: number; interviews: number; offersReleased: number; joined: number };

export default function TeamPage() {
  const { data, error, loading } = useApiData<{ items: Row[] }>("/api/recruitment/team");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hiring" title="Recruiters" description="Screened means an assigned application has moved past New. Interviews count rounds where the person is an interviewer. Offers count releases recorded in offer history." />
      <RecruitmentNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading recruiters…</p> : null}
      {data && !data.items.length ? <EmptyState title="No HR users" body="Recruiter statistics use active HR and super admin accounts." /> : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="text-xs uppercase text-muted"><tr><th className="py-2">Recruiter</th><th>Assigned</th><th>Screened</th><th>Interviews</th><th>Offers released</th><th>Joined</th></tr></thead>
          <tbody>{data?.items.map((item) => <tr key={item.id} className="border-t border-line"><td className="py-3 font-medium">{item.name}</td><td>{item.assigned}</td><td>{item.screened}</td><td>{item.interviews}</td><td>{item.offersReleased}</td><td>{item.joined}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
