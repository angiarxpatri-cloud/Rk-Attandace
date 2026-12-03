"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import { leaveLabel } from "@/lib/labels";
import { formatCompanyDate } from "@/lib/time";
import type { LeaveApplication, LeaveBalance } from "@/types";

type LeaveTypeOption = { code: string; name: string; paid: boolean; halfDayAllowed: boolean; documentRequired: boolean; annualAllowance: number };

export default function EmployeeLeavesPage() {
  const { data, error, loading, reload } = useApiData<{ items: LeaveApplication[]; balances: LeaveBalance | null; types?: LeaveTypeOption[] }>("/api/leaves");
  const settings = useApiData<{ settings: { employeeCanCancelApproved: boolean } }>("/api/settings");
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<FormData | null>(null);
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [typeCode, setTypeCode] = useState("");
  const types = data?.types?.filter((type) => type) ?? [];
  const selectedType = types.find((type) => type.code === typeCode) ?? types[0];
  const balances = data?.balances;
  const remaining = balances ? (["casual", "sick", "earned"] as const).reduce((sum, type) => sum + balances[type].allocated - balances[type].used, 0) : 0;

  async function submit(form: FormData) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    const halfSession = String(form.get("halfSession") || "full");
    try {
      const created = await postJson<{ id: string; days: number }>("/api/leaves", {
        type: form.get("type"),
        startDate: form.get("startDate"),
        endDate: form.get("endDate"),
        reason: form.get("reason"),
        halfDay: halfSession !== "full",
        halfSession,
        clientRequestId: crypto.randomUUID(),
      });
      const file = form.get("file");
      if (file instanceof File && file.size > 0) {
        const body = new FormData();
        body.set("file", file);
        try {
          await api(`/api/leaves/${created.id}/attachment`, { method: "POST", body });
        } catch (error) {
          toast.error(error instanceof Error ? `${error.message} The leave request itself was submitted.` : "The request was sent, but the file was not stored.");
          setOpen(false);
          setConfirming(null);
          await reload();
          return;
        }
      }
      toast.success(`Request sent for ${created.days} day(s)`);
      setOpen(false);
      setConfirming(null);
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not submit leave.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="My time" title="Leave" description="Choose a leave type, check the balance, then confirm before it goes to HR." actions={<Button onClick={() => setOpen(true)}>Apply</Button>} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4"><p className="text-xs uppercase text-muted">Balance left</p><p className="mt-2 text-2xl font-semibold">{data?.balances ? remaining : "—"}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase text-muted">Used</p><p className="mt-2 text-2xl font-semibold">{data?.balances ? (["casual", "sick", "earned"] as const).reduce((sum, type) => sum + data.balances![type].used, 0) : "—"}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase text-muted">Pending</p><p className="mt-2 text-2xl font-semibold">{data?.items.filter((item) => item.status === "pending" || item.status === "info_requested").length ?? 0}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase text-muted">Approved</p><p className="mt-2 text-2xl font-semibold">{data?.items.filter((item) => item.status === "approved").length ?? 0}</p></Card>
      </div>
      <Card>
        {loading ? <p className="p-6 text-sm text-muted">Loading…</p> : error ? <EmptyState title="Unavailable" body={error} /> : (data?.items.length ?? 0) === 0 ? <EmptyState title="No requests yet" body="Weekly offs and holidays are not counted as leave days." /> : (
          <div className="divide-y divide-line">
            {data?.items.map((leave) => (
              <div key={leave.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{leaveLabel(leave.type)} · {leave.halfDay ? `${leave.halfSession === "second" ? "Second" : "First"} half` : `${leave.days} day(s)`}</p>
                  <p className="text-sm text-muted">{formatCompanyDate(leave.startDate)} – {formatCompanyDate(leave.endDate)}</p>
                  <p className="text-sm">{leave.reason}</p>
                  {leave.reviewerNote ? <p className="text-sm">HR: {leave.reviewerNote}</p> : null}
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge value={leave.status} />
                  {(leave.status === "pending" || leave.status === "info_requested" || (leave.status === "approved" && settings.data?.settings.employeeCanCancelApproved !== false)) ? <Button size="sm" variant="secondary" onClick={async () => {
                    try {
                      await patchJson(`/api/leaves/${leave.id}`, { status: "cancelled", reviewerNote: "" });
                      toast.success("Cancellation sent");
                      await reload();
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Could not cancel this request.");
                    }
                  }}>Cancel</Button> : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Dialog open={open} onClose={() => { setOpen(false); setConfirming(null); }} title={confirming ? "Confirm leave" : "Apply for leave"} description={confirming ? "Weekly offs and holidays are left out of the day count. Balance is deducted only after approval." : "A half day must be on a single date."}>
        {confirming ? (
          <div className="space-y-3 text-sm">
            <p>{leaveLabel(String(confirming.get("type")))} · {String(confirming.get("startDate"))} to {String(confirming.get("endDate"))}</p>
            <p>{String(confirming.get("halfSession")) === "full" ? "Full days" : `${String(confirming.get("halfSession"))} half`}</p>
            <p>{String(confirming.get("reason"))}</p>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={() => setConfirming(null)}>Back</Button>
              <Button type="button" disabled={busy} onClick={() => void submit(confirming)}>{busy ? "Submitting" : "Submit"}</Button>
            </div>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); setConfirming(new FormData(event.currentTarget)); }}>
            <Field label="Type"><Select name="type" required value={selectedType?.code ?? ""} onChange={(event) => setTypeCode(event.target.value)}>{types.map((type) => <option key={type.code} value={type.code}>{type.name}</option>)}</Select></Field>
            <Field label="From"><Input name="startDate" type="date" required /></Field>
            <Field label="To"><Input name="endDate" type="date" required /></Field>
            <Field label="Day"><Select name="halfSession" defaultValue="full" disabled={!selectedType?.halfDayAllowed}><option value="full">Full day</option>{selectedType?.halfDayAllowed ? <><option value="first">First half</option><option value="second">Second half</option></> : null}</Select></Field>
            <Field label="Reason"><Textarea name="reason" required /></Field>
            <Field label="Supporting document" hint={selectedType?.documentRequired ? "This leave type requires a PDF or image under 5 MB." : "Optional. PDF, JPG, PNG, or WebP under 5 MB."}><Input name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required={selectedType?.documentRequired === true} /></Field>
            <Button type="submit">Review request</Button>
          </form>
        )}
      </Dialog>
    </div>
  );
}
