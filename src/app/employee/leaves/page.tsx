"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import { LEAVE_LABELS } from "@/lib/labels";
import { formatCompanyDate } from "@/lib/time";
import type { LeaveApplication, LeaveBalance } from "@/types";

export default function EmployeeLeavesPage() {
  const { data, error, loading, reload } = useApiData<{ items: LeaveApplication[]; balances: LeaveBalance | null }>("/api/leaves");
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="My time" title="Leave" description="Apply for casual, sick, earned, or unpaid leave and follow the decision." actions={<Button onClick={() => setOpen(true)}>Apply</Button>} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4"><p className="text-xs uppercase text-muted">Balance left</p><p className="mt-2 text-2xl font-semibold">{data?.balances ? (["casual", "sick", "earned"] as const).reduce((sum, type) => sum + data.balances![type].allocated - data.balances![type].used, 0) : "—"}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase text-muted">Used</p><p className="mt-2 text-2xl font-semibold">{data?.balances ? (["casual", "sick", "earned"] as const).reduce((sum, type) => sum + data.balances![type].used, 0) : "—"}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase text-muted">Pending</p><p className="mt-2 text-2xl font-semibold">{data?.items.filter((item) => item.status === "pending").length ?? 0}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase text-muted">Approved</p><p className="mt-2 text-2xl font-semibold">{data?.items.filter((item) => item.status === "approved").length ?? 0}</p></Card>
      </div>
      <Card>
        {loading ? <p className="p-6 text-sm text-muted">Loading…</p> : error ? <EmptyState title="Unavailable" body={error} /> : (data?.items.length ?? 0) === 0 ? <EmptyState title="No requests yet" body="Apply when you need time away. Weekly offs are not counted as leave days." /> : (
          <div className="divide-y divide-line">
            {data?.items.map((leave) => (
              <div key={leave.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{LEAVE_LABELS[leave.type]} · {leave.halfDay ? "Half day" : `${leave.days} day(s)`}</p>
                  <p className="text-sm text-muted">{formatCompanyDate(leave.startDate)} – {formatCompanyDate(leave.endDate)}</p>
                  <p className="text-sm">{leave.reason}</p>
                  <p className="text-xs text-muted">Applied {leave.createdAt ? formatCompanyDate(leave.createdAt.slice(0, 10)) : "—"}{leave.reviewedAt ? ` · Decided ${formatCompanyDate(leave.reviewedAt.slice(0, 10))}` : ""}</p>
                  {leave.reviewerNote ? <p className="text-sm">HR: {leave.reviewerNote}</p> : null}
                  {leave.attachmentName ? <button className="text-sm text-brand" onClick={async () => { const result = await api<{ url: string }>(`/api/leaves/${leave.id}/attachment`); window.open(result.url, "_blank", "noopener"); }}>{leave.attachmentName}</button> : null}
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
          try {
          const created = await postJson<{ id: string }>("/api/leaves", { type: form.get("type"), startDate: form.get("startDate"), endDate: form.get("endDate"), reason: form.get("reason"), halfDay: form.get("halfDay") === "on" });
          const file = form.get("file");
          if (file instanceof File && file.size > 0) {
            const body = new FormData();
            body.set("file", file);
            try {
              await api(`/api/leaves/${created.id}/attachment`, { method: "POST", body });
              toast.success("Request sent to HR");
            } catch (error) {
              toast.error(error instanceof Error ? `${error.message} The leave request itself was submitted.` : "The request was sent, but the file was not stored.");
            }
          } else toast.success("Request sent to HR");
          setOpen(false);
          await reload();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not submit leave.");
          }
        }}>
          <Field label="Type"><Select name="type"><option value="casual">Casual</option><option value="sick">Sick</option><option value="earned">Earned</option><option value="unpaid">Unpaid</option></Select></Field>
          <Field label="From"><Input name="startDate" type="date" required /></Field>
          <Field label="To"><Input name="endDate" type="date" required /></Field>
          <label className="flex items-center gap-2 text-sm"><input name="halfDay" type="checkbox" /> Half day</label>
          <Field label="Reason"><Textarea name="reason" required /></Field>
          <Field label="Supporting document" hint="Optional PDF or image. Private files stay off the public directory."><Input name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" /></Field>
          <Button type="submit">Submit</Button>
        </form>
      </Dialog>
    </div>
  );
}
