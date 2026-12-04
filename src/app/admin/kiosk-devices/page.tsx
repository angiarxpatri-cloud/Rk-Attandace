"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, StatusBadge } from "@/components/ui";
import { patchJson, postJson } from "@/lib/api";
import { formatCompanyDateTime } from "@/lib/time";
import type { KioskDevice } from "@/types";

export default function KioskDevicesPage() {
  const devices = useApiData<{ items: KioskDevice[] }>("/api/devices");
  const settings = useApiData<{ settings: { timezone: string } }>("/api/settings");
  const [deviceKey, setDeviceKey] = useState("");
  const zone = settings.data?.settings.timezone || "Asia/Kolkata";

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Gate" title="Kiosk devices" description="Register each tablet at the entrance. The key is shown once and is stored on the terminal as a secure cookie, not in browser storage." />
      <Card className="p-6">
        <form className="grid gap-3 md:grid-cols-[1fr_1fr_auto]" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            const result = await postJson<{ deviceKey: string }>("/api/devices", { name: form.get("name"), location: form.get("location") });
            setDeviceKey(result.deviceKey);
            toast.success("Device registered");
            event.currentTarget.reset();
            await devices.reload();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not register the device.");
          }
        }}>
          <Field label="Device name"><Input name="name" placeholder="Gate tablet" required /></Field>
          <Field label="Gate location"><Input name="location" placeholder="Main entrance" required /></Field>
          <div className="md:self-end"><Button type="submit">Register</Button></div>
        </form>
        {deviceKey ? (
          <div className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-amber-900">
            <p className="text-sm">Copy this key now. It is shown only this once. Paste the whole line if that is easier.</p>
            <input readOnly value={deviceKey} onFocus={(event) => event.currentTarget.select()} className="mt-2 h-11 w-full rounded-lg border border-amber-200 bg-white px-3 font-mono text-sm" />
          </div>
        ) : null}
      </Card>
      <Card>
        {devices.loading ? <p className="p-6 text-sm text-muted">Loading devices…</p> : devices.error ? <EmptyState title="Devices unavailable" body={devices.error} /> : (devices.data?.items.length ?? 0) === 0 ? <EmptyState title="No terminals yet" body="Register the tablet that sits at the gate." /> : (
          <div className="divide-y divide-line">
            {devices.data?.items.map((device) => (
              <div key={device.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{device.name} <StatusBadge value={device.active ? "active" : "inactive"} /></p>
                  <p className="text-sm text-muted">{device.location} · ID {device.id.slice(0, 8)}</p>
                  <p className="text-sm text-muted">Last active {formatCompanyDateTime(device.lastSeenAt, zone)}</p>
                  {device.lastEvent ? <p className="text-sm text-muted">Latest punch: {device.lastEvent}</p> : null}
                  {(device.activity ?? []).slice(0, 5).map((event) => (
                    <p key={`${event.at}-${event.employeeCode}-${event.action}`} className="text-xs text-muted">{formatCompanyDateTime(event.at, zone)} · {event.employeeCode} {event.action === "check_in" ? "checked in" : "checked out"}</p>
                  ))}
                </div>
                <Button variant="secondary" onClick={async () => {
                  try {
                    await patchJson("/api/devices", { id: device.id, active: !device.active });
                    toast.success(device.active ? "Device deactivated" : "Device activated");
                    await devices.reload();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Could not update this terminal.");
                  }
                }}>{device.active ? "Deactivate" : "Activate"}</Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
