"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { patchJson, postJson } from "@/lib/api";
import { LEAVE_LABELS } from "@/lib/labels";
import { formatCompanyDate } from "@/lib/time";
import type { LeaveApplication, LeaveBalance } from "@/types";

export default function EmployeeLeavesPage() {
  const { data, error, loading, reload } = useApiData<{ items: LeaveApplication[]; balances: LeaveBalance | null }>("/api/leaves");
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="My time" title="Leave" description="Apply for casual, sick, earned, or unpaid leave and follow the decision." actions={<Button onClick={() => setOpen(true)}>Apply</Button>} />
      <div className="grid gap-3 sm:grid-cols-4">
        {data?.balances ? (["casual", "sick", "earned", "unpaid"] as const).map((type) => (
          <Card key={type} className="p-4"><p className="text-xs uppercase text-muted">{LEAVE_LABELS[type]}</p><p className="mt-2 text-2xl font-semibold">{data.balances![type].allocated - data.balances![type].used}</p><p className="text-xs text-muted">of {data.balances![type].allocated}</p></Card>
        )) : null}
      </div>
      <Card>
        {loading ? <p className="p-6 text-sm text-muted">Loading…</p> : error ? <EmptyState title="Unavailable" body={error} /> : (data?.items.length ?? 0) === 0 ? <EmptyState title="No requests yet" body="Apply when you need time away. Weekly offs are not counted as leave days." /> : (
          <div className="divide-y divide-line">
            {data?.items.map((leave) => (
              <div key={leave.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{LEAVE_LABELS[leave.type]} · {leave.days} day(s)</p>
                  <p className="text-sm text-muted">{formatCompanyDate(leave.startDate)} – {formatCompanyDate(leave.endDate)}</p>
                  {leave.reviewerNote ? <p className="text-sm">{leave.reviewerNote}</p> : null}
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge value={leave.status} />
                  {leave.status === "pending" ? <Button size="sm" variant="secondary" onClick={async () => { await patchJson(`/api/leaves/${leave.id}`, { status: "cancelled", reviewerNote: "" }); toast.success("Request cancelled"); await reload(); }}>Cancel</Button> : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Dialog open={open} onClose={() => setOpen(false)} title="Apply for leave">
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await postJson("/api/leaves", { type: form.get("type"), startDate: form.get("startDate"), endDate: form.get("endDate"), reason: form.get("reason") });
          toast.success("Request sent to HR");
          setOpen(false);
          await reload();
        }}>
          <Field label="Type"><Select name="type"><option value="casual">Casual</option><option value="sick">Sick</option><option value="earned">Earned</option><option value="unpaid">Unpaid</option></Select></Field>
          <Field label="From"><Input name="startDate" type="date" required /></Field>
          <Field label="To"><Input name="endDate" type="date" required /></Field>
          <Field label="Reason"><Textarea name="reason" required /></Field>
          <Button type="submit">Submit</Button>
        </form>
      </Dialog>
    </div>
  );
}
