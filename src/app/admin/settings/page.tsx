"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Textarea } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import { WEEKDAYS } from "@/lib/labels";
import { formatCompanyDateTime } from "@/lib/time";
import type { AuditLog, CompanySettings, VerificationInfo } from "@/types";

export default function SettingsPage() {
  const settingsQuery = useApiData<{ settings: CompanySettings; verification: VerificationInfo }>("/api/settings");
  const audit = useApiData<{ items: AuditLog[] }>("/api/audit");
  const [draft, setDraft] = useState<CompanySettings | null>(null);
  const form = draft ?? settingsQuery.data?.settings ?? null;

  async function save() {
    if (!form) return;
    await patchJson("/api/settings", form);
    toast.success("Settings saved");
    settingsQuery.reload();
  }

  if (!form) return <p className="text-sm text-muted">Loading settings…</p>;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Workspace" title="Company settings" description="These rules drive late arrival, half day, leave balances, and the gate kiosk." actions={<Link href="/admin/users"><Button variant="secondary">User accounts</Button></Link>} />
      <Card className="grid gap-4 p-6 md:grid-cols-2">
        <Field label="Company name"><Input value={form.companyName} onChange={(event) => setDraft({ ...form, companyName: event.target.value })} /></Field>
        <Field label="Employee ID prefix" hint="New IDs look like EMP-0001. Changing the prefix does not rewrite existing IDs."><Input value={form.employeeIdPrefix} onChange={(event) => setDraft({ ...form, employeeIdPrefix: event.target.value.toUpperCase() })} /></Field>
        <Field label="Legal name"><Input value={form.legalName} onChange={(event) => setDraft({ ...form, legalName: event.target.value })} /></Field>
        <Field label="Phone"><Input value={form.phone} onChange={(event) => setDraft({ ...form, phone: event.target.value })} /></Field>
        <Field label="Email"><Input value={form.email} onChange={(event) => setDraft({ ...form, email: event.target.value })} /></Field>
        <div className="md:col-span-2"><Field label="Address"><Textarea value={form.address} onChange={(event) => setDraft({ ...form, address: event.target.value })} /></Field></div>
        <Field label="Timezone"><Input value={form.timezone} onChange={(event) => setDraft({ ...form, timezone: event.target.value })} /></Field>
        <Field label="Logo">
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            const body = new FormData();
            body.set("file", file);
            const result = await api<{ settings: CompanySettings }>("/api/settings/logo", { method: "POST", body });
            setDraft(result.settings);
            toast.success("Logo updated");
          }} />
        </Field>
        {form.logoURL ? <img src={form.logoURL} alt="Company logo" className="h-16 w-auto max-w-[240px] rounded-xl bg-white object-contain" /> : null}
        <div className="md:col-span-2">
          <p className="mb-2 text-sm font-medium">Working days</p>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((day, index) => {
              const on = form.workingDays.includes(index);
              return <button type="button" key={day} onClick={() => setDraft({ ...form, workingDays: on ? form.workingDays.filter((item) => item !== index) : [...form.workingDays, index] })} className={`rounded-full px-3 py-1.5 text-sm ${on ? "bg-brand text-white" : "bg-slate-100 dark:bg-white/10"}`}>{day}</button>;
            })}
          </div>
        </div>
        <Field label="Office start"><Input type="time" value={form.officeStart} onChange={(event) => setDraft({ ...form, officeStart: event.target.value })} /></Field>
        <Field label="Office end"><Input type="time" value={form.officeEnd} onChange={(event) => setDraft({ ...form, officeEnd: event.target.value })} /></Field>
        <Field label="Default grace (minutes)"><Input type="number" value={form.graceMinutes} onChange={(event) => setDraft({ ...form, graceMinutes: Number(event.target.value) })} /></Field>
        <Field label="Half-day minimum minutes"><Input type="number" value={form.halfDayMinMinutes} onChange={(event) => setDraft({ ...form, halfDayMinMinutes: Number(event.target.value) })} /></Field>
        <Field label="Full-day minimum minutes"><Input type="number" value={form.fullDayMinMinutes} onChange={(event) => setDraft({ ...form, fullDayMinMinutes: Number(event.target.value) })} /></Field>
        {(["casual", "sick", "earned", "unpaid"] as const).map((type) => (
          <Field key={type} label={`${type} leave days / year`}>
            <Input type="number" value={form.leavePolicy[type]} onChange={(event) => setDraft({ ...form, leavePolicy: { ...form.leavePolicy, [type]: Number(event.target.value) } })} />
          </Field>
        ))}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.attendanceDevice.allowKiosk} onChange={(event) => setDraft({ ...form, attendanceDevice: { ...form.attendanceDevice, allowKiosk: event.target.checked } })} /> Allow gate kiosk</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.attendanceDevice.requireSelfie} onChange={(event) => setDraft({ ...form, attendanceDevice: { ...form.attendanceDevice, requireSelfie: event.target.checked } })} /> Require a selfie</label>
        <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={form.attendanceDevice.requireFacePresence} onChange={(event) => setDraft({ ...form, attendanceDevice: { ...form.attendanceDevice, requireFacePresence: event.target.checked } })} /> Require a face in frame on browsers that support FaceDetector. This is not identity verification.</label>
        <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={form.attendanceDevice.manualVerificationFallback} onChange={(event) => setDraft({ ...form, attendanceDevice: { ...form.attendanceDevice, manualVerificationFallback: event.target.checked } })} /> Let HR confirm a selfie when face matching is unavailable. Confirmation is an HR review, not a face match.</label>
        <Field label="Selfie retention (days)" hint="0 keeps evidence until someone deletes it. A purge removes only the private selfie, not the punch times."><Input type="number" min={0} value={form.attendanceDevice.evidenceRetentionDays} onChange={(event) => setDraft({ ...form, attendanceDevice: { ...form.attendanceDevice, evidenceRetentionDays: Number(event.target.value) } })} /></Field>
        <div className="md:self-end"><Button variant="secondary" onClick={() => void postJson<{ removed: number }>("/api/attendance/evidence", { action: "purge" }).then((result) => toast.success(`Removed selfies from ${result.removed} old records`)).catch((error) => toast.error(error instanceof Error ? error.message : "Could not delete old selfies."))}>Delete expired selfies</Button></div>
        <div className="md:col-span-2 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-white/5">
          <p className="font-medium">Verification provider: {settingsQuery.data?.verification.provider}</p>
          <p className="mt-1 text-muted">{settingsQuery.data?.verification.detail}</p>
        </div>
        <div className="md:col-span-2"><Button onClick={() => void save().catch((error) => toast.error(error.message))}>Save settings</Button></div>
      </Card>

      <Card className="p-6">
        <h2 className="text-lg font-semibold">Attendance devices</h2>
        <p className="mt-1 text-sm text-muted">Register, disable, and review gate tablets from Kiosk devices. Keys are shown once and are not stored in browser storage.</p>
        <Link href="/admin/kiosk-devices" className="mt-4 inline-flex"><Button variant="secondary">Open kiosk devices</Button></Link>
      </Card>

      <Card className="p-6">
        <h2 className="text-lg font-semibold">Audit log</h2>
        <div className="mt-4 space-y-3">
          {audit.data?.items.map((item) => (
            <div key={item.id} className="text-sm">
              <p>{item.summary}</p>
              <p className="text-xs text-muted">{item.actorName} · {item.action} · {formatCompanyDateTime(item.createdAt, form.timezone)}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
