"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import { holidayObserved, holidayOccurrence } from "@/lib/holiday";
import { addDays, eachDate, formatCompanyDate, shiftMonths, weekdayFromDateString } from "@/lib/time";
import type { Department } from "@/types";

type Holiday = { id: string; date: string; name: string; scope: "all" | "department"; departmentId: string; recurring: boolean };

export default function HolidaysPage() {
  const { data, error, loading, reload } = useApiData<{ items: Holiday[]; today: string }>("/api/holidays");
  const org = useApiData<{ departments: Department[] }>("/api/org");
  const [editing, setEditing] = useState<Holiday | null>(null);
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [query, setQuery] = useState("");
  const saving = useRef(false);
  const today = data?.today ?? "";
  const selectedYear = year || today.slice(0, 4);
  const selectedMonth = month || today.slice(0, 7);
  const names = new Map(org.data?.departments.map((department) => [department.id, department.name]) ?? []);
  const years = useMemo(() => {
    const values = new Set<string>();
    if (today) {
      const current = Number(today.slice(0, 4));
      values.add(String(current - 1));
      values.add(String(current));
      values.add(String(current + 1));
    }
    if (selectedYear) values.add(selectedYear);
    data?.items.forEach((holiday) => values.add(holiday.date.slice(0, 4)));
    return [...values].sort();
  }, [data?.items, selectedYear, today]);
  const visible = useMemo(() => (data?.items ?? []).filter((holiday) => {
    if (!holiday.recurring && !holiday.date.startsWith(selectedYear)) return false;
    const needle = query.trim().toLowerCase();
    return !needle || holiday.name.toLowerCase().includes(needle);
  }), [data?.items, query, selectedYear]);
  const dated = visible.map((holiday) => ({ ...holiday, occurs: holidayOccurrence(holiday, selectedYear) }));
  const inYear = dated.filter((holiday) => holiday.occurs);
  const monthStart = `${selectedMonth}-01`;
  const monthEnd = /^\d{4}-\d{2}-\d{2}$/.test(monthStart) ? addDays(shiftMonths(monthStart, 1), -1) : "";
  const upcoming = inYear.filter((holiday) => today && holiday.occurs >= today).sort((a, b) => a.occurs.localeCompare(b.occurs));
  const locked = editing?.id ? holidayObserved(editing, today) : false;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Time" title="Holidays" description="Company and department holidays. A yearly holiday keeps the same month and day. Past dates stay in place so attendance is not rewritten." actions={<Button onClick={() => setEditing({ id: "", date: "", name: "", scope: "all", departmentId: "", recurring: false })}>Add holiday</Button>} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["In this year", inYear.length],
          ["Upcoming", upcoming.length],
          ["Already applied", inYear.filter((holiday) => today && holiday.occurs < today).length],
          ["Next", upcoming[0] ? upcoming[0].name : "None"],
        ].map(([label, value]) => <Card key={String(label)} className="p-4"><p className="text-xs uppercase text-muted">{label}</p><p className="mt-2 text-2xl font-semibold">{loading ? "…" : value}</p></Card>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <Card className="grid gap-3 p-4">
          <Field label="Year"><Select value={selectedYear} onChange={(event) => { setYear(event.target.value); setMonth(`${event.target.value}-01`); }}>{years.map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
          <Field label="Search"><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Holiday name" /></Field>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">{/^\d{4}-\d{2}$/.test(selectedMonth) ? formatCompanyDate(monthStart) : "Calendar"}</h2>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={!/^\d{4}-\d{2}$/.test(selectedMonth)} onClick={() => { const next = shiftMonths(monthStart, -1).slice(0, 7); setMonth(next); setYear(next.slice(0, 4)); }}>Previous</Button>
              <Button size="sm" variant="secondary" disabled={!/^\d{4}-\d{2}$/.test(selectedMonth)} onClick={() => { const next = shiftMonths(monthStart, 1).slice(0, 7); setMonth(next); setYear(next.slice(0, 4)); }}>Next</Button>
            </div>
          </div>
          {/^\d{4}-\d{2}$/.test(selectedMonth) ? <>
          <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs text-muted">{["S", "M", "T", "W", "T", "F", "S"].map((day, index) => <div key={`${day}${index}`}>{day}</div>)}</div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {Array.from({ length: weekdayFromDateString(monthStart) }).map((_, index) => <div key={index} />)}
            {eachDate(monthStart, monthEnd).map((date) => {
              const day = inYear.filter((holiday) => holiday.occurs === date);
              return (
                <div key={date} className="min-h-16 rounded-lg border border-line p-1 text-xs">
                  <p>{date.slice(-2)}</p>
                  {day.map((holiday) => <p key={holiday.id} className="truncate text-violet-700 dark:text-violet-300">{holiday.name}</p>)}
                </div>
              );
            })}
          </div>
          </> : <p className="mt-3 text-sm text-muted">Loading the calendar…</p>}
        </Card>
      </div>
      <Card>
        {loading ? <p className="p-6 text-sm text-muted">Loading…</p> : error ? <EmptyState title="Could not load holidays" body={error} /> : visible.length === 0 ? <EmptyState title="No holidays" body="Add the dates the company is closed." /> : (
          <div className="divide-y divide-line">
            {dated.map((holiday) => (
              <div key={holiday.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{holiday.name}</p>
                  <p className="text-sm text-muted">{holiday.occurs ? formatCompanyDate(holiday.occurs) : `Does not fall in ${selectedYear}`} · {holiday.scope === "department" ? names.get(holiday.departmentId) || "One department" : "Whole company"}{holiday.recurring ? " · Repeats yearly" : ""}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(holiday)}>Edit</Button>
                  <Button size="sm" variant="ghost" onClick={async () => {
                    if (!window.confirm(`Remove ${holiday.name}? A holiday that has already applied is kept so past attendance stays correct.`)) return;
                    try {
                      await api(`/api/holidays/${holiday.id}`, { method: "DELETE" });
                      toast.success("Holiday removed");
                      await reload();
                    } catch (caught) {
                      toast.error(caught instanceof Error ? caught.message : "Could not delete the holiday.");
                    }
                  }}>Delete</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.id ? "Edit holiday" : "Add holiday"}>
        {editing ? (
          <form className="space-y-3" onSubmit={async (event) => {
            event.preventDefault();
            if (saving.current) return;
            saving.current = true;
            const form = new FormData(event.currentTarget);
            const payload = { date: form.get("date"), name: form.get("name"), scope: form.get("scope"), departmentId: form.get("scope") === "department" ? form.get("departmentId") || "" : "", recurring: form.get("recurring") === "on" };
            try {
              if (editing.id) await patchJson(`/api/holidays/${editing.id}`, payload);
              else await postJson("/api/holidays", payload);
              toast.success("Holiday saved");
              setEditing(null);
              await reload();
            } catch (caught) {
              toast.error(caught instanceof Error ? caught.message : "Could not save the holiday.");
            } finally {
              saving.current = false;
            }
          }}>
            <Field label="Name"><Input name="name" defaultValue={editing.name} required /></Field>
            <Field label="Date"><Input name="date" type="date" defaultValue={editing.date} required /></Field>
            <Field label="Applies to"><Select name="scope" defaultValue={editing.scope}><option value="all">Whole company</option><option value="department">One department</option></Select></Field>
            <Field label="Department"><Select name="departmentId" defaultValue={editing.departmentId}><option value="">Not department-specific</option>{org.data?.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</Select></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="recurring" defaultChecked={editing.recurring} /> Repeat every year</label>
            {locked ? <p className="text-sm text-muted">This date has already applied. Only the name can be corrected.</p> : null}
            <div className="flex gap-2"><Button type="submit">Save</Button><Button type="button" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button></div>
          </form>
        ) : null}
      </Dialog>
    </div>
  );
}
