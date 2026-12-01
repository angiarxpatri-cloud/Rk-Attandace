"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, Select, Textarea } from "@/components/ui";
import { postJson } from "@/lib/api";
import type { Employee } from "@/types";

type Component = { code: string; name: string; kind: string; method: string; value: number; amount?: number };
type ProfileResponse = {
  employee: Employee;
  applicableFrom?: string;
  profile: { structureId: string; effectiveFrom: string; separationDate: string; bankName: string; bankLast4: string; revisions: { effectiveFrom: string; reason: string; byName: string; gross: number; net: number }[] };
  structure: { id: string; name: string; components: Component[] } | null;
  estimate: { gross: number; net: number; ctc: number; lines: Component[] } | null;
};

export function SalaryPanel({ employeeId, canEdit }: { employeeId: string; canEdit: boolean }) {
  const profile = useApiData<ProfileResponse>(`/api/payroll/profiles/${employeeId}`);
  const structures = useApiData<{ items: { id: string; name: string; active?: boolean }[] }>(canEdit ? "/api/payroll/structures" : null);
  const [open, setOpen] = useState(false);
  const data = profile.data;

  return (
    <div className="space-y-4">
      {profile.loading ? <p className="text-sm text-muted">Loading salary…</p> : profile.error ? <Card><EmptyState title="Salary unavailable" body={profile.error} /></Card> : !data?.structure ? <Card><EmptyState title="No salary is effective today" body="A future revision stays in the history until its effective date. Payroll uses the revision that has started by the end of the month." /></Card> : (
        <div className="grid gap-3 sm:grid-cols-3">
          <Card className="p-4"><p className="text-xs uppercase text-muted">Annual CTC</p><p className="mt-2 text-2xl font-semibold">{data.estimate?.ctc ?? "—"}</p></Card>
          <Card className="p-4"><p className="text-xs uppercase text-muted">Monthly gross</p><p className="mt-2 text-2xl font-semibold">{data.estimate?.gross ?? "—"}</p></Card>
          <Card className="p-4"><p className="text-xs uppercase text-muted">Estimated net</p><p className="mt-2 text-2xl font-semibold">{data.estimate?.net ?? "—"}</p></Card>
          <Card className="p-5 sm:col-span-3">
            <h2 className="font-semibold">{data.structure.name}</h2>
            <p className="text-sm text-muted">Effective {data.applicableFrom || data.profile.effectiveFrom || "—"}{data.profile.bankLast4 ? ` · Account ending ${data.profile.bankLast4}` : ""}</p>
            <div className="mt-3 divide-y divide-line text-sm">
              {data.estimate?.lines.map((line) => <div key={line.code} className="flex justify-between py-2"><span>{line.name} · {line.kind}</span><span>{line.amount ?? line.value}</span></div>)}
            </div>
          </Card>
          <Card className="p-5 sm:col-span-3">
            <h2 className="font-semibold">Revisions</h2>
            <div className="mt-3 space-y-2 text-sm">
              {data.profile.revisions.length === 0 ? <p className="text-muted">No revisions yet.</p> : data.profile.revisions.map((item, index) => <p key={`${item.effectiveFrom}-${index}`}>{item.effectiveFrom} · gross {item.gross} · {item.reason} · {item.byName}</p>)}
            </div>
          </Card>
        </div>
      )}
      {data && !data.structure && data.profile.revisions.length > 0 ? <Card className="p-5"><h2 className="font-semibold">Revisions</h2><div className="mt-3 space-y-2 text-sm">{data.profile.revisions.map((item, index) => <p key={`${item.effectiveFrom}-${index}`}>{item.effectiveFrom} · gross {item.gross} · {item.reason} · {item.byName}</p>)}</div></Card> : null}
      {canEdit ? <Button variant="secondary" onClick={() => setOpen((value) => !value)}>{open ? "Close assignment" : "Assign structure"}</Button> : null}
      {open ? (
        <Card className="p-5">
          <form className="grid gap-3 md:grid-cols-2" onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await postJson("/api/payroll/profiles", {
                employeeId,
                structureId: form.get("structureId"),
                effectiveFrom: form.get("effectiveFrom"),
                separationDate: form.get("separationDate") || "",
                bankName: form.get("bankName") || "",
                bankLast4: form.get("bankLast4") || "",
                ifsc: form.get("ifsc") || "",
                reason: form.get("reason"),
              });
              toast.success("Salary assignment saved");
              setOpen(false);
              await profile.reload();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not save the salary assignment.");
            }
          }}>
            <Field label="Structure"><Select name="structureId" required><option value="">Select</option>{structures.data?.items.filter((item) => item.active !== false).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
            <Field label="Effective date"><Input name="effectiveFrom" type="date" required /></Field>
            <Field label="Separation date" hint="Set this when the employee leaves mid-month."><Input name="separationDate" type="date" /></Field>
            <Field label="Bank name"><Input name="bankName" /></Field>
            <Field label="Account last 4"><Input name="bankLast4" maxLength={4} /></Field>
            <Field label="IFSC"><Input name="ifsc" /></Field>
            <div className="md:col-span-2"><Field label="Reason"><Textarea name="reason" required /></Field></div>
            <Button type="submit">Save salary</Button>
          </form>
        </Card>
      ) : null}
    </div>
  );
}
