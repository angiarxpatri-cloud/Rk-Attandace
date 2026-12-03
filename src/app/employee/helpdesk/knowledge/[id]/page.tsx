"use client";

import { useParams } from "next/navigation";
import { useApiData } from "@/components/use-api";
import { PageHeader } from "@/components/ui";

export default function EmployeeArticlePage() {
  const params = useParams<{ id: string }>();
  const { data, error } = useApiData<{ title: string; content: string; category: string }>(params.id ? `/api/helpdesk/articles/${params.id}` : null);
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading article…</p>;
  return (
    <div className="space-y-4">
      <PageHeader eyebrow={data.category || "Article"} title={data.title} />
      <p className="whitespace-pre-wrap text-sm leading-6">{data.content}</p>
    </div>
  );
}
