"use client";

import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { patchJson, postJson } from "@/lib/api";

type Policy = {
  basis: "calendar" | "fixed" | "custom";
  fixedWorkingDays: number;
  customDivisor: number;
  countWeeklyOffAsPaid: boolean;
  countHolidayAsPaid: boolean;
  deductUnpaidLeave: boolean;
  lateDeductionEnabled: boolean;
  lateDeductionAmount: number;
  earlyDeductionEnabled: boolean;
  earlyDeductionAmount: number;
  overtimeEnabled: boolean;
  overtimeMultiplier: number;
  overtimeRequiresApproval: boolean;
  payDay: number;
  currency: string;
};

export default function PayrollSettingsPage() {
  const settings = useApiData<{ policy: Policy; statutory: { id: string; name: string; code: string; effectiveFrom: string; employeeRate: number; employerRate: number; active: boolean }[] }>("/api/payroll/settings");
  const policy = settings.data?.policy;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Payroll" title="Payroll policy" description="Rates and thresholds are company settings. Have a qualified payroll professional confirm EPF, ESI, professional tax, and TDS before you rely on them." />
      {settings.error ? <Card><p className="p-5 text-sm text-muted">{settings.error}</p></Card> : policy ? (
        <Card className="grid gap-3 p-5 md:grid-cols-2">
          <Field label="Calculation basis"><Select value={policy.basis} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, basis: event.target.value as Policy["basis"] } })}><option value="calendar">Calendar days</option><option value="fixed">Fixed working days</option><option value="custom">Custom divisor</option></Select></Field>
          <Field label="Fixed working days"><Input type="number" value={policy.fixedWorkingDays} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, fixedWorkingDays: Number(event.target.value) } })} /></Field>
          <Field label="Custom divisor"><Input type="number" value={policy.customDivisor} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, customDivisor: Number(event.target.value) } })} /></Field>
          <Field label="Pay day of next month"><Input type="number" value={policy.payDay} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, payDay: Number(event.target.value) } })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={policy.countWeeklyOffAsPaid} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, countWeeklyOffAsPaid: event.target.checked } })} /> Count weekly offs as paid</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={policy.countHolidayAsPaid} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, countHolidayAsPaid: event.target.checked } })} /> Count holidays as paid</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={policy.deductUnpaidLeave} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, deductUnpaidLeave: event.target.checked } })} /> Deduct approved unpaid leave</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={policy.lateDeductionEnabled} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, lateDeductionEnabled: event.target.checked } })} /> Deduct for late arrival</label>
          <Field label="Late deduction amount"><Input type="number" value={policy.lateDeductionAmount} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, lateDeductionAmount: Number(event.target.value) } })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={policy.earlyDeductionEnabled} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, earlyDeductionEnabled: event.target.checked } })} /> Deduct for early departure</label>
          <Field label="Early deduction amount"><Input type="number" value={policy.earlyDeductionAmount} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, earlyDeductionAmount: Number(event.target.value) } })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={policy.overtimeEnabled} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, overtimeEnabled: event.target.checked } })} /> Pay overtime when the shift allows it</label>
          <Field label="Overtime multiplier"><Input type="number" value={policy.overtimeMultiplier} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, overtimeMultiplier: Number(event.target.value) } })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={policy.overtimeRequiresApproval} onChange={(event) => settings.setData?.({ ...settings.data!, policy: { ...policy, overtimeRequiresApproval: event.target.checked } })} /> Overtime needs a payroll correction before it is paid</label>
          <Button onClick={() => void patchJson("/api/payroll/settings", policy).then(() => toast.success("Payroll policy saved")).catch((error) => toast.error(error instanceof Error ? error.message : "Could not save the policy."))}>Save policy</Button>
        </Card>
      ) : <p className="text-sm text-muted">Loading policy…</p>}
      <Card className="p-5">
        <h2 className="font-semibold">Statutory rule</h2>
        <p className="mt-1 text-sm text-muted">Link a salary component’s statutory code to this code. The rule applies from its effective date and does not change older months that are already locked.</p>
        <form className="mt-4 grid gap-3 md:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            await postJson("/api/payroll/settings", { name: form.get("name"), code: form.get("code"), effectiveFrom: form.get("effectiveFrom"), employeeRate: Number(form.get("employeeRate")), employerRate: Number(form.get("employerRate")), wageCeiling: Number(form.get("wageCeiling")), appliesToAll: false, active: true });
            toast.success("Statutory rule saved");
            await settings.reload();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not save the statutory rule.");
          }
        }}>
          <Field label="Name"><Input name="name" placeholder="EPF" required /></Field>
          <Field label="Code"><Input name="code" placeholder="epf" required /></Field>
          <Field label="Effective from"><Input name="effectiveFrom" type="date" required /></Field>
          <Field label="Employee rate %"><Input name="employeeRate" type="number" defaultValue={0} required /></Field>
          <Field label="Employer rate %"><Input name="employerRate" type="number" defaultValue={0} required /></Field>
          <Field label="Wage ceiling" hint="0 means no ceiling."><Input name="wageCeiling" type="number" defaultValue={0} required /></Field>
          <Button type="submit">Save rule</Button>
        </form>
        <div className="mt-4 space-y-2 text-sm">{settings.data?.statutory.map((item) => <p key={item.id}>{item.name} · {item.code} · employee {item.employeeRate}% · employer {item.employerRate}% · from {item.effectiveFrom}</p>)}</div>
      </Card>
    </div>
  );
}
