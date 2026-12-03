"use client";

import { useState } from "react";
import { toast } from "sonner";
import { HelpdeskNav } from "@/components/helpdesk-nav";
import { EmptyState, PageHeader, Button, Card } from "@/components/ui";
import { postJson } from "@/lib/api";

export default function EscalationsPage() {
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Helpdesk" title="Escalations" description="There is no scheduled job. A check runs only when you start it, and only for rules saved in helpdesk settings. A matching ticket records one escalation event for that rule." />
      <HelpdeskNav />
      <Card className="space-y-3 p-4">
        <EmptyState title="Manual check" body="Save at least one active rule before running the check. Notifications stay inside the existing in-app notification system." />
        {message ? <p className="text-sm text-rose-600">{message}</p> : null}
        <Button type="button" onClick={async () => { setMessage(""); try { const result = await postJson<{ created: number }>("/api/helpdesk/escalations", {}); toast(`Recorded ${result.created} escalation events.`); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not run the check."); } }}>Run escalation check</Button>
      </Card>
    </div>
  );
}
