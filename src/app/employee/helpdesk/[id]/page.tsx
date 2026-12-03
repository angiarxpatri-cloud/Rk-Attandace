"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, PageHeader, StatusBadge, Textarea } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Payload = {
  ticket: { id: string; code: string; subject: string; description: string; status: string; priority: string; assigneeName: string; slaState: string; remainingMs: number | null; resolution: string };
  comments: { id: string; body: string; visibility: string; authorName: string }[];
  files: { id: string; name: string; visibility: string }[];
  feedback: { rating: number; comments: string } | null;
};

export default function EmployeeTicketPage() {
  const params = useParams<{ id: string }>();
  const { data, error, reload } = useApiData<Payload>(params.id ? `/api/helpdesk/tickets/${params.id}` : null);
  const [body, setBody] = useState("");
  const [rating, setRating] = useState(5);
  const [comments, setComments] = useState("");
  const [message, setMessage] = useState("");
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading your ticket…</p>;
  const ticket = data.ticket;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={ticket.code} title={ticket.subject} description={ticket.description} />
      <div className="flex flex-wrap gap-2"><StatusBadge value={ticket.status} /><StatusBadge value={ticket.priority} /><span className="text-sm text-muted">{ticket.assigneeName || "Waiting for assignment"} · {ticket.remainingMs === null ? "No SLA configured" : `${Math.round(ticket.remainingMs / 60000)} min`}</span></div>
      {ticket.resolution ? <Card className="p-4 text-sm">Resolution: {ticket.resolution}</Card> : null}
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      <Card className="space-y-3 p-4 text-sm">
        {data.comments.map((item) => <p key={item.id}>{item.authorName}: {item.body}</p>)}
        <Textarea value={body} onChange={(event) => setBody(event.target.value)} />
        <Button type="button" onClick={async () => { setMessage(""); try { await postJson(`/api/helpdesk/tickets/${ticket.id}/comments`, { body, visibility: "public" }); setBody(""); toast("Reply sent."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not reply."); } }}>Reply</Button>
        <div>{data.files.map((file) => <button key={file.id} className="block text-brand" type="button" onClick={async () => { const result = await api<{ url: string }>(`/api/helpdesk/files/${file.id}`); window.open(result.url, "_blank", "noopener"); }}>{file.name}</button>)}</div>
      </Card>
      {["resolved", "closed"].includes(ticket.status) && !data.feedback ? (
        <Card className="space-y-3 p-4">
          <Field label="Rating"><input aria-label="Rating" type="number" min={1} max={5} value={rating} onChange={(event) => setRating(Number(event.target.value))} className="h-11 rounded-xl border border-line bg-transparent px-3" /></Field>
          <Textarea value={comments} onChange={(event) => setComments(event.target.value)} />
          <Button type="button" onClick={async () => { await postJson(`/api/helpdesk/tickets/${ticket.id}/feedback`, { rating, comments }); toast("Feedback saved."); await reload(); }}>Submit feedback</Button>
        </Card>
      ) : null}
      {data.feedback ? <p className="text-sm">Your rating: {data.feedback.rating}</p> : null}
    </div>
  );
}
