"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import { ROLE_LABELS, WEEKDAYS } from "@/lib/labels";
import { formatCompanyDateTime } from "@/lib/time";
import type { AuditLog, CompanySettings, DirectoryUser, KioskDevice, VerificationInfo } from "@/types";

export default function SettingsPage() {
  const { user } = useAuth();
  const settingsQuery = useApiData<{ settings: CompanySettings; verification: VerificationInfo }>("/api/settings");
  const devices = useApiData<{ items: KioskDevice[] }>("/api/devices");
  const users = useApiData<{ items: DirectoryUser[] }>(user?.role === "super_admin" ? "/api/users" : null);
  const audit = useApiData<{ items: AuditLog[] }>("/api/audit");
  const [form, setForm] = useState<CompanySettings | null>(null);
  const [deviceKey, setDeviceKey] = useState("");

  useEffect(() => { if (settingsQuery.data) setForm(settingsQuery.data.settings); }, [settingsQuery.data]);

  async function save() {
    if (!form) return;
    await patchJson("/api/settings", form);
    toast.success("Settings saved");
    await settingsQuery.reload();
  }

  if (!form) return <p className="text-sm text-muted">Loading settings…</p>;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Workspace" title="Company settings" description="These rules drive late arrival, half day, leave balances, and the gate kiosk." />
      <Card className="grid gap-4 p-6 md:grid-cols-2">
        <Field label="Company name"><Input value={form.companyName} onChange={(event) => setForm({ ...form, companyName: event.target.value })} /></Field>
        <Field label="Legal name"><Input value={form.legalName} onChange={(event) => setForm({ ...form, legalName: event.target.value })} /></Field>
        <Field label="Phone"><Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></Field>
        <Field label="Email"><Input value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field>
        <div className="md:col-span-2"><Field label="Address"><Textarea value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></Field></div>
        <Field label="Timezone"><Input value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })} /></Field>
        <Field label="Logo">
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            const body = new FormData();
            body.set("file", file);
            const result = await api<{ settings: CompanySettings }>("/api/settings/logo", { method: "POST", body });
            setForm(result.settings);
            toast.success("Logo updated");
          }} />
        </Field>
        {form.logoURL ? <img src={form.logoURL} alt="Company logo" className="h-16 w-16 rounded-2xl object-cover" /> : null}
        <div className="md:col-span-2">
          <p className="mb-2 text-sm font-medium">Working days</p>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((day, index) => {
              const on = form.workingDays.includes(index);
              return <button type="button" key={day} onClick={() => setForm({ ...form, workingDays: on ? form.workingDays.filter((item) => item !== index) : [...form.workingDays, index] })} className={`rounded-full px-3 py-1.5 text-sm ${on ? "bg-blue-600 text-white" : "bg-slate-100 dark:bg-white/10"}`}>{day}</button>;
            })}
          </div>
        </div>
        <Field label="Office start"><Input type="time" value={form.officeStart} onChange={(event) => setForm({ ...form, officeStart: event.target.value })} /></Field>
        <Field label="Office end"><Input type="time" value={form.officeEnd} onChange={(event) => setForm({ ...form, officeEnd: event.target.value })} /></Field>
        <Field label="Default grace (minutes)"><Input type="number" value={form.graceMinutes} onChange={(event) => setForm({ ...form, graceMinutes: Number(event.target.value) })} /></Field>
        <Field label="Half-day minimum minutes"><Input type="number" value={form.halfDayMinMinutes} onChange={(event) => setForm({ ...form, halfDayMinMinutes: Number(event.target.value) })} /></Field>
        <Field label="Full-day minimum minutes"><Input type="number" value={form.fullDayMinMinutes} onChange={(event) => setForm({ ...form, fullDayMinMinutes: Number(event.target.value) })} /></Field>
        {(["casual", "sick", "earned", "unpaid"] as const).map((type) => (
          <Field key={type} label={`${type} leave days / year`}>
            <Input type="number" value={form.leavePolicy[type]} onChange={(event) => setForm({ ...form, leavePolicy: { ...form.leavePolicy, [type]: Number(event.target.value) } })} />
          </Field>
        ))}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.attendanceDevice.allowKiosk} onChange={(event) => setForm({ ...form, attendanceDevice: { ...form.attendanceDevice, allowKiosk: event.target.checked } })} /> Allow gate kiosk</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.attendanceDevice.requireSelfie} onChange={(event) => setForm({ ...form, attendanceDevice: { ...form.attendanceDevice, requireSelfie: event.target.checked } })} /> Require a selfie</label>
        <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={form.attendanceDevice.requireFacePresence} onChange={(event) => setForm({ ...form, attendanceDevice: { ...form.attendanceDevice, requireFacePresence: event.target.checked } })} /> Require a face in frame on browsers that support FaceDetector. This is not identity verification.</label>
        <div className="md:col-span-2 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-white/5">
          <p className="font-medium">Verification provider: {settingsQuery.data?.verification.provider}</p>
          <p className="mt-1 text-muted">{settingsQuery.data?.verification.detail}</p>
        </div>
        <div className="md:col-span-2"><Button onClick={() => void save().catch((error) => toast.error(error.message))}>Save settings</Button></div>
      </Card>

      <Card className="p-6">
        <h2 className="text-lg font-semibold">Attendance devices</h2>
        <p className="mt-1 text-sm text-muted">Register each mounted phone or tablet. The key is shown once and must be entered on that device.</p>
        <form className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_auto]" onSubmit={async (event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          const result = await postJson<{ deviceKey: string }>("/api/devices", { name: formData.get("name"), location: formData.get("location") });
          setDeviceKey(result.deviceKey);
          toast.success("Device registered");
          event.currentTarget.reset();
          await devices.reload();
        }}>
          <Input name="name" placeholder="Gate tablet" required />
          <Input name="location" placeholder="Main entrance" required />
          <Button type="submit">Register</Button>
        </form>
        {deviceKey ? <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 font-mono text-sm text-amber-900">Device key: {deviceKey}</p> : null}
        <div className="mt-4 divide-y divide-line">
          {devices.data?.items.map((device) => (
            <div key={device.id} className="flex items-center justify-between py-3 text-sm">
              <div><p className="font-medium">{device.name}</p><p className="text-muted">{device.location} · last seen {formatCompanyDateTime(device.lastSeenAt, form.timezone)}</p></div>
              {user?.role === "super_admin" ? <Button size="sm" variant="secondary" onClick={async () => { await patchJson("/api/devices", { id: device.id, active: !device.active }); await devices.reload(); }}>{device.active ? "Disable" : "Enable"}</Button> : <span className="text-muted">{device.active ? "Active" : "Disabled"}</span>}
            </div>
          ))}
        </div>
      </Card>

      {user?.role === "super_admin" ? (
        <Card className="p-6">
          <h2 className="text-lg font-semibold">Accounts and roles</h2>
          <p className="mt-1 text-sm text-muted">You cannot change your own role. Employees cannot change anyone’s role.</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted"><tr><th className="py-2">Name</th><th>Email</th><th>Role</th><th>Active</th></tr></thead>
              <tbody>
                {users.data?.items.map((account) => (
                  <tr key={account.uid} className="border-t border-line">
                    <td className="py-2">{account.displayName}</td>
                    <td>{account.email}</td>
                    <td>
                      <Select value={account.role} disabled={account.uid === user.uid} onChange={async (event) => { await patchJson(`/api/users/${account.uid}`, { role: event.target.value, employeeId: account.employeeId }); toast.success("Role updated"); await users.reload(); }}>
                        {Object.entries(ROLE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </Select>
                    </td>
                    <td><input type="checkbox" checked={account.active} disabled={account.uid === user.uid} onChange={async (event) => { await patchJson(`/api/users/${account.uid}`, { active: event.target.checked }); await users.reload(); }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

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
