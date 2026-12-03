"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PerformanceNav } from "@/components/performance-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { patchJson, postJson } from "@/lib/api";

type Option = { id: string; name: string };
type Cycle = { id: string; code: string; name: string; reviewType: string; status: string; periodStart: string; periodEnd: string; selfDeadline: string; managerDeadline: string; hrDeadline: string; departmentIds: string[]; employeeIds: string[]; assignedEmployeeIds: string[] };
type Options = { departments: Option[]; employees: Option[] };

const EMPTY = { name: "", periodStart: "", periodEnd: "", selfDeadline: "", managerDeadline: "", hrDeadline: "", reviewType: "annual", departmentIds: [] as string[], employeeIds: [] as string[] };

export default function CyclesPage() {
  const cycles = useApiData<{ items: Cycle[] }>("/api/performance/cycles");
  const options = useApiData<Options>("/api/performance/options");
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState("");
  const [message, setMessage] = useState("");

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    try {
      if (editing) await patchJson(`/api/performance/cycles/${editing}`, form);
      else await postJson("/api/performance/cycles", form);
      toast(editing ? "Draft cycle updated." : "Review cycle saved as a draft.");
      setForm(EMPTY);
      setEditing("");
      await cycles.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the cycle.");
    }
  }

  async function status(id: string, next: string) {
    try {
      await postJson(`/api/performance/cycles/${id}/status`, { status: next });
      toast("Cycle status updated.");
      await cycles.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the cycle.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Performance" title="Review cycles" description="A draft stays unassigned. Activating it creates one appraisal for each active employee in the selected departments or the selected people. It does not include everyone else." />
      <PerformanceNav />
      {cycles.error || options.error ? <p className="text-sm text-rose-600">{cycles.error || options.error}</p> : null}
      <Card className="p-5">
        <form className="grid gap-3 md:grid-cols-2" onSubmit={create}>
          <Field label="Cycle name"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></Field>
          <Field label="Review type"><Select value={form.reviewType} onChange={(event) => setForm({ ...form, reviewType: event.target.value })}>{["monthly", "quarterly", "half_yearly", "annual", "probation", "custom"].map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</Select></Field>
          <Field label="Period start"><Input type="date" value={form.periodStart} onChange={(event) => setForm({ ...form, periodStart: event.target.value })} required /></Field>
          <Field label="Period end"><Input type="date" value={form.periodEnd} onChange={(event) => setForm({ ...form, periodEnd: event.target.value })} required /></Field>
          <Field label="Self-assessment deadline"><Input type="date" value={form.selfDeadline} onChange={(event) => setForm({ ...form, selfDeadline: event.target.value })} required /></Field>
          <Field label="Manager deadline"><Input type="date" value={form.managerDeadline} onChange={(event) => setForm({ ...form, managerDeadline: event.target.value })} required /></Field>
          <Field label="HR deadline"><Input type="date" value={form.hrDeadline} onChange={(event) => setForm({ ...form, hrDeadline: event.target.value })} required /></Field>
          <fieldset className="space-y-2 md:col-span-2">
            <legend className="text-sm font-medium">Eligible departments</legend>
            <div className="flex flex-wrap gap-3 text-sm">{(options.data?.departments ?? []).map((item) => <label key={item.id} className="flex items-center gap-2"><input type="checkbox" checked={form.departmentIds.includes(item.id)} onChange={(event) => setForm({ ...form, departmentIds: event.target.checked ? [...form.departmentIds, item.id] : form.departmentIds.filter((id) => id !== item.id) })} />{item.name}</label>)}</div>
          </fieldset>
          <Field label="Additional employees"><Select multiple value={form.employeeIds} onChange={(event) => setForm({ ...form, employeeIds: [...event.target.selectedOptions].map((option) => option.value) })} className="min-h-28">{(options.data?.employees ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          {message ? <p className="text-sm text-rose-600 md:col-span-2">{message}</p> : null}
          <div className="flex gap-2"><Button type="submit">{editing ? "Update draft" : "Save draft cycle"}</Button>{editing ? <Button type="button" onClick={() => { setEditing(""); setForm(EMPTY); }}>Cancel edit</Button> : null}</div>
        </form>
      </Card>
      {cycles.loading ? <p className="text-sm text-muted">Loading cycles…</p> : null}
      {cycles.data && cycles.data.items.length === 0 ? <EmptyState title="No review cycles" body="Create a draft, choose who is eligible, then activate it." /> : null}
      <div className="grid gap-3">
        {(cycles.data?.items ?? []).map((item) => (
          <Card key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">{item.name} <span className="text-muted">{item.code}</span></p>
              <p className="text-sm text-muted">{item.periodStart} to {item.periodEnd} · {item.reviewType.replaceAll("_", " ")} · {item.assignedEmployeeIds.length} assigned</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={item.status} />
              {item.status === "draft" ? <Button type="button" onClick={() => { setEditing(item.id); setForm({ name: item.name, periodStart: item.periodStart, periodEnd: item.periodEnd, selfDeadline: item.selfDeadline, managerDeadline: item.managerDeadline, hrDeadline: item.hrDeadline, reviewType: item.reviewType, departmentIds: item.departmentIds, employeeIds: item.employeeIds }); }}>Edit</Button> : null}
              {item.status === "draft" || item.status === "paused" ? <Button type="button" onClick={() => status(item.id, "active")}>Activate</Button> : null}
              {item.status === "active" ? <Button type="button" onClick={() => status(item.id, "paused")}>Pause</Button> : null}
              {item.status === "active" || item.status === "paused" ? <Button type="button" onClick={() => status(item.id, "completed")}>Close</Button> : null}
              {item.status !== "active" && item.status !== "archived" ? <Button type="button" onClick={() => status(item.id, "archived")}>Archive</Button> : null}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
