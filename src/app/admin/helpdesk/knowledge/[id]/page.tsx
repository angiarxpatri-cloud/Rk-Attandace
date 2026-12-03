"use client";

import { useParams } from "next/navigation";
import { HelpdeskNav } from "@/components/helpdesk-nav";
import { useApiData } from "@/components/use-api";
import { PageHeader, StatusBadge } from "@/components/ui";

export default function ArticlePage() {
  const params = useParams<{ id: string }>();
  const { data, error } = useApiData<{ title: string; content: string; category: string; status: string; authorName: string }>(params.id ? `/api/helpdesk/articles/${params.id}` : null);
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading article…</p>;
  return (
    <div className="space-y-6">
      <HelpdeskNav />
      <PageHeader eyebrow={data.category || "Article"} title={data.title} description={`Author ${data.authorName || "not recorded"}`} />
      <StatusBadge value={data.status} />
      <p className="whitespace-pre-wrap text-sm leading-6">{data.content}</p>
    </div>
  );
}
