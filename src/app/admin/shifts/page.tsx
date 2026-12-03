"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { scheduledMinutes } from "@/lib/attendance-calc";
import { api, patchJson, postJson } from "@/lib/api";
import { WEEKDAYS } from "@/lib/labels";
import { formatCompanyDate } from "@/lib/time";
import type { Employee, Shift } from "@/types";

function hours(shift: Pick<Shift, "startTime" | "endTime" | "breakMinutes">) {
  const minutes = scheduledMinutes(shift);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export default function ShiftsPage() {
  const org = useApiData<{ shifts: Shift[] }>("/api/org");
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=active");
  const overview = useApiData<{ counts: Record<string, number>; unassigned: number; upcoming: { employeeName: string; shiftName: string; effectiveDate: string }[] }>("/api/shifts");
  const [query, setQuery] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Shift | null>(null);
  const [assigning, setAssigning] = useState<Shift | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const saving = useRef(false);
  const shifts = useMemo(() => (org.data?.shifts ?? []).filter((shift) => {
    if (activeOnly && !shift.active) return false;
    const needle = query.trim().toLowerCase();
    return !needle || `${shift.name} ${shift.code}`.toLowerCase().includes(needle);
  }), [org.data?.shifts, query, activeOnly]);
  const all = org.data?.shifts ?? [];

  async function save(form: FormData, id?: string) {
    if (saving.current) return;
    saving.current = true;
    const weeklyOff = WEEKDAYS.map((_, index) => form.get(`off-${index}`) ? index : -1).filter((day) => day >= 0);
    const payload = {
      name: String(form.get("name")),
      code: String(form.get("code")),
      startTime: String(form.get("startTime")),
      endTime: String(form.get("endTime")),
      graceMinutes: Number(form.get("graceMinutes")),
      breakMinutes: Number(form.get("breakMinutes")),
      weeklyOff,
      overtimeEligible: form.get("overtimeEligible") === "on",
      active: form.get("active") === "on",
    };
    try {
      if (id) await patchJson(`/api/shifts/${id}`, payload);
      else await postJson("/api/shifts", payload);
      toast.success(id ? "Shift updated" : "Shift created");
      setOpen(false);
      setEditing(null);
      await org.reload();
      await overview.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the shift.");
    } finally {
      saving.current = false;
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Time" title="Shifts" description="Custom shifts, including overnight ones. Grace, breaks, weekly offs, and overtime stay configurable." actions={<div className="flex gap-2"><Link href="/admin/shifts/calendar" className="inline-flex h-10 items-center rounded-xl px-4 text-sm ring-1 ring-line">Calendar</Link><Button onClick={() => { setEditing(null); setOpen(true); }}>Create shift</Button></div>} />
      {org.loading ? <p className="text-sm text-muted">Loading shifts…</p> : org.error ? <EmptyState title="Could not load shifts" body={org.error} /> : (
      <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Total shifts", all.length],
          ["Active", all.filter((shift) => shift.active).length],
          ["Inactive", all.filter((shift) => !shift.active).length],
          ["No active shift today", overview.data?.unassigned ?? "—"],
        ].map(([label, value]) => <Card key={String(label)} className="p-4"><p className="text-xs uppercase text-muted">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p></Card>)}
      </div>
      <Card className="p-4">
        <h2 className="font-semibold">Upcoming shift changes</h2>
        {overview.loading ? <p className="mt-3 text-sm text-muted">Loading…</p> : overview.error ? <p className="mt-3 text-sm text-muted">{overview.error}</p> : (overview.data?.upcoming.length ?? 0) === 0 ? <p className="mt-3 text-sm text-muted">No later shift change is scheduled.</p> : (
          <ul className="mt-3 space-y-2 text-sm">{overview.data?.upcoming.map((item) => <li key={`${item.employeeName}-${item.effectiveDate}`}>{item.employeeName} · {item.shiftName} · {formatCompanyDate(item.effectiveDate)}</li>)}</ul>
        )}
      </Card>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Field label="Search"><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or code" /></Field>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={activeOnly} onChange={(event) => setActiveOnly(event.target.checked)} /> Active only</label>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {shifts.length === 0 ? <Card className="lg:col-span-3"><EmptyState title="No shifts" body="Create a shift before assigning people, or clear the search." /></Card> : shifts.map((shift) => (
          <Card key={shift.id} className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-brand">{shift.code}</p>
                <h2 className="mt-1 text-lg font-semibold">{shift.name}</h2>
              </div>
              <StatusBadge value={shift.active ? "active" : "inactive"} />
            </div>
            <p className="mt-4 text-2xl font-semibold tracking-tight">{shift.startTime}<span className="text-base font-normal text-muted"> – {shift.endTime}</span></p>
            <p className="mt-2 text-sm text-muted">{hours(shift)} after break{shift.endTime <= shift.startTime ? " · Overnight" : ""}</p>
            <p className="mt-1 text-sm text-muted">Grace {shift.graceMinutes} min · Break {shift.breakMinutes} min</p>
            <p className="mt-1 text-sm text-muted">Weekly off: {shift.weeklyOff.map((day) => WEEKDAYS[day]).join(", ") || "None"}</p>
            <p className="mt-3 text-sm">{overview.data?.counts[shift.id] ?? 0} people on this shift today</p>
            <div className="mt-4 flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => { setEditing(shift); setOpen(true); }}>Edit</Button>
              <Button size="sm" variant="secondary" onClick={() => { setAssigning(shift); setSelected(people.data?.items.filter((person) => person.shiftId === shift.id).map((person) => person.id) ?? []); }}>Assign</Button>
              <Button size="sm" variant="ghost" onClick={async () => {
                if (!window.confirm(`Delete ${shift.name}? A shift that already has attendance or a scheduled change should be deactivated instead.`)) return;
                try {
                  await api(`/api/shifts/${shift.id}`, { method: "DELETE" });
                  toast.success("Shift removed");
                  await org.reload();
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Could not delete the shift.");
                }
              }}>Delete</Button>
            </div>
          </Card>
        ))}
      </div>
      </>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={editing ? "Edit shift" : "Create shift"} description="If the end time is earlier than the start, the shift crosses midnight.">
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void save(new FormData(event.currentTarget), editing?.id); }}>
          <Field label="Name"><Input name="name" defaultValue={editing?.name} required /></Field>
          <Field label="Code"><Input name="code" defaultValue={editing?.code} required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts"><Input name="startTime" type="time" defaultValue={editing?.startTime ?? "09:00"} required /></Field>
            <Field label="Ends"><Input name="endTime" type="time" defaultValue={editing?.endTime ?? "18:00"} required /></Field>
            <Field label="Grace minutes"><Input name="graceMinutes" type="number" defaultValue={editing?.graceMinutes ?? 10} required /></Field>
            <Field label="Break minutes"><Input name="breakMinutes" type="number" defaultValue={editing?.breakMinutes ?? 30} required /></Field>
          </div>
          <div className="flex flex-wrap gap-3 text-sm">
            {WEEKDAYS.map((day, index) => <label key={day} className="flex items-center gap-2"><input type="checkbox" name={`off-${index}`} defaultChecked={editing?.weeklyOff.includes(index) ?? index === 0} />{day}</label>)}
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="overtimeEligible" defaultChecked={editing?.overtimeEligible ?? false} /> Overtime eligible</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={editing?.active ?? true} /> Active</label>
          <Button type="submit">Save shift</Button>
        </form>
      </Dialog>
      <Dialog open={Boolean(assigning)} onClose={() => setAssigning(null)} title={`Assign ${assigning?.name ?? ""}`} description="People you check, or a whole department, move to this shift on the effective date. Earlier assignments stay in history." wide>
        <form id="assign-shift" className="mb-3 grid gap-3 sm:grid-cols-2" onSubmit={(event) => event.preventDefault()}>
          <Field label="Effective date"><Input name="effectiveDate" type="date" required /></Field>
          <Field label="Department"><Select name="departmentId" defaultValue=""><option value="">Selected people only</option>{[...new Map(people.data?.items.map((person) => [person.departmentId, person.departmentName ?? "Department"]) ?? []).entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select></Field>
        </form>
        <div className="max-h-80 space-y-2 overflow-auto">
          {people.data?.items.map((person) => (
            <label key={person.id} className="flex items-center justify-between rounded-xl border border-line px-3 py-2 text-sm">
              <span>{person.fullName} <span className="text-muted">{person.employeeCode}</span></span>
              <input type="checkbox" checked={selected.includes(person.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, person.id] : current.filter((id) => id !== person.id))} />
            </label>
          ))}
        </div>
        <Button className="mt-4" onClick={async () => {
          if (!assigning || saving.current) return;
          saving.current = true;
          const form = new FormData(document.getElementById("assign-shift") as HTMLFormElement);
          const departmentId = String(form.get("departmentId") || "");
          const countLabel = departmentId ? "the selected people and that department" : `${selected.length} employee(s)`;
          if (!window.confirm(`Assign ${countLabel} to ${assigning.name}? Earlier assignments stay in history.`)) return;
          try {
            await postJson(`/api/shifts/${assigning.id}/assign`, { employeeIds: selected, departmentId, effectiveDate: String(form.get("effectiveDate") || "") });
            toast.success("Shift assignments saved");
            setAssigning(null);
            await people.reload();
            await overview.reload();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not save assignments.");
          } finally {
            saving.current = false;
          }
        }}>Save assignments</Button>
      </Dialog>
    </div>
  );
}
