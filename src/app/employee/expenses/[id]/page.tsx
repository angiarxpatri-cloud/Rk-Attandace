"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, PageHeader, StatusBadge, Textarea } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Payload = {
  claim: { id: string; code: string; title: string; status: string; paymentStatus: string; currency: string; claimedAmount: number; approvedAmount: number | null; paidAmount: number | null; paymentDate: string; paymentReference: string; duplicateOf: string; items: { categoryName: string; amount: number; description: string }[] };
  files: { id: string; name: string }[];
  decisions: { id: string; action: string; reason: string; actorName: string }[];
};

export default function EmployeeExpenseDetail() {
  const params = useParams<{ id: string }>();
  const { data, error, reload } = useApiData<Payload>(params.id ? `/api/expenses/claims/${params.id}` : null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading your claim…</p>;
  const claim = data.claim;
  const editable = claim.status === "draft" || claim.status === "returned_for_correction";
  const reviewing = claim.status === "submitted" || claim.status === "under_review";
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={claim.code} title={claim.title} description={`${claim.currency} ${claim.claimedAmount}`} />
      <div className="flex flex-wrap gap-2"><StatusBadge value={claim.status} /><StatusBadge value={claim.paymentStatus} /></div>
      {claim.duplicateOf ? <p className="text-sm text-amber-600">This claim was flagged as similar to another claim. It is still in review.</p> : null}
      <Card className="space-y-2 p-4 text-sm">{claim.items.map((item, index) => <p key={`${item.categoryName}-${index}`}>{item.categoryName} · {item.amount}<br />{item.description}</p>)}{claim.approvedAmount !== null ? <p>Approved {claim.currency} {claim.approvedAmount}</p> : null}{claim.paidAmount !== null ? <p>Paid {claim.paidAmount} on {claim.paymentDate || "a date not recorded"} · {claim.paymentReference || "no reference"}</p> : null}{data.files.map((file) => <button key={file.id} className="block text-brand" type="button" onClick={async () => { const result = await api<{ url: string }>(`/api/expenses/files/${file.id}`); window.open(result.url, "_blank", "noopener"); }}>{file.name}</button>)}{editable ? <input aria-label="Receipt" type="file" onChange={async (event) => { const file = event.target.files?.[0]; if (!file) return; const body = new FormData(); body.set("file", file); body.set("itemIndex", "0"); await api(`/api/expenses/claims/${claim.id}/files`, { method: "POST", body }); toast("Receipt uploaded."); await reload(); }} /> : null}</Card>
      <Card className="space-y-2 p-4 text-sm"><h2 className="font-semibold">Comments</h2>{data.decisions.map((item) => <p key={item.id}>{item.actorName}: {item.action} {item.reason}</p>)}</Card>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      {editable ? <Button type="button" onClick={async () => { setMessage(""); try { const saved = await postJson<{ duplicateOf?: string }>(`/api/expenses/claims/${claim.id}/submit`, {}); toast(saved.duplicateOf ? "Submitted and flagged for similarity review." : "Claim submitted."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not submit."); } }}>Submit claim</Button> : null}
      {reviewing ? <Card className="space-y-3 p-4"><Field label="Reason"><Textarea value={reason} onChange={(event) => setReason(event.target.value)} /></Field><Button type="button" onClick={async () => { setMessage(""); try { await postJson(`/api/expenses/claims/${claim.id}/decision`, { action: "approve", reason, approvedAmounts: [] }); toast("Decision recorded."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "You cannot decide this claim."); } }}>Approve as reporting manager</Button></Card> : null}
    </div>
  );
}
