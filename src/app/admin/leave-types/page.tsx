"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import type { Department } from "@/types";
import { patchJson, postJson } from "@/lib/api";

type LeaveType = {
  id: string;
  code: string;
  name: string;
  active: boolean;
  paid: boolean;
  annualAllowance: number;
  accrual: "none" | "monthly" | "yearly";
  carryForwardLimit: number;
  maxConsecutiveDays: number;
  documentRequired: boolean;
  halfDayAllowed: boolean;
  departmentIds: string[];
  employmentTypes: ("full_time" | "part_time" | "contract" | "intern")[];
  minTenureMonths: number;
};

const empty: LeaveType = { id: "", code: "", name: "", active: true, paid: true, annualAllowance: 0, accrual: "yearly", carryForwardLimit: 0, maxConsecutiveDays: 5, documentRequired: false, halfDayAllowed: true, departmentIds: [], employmentTypes: [], minTenureMonths: 0 };

export default function LeaveTypesPage() {
  const { data, error, loading, reload } = useApiData<{ items: LeaveType[] }>("/api/leave-types");
  const org = useApiData<{ departments: Department[] }>("/api/org");
  const [editing, setEditing] = useState<LeaveType | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Time" title="Leave types" description="Allowances, accrual, carry-forward, and eligibility live on each type. Existing balances are not rewritten when a policy changes." actions={<Button onClick={() => setEditing(empty)}>Add type</Button>} />
      <Card>
        {loading ? <p className="p-6 text-sm text-muted">Loading…</p> : error ? <EmptyState title="Could not load leave types" body={error} /> : (
          <div className="divide-y divide-line">
            {data?.items.map((type) => (
              <div key={type.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{type.name}</p>
                  <p className="text-sm text-muted">{type.annualAllowance} days · {type.accrual} · carry {type.carryForwardLimit} · max {type.maxConsecutiveDays} days</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge value={type.active ? "active" : "inactive"} />
                  <Button size="sm" variant="secondary" onClick={() => setEditing(type)}>Edit</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.id ? "Edit leave type" : "Add leave type"}>
        {editing ? (
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const payload = {
              code: String(form.get("code")),
              name: String(form.get("name")),
              active: form.get("active") === "on",
              paid: form.get("paid") === "on",
              annualAllowance: Number(form.get("annualAllowance")),
              accrual: String(form.get("accrual")),
              carryForwardLimit: Number(form.get("carryForwardLimit")),
              maxConsecutiveDays: Number(form.get("maxConsecutiveDays")),
              documentRequired: form.get("documentRequired") === "on",
              halfDayAllowed: form.get("halfDayAllowed") === "on",
              departmentIds: [...form.getAll("departmentIds")].map(String),
              employmentTypes: [...form.getAll("employmentTypes")],
              minTenureMonths: Number(form.get("minTenureMonths")),
            };
            try {
              if (editing.id) await patchJson(`/api/leave-types/${editing.id}`, payload);
              else await postJson("/api/leave-types", payload);
              toast.success("Leave type saved");
              setEditing(null);
              await reload();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not save the leave type.");
            }
          }}>
            <Field label="Name"><Input name="name" defaultValue={editing.name} required /></Field>
            <Field label="Code"><Input name="code" defaultValue={editing.code} required /></Field>
            <Field label="Annual allowance"><Input name="annualAllowance" type="number" defaultValue={editing.annualAllowance} required /></Field>
            <Field label="Accrual"><Select name="accrual" defaultValue={editing.accrual}><option value="none">None</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select></Field>
            <Field label="Carry-forward limit"><Input name="carryForwardLimit" type="number" defaultValue={editing.carryForwardLimit} required /></Field>
            <Field label="Max consecutive days"><Input name="maxConsecutiveDays" type="number" defaultValue={editing.maxConsecutiveDays} required /></Field>
            <Field label="Minimum months of service"><Input name="minTenureMonths" type="number" defaultValue={editing.minTenureMonths} required /></Field>
            <div className="space-y-2 text-sm sm:col-span-2">
              <p className="text-muted">Leave this blank to allow every department.</p>
              <div className="flex flex-wrap gap-3">{org.data?.departments.map((department) => <label key={department.id} className="flex items-center gap-2"><input type="checkbox" name="departmentIds" value={department.id} defaultChecked={editing.departmentIds.includes(department.id)} />{department.name}</label>)}</div>
              <div className="flex flex-wrap gap-3">{(["full_time", "part_time", "contract", "intern"] as const).map((type) => <label key={type} className="flex items-center gap-2 capitalize"><input type="checkbox" name="employmentTypes" value={type} defaultChecked={editing.employmentTypes.includes(type)} />{type.replace("_", " ")}</label>)}</div>
            </div>
            <div className="space-y-2 text-sm sm:col-span-2">
              <label className="flex items-center gap-2"><input type="checkbox" name="paid" defaultChecked={editing.paid} /> Deduct from balance</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="halfDayAllowed" defaultChecked={editing.halfDayAllowed} /> Half day allowed</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="documentRequired" defaultChecked={editing.documentRequired} /> Supporting document required</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={editing.active} /> Active</label>
            </div>
            <Button type="submit">Save</Button>
          </form>
        ) : null}
      </Dialog>
    </div>
  );
}
