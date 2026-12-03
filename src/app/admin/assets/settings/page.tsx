"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader } from "@/components/ui";
import { api, postJson } from "@/lib/api";

export default function AssetSettingsPage() {
  const { data, error, reload } = useApiData<{ warrantyReminderDays: number[]; licenseReminderDays: number[] }>("/api/assets/settings");
  const [warranty, setWarranty] = useState("");
  const [license, setLicense] = useState("");
  const [message, setMessage] = useState("");
  const warrantyDays = warranty === "" && data ? data.warrantyReminderDays.join(", ") : warranty;
  const licenseDays = license === "" && data ? data.licenseReminderDays.join(", ") : license;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="Asset settings" description="Reminder intervals start empty. The dashboard still shows the 30-day and 60-day warranty groups. Messages are sent only for the day counts saved here, and only when you send reminders." />
      <AssetNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      <Card className="grid gap-3 p-4">
        <Field label="Warranty reminder days" hint="Example: 30, 60"><Input value={warranty === "" ? (data?.warrantyReminderDays.join(", ") ?? "") : warrantyDays} onChange={(event) => setWarranty(event.target.value)} /></Field>
        <Field label="License reminder days"><Input value={license === "" ? (data?.licenseReminderDays.join(", ") ?? "") : licenseDays} onChange={(event) => setLicense(event.target.value)} /></Field>
        {message ? <p className="text-sm text-rose-600">{message}</p> : null}
        <div className="flex gap-2">
          <Button type="button" onClick={async () => { const parse = (value: string) => value.split(",").map((item) => Number(item.trim())).filter((item) => Number.isInteger(item) && item > 0); await api("/api/assets/settings", { method: "PUT", body: JSON.stringify({ warrantyReminderDays: parse(warranty || (data?.warrantyReminderDays.join(", ") ?? "")), licenseReminderDays: parse(license || (data?.licenseReminderDays.join(", ") ?? "")) }) }); toast("Intervals saved."); setWarranty(""); setLicense(""); await reload(); }}>Save intervals</Button>
          <Button type="button" onClick={async () => { setMessage(""); try { const result = await postJson<{ sent: number }>("/api/assets/reminders", {}); toast(`Reminders matched ${result.sent} records.`); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not send reminders."); } }}>Send reminders now</Button>
        </div>
      </Card>
    </div>
  );
}
