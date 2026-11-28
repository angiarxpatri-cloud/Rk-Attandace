"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { patchJson, postJson } from "@/lib/api";
import { LEAVE_LABELS } from "@/lib/labels";
import { formatCompanyDate } from "@/lib/time";
import type { Employee, LeaveApplication } from "@/types";

export default function LeavesPage() {
  const [status, setStatus] = useState("pending");
  const { data, error, loading, reload } = useApiData<{ items: LeaveApplication[] }>(`/api/leaves?status=${status}`);
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=active");
  const [decision, setDecision] = useState<LeaveApplication | null>(null);
  const [applyOpen, setApplyOpen] = useState(false);

  async function review(next: "approved" | "rejected", note: string) {
    if (!decision) return;
    await patchJson(`/api/leaves/${decision.id}`, { status: next, reviewerNote: note });
    toast.success(next === "approved" ? "Leave approved" : "Leave rejected");
    setDecision(null);
    await reload();
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Time" title="Leave" description="Casual, sick, earned, and unpaid leave. Balance is reserved while a request is pending and deducted only when HR approves." actions={<Button onClick={() => setApplyOpen(true)}>Record a request</Button>} />
      <div className="flex gap-2">
        {["pending", "approved", "rejected", "cancelled", ""].map((item) => (
          <button key={item || "all"} onClick={() => setStatus(item)} className={`rounded-full px-3 py-1.5 text-sm capitalize ${status === item ? "bg-blue-600 text-white" : "bg-card ring-1 ring-line"}`}>{item || "All"}</button>
        ))}
      </div>
      <Card>
        {loading ? <p className="p-6 text-sm text-muted">Loading leave…</p> : error ? <EmptyState title="Could not load leave" body={error} /> : (data?.items.length ?? 0) === 0 ? <EmptyState title="No requests" body="Employees can apply from their portal, or HR can record one here." /> : (
          <div className="divide-y divide-line">
            {data?.items.map((leave) => (
              <div key={leave.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{leave.employeeName} <span className="text-muted">{leave.employeeCode}</span></p>
                  <p className="text-sm text-muted">{LEAVE_LABELS[leave.type]} · {formatCompanyDate(leave.startDate)} – {formatCompanyDate(leave.endDate)} · {leave.days} day(s)</p>
                  <p className="mt-1 text-sm">{leave.reason}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge value={leave.status} />
                  {leave.status === "pending" ? <Button size="sm" onClick={() => setDecision(leave)}>Review</Button> : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Dialog open={Boolean(decision)} onClose={() => setDecision(null)} title="Review leave" description={decision ? `${decision.employeeName} · ${LEAVE_LABELS[decision.type]}` : ""}>
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void review(String(form.get("status")) as "approved" | "rejected", String(form.get("note") || ""));
        }}>
          <Field label="Decision">
            <Select name="status" defaultValue="approved"><option value="approved">Approve</option><option value="rejected">Reject</option></Select>
          </Field>
          <Field label="Note"><Textarea name="note" placeholder="Optional note for the employee" /></Field>
          <Button type="submit">Submit decision</Button>
        </form>
      </Dialog>
      <Dialog open={applyOpen} onClose={() => setApplyOpen(false)} title="Record leave" description="Use this when HR files a request on someone's behalf.">
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await postJson("/api/leaves", { employeeId: form.get("employeeId"), type: form.get("type"), startDate: form.get("startDate"), endDate: form.get("endDate"), reason: form.get("reason") });
          toast.success("Leave request filed");
          setApplyOpen(false);
          await reload();
        }}>
          <Field label="Employee"><Select name="employeeId" required><option value="">Select</option>{people.data?.items.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}</Select></Field>
          <Field label="Type"><Select name="type"><option value="casual">Casual</option><option value="sick">Sick</option><option value="earned">Earned</option><option value="unpaid">Unpaid</option></Select></Field>
          <Field label="From"><input name="startDate" type="date" required className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm dark:bg-[#0c1322]" /></Field>
          <Field label="To"><input name="endDate" type="date" required className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm dark:bg-[#0c1322]" /></Field>
          <Field label="Reason"><Textarea name="reason" required /></Field>
          <Button type="submit">Submit request</Button>
        </form>
      </Dialog>
    </div>
  );
}
