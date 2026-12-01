"use client";

import { useEffect } from "react";
import { useParams } from "next/navigation";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { api, postJson } from "@/lib/api";
import type { Announcement } from "@/types";

export default function AnnouncementDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, error, loading } = useApiData<{ items: Announcement[] }>("/api/announcements");
  const item = data?.items.find((entry) => entry.id === params.id);

  useEffect(() => {
    if (!item || item.read) return;
    void postJson(`/api/announcements/${item.id}/read`, {}).catch(() => undefined);
  }, [item]);

  async function openFile(kind: "cover" | "attachment") {
    const result = await api<{ url: string }>(`/api/announcements/${params.id}/file?kind=${kind}`);
    window.open(result.url, "_blank", "noopener");
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Company" title={item?.title || "Announcement"} description={item ? `${item.category} · ${item.authorName}` : "Opening the announcement."} />
      <Card className="p-6">
        {loading ? <p className="text-sm text-muted">Loading…</p> : error ? <EmptyState title="Unavailable" body={error} /> : !item ? <EmptyState title="Not available" body="This announcement is unpublished or it is not addressed to you." /> : (
          <div className="space-y-4">
            <p className="whitespace-pre-wrap text-sm">{item.body}</p>
            <div className="flex gap-3 text-sm">
              {item.coverPath ? <button className="text-brand" onClick={() => void openFile("cover")}>View cover</button> : null}
              {item.attachmentPath ? <button className="text-brand" onClick={() => void openFile("attachment")}>{item.attachmentName || "Attachment"}</button> : null}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
