"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Payload = {
  owner: boolean;
  canDecide: boolean;
  questions: string[];
  request: { id: string; code: string; status: string; reasonName: string; explanation: string; proposedLastWorkingDay: string; approvedLastWorkingDay: string; noticeDays: number | null; noticeDeadline: string; noticeRemaining: number | null; remarks: string; withdrawalStatus: string };
  approvals: { id: string; action: string; reason: string; to: string }[];
  handover: { id: string; title: string; status: string }[];
  interview: { date: string; status: string; answers: { question: string; answer: string }[] } | null;
  settlement: { status: string; net: number; paymentDate: string; reference: string } | null;
};

export default function EmployeeExitDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, error, reload } = useApiData<Payload>(params.id ? `/api/exit/requests/${params.id}` : null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState({ action: "approve", reason: "", approvedLastWorkingDay: "" });
  const [message, setMessage] = useState("");
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading resignation…</p>;
  const request = data.request;
  const editable = request.status === "draft" || request.status === "returned_for_correction";
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={request.code} title={data.owner ? "Your resignation" : "Resignation to review"} description="HR comments appear in the history. Interview notes and settlement line items stay with HR. A net settlement appears to the employee after it is prepared." />
      <div className="flex flex-wrap gap-2"><StatusBadge value={request.status} />{request.withdrawalStatus ? <StatusBadge value={request.withdrawalStatus} /> : null}</div>
      <Card className="space-y-2 p-4 text-sm">
        <p>Reason: {request.reasonName}</p>
        <p>{request.explanation}</p>
        <p>Proposed last day {request.proposedLastWorkingDay || "—"} · approved {request.approvedLastWorkingDay || "not set"}</p>
        <p>Notice {request.noticeDays === null ? "not configured" : `${request.noticeDays} days`} · deadline {request.noticeDeadline || "not set"} · remaining {request.noticeRemaining ?? "—"}</p>
        {request.remarks ? <p>Remarks: {request.remarks}</p> : null}
      </Card>
      <Card className="space-y-1 p-4 text-sm"><h2 className="font-semibold">History</h2>{data.approvals.length === 0 ? <p className="text-muted">No decisions yet.</p> : data.approvals.map((item) => <p key={item.id}>{item.action} → {item.to} {item.reason}</p>)}</Card>
      <Card className="space-y-2 p-4 text-sm">
        <h2 className="font-semibold">Handover</h2>
        {data.handover.length === 0 ? <p className="text-muted">No handover items. Do not write passwords here.</p> : data.handover.map((item) => <p key={item.id}>{item.title} <StatusBadge value={item.status} /></p>)}
        <p>Interview: {data.interview ? `${data.interview.status}${data.interview.date ? ` on ${data.interview.date}` : ""}` : "not scheduled"}</p>
        {data.owner ? <p>Settlement: {data.settlement ? `${data.settlement.status}, net ${data.settlement.net}${data.settlement.reference ? `, reference ${data.settlement.reference}` : ""}` : "not prepared"}</p> : null}
      </Card>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      {data.owner && data.questions.length > 0 ? (
        <Card className="space-y-3 p-4">
          <h2 className="font-semibold">Exit interview answers</h2>
          {data.questions.map((question) => <Field key={question} label={question}><Textarea value={answers[question] ?? ""} onChange={(event) => setAnswers({ ...answers, [question]: event.target.value })} /></Field>)}
          <Button type="button" onClick={async () => { setMessage(""); try { await api(`/api/exit/requests/${request.id}/interview`, { method: "PUT", body: JSON.stringify({ answers: data.questions.map((question) => ({ question, answer: answers[question] ?? "" })) }) }); toast("Answers saved."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save the answers."); } }}>Save answers</Button>
        </Card>
      ) : null}
      {data.owner && editable ? <Button type="button" onClick={async () => { setMessage(""); try { await postJson(`/api/exit/requests/${request.id}/submit`, {}); toast("Submitted. Your account stays active."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not submit."); } }}>Submit resignation</Button> : null}
      {data.canDecide ? (
        <Card className="grid gap-3 p-4 md:grid-cols-2">
          <Field label="Decision"><Select value={decision.action} onChange={(event) => setDecision({ ...decision, action: event.target.value })}><option value="approve">Approve and send to HR</option><option value="reject">Reject</option><option value="return">Return for correction</option></Select></Field>
          <Field label="Reason"><Textarea value={decision.reason} onChange={(event) => setDecision({ ...decision, reason: event.target.value })} /></Field>
          <Button type="button" onClick={async () => { setMessage(""); try { await postJson(`/api/exit/requests/${request.id}/decision`, decision); toast("Decision recorded. The login was not disabled."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not record the decision."); } }}>Record decision</Button>
        </Card>
      ) : null}
      {data.owner ? <Card className="space-y-3 p-4">
        <Field label="Withdrawal reason"><Textarea value={reason} onChange={(event) => setReason(event.target.value)} /></Field>
        <Button type="button" onClick={async () => { setMessage(""); try { await postJson(`/api/exit/requests/${request.id}/withdrawal`, { reason }); toast("Withdrawal requested. The original request is kept."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not request withdrawal."); } }}>Request withdrawal</Button>
      </Card> : null}
    </div>
  );
}
