"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ExitNav } from "@/components/exit-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { patchJson, postJson } from "@/lib/api";

type Payload = {
  request: { id: string; code: string; employeeName: string; departmentName: string; designationName: string; joiningDate: string; status: string; reasonName: string; explanation: string; proposedLastWorkingDay: string; approvedLastWorkingDay: string; noticeDays: number | null; noticeDeadline: string; shortNotice: boolean; noticeRemaining: number | null; withdrawalStatus: string };
  tasks: { id: string; group: string; title: string; status: string }[];
  interview: { date: string; notes: string; status: string; interviewerName?: string } | null;
  handover: { id: string; title: string; status: string }[];
  settlement: { status: string; net: number; gross?: number; deductions?: number; lines?: { kind: string; label: string; amount: number }[] } | null;
  documents: { id: string; kind: string; code: string }[];
  openAssets: { id: string; code: string; name: string; status: string }[];
  unpaidExpenses: number;
  context: string;
  approvals: { id: string; action: string; reason: string; actorName: string; to: string }[];
  access: { id: string; system: string; status: string }[];
};

async function run(setMessage: (value: string) => void, reload: () => Promise<unknown>, work: () => Promise<unknown>, done: string) {
  setMessage("");
  try {
    await work();
    toast(done);
    await reload();
  } catch (err) {
    setMessage(err instanceof Error ? err.message : "Could not save that change.");
  }
}

export default function ExitDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, error, reload } = useApiData<Payload>(params.id ? `/api/exit/requests/${params.id}` : null);
  const [decision, setDecision] = useState({ action: "approve", reason: "", approvedLastWorkingDay: "" });
  const [notice, setNotice] = useState({ kind: "extension", approvedLastWorkingDay: "", reason: "", noticeDays: "" });
  const [task, setTask] = useState({ id: "", status: "completed", remarks: "" });
  const [asset, setAsset] = useState({ allocationId: "", returnDate: "", condition: "good", remarks: "" });
  const [interview, setInterview] = useState({ date: "", interviewerName: "", notes: "" });
  const [handover, setHandover] = useState({ title: "", description: "" });
  const [line, setLine] = useState({ kind: "payable", label: "", amount: "" });
  const [lines, setLines] = useState<{ kind: string; label: string; amount: number }[]>([]);
  const [payment, setPayment] = useState({ paymentDate: "", reference: "" });
  const [documentForm, setDocumentForm] = useState({ kind: "acknowledgment", exceptionReason: "" });
  const [access, setAccess] = useState({ system: "", remarks: "" });
  const [finish, setFinish] = useState({ actualLastWorkingDay: "", assetException: "" });
  const [withdrawal, setWithdrawal] = useState({ action: "accept", reason: "" });
  const [message, setMessage] = useState("");
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading resignation…</p>;
  const request = data.request;
  return (
    <div className="space-y-6">
      <ExitNav />
      <PageHeader eyebrow={request.code} title={request.employeeName} description={`${request.departmentName || "No department"} · ${request.designationName || "No designation"} · joined ${request.joiningDate || "—"}`} />
      <div className="flex flex-wrap gap-2"><StatusBadge value={request.status} />{request.withdrawalStatus ? <StatusBadge value={request.withdrawalStatus} /> : null}{request.shortNotice ? <span className="text-sm text-amber-600">Proposed date is shorter than the saved notice period.</span> : null}</div>
      <Card className="space-y-2 p-4 text-sm">
        <p>Reason: {request.reasonName}</p>
        <p>{request.explanation}</p>
        <p>Proposed last day {request.proposedLastWorkingDay || "—"} · approved {request.approvedLastWorkingDay || "not set"} · notice {request.noticeDays === null ? "not configured" : `${request.noticeDays} days`} · deadline {request.noticeDeadline || "not set"} · remaining {request.noticeRemaining ?? "—"}</p>
        <p>{data.context}</p>
        <p>Open assets: {data.openAssets.length}. Unpaid approved expenses: {data.unpaidExpenses}. Neither is deducted automatically. Approving this request does not return an asset.</p>
        {data.openAssets.map((item) => <p key={item.id}>{item.code} {item.name} · {item.status}</p>)}
      </Card>
      <Card className="space-y-1 p-4 text-sm"><h2 className="font-semibold">Approval history</h2>{data.approvals.length === 0 ? <p className="text-muted">No decisions yet.</p> : data.approvals.map((item) => <p key={item.id}>{item.action} → {item.to} · {item.actorName} {item.reason}</p>)}</Card>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Decision"><Select value={decision.action} onChange={(event) => setDecision({ ...decision, action: event.target.value })}>{["approve", "reject", "return"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="Approved last working day" hint="Leave blank to keep the proposed date. A different date needs a reason."><Input type="date" value={decision.approvedLastWorkingDay} onChange={(event) => setDecision({ ...decision, approvedLastWorkingDay: event.target.value })} /></Field>
        <Field label="Reason"><Textarea value={decision.reason} onChange={(event) => setDecision({ ...decision, reason: event.target.value })} /></Field>
        <div className="flex flex-wrap gap-2 self-end">
          <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/decision`, decision), "Decision recorded. The login was not disabled.")}>Record decision</Button>
          <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/notice?start=1`, {}), "Notice period started. The employee stays active.")}>Start notice</Button>
          <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/clearance`, {}), "Clearance items assigned. None were marked complete.")}>Assign clearance</Button>
        </div>
      </Card>
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Notice change</h2>
        <Field label="Change"><Select value={notice.kind} onChange={(event) => setNotice({ ...notice, kind: event.target.value })}><option value="waiver">Waiver</option><option value="early_release">Early release</option><option value="extension">Extension</option></Select></Field>
        <Field label="New last working day"><Input type="date" value={notice.approvedLastWorkingDay} onChange={(event) => setNotice({ ...notice, approvedLastWorkingDay: event.target.value })} /></Field>
        <Field label="Reason"><Textarea value={notice.reason} onChange={(event) => setNotice({ ...notice, reason: event.target.value })} /></Field>
        <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/notice`, { kind: notice.kind, approvedLastWorkingDay: notice.approvedLastWorkingDay, reason: notice.reason, noticeDays: notice.noticeDays.trim() === "" ? null : Number(notice.noticeDays) }), "Notice change recorded. The employee stays active.")}>Save notice change</Button>
      </Card>
      <Card className="space-y-3 p-4 text-sm">
        <h2 className="font-semibold">Clearance</h2>
        {data.tasks.length === 0 ? <p className="text-muted">No clearance items yet. Save a template before assigning them.</p> : data.tasks.map((item) => <p key={item.id}>{item.group}: {item.title} <StatusBadge value={item.status} /></p>)}
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Item"><Select value={task.id} onChange={(event) => setTask({ ...task, id: event.target.value })}><option value="">Choose</option>{data.tasks.map((item) => <option key={item.id} value={item.id}>{item.group}: {item.title}</option>)}</Select></Field>
          <Field label="Status"><Select value={task.status} onChange={(event) => setTask({ ...task, status: event.target.value })}>{["pending", "in_progress", "completed", "not_applicable", "blocked"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
          <Field label="Remarks"><Input value={task.remarks} onChange={(event) => setTask({ ...task, remarks: event.target.value })} /></Field>
          <Button type="button" onClick={() => run(setMessage, reload, () => patchJson(`/api/exit/tasks/${task.id}`, { status: task.status, remarks: task.remarks }), "Clearance updated.")}>Update clearance</Button>
        </div>
      </Card>
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Return an assigned asset</h2>
        <Field label="Allocation"><Select value={asset.allocationId} onChange={(event) => setAsset({ ...asset, allocationId: event.target.value })}><option value="">Choose</option>{data.openAssets.map((item) => <option key={item.id} value={item.id}>{item.code} {item.name}</option>)}</Select></Field>
        <Field label="Return date"><Input type="date" value={asset.returnDate} onChange={(event) => setAsset({ ...asset, returnDate: event.target.value })} /></Field>
        <Field label="Condition"><Select value={asset.condition} onChange={(event) => setAsset({ ...asset, condition: event.target.value })}>{["excellent", "good", "fair", "incomplete", "damaged", "non_functional"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
        <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/assets`, { allocationId: asset.allocationId, returnDate: asset.returnDate, condition: asset.condition, accessoriesReturned: "", damage: "", remarks: asset.remarks }), "Asset return recorded through the asset module.")}>Record return</Button>
      </Card>
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Interview and handover</h2>
        <p className="text-sm md:col-span-2">Interview: {data.interview ? `${data.interview.status} on ${data.interview.date || "a date not set"}` : "not scheduled"}. Notes stay on this HR screen. {data.interview?.notes ? data.interview.notes : ""}</p>
        <Field label="Interview date"><Input type="date" value={interview.date} onChange={(event) => setInterview({ ...interview, date: event.target.value })} /></Field>
        <Field label="Interviewer"><Input value={interview.interviewerName} onChange={(event) => setInterview({ ...interview, interviewerName: event.target.value })} /></Field>
        <Field label="Confidential notes"><Textarea value={interview.notes} onChange={(event) => setInterview({ ...interview, notes: event.target.value })} /></Field>
        <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/interview`, interview), "Interview saved. Notes were not sent to the employee.")}>Save interview</Button>
        <Field label="Handover item"><Input value={handover.title} onChange={(event) => setHandover({ ...handover, title: event.target.value })} /></Field>
        <Field label="Description" hint="Do not enter passwords or access secrets."><Textarea value={handover.description} onChange={(event) => setHandover({ ...handover, description: event.target.value })} /></Field>
        <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/handover`, { ...handover, assigneeName: "", dueDate: "" }), "Handover item added.")}>Add handover</Button>
        {data.handover.map((item) => <p key={item.id} className="text-sm">{item.title} <StatusBadge value={item.status} /></p>)}
      </Card>
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Settlement</h2>
        <p className="text-sm md:col-span-2">Status: {data.settlement ? `${data.settlement.status}, gross ${data.settlement.gross ?? "—"}, deductions ${data.settlement.deductions ?? "—"}, net ${data.settlement.net}` : "not prepared"}. The server adds the lines below. Nothing is taken from payroll, and payment does not send money. Preparing replaces any lines already stored.</p>
        {(data.settlement?.lines ?? []).map((item, index) => <p key={`${item.label}-${index}`} className="text-sm">Stored {item.kind}: {item.label} {item.amount}</p>)}
        {lines.map((item, index) => <p key={`${item.label}-${index}`} className="text-sm">To save {item.kind}: {item.label} {item.amount}</p>)}
        <Field label="Line kind"><Select value={line.kind} onChange={(event) => setLine({ ...line, kind: event.target.value })}><option value="payable">Payable</option><option value="deduction">Deduction</option></Select></Field>
        <Field label="Label"><Input value={line.label} onChange={(event) => setLine({ ...line, label: event.target.value })} /></Field>
        <Field label="Amount"><Input value={line.amount} onChange={(event) => setLine({ ...line, amount: event.target.value })} inputMode="decimal" /></Field>
        <Button type="button" onClick={() => { const amount = Number(line.amount); if (!line.label.trim() || !Number.isFinite(amount) || amount < 0) { setMessage("Enter a label and an amount of zero or more."); return; } setLines([...lines, { kind: line.kind, label: line.label.trim(), amount }]); setLine({ ...line, label: "", amount: "" }); }}>Add line</Button>
        <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/settlement`, { lines, remarks: "" }), "Settlement prepared from the entered lines.")}>Prepare settlement</Button>
        <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/settlement?action=approve`, {}), "Settlement approved. Payroll was not changed.")}>Approve settlement</Button>
        <Field label="Payment date"><Input type="date" value={payment.paymentDate} onChange={(event) => setPayment({ ...payment, paymentDate: event.target.value })} /></Field>
        <Field label="Payment reference"><Input value={payment.reference} onChange={(event) => setPayment({ ...payment, reference: event.target.value })} /></Field>
        <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/settlement?action=pay`, payment), "Payment reference recorded. No money was sent.")}>Record payment</Button>
      </Card>
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Documents and access</h2>
        {(data.documents ?? []).map((item) => <p key={item.id} className="text-sm"><a className="text-brand" href={`/api/exit/documents/${item.id}`}>{item.code}</a> · {item.kind.replaceAll("_", " ")}</p>)}
        <Field label="Document"><Select value={documentForm.kind} onChange={(event) => setDocumentForm({ ...documentForm, kind: event.target.value })}>{["acknowledgment", "acceptance", "notice", "early_release", "relieving", "experience", "settlement", "asset_clearance"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
        <Field label="Exception reason" hint="Required only when a relieving or experience letter is issued before the exit is complete."><Input value={documentForm.exceptionReason} onChange={(event) => setDocumentForm({ ...documentForm, exceptionReason: event.target.value })} /></Field>
        <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/documents`, documentForm), "Document issued from the stored snapshot.")}>Issue document</Button>
        {data.access.map((item) => <p key={item.id} className="text-sm">{item.system} <StatusBadge value={item.status} /></p>)}
        <Field label="Access item"><Input value={access.system} onChange={(event) => setAccess({ ...access, system: event.target.value })} /></Field>
        <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/access`, access), "Access item added. The login was not disabled.")}>Add access item</Button>
      </Card>
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Withdrawal</h2>
        <Field label="Decision"><Select value={withdrawal.action} onChange={(event) => setWithdrawal({ ...withdrawal, action: event.target.value })}><option value="accept">Accept withdrawal</option><option value="reject">Reject withdrawal</option></Select></Field>
        <Field label="Reason"><Textarea value={withdrawal.reason} onChange={(event) => setWithdrawal({ ...withdrawal, reason: event.target.value })} /></Field>
        <Button type="button" onClick={() => run(setMessage, reload, () => patchJson(`/api/exit/requests/${request.id}/withdrawal`, withdrawal), "Withdrawal decision recorded. The original request remains.")}>Decide withdrawal</Button>
      </Card>
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Complete exit</h2>
        <p className="text-sm md:col-span-2">This sets employment status to terminated and disables the login. It keeps attendance, payroll, leave, asset, and expense history. Clearance must be finished first. A prepared settlement must already be approved.</p>
        <Field label="Actual last working day"><Input type="date" value={finish.actualLastWorkingDay} onChange={(event) => setFinish({ ...finish, actualLastWorkingDay: event.target.value })} /></Field>
        <Field label="Open-asset exception"><Input value={finish.assetException} onChange={(event) => setFinish({ ...finish, assetException: event.target.value })} /></Field>
        <Button type="button" onClick={() => run(setMessage, reload, () => postJson(`/api/exit/requests/${request.id}/complete`, finish), "Exit completed and employment status set to terminated.")}>Complete exit</Button>
      </Card>
    </div>
  );
}
