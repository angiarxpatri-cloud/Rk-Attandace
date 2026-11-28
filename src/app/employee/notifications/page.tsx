"use client";

import { useRouter } from "next/navigation";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, PageHeader } from "@/components/ui";
import { patchJson } from "@/lib/api";
import { formatCompanyDateTime } from "@/lib/time";
import type { Announcement, AppNotification } from "@/types";

export default function NotificationsPage() {
  const router = useRouter();
  const notes = useApiData<{ items: AppNotification[] }>("/api/notifications");
  const posts = useApiData<{ items: Announcement[] }>("/api/announcements");
  const settings = useApiData<{ settings: { timezone: string } }>("/api/settings");
  const zone = settings.data?.settings.timezone || "Asia/Kolkata";

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Updates" title="Notifications" description={`${notes.data?.items.filter((item) => !item.read).length ?? 0} unread. Leave decisions, attendance corrections, and company updates appear here.`} actions={<Button variant="secondary" onClick={async () => { await patchJson("/api/notifications", { all: true }); await notes.reload(); }}>Mark all read</Button>} />
      <Card>
        {(notes.data?.items.length ?? 0) === 0 ? <EmptyState title="No notifications" body="Punches, leave decisions, and announcements will land here." /> : (
          <div className="divide-y divide-line">
            {notes.data?.items.map((item) => (
              <button key={item.id} className="block w-full px-5 py-4 text-left" onClick={async () => { await patchJson("/api/notifications", { ids: [item.id] }); if (item.href) router.push(item.href); }}>
                <p className={item.read ? "text-muted" : "font-medium"}>{item.title}</p>
                <p className="text-sm text-muted">{item.body}</p>
                <p className="mt-1 text-xs text-muted">{formatCompanyDateTime(item.createdAt, zone)}</p>
              </button>
            ))}
          </div>
        )}
      </Card>
      <h2 className="text-lg font-semibold">Company announcements</h2>
      <div className="grid gap-3">
        {posts.data?.items.filter((item) => item.active).map((item) => (
          <Card key={item.id} className="p-5">
            <h3 className="font-semibold">{item.title}</h3>
            <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{item.body}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
