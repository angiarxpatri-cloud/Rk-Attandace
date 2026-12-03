"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { HelpdeskNav } from "@/components/helpdesk-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { api, postJson } from "@/lib/api";
import { canTransition } from "@/lib/helpdesk";

type Payload = {
  ticket: { id: string; code: string; subject: string; description: string; requesterName: string; departmentName: string; categoryName: string; subcategory: string; priority: string; status: string; assigneeName: string; teamName: string; assetId: string; assetCode: string; assetName: string; slaState: string; remainingMs: number | null; resolution: string; firstResponseDeadline: string; resolutionDeadline: string };
  comments: { id: string; body: string; visibility: string; authorName: string; createdAt: string | null }[];
  files: { id: string; name: string; visibility: string }[];
  history: { id: string; from: string; to: string; reason: string; actorName: string }[];
  assignments: { id: string; assigneeName: string; teamName: string; reason: string; actorName: string }[];
};

export default function TicketDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, error, reload } = useApiData<Payload>(params.id ? `/api/helpdesk/tickets/${params.id}` : null);
  const employees = useApiData<{ items: { id: string; fullName: string }[] }>("/api/employees?status=active");
  const teams = useApiData<{ items: { id: string; name: string }[] }>("/api/helpdesk/teams");
  const settings = useApiData<{ allowReopen: boolean }>("/api/helpdesk/settings");
  const [status, setStatus] = useState("open");
  const [reason, setReason] = useState("");
  const [resolution, setResolution] = useState("");
  const [assign, setAssign] = useState({ assigneeEmployeeId: "", teamId: "", reason: "" });
  const [comment, setComment] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [message, setMessage] = useState("");
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading ticket…</p>;
  const ticket = data.ticket;
  const next = ["open", "assigned", "in_progress", "pending_employee", "pending_vendor", "resolved", "closed", "reopened", "cancelled"].filter((item) => canTransition(ticket.status, item, settings.data?.allowReopen === true));
  const remaining = ticket.remainingMs === null ? "No SLA configured" : `${Math.round(ticket.remainingMs / 60000)} min ${ticket.slaState}`;
  return (
    <div className="space-y-6">
      <HelpdeskNav />
      <PageHeader eyebrow={ticket.code} title={ticket.subject} description={`${ticket.requesterName} · ${ticket.departmentName || "No department"} · ${ticket.categoryName} ${ticket.subcategory}`} />
      <div className="flex flex-wrap gap-2"><StatusBadge value={ticket.status} /><StatusBadge value={ticket.priority} /><span className="text-sm text-muted">SLA {remaining}</span></div>
      <Card className="space-y-2 p-4 text-sm"><p>{ticket.description}</p><p>Assignee: {ticket.assigneeName || "Unassigned"} · Team: {ticket.teamName || "None"}</p><p>Asset: {ticket.assetCode ? `${ticket.assetCode} ${ticket.assetName}` : "None linked"}</p>{ticket.resolution ? <p>Resolution: {ticket.resolution}</p> : null}{ticket.assetId ? <Button type="button" onClick={async () => { setMessage(""); try { const saved = await postJson<{ code: string }>(`/api/helpdesk/tickets/${ticket.id}/maintenance`, {}); toast(`Maintenance ${saved.code} opened.`); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not open maintenance."); } }}>Create maintenance request</Button> : null}</Card>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Next status"><Select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Choose</option>{next.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
        <Field label="Reason"><Input value={reason} onChange={(event) => setReason(event.target.value)} /></Field>
        <Field label="Resolution"><Textarea value={resolution} onChange={(event) => setResolution(event.target.value)} /></Field>
        <div className="self-end"><Button type="button" onClick={async () => { setMessage(""); try { await postJson(`/api/helpdesk/tickets/${ticket.id}/status`, { status, reason, resolution }); toast("Status updated."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not update status."); } }}>Update status</Button></div>
      </Card>
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Agent"><Select value={assign.assigneeEmployeeId} onChange={(event) => setAssign({ ...assign, assigneeEmployeeId: event.target.value })}><option value="">Choose</option>{(employees.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}</Select></Field>
        <Field label="Team"><Select value={assign.teamId} onChange={(event) => setAssign({ ...assign, teamId: event.target.value })}><option value="">None</option>{(teams.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Assignment note"><Input value={assign.reason} onChange={(event) => setAssign({ ...assign, reason: event.target.value })} /></Field>
        <div className="self-end"><Button type="button" onClick={async () => { await postJson(`/api/helpdesk/tickets/${ticket.id}/assign`, assign); toast("Assignment saved."); await reload(); }}>Assign</Button></div>
      </Card>
      <Card className="space-y-3 p-4">
        <h2 className="font-semibold">Timeline</h2>
        {data.history.map((item) => <p key={item.id} className="text-sm">{item.from || "created"} → {item.to} · {item.actorName} {item.reason}</p>)}
        {data.assignments.map((item) => <p key={item.id} className="text-sm">Assigned to {item.assigneeName} {item.teamName} · {item.actorName} {item.reason}</p>)}
        {data.comments.map((item) => <p key={item.id} className="text-sm"><StatusBadge value={item.visibility} /> {item.authorName}: {item.body}</p>)}
        <Textarea value={comment} onChange={(event) => setComment(event.target.value)} />
        <Select aria-label="Visibility" value={visibility} onChange={(event) => setVisibility(event.target.value)}><option value="public">Public reply</option><option value="internal">Internal note</option></Select>
        <Button type="button" onClick={async () => { await postJson(`/api/helpdesk/tickets/${ticket.id}/comments`, { body: comment, visibility }); setComment(""); toast("Comment saved."); await reload(); }}>Add to timeline</Button>
        <div>{data.files.map((file) => <button key={file.id} className="block text-sm text-brand" type="button" onClick={async () => { const result = await api<{ url: string }>(`/api/helpdesk/files/${file.id}`); window.open(result.url, "_blank", "noopener"); }}>{file.visibility}: {file.name}</button>)}</div>
        <input aria-label="Attachment" type="file" onChange={async (event) => { const file = event.target.files?.[0]; if (!file) return; const body = new FormData(); body.set("file", file); body.set("visibility", visibility); await api(`/api/helpdesk/tickets/${ticket.id}/files`, { method: "POST", body }); toast("File uploaded."); await reload(); }} />
      </Card>
    </div>
  );
}
