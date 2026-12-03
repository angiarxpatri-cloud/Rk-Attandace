"use client";

import { useState } from "react";
import { toast } from "sonner";
import { HelpdeskNav } from "@/components/helpdesk-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { postJson } from "@/lib/api";

type Agent = { employeeId: string; name: string; assigned: number; open: number; resolved: number; averageResponseMinutes: number | null; averageResolutionMinutes: number | null; slaSample: number; slaMet: number };

export default function TeamsPage() {
  const teams = useApiData<{ items: { id: string; code: string; name: string; status: string; memberIds: string[]; leadId: string }[] }>("/api/helpdesk/teams");
  const agents = useApiData<{ items: Agent[] }>("/api/helpdesk/agents");
  const people = useApiData<{ items: { id: string; fullName: string }[] }>("/api/employees?status=active");
  const [form, setForm] = useState({ name: "", description: "", departmentId: "", memberIds: [] as string[], leadId: "", categoryIds: [] as string[], status: "active" });
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Helpdesk" title="Teams and agents" description="A team member must be an active employee. Response and resolution averages stay blank until that person has a completed sample. SLA compliance uses only tickets that had a resolution deadline." />
      <HelpdeskNav />
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Team name"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
        <Field label="Lead"><Select value={form.leadId} onChange={(event) => setForm({ ...form, leadId: event.target.value, memberIds: event.target.value ? [...new Set([...form.memberIds, event.target.value])] : form.memberIds })}><option value="">None</option>{(people.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}</Select></Field>
        <div><Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/helpdesk/teams", form); toast("Team saved."); await teams.reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save."); } }}>Save team</Button></div>
      </Card>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      {teams.data && teams.data.items.length === 0 ? <EmptyState title="No teams" body="Create a team before assigning work to a group." /> : <ul className="space-y-1 text-sm">{(teams.data?.items ?? []).map((item) => <li key={item.id}>{item.code} · {item.name} · {item.memberIds.length} members <StatusBadge value={item.status} /></li>)}</ul>}
      <h2 className="font-semibold">Agent statistics</h2>
      {agents.data && agents.data.items.length === 0 ? <EmptyState title="No agent samples" body="Statistics appear after a ticket is assigned to an employee." /> : <ul className="space-y-2 text-sm">{(agents.data?.items ?? []).map((item) => <li key={item.employeeId}>{item.name} · assigned {item.assigned} · open {item.open} · resolved {item.resolved} · response {item.averageResponseMinutes === null ? "no sample" : `${item.averageResponseMinutes} min`} · resolution {item.averageResolutionMinutes === null ? "no sample" : `${item.averageResolutionMinutes} min`} · SLA {item.slaSample === 0 ? "no deadline sample" : `${item.slaMet}/${item.slaSample}`}</li>)}</ul>}
    </div>
  );
}
