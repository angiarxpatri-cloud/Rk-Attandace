"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { postJson } from "@/lib/api";
import { leaveLabel } from "@/lib/labels";
import type { Employee, LeaveBalance } from "@/types";

export default function LeaveBalancesPage() {
  const { data, error, loading, reload } = useApiData<{ items: { employee: Employee; balance: LeaveBalance }[] }>("/api/leave-balances");
  const types = useApiData<{ items: { code: string; name: string }[] }>("/api/leave-types");
  const [selected, setSelected] = useState<Employee | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Time" title="Leave balances" description="Opening allowance, used days, and the balance still available. A manual change needs a reason and is written to the audit log." />
      <Card>
        {loading ? <p className="p-6 text-sm text-muted">Loading…</p> : error ? <EmptyState title="Could not load balances" body={error} /> : (data?.items.length ?? 0) === 0 ? <EmptyState title="No employees" body="Add an employee before setting leave balances." /> : (
          <>
          <div className="space-y-3 p-4 md:hidden">
            {data?.items.map((row) => (
              <div key={row.employee.id} className="rounded-2xl border border-line p-3">
                <p className="font-medium">{row.employee.fullName}</p>
                <p className="text-xs text-muted">{row.employee.employeeCode}</p>
                <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
                  {(["casual", "sick", "earned"] as const).map((type) => <p key={type}><span className="block text-xs uppercase text-muted">{leaveLabel(type)}</span>{row.balance[type].allocated - row.balance[type].used} left</p>)}
                </div>
                <Button size="sm" variant="secondary" className="mt-3" onClick={() => setSelected(row.employee)}>Adjust</Button>
              </div>
            ))}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted"><tr><th className="px-4 py-3">Employee</th><th>Casual</th><th>Sick</th><th>Earned</th><th></th></tr></thead>
              <tbody>
                {data?.items.map((row) => (
                  <tr key={row.employee.id} className="border-t border-line">
                    <td className="px-4 py-3">{row.employee.fullName}<span className="block text-xs text-muted">{row.employee.employeeCode}</span></td>
                    {(["casual", "sick", "earned"] as const).map((type) => <td key={type}>{row.balance[type].allocated - row.balance[type].used} left<span className="block text-xs text-muted">{row.balance[type].used} used of {row.balance[type].allocated}</span></td>)}
                    <td className="px-4"><Button size="sm" variant="secondary" onClick={() => setSelected(row.employee)}>Adjust</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Card>
      <Dialog open={Boolean(selected)} onClose={() => setSelected(null)} title={`Adjust ${selected?.fullName ?? "balance"}`}>
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          if (!selected) return;
          const form = new FormData(event.currentTarget);
          try {
            await postJson("/api/leave-balances", { employeeId: selected.id, type: form.get("type"), allocated: Number(form.get("allocated")), reason: form.get("reason") });
            toast.success("Balance updated");
            setSelected(null);
            await reload();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not update the balance.");
          }
        }}>
          <Field label="Leave type"><Select name="type">{types.data?.items.map((type) => <option key={type.code} value={type.code}>{type.name || leaveLabel(type.code)}</option>)}</Select></Field>
          <Field label="New allowance"><Input name="allocated" type="number" min={0} required /></Field>
          <Field label="Reason"><Input name="reason" required /></Field>
          <Button type="submit">Save adjustment</Button>
        </form>
      </Dialog>
    </div>
  );
}
