"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, StatusBadge } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import { WEEKDAYS } from "@/lib/labels";
import type { Employee, Shift } from "@/types";

export default function ShiftsPage() {
  const org = useApiData<{ shifts: Shift[] }>("/api/org");
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=active");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Shift | null>(null);
  const [assigning, setAssigning] = useState<Shift | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  async function save(form: FormData, id?: string) {
    const weeklyOff = WEEKDAYS.map((_, index) => form.get(`off-${index}`) ? index : -1).filter((day) => day >= 0);
    const payload = {
      name: String(form.get("name")),
      code: String(form.get("code")),
      startTime: String(form.get("startTime")),
      endTime: String(form.get("endTime")),
      graceMinutes: Number(form.get("graceMinutes")),
      breakMinutes: Number(form.get("breakMinutes")),
      weeklyOff,
      active: form.get("active") === "on",
    };
    if (id) await patchJson(`/api/shifts/${id}`, payload);
    else await postJson("/api/shifts", payload);
    toast.success(id ? "Shift updated" : "Shift created");
    setOpen(false);
    setEditing(null);
    await org.reload();
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Time" title="Shifts" description="Morning, general, and night shifts are starting points. Grace, breaks, and weekly offs stay configurable." actions={<Button onClick={() => { setEditing(null); setOpen(true); }}>Create shift</Button>} />
      <div className="grid gap-4 lg:grid-cols-3">
        {(org.data?.shifts.length ?? 0) === 0 && !org.loading ? <Card className="lg:col-span-3"><EmptyState title="No shifts" body="Create a shift before assigning people." /></Card> : org.data?.shifts.map((shift) => (
          <Card key={shift.id} className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">{shift.code}</p>
                <h2 className="mt-1 text-lg font-semibold">{shift.name}</h2>
              </div>
              <StatusBadge value={shift.active ? "active" : "inactive"} />
            </div>
            <p className="mt-4 text-2xl font-semibold tracking-tight">{shift.startTime}<span className="text-base font-normal text-muted"> – {shift.endTime}</span></p>
            <p className="mt-2 text-sm text-muted">Grace {shift.graceMinutes} min · Break {shift.breakMinutes} min</p>
            <p className="mt-1 text-sm text-muted">Weekly off: {shift.weeklyOff.map((day) => WEEKDAYS[day]).join(", ") || "None"}</p>
            <p className="mt-3 text-sm">{people.data?.items.filter((person) => person.shiftId === shift.id).length ?? 0} people assigned</p>
            <div className="mt-4 flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => { setEditing(shift); setOpen(true); }}>Edit</Button>
              <Button size="sm" variant="secondary" onClick={() => { setAssigning(shift); setSelected(people.data?.items.filter((person) => person.shiftId === shift.id).map((person) => person.id) ?? []); }}>Assign</Button>
              <Button size="sm" variant="ghost" onClick={async () => { await api(`/api/shifts/${shift.id}`, { method: "DELETE" }); toast.success("Shift removed"); await org.reload(); }}>Delete</Button>
            </div>
          </Card>
        ))}
      </div>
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
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={editing?.active ?? true} /> Active</label>
          <Button type="submit">Save shift</Button>
        </form>
      </Dialog>
      <Dialog open={Boolean(assigning)} onClose={() => setAssigning(null)} title={`Assign ${assigning?.name ?? ""}`} description="Selected people move onto this shift. Their custom weekly off is kept." wide>
        <div className="max-h-80 space-y-2 overflow-auto">
          {people.data?.items.map((person) => (
            <label key={person.id} className="flex items-center justify-between rounded-xl border border-line px-3 py-2 text-sm">
              <span>{person.fullName} <span className="text-muted">{person.employeeCode}</span></span>
              <input type="checkbox" checked={selected.includes(person.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, person.id] : current.filter((id) => id !== person.id))} />
            </label>
          ))}
        </div>
        <Button className="mt-4" onClick={async () => { if (!assigning) return; await postJson(`/api/shifts/${assigning.id}/assign`, { employeeIds: selected }); toast.success("Shift assignments saved"); setAssigning(null); await people.reload(); }}>Save assignments</Button>
      </Dialog>
    </div>
  );
}
