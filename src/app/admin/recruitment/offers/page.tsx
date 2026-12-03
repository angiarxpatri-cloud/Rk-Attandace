"use client";

import { toast } from "sonner";
import { RecruitmentNav } from "@/components/recruitment-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { patchJson, postJson } from "@/lib/api";

type Offer = { id: string; code: string; candidateName: string; jobTitle: string; ctc: number; joiningDate: string; validUntil: string; status: string; history: { from: string; to: string; byName: string; at: string }[] };
type Application = { id: string; fullName: string; jobTitle: string };
const NEXT: Record<string, string[]> = { draft: ["pending_approval", "withdrawn"], pending_approval: ["approved", "draft", "withdrawn"], approved: ["released", "withdrawn"], released: ["accepted", "declined", "expired", "withdrawn"] };

export default function OffersPage() {
  const offers = useApiData<{ items: Offer[] }>("/api/recruitment/offers");
  const applications = useApiData<{ items: Application[] }>("/api/recruitment/applications?pageSize=100");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hiring" title="Offers" description="Releasing an offer marks it inside HRMS. No email is sent unless a mail integration is configured. The letter is an internal record, not a legal template." />
      <RecruitmentNav />
      <Card className="p-5">
        <form className="grid gap-3 md:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            await postJson("/api/recruitment/offers", { applicationId: String(form.get("applicationId")), ctc: Number(form.get("ctc")), joiningDate: String(form.get("joiningDate")), validUntil: String(form.get("validUntil")), notes: String(form.get("notes") || "") });
            toast.success("Draft offer saved");
            event.currentTarget.reset();
            offers.reload();
          } catch (err) { toast.error(err instanceof Error ? err.message : "Could not save the offer."); }
        }}>
          <Field label="Candidate"><Select name="applicationId" required defaultValue=""><option value="">Choose</option>{applications.data?.items.map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.jobTitle}</option>)}</Select></Field>
          <Field label="Offered CTC"><Input name="ctc" type="number" min={1} step="0.01" required /></Field>
          <Field label="Joining date"><Input name="joiningDate" type="date" required /></Field>
          <Field label="Valid until"><Input name="validUntil" type="date" required /></Field>
          <div className="md:col-span-2"><Field label="Notes"><Textarea name="notes" /></Field></div>
          <Button type="submit">Create draft offer</Button>
        </form>
      </Card>
      <div className="grid gap-3">
        {offers.data?.items.map((item) => (
          <Card key={item.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><p className="font-medium">{item.code} · {item.candidateName}</p><p className="text-sm text-muted">{item.jobTitle} · CTC {item.ctc} · joins {item.joiningDate} · valid {item.validUntil}</p></div>
              <StatusBadge value={item.status} />
            </div>
            <div className="flex flex-wrap gap-2">
              {(NEXT[item.status] ?? []).map((status) => <Button key={status} size="sm" variant="secondary" onClick={async () => { const result = await patchJson<{ delivery?: string }>(`/api/recruitment/offers/${item.id}`, { status }); toast.success(result.delivery || "Offer updated"); offers.reload(); }}>{status.replaceAll("_", " ")}</Button>)}
              <Button size="sm" variant="secondary" onClick={async () => {
                const response = await fetch(`/api/recruitment/offers/${item.id}/letter`);
                if (!response.ok) { toast.error("Could not generate the offer record."); return; }
                const url = URL.createObjectURL(await response.blob());
                const link = document.createElement("a");
                link.href = url;
                link.download = `${item.code}.pdf`;
                link.click();
                URL.revokeObjectURL(url);
              }}>Download record</Button>
            </div>
            {item.history.length ? <ul className="text-xs text-muted">{item.history.map((entry, index) => <li key={`${entry.at}-${index}`}>{entry.byName}: {entry.from || "start"} → {entry.to}</li>)}</ul> : null}
          </Card>
        ))}
      </div>
    </div>
  );
}
