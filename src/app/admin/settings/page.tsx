"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Textarea } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import { WEEKDAYS } from "@/lib/labels";
import type { CompanySettings, VerificationInfo } from "@/types";

function canEdit(value: CompanySettings) {
  return Array.isArray(value.workingDays) && Boolean(value.leavePolicy) && Boolean(value.attendanceDevice);
}

export default function SettingsPage() {
  const settingsQuery = useApiData<{ settings: CompanySettings; verification: VerificationInfo }>("/api/settings");
  const [draft, setDraft] = useState<CompanySettings | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [tab, setTab] = useState<"profile" | "attendance" | "leave" | "security">("profile");
  const saving = useRef(false);
  const form = draft ?? settingsQuery.data?.settings ?? null;
  const editable = form ? canEdit(form) : false;

  useEffect(() => {
    if (!draft) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft]);

  async function save() {
    if (!form || !editable || saving.current) return;
    saving.current = true;
    try {
      await patchJson("/api/settings", { ...form, ...(form.updatedAt ? { expectedUpdatedAt: form.updatedAt } : {}) });
      toast.success("Settings saved");
      setConfirming(false);
      setDraft(null);
      await settingsQuery.reload();
    } finally {
      saving.current = false;
    }
  }

  if (settingsQuery.loading && !form) return <p className="text-sm text-muted">Loading settings…</p>;
  if (!form) return <Card><EmptyState title="Settings unavailable" body={settingsQuery.error || "Company settings could not be loaded."} /></Card>;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Workspace" title="Company settings" description="Profile, attendance, leave, and security rules. A person’s shift keeps its own times and grace. Payroll rates stay on the payroll policy page." actions={<Link href="/admin/users"><Button variant="secondary">User accounts</Button></Link>} />
      {draft ? <p className="text-sm text-amber-700 dark:text-amber-300">You have unsaved changes. Leaving this page discards them.</p> : null}
      {editable ? (
        <div className="flex flex-wrap gap-2">
          {([["profile", "Profile"], ["attendance", "Attendance"], ["leave", "Leave"], ["security", "Security"]] as const).map(([id, label]) => (
            <button key={id} className={`rounded-full px-3 py-1.5 text-sm ${tab === id ? "bg-brand-fill text-white" : "bg-card ring-1 ring-line"}`} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
      ) : <p className="text-sm text-muted">Only a super administrator can change company settings. This view shows the company profile.</p>}
      <Card className="grid gap-4 p-6 md:grid-cols-2">
        <Field label="Company name"><Input value={form.companyName} readOnly={!editable} onChange={(event) => setDraft({ ...form, companyName: event.target.value })} /></Field>
        {editable ? <Field label="Employee ID prefix" hint="New IDs look like EMP-0001. Changing the prefix does not rewrite existing IDs."><Input value={form.employeeIdPrefix} onChange={(event) => setDraft({ ...form, employeeIdPrefix: event.target.value.toUpperCase() })} /></Field> : null}
        <Field label="Legal name"><Input value={form.legalName} readOnly={!editable} onChange={(event) => setDraft({ ...form, legalName: event.target.value })} /></Field>
        <Field label="Phone"><Input value={form.phone} readOnly={!editable} onChange={(event) => setDraft({ ...form, phone: event.target.value })} /></Field>
        <Field label="Email"><Input value={form.email} readOnly={!editable} onChange={(event) => setDraft({ ...form, email: event.target.value })} /></Field>
        <Field label="Website"><Input value={form.website} readOnly={!editable} onChange={(event) => setDraft({ ...form, website: event.target.value })} /></Field>
        <Field label="Country"><Input value={form.country} readOnly={!editable} onChange={(event) => setDraft({ ...form, country: event.target.value })} /></Field>
        <Field label="State"><Input value={form.state} readOnly={!editable} onChange={(event) => setDraft({ ...form, state: event.target.value })} /></Field>
        <Field label="City"><Input value={form.city} readOnly={!editable} onChange={(event) => setDraft({ ...form, city: event.target.value })} /></Field>
        <Field label="Registration number" hint="Format checks are not government verification."><Input value={form.registrationNumber} readOnly={!editable} onChange={(event) => setDraft({ ...form, registrationNumber: event.target.value })} /></Field>
        <div className="md:col-span-2"><Field label="Address"><Textarea value={form.address} readOnly={!editable} onChange={(event) => setDraft({ ...form, address: event.target.value })} /></Field></div>
        <Field label="Timezone"><Input value={form.timezone} readOnly={!editable} onChange={(event) => setDraft({ ...form, timezone: event.target.value })} /></Field>
        {editable && tab === "profile" ? <Field label="Attendance day boundary" hint="00:00 uses the calendar date. A later time counts earlier punches on the previous attendance day. Stored punch times are not rewritten."><Input type="time" value={form.dayBoundary} onChange={(event) => setDraft({ ...form, dayBoundary: event.target.value })} /></Field> : null}
        {editable && tab === "profile" ? <Field label="Logo">
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            const body = new FormData();
            body.set("file", file);
            try {
              const result = await api<{ settings: CompanySettings }>("/api/settings/logo", { method: "POST", body });
              setDraft((current) => current ? { ...current, logoURL: result.settings.logoURL, logoPath: result.settings.logoPath, updatedAt: result.settings.updatedAt } : null);
              await settingsQuery.reload();
              toast.success("Logo updated");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not update the logo.");
            }
          }} />
        </Field> : null}
        {form.logoURL ? (
          // The logo is a stored company file or the existing brand asset. Keep its own aspect ratio.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={form.logoURL} alt="Company logo" className="h-16 w-auto max-w-full rounded-xl bg-white object-contain" />
        ) : null}
        {editable && tab === "attendance" ? (
          <>
            <div className="md:col-span-2">
              <p className="mb-2 text-sm font-medium">Working days</p>
              <p className="mb-2 text-sm text-muted">A weekday left off here is treated as a weekly off before the person’s shift weekly off. Office start, office end, and grace apply only when that person has no shift.</p>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((day, index) => {
                  const on = form.workingDays.includes(index);
                  return <button type="button" key={day} onClick={() => setDraft({ ...form, workingDays: on ? form.workingDays.filter((item) => item !== index) : [...form.workingDays, index] })} className={`rounded-full px-3 py-1.5 text-sm ${on ? "bg-brand-fill text-white" : "bg-slate-100 dark:bg-white/10"}`}>{day}</button>;
                })}
              </div>
            </div>
            <Field label="Office start"><Input type="time" value={form.officeStart} onChange={(event) => setDraft({ ...form, officeStart: event.target.value })} /></Field>
            <Field label="Office end"><Input type="time" value={form.officeEnd} onChange={(event) => setDraft({ ...form, officeEnd: event.target.value })} /></Field>
            <Field label="Default grace (minutes)"><Input type="number" value={form.graceMinutes} onChange={(event) => setDraft({ ...form, graceMinutes: Number(event.target.value) })} /></Field>
            <Field label="Half-day minimum minutes"><Input type="number" value={form.halfDayMinMinutes} onChange={(event) => setDraft({ ...form, halfDayMinMinutes: Number(event.target.value) })} /></Field>
            <Field label="Full-day minimum minutes"><Input type="number" value={form.fullDayMinMinutes} onChange={(event) => setDraft({ ...form, fullDayMinMinutes: Number(event.target.value) })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.attendanceDevice.allowKiosk} onChange={(event) => setDraft({ ...form, attendanceDevice: { ...form.attendanceDevice, allowKiosk: event.target.checked } })} /> Allow gate kiosk</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.attendanceDevice.requireSelfie} onChange={(event) => setDraft({ ...form, attendanceDevice: { ...form.attendanceDevice, requireSelfie: event.target.checked } })} /> Require a selfie</label>
            <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={form.attendanceDevice.requireFacePresence} onChange={(event) => setDraft({ ...form, attendanceDevice: { ...form.attendanceDevice, requireFacePresence: event.target.checked } })} /> Require a face in frame on browsers that support FaceDetector. This is not identity verification.</label>
            <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={form.attendanceDevice.manualVerificationFallback} onChange={(event) => setDraft({ ...form, attendanceDevice: { ...form.attendanceDevice, manualVerificationFallback: event.target.checked } })} /> Let HR confirm a selfie when face matching is unavailable. Confirmation is an HR review, not a face match.</label>
            <Field label="Selfie retention (days)" hint="0 keeps evidence until someone deletes it. A purge removes only the private selfie, not the punch times."><Input type="number" min={0} value={form.attendanceDevice.evidenceRetentionDays} onChange={(event) => setDraft({ ...form, attendanceDevice: { ...form.attendanceDevice, evidenceRetentionDays: Number(event.target.value) } })} /></Field>
            <Field label="Kiosk idle return (seconds)" hint="The gate screen returns to welcome after this many seconds without a completed punch."><Input type="number" min={15} max={180} value={form.attendanceDevice.kioskIdleSeconds ?? 60} onChange={(event) => setDraft({ ...form, attendanceDevice: { ...form.attendanceDevice, kioskIdleSeconds: Number(event.target.value) } })} /></Field>
            <div className="md:self-end"><Button variant="secondary" onClick={() => void postJson<{ removed: number }>("/api/attendance/evidence", { action: "purge" }).then((result) => toast.success(`Removed selfies from ${result.removed} old records`)).catch((error) => toast.error(error instanceof Error ? error.message : "Could not delete old selfies."))}>Delete expired selfies</Button></div>
            <div className="md:col-span-2 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-white/5">
              <p className="font-medium">Verification provider: {settingsQuery.data?.verification.provider || "Not configured"}</p>
              <p className="mt-1 text-muted">{settingsQuery.data?.verification.detail || "No face-verification service is configured."}</p>
            </div>
          </>
        ) : null}
        {editable && tab === "leave" ? (
          <>
            <Field label="Leave year starts" hint="Month and day, such as 01-01 or 04-01. Existing used balances stay until the year changes."><Input value={form.leaveYearStart} onChange={(event) => setDraft({ ...form, leaveYearStart: event.target.value })} /></Field>
            <Field label="Carry-forward default" hint="Each leave type keeps its own carry-forward limit. Saving this number does not change current balances."><Input type="number" value={form.carryForwardDefault} onChange={(event) => setDraft({ ...form, carryForwardDefault: Number(event.target.value) })} /></Field>
            <Field label="Overtime after minutes" hint="0 uses the shift length. A larger number counts overtime only after that many worked minutes, the next time attendance is calculated. Weekly-off overtime stays the worked time. Past records stay until they are calculated again."><Input type="number" value={form.overtimeAfterMinutes} onChange={(event) => setDraft({ ...form, overtimeAfterMinutes: Number(event.target.value) })} /></Field>
            <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={form.employeeCanCancelApproved} onChange={(event) => setDraft({ ...form, employeeCanCancelApproved: event.target.checked })} /> Employees may cancel approved leave before it starts</label>
            {(["casual", "sick", "earned", "unpaid"] as const).map((type) => (
              <Field key={type} label={`${type} leave days / year`} hint="Used only when that leave type does not already exist. Existing leave types and balances stay as they are.">
                <Input type="number" value={form.leavePolicy[type]} onChange={(event) => setDraft({ ...form, leavePolicy: { ...form.leavePolicy, [type]: Number(event.target.value) } })} />
              </Field>
            ))}
          </>
        ) : null}
        {editable && tab === "security" ? (
          <>
            <Field label="Session length (hours)" hint="Applies the next time someone signs in. The session cannot be longer than 14 days. Firebase secrets stay on the server."><Input type="number" min={1} max={336} value={form.sessionTimeoutHours} onChange={(event) => setDraft({ ...form, sessionTimeoutHours: Number(event.target.value) })} /></Field>
            <Field label="Minimum password length" hint="Checked when a password is created or changed. People who already have a password can still sign in."><Input type="number" min={8} max={64} value={form.passwordMinLength} onChange={(event) => setDraft({ ...form, passwordMinLength: Number(event.target.value) })} /></Field>
          </>
        ) : null}
        {editable ? <div className="flex flex-wrap gap-2 md:col-span-2">
          <Button onClick={() => setConfirming(true)} disabled={!draft}>Save settings</Button>
          {draft ? <Button variant="secondary" onClick={() => setDraft(null)}>Discard changes</Button> : null}
        </div> : null}
        <Dialog open={confirming} onClose={() => setConfirming(false)} title="Save company settings" description="Existing employee IDs, past attendance, approved leave, and finalized payroll stay as they are. Working days, timezone, and overtime apply when attendance is calculated again.">
          <Button onClick={() => void save().catch((error) => toast.error(error instanceof Error ? error.message : "Could not save settings."))}>Save</Button>
        </Dialog>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-6">
          <h2 className="text-lg font-semibold">Departments and designations</h2>
          <p className="mt-1 text-sm text-muted">Names used on employee records. Deleting a record that is already in use is refused.</p>
          <Link href="/admin/departments" className="mt-4 inline-flex"><Button variant="secondary">Open organization</Button></Link>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-semibold">Leave types</h2>
          <p className="mt-1 text-sm text-muted">Allowances and carry-forward limits used for balances. The numbers on this page do not replace an existing leave type.</p>
          <Link href="/admin/leave-types" className="mt-4 inline-flex"><Button variant="secondary">Open leave types</Button></Link>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-semibold">Payroll policy</h2>
          <p className="mt-1 text-sm text-muted">Pay period, rounding inputs, and statutory rows live with payroll. No rate is assumed here.</p>
          <Link href="/admin/payroll/settings" className="mt-4 inline-flex"><Button variant="secondary">Open payroll policy</Button></Link>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-semibold">Attendance devices</h2>
          <p className="mt-1 text-sm text-muted">Register, disable, and review gate tablets from Kiosk devices. Keys are shown once and are not stored in browser storage.</p>
          <Link href="/admin/kiosk-devices" className="mt-4 inline-flex"><Button variant="secondary">Open kiosk devices</Button></Link>
        </Card>
      </div>

      <Card className="p-6">
        <h2 className="text-lg font-semibold">Audit log</h2>
        <p className="mt-1 text-sm text-muted">Recent activity is read-only. Passwords, tokens, and keys are not stored in the log.</p>
        <Link href="/admin/audit-logs" className="mt-4 inline-flex"><Button variant="secondary">Open audit logs</Button></Link>
      </Card>
    </div>
  );
}
