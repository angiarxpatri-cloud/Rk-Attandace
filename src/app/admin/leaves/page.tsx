"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import { leaveLabel } from "@/lib/labels";
import { addDays, eachDate, formatCompanyDate, shiftMonths, weekdayFromDateString } from "@/lib/time";
import type { Employee, LeaveApplication } from "@/types";

type Summary = {
  total: number;
  pending: number;
  infoRequested: number;
  approved: number;
  rejected: number;
  cancelled: number;
  onLeave: number;
  upcoming: number;
  byType: { type: string; count: number }[];
  byDepartment: { name: string; count: number }[];
};
type LeaveEvent = { id: string; employeeName: string; type: string; startDate: string; endDate: string; status: string };

export default function LeavesPage() {
  const [status, setStatus] = useState("pending");
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [typeCode, setTypeCode] = useState("");
  const { data, error, loading, reload } = useApiData<{ items: LeaveApplication[]; summary?: Summary; events?: LeaveEvent[] }>(`/api/leaves?status=${status}`);
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=active");
  const types = useApiData<{ items: { code: string; name: string; active: boolean; halfDayAllowed: boolean; documentRequired: boolean }[] }>("/api/leave-types");
  const [decision, setDecision] = useState<LeaveApplication | null>(null);
  const [applyOpen, setApplyOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(0);
  const summary = data?.summary;
  const selectedType = types.data?.items.find((type) => type.code === typeCode) ?? types.data?.items.find((type) => type.active);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data?.items ?? []).filter((leave) => !needle || `${leave.employeeName} ${leave.employeeCode} ${leave.reason}`.toLowerCase().includes(needle));
  }, [data?.items, query]);
  const pageCount = Math.max(1, Math.ceil(visible.length / 8));
  const currentPage = Math.min(page, pageCount - 1);
  const rows = visible.slice(currentPage * 8, currentPage * 8 + 8);
  const monthStart = `${month}-01`;
  const monthEnd = addDays(shiftMonths(monthStart, 1), -1);
  const monthEvents = (data?.events ?? []).filter((event) => event.startDate <= monthEnd && monthStart <= event.endDate);

  async function review(next: "approved" | "rejected" | "info_requested" | "cancelled", note: string) {
    if (!decision || saving) return;
    setSaving(true);
    try {
      await patchJson(`/api/leaves/${decision.id}`, { status: next, reviewerNote: note });
      toast.success("Leave updated");
      setDecision(null);
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update this leave.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Time" title="Leave" description="Balance is deducted only when a request is approved, and restored if that approved leave is cancelled." actions={<div className="flex flex-wrap gap-2"><Link href="/admin/leave-types" className="inline-flex h-10 items-center rounded-xl px-4 text-sm ring-1 ring-line">Leave types</Link><Link href="/admin/leave-balances" className="inline-flex h-10 items-center rounded-xl px-4 text-sm ring-1 ring-line">Balances</Link><Button onClick={() => setApplyOpen(true)}>Record a request</Button></div>} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {[
          ["Requests", summary?.total],
          ["Pending", summary?.pending],
          ["Needs info", summary?.infoRequested],
          ["Approved", summary?.approved],
          ["Rejected", summary?.rejected],
          ["Cancelled", summary?.cancelled],
          ["On leave", summary?.onLeave],
          ["Upcoming", summary?.upcoming],
        ].map(([label, value]) => <Card key={String(label)} className="p-4"><p className="text-xs uppercase text-muted">{label}</p><p className="mt-2 text-2xl font-semibold">{loading ? "…" : value ?? "—"}</p></Card>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Leave calendar</h2>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setMonth(shiftMonths(`${month}-01`, -1).slice(0, 7))}>Previous</Button>
              <Button size="sm" variant="secondary" onClick={() => setMonth(shiftMonths(`${month}-01`, 1).slice(0, 7))}>Next</Button>
            </div>
          </div>
          <p className="mt-1 text-sm text-muted">{formatCompanyDate(monthStart)} · approved and pending requests. Reasons stay on the request, not on the day.</p>
          <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs text-muted">{["S", "M", "T", "W", "T", "F", "S"].map((day, index) => <div key={`${day}${index}`}>{day}</div>)}</div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {Array.from({ length: weekdayFromDateString(monthStart) }).map((_, index) => <div key={index} />)}
            {eachDate(monthStart, monthEnd).map((date) => {
              const dayEvents = monthEvents.filter((event) => event.startDate <= date && date <= event.endDate);
              return (
                <div key={date} className="min-h-14 rounded-lg border border-line p-1 text-xs">
                  <p>{date.slice(-2)}</p>
                  {dayEvents.slice(0, 2).map((event) => <p key={event.id} className={`truncate ${event.status === "approved" ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}`}>{event.employeeName.split(" ")[0]}</p>)}
                  {dayEvents.length > 2 ? <p className="text-muted">+{dayEvents.length - 2}</p> : null}
                </div>
              );
            })}
          </div>
        </Card>
        <Card className="p-4">
          <h2 className="font-semibold">By type and department</h2>
          <div className="mt-3 space-y-2 text-sm">
            {(summary?.byType.length ?? 0) === 0 ? <p className="text-muted">No leave requests yet.</p> : summary?.byType.map((item) => <p key={item.type} className="flex justify-between"><span>{leaveLabel(item.type)}</span><span>{item.count}</span></p>)}
          </div>
          <div className="mt-4 space-y-2 text-sm">
            {summary?.byDepartment.map((item) => <p key={item.name} className="flex justify-between text-muted"><span>{item.name}</span><span>{item.count}</span></p>)}
          </div>
        </Card>
      </div>
      <Field label="Search"><Input value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} placeholder="Name, ID, or reason" /></Field>
      <div className="flex flex-wrap gap-2">
        {["pending", "approved", "rejected", "cancelled", "info_requested", ""].map((item) => (
          <button key={item || "all"} onClick={() => { setStatus(item); setPage(0); }} className={`rounded-full px-3 py-1.5 text-sm capitalize ${status === item ? "bg-brand-fill text-white" : "bg-card ring-1 ring-line"}`}>{item ? item.replaceAll("_", " ") : "All"}</button>
        ))}
      </div>
      <Card>
        {loading ? <p className="p-6 text-sm text-muted">Loading leave…</p> : error ? <EmptyState title="Could not load leave" body={error} /> : visible.length === 0 ? <EmptyState title="No requests" body="Employees can apply from their portal, or HR can record one here." /> : (
          <div className="divide-y divide-line">
            {rows.map((leave) => (
              <div key={leave.id} className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="font-medium">{leave.employeeName} <span className="text-muted">{leave.employeeCode}</span></p>
                  <p className="text-sm text-muted">{leaveLabel(leave.type)} · {formatCompanyDate(leave.startDate)} – {formatCompanyDate(leave.endDate)} · {leave.days} day(s)</p>
                  <p className="mt-1 text-sm">{leave.reason}</p>
                  {leave.attachmentName ? <button className="text-sm text-brand" onClick={async () => {
                    try {
                      const result = await api<{ url: string }>(`/api/leaves/${leave.id}/attachment`);
                      window.open(result.url, "_blank", "noopener");
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Could not open the document.");
                    }
                  }}>{leave.attachmentName}</button> : null}
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge value={leave.status} />
                  {leave.status === "pending" || leave.status === "info_requested" || leave.status === "approved" ? <Button size="sm" onClick={() => setDecision(leave)}>Review</Button> : null}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm">
          <span className="text-muted">{visible.length} requests</span>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button>
            <Button size="sm" variant="secondary" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</Button>
          </div>
        </div>
      </Card>
      <Dialog open={Boolean(decision)} onClose={() => setDecision(null)} title="Review leave" description={decision ? `${decision.employeeName} · ${leaveLabel(decision.type)}` : ""}>
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const note = String(form.get("note") || "");
          const next = String(form.get("status")) as "approved" | "rejected" | "info_requested" | "cancelled";
          if (next !== "approved" && note.trim().length < 3) {
            toast.error("Add a short note for this decision.");
            return;
          }
          void review(next, note);
        }}>
          <Field label="Decision">
            <Select name="status" defaultValue="approved">
              <option value="approved">Approve</option>
              <option value="rejected">Reject</option>
              <option value="info_requested">Request more information</option>
              {decision?.status === "approved" ? <option value="cancelled">Cancel approved leave</option> : null}
            </Select>
          </Field>
          <Field label="Note" hint="Required for a rejection, a cancellation, or a request for more information."><Textarea name="note" /></Field>
          {decision?.history?.length ? <div className="space-y-1 text-sm text-muted">{decision.history.map((item, index) => <p key={`${item.at}-${index}`}>{item.byName} · {item.action.replaceAll("_", " ")}{item.note ? ` · ${item.note}` : ""}</p>)}</div> : null}
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Submit decision"}</Button>
        </form>
      </Dialog>
      <Dialog open={applyOpen} onClose={() => setApplyOpen(false)} title="Record leave" description="Use this when HR files a request on someone's behalf.">
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          if (saving) return;
          const form = new FormData(event.currentTarget);
          const requestKey = crypto.randomUUID();
          const halfSession = String(form.get("halfSession") || "full");
          setSaving(true);
          try {
            await postJson("/api/leaves", { employeeId: form.get("employeeId"), type: form.get("type"), startDate: form.get("startDate"), endDate: form.get("endDate"), reason: form.get("reason"), halfDay: halfSession !== "full", halfSession, clientRequestId: requestKey });
            toast.success("Leave request filed");
            setApplyOpen(false);
            await reload();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not file the leave request.");
          } finally {
            setSaving(false);
          }
        }}>
          <Field label="Employee"><Select name="employeeId" required><option value="">Select</option>{people.data?.items.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}</Select></Field>
          <Field label="Type"><Select name="type" value={selectedType?.code ?? ""} onChange={(event) => setTypeCode(event.target.value)}>{types.data?.items.filter((type) => type.active).map((type) => <option key={type.code} value={type.code}>{type.name}</option>)}</Select></Field>
          <Field label="From"><Input name="startDate" type="date" required /></Field>
          <Field label="To"><Input name="endDate" type="date" required /></Field>
          <Field label="Day"><Select name="halfSession" defaultValue="full" disabled={!selectedType?.halfDayAllowed}><option value="full">Full day</option>{selectedType?.halfDayAllowed ? <><option value="first">First half</option><option value="second">Second half</option></> : null}</Select></Field>
          {selectedType?.documentRequired ? <p className="text-sm text-muted">This type needs a supporting document before it can be approved. The employee can attach it from the portal while the request is pending.</p> : null}
          <Field label="Reason"><Textarea name="reason" required /></Field>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Submit request"}</Button>
        </form>
      </Dialog>
    </div>
  );
}
