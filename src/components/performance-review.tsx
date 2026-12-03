"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Goal = { id: string; title: string; weightage: number; progress: number; status: string; currentValue: string; targetValue: string; dueDate: string };
type Review = {
  id: string; employeeId: string; employeeName: string; cycleName: string; departmentName: string; managerId: string; managerName: string;
  selfStatus: string; managerStatus: string; hrStatus: string; achievements: string; goalSummary: string; strengths: string; improvementAreas: string;
  trainingNeeds: string; aspirations: string; employeeComments: string; communication: number | null; teamwork: number | null; technical: number | null;
  problemSolving: number | null; managerStrengths: string; managerImprovements: string; managerComments: string; developmentRecommendations: string;
  proposedRating: number | null; hrComments?: string; overallScore: number | null; finalRatingLabel: string; scoreNote: string; history: { at: string; byName: string; action: string }[];
};
type Payload = {
  review: Review;
  viewer: "hr" | "employee" | "manager";
  policy: { ratings: { score: number; label: string }[]; scoringMethod: string; weightageTotal: number | null; shareHrComments: boolean };
  goals: Goal[];
  documents: { id: string; name: string }[];
  plans: { id: string; planType: string; objective: string; status: string; progress: number }[];
  training: { id: string; recommendation: string; skillGap: string }[];
  proposal: { id: string; status: string; proposedStructureName: string; currentStructureName: string; proposedPercent: number | null; effectiveFrom: string } | null;
  permissions: { self: boolean; manager: boolean; hr: boolean; correct: boolean };
};

export function PerformanceReview({ id, back }: { id: string; back: string }) {
  const { data, error, loading, reload } = useApiData<Payload>(id ? `/api/performance/reviews/${id}` : null);
  const [message, setMessage] = useState("");

  async function send(path: string, body: unknown) {
    setMessage("");
    try {
      await postJson(path, body);
      toast("Saved.");
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not save.");
    }
  }

  if (loading) return <p className="text-sm text-muted">Loading appraisal…</p>;
  if (error || !data) return <p className="text-sm text-rose-600">{error || "Appraisal was not found."}</p>;
  const review = data.review;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={review.cycleName} title={review.employeeName} description={`${review.departmentName || "No department"} · Reviewer ${review.managerName || "not assigned"} · ${data.policy.scoringMethod.replaceAll("_", " ")}`} actions={<Link className="text-sm font-medium text-brand" href={back}>Back</Link>} />
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      <div className="flex flex-wrap gap-2"><StatusBadge value={review.selfStatus} label={`Self ${review.selfStatus}`} /><StatusBadge value={review.managerStatus} label={`Manager ${review.managerStatus}`} /><StatusBadge value={review.hrStatus} label={`HR ${review.hrStatus}`} /></div>
      <Card className="p-4 text-sm">
        <p>Score: {review.overallScore ?? "Not calculated"} {review.finalRatingLabel}</p>
        <p className="mt-2 text-muted">{review.scoreNote || "The score note appears when a manager review is submitted under a saved scoring method."}</p>
      </Card>
      <section className="space-y-3">
        <h2 className="font-semibold">Goals</h2>
        {data.goals.length === 0 ? <EmptyState title="No goals" body="HR or the assigned reviewer can add goals for this cycle." /> : data.goals.map((goal) => <GoalRow key={goal.id} goal={goal} onSave={(body) => send(`/api/performance/goals/${goal.id}/progress`, body)} />)}
      </section>
      {data.permissions.self ? <SelfForm review={review} onSave={(body) => send(`/api/performance/reviews/${id}/self`, body)} /> : <ReadOnly title="Self-assessment" lines={[review.achievements, review.goalSummary, review.strengths, review.improvementAreas, review.trainingNeeds, review.aspirations, review.employeeComments]} />}
      {data.permissions.manager ? <ManagerForm id={id} review={review} goals={data.goals} ratings={data.policy.ratings} onSave={(body) => send(`/api/performance/reviews/${id}/manager`, body)} /> : review.managerComments || review.hrStatus === "finalized" ? <ReadOnly title="Manager review" lines={[review.managerStrengths, review.managerImprovements, review.managerComments, review.developmentRecommendations]} /> : <Card className="p-4 text-sm text-muted">Manager feedback stays hidden until the appraisal is finalized.</Card>}
      {data.viewer === "hr" ? <HrPanel id={id} review={review} permissions={data.permissions} onSave={send} reload={reload} /> : null}
      <Documents id={id} documents={data.documents} onDone={reload} />
      {data.viewer === "hr" && review.hrStatus === "finalized" ? <Proposal id={id} proposal={data.proposal} onDone={reload} /> : null}
      <Card className="p-4">
        <h2 className="font-semibold">History</h2>
        {review.history.length === 0 ? <p className="mt-2 text-sm text-muted">No status changes yet.</p> : <ul className="mt-2 space-y-1 text-sm">{review.history.map((item, index) => <li key={`${item.at}-${index}`}>{item.action.replaceAll("_", " ")} · {item.byName}</li>)}</ul>}
      </Card>
      {data.plans.length > 0 ? <Card className="p-4 text-sm"><h2 className="font-semibold">Development plans</h2><ul className="mt-2 space-y-1">{data.plans.map((plan) => <li key={plan.id}>{plan.planType} · {plan.objective} · {plan.progress}%</li>)}</ul></Card> : null}
      {data.training.length > 0 ? <Card className="p-4 text-sm"><h2 className="font-semibold">Training recommendations</h2><ul className="mt-2 space-y-1">{data.training.map((item) => <li key={item.id}>{item.skillGap}: {item.recommendation}</li>)}</ul></Card> : null}
    </div>
  );
}

function GoalRow({ goal, onSave }: { goal: Goal; onSave: (body: unknown) => Promise<void> }) {
  const [progress, setProgress] = useState(goal.progress);
  const [currentValue, setCurrentValue] = useState(goal.currentValue);
  const [status, setStatus] = useState(goal.status);
  return (
    <Card className="grid gap-3 p-4 md:grid-cols-4">
      <div className="md:col-span-4"><p className="font-medium">{goal.title}</p><p className="text-sm text-muted">Target {goal.targetValue} · weight {goal.weightage} · due {goal.dueDate}</p></div>
      <Field label="Progress"><Input type="number" min={0} max={100} value={progress} onChange={(event) => setProgress(Number(event.target.value))} /></Field>
      <Field label="Current value"><Input value={currentValue} onChange={(event) => setCurrentValue(event.target.value)} /></Field>
      <Field label="Status"><Select value={status} onChange={(event) => setStatus(event.target.value)}>{["not_started", "in_progress", "completed", "on_hold", "cancelled"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
      <div className="self-end"><Button type="button" onClick={() => onSave({ progress, currentValue, status })}>Update goal</Button></div>
    </Card>
  );
}

function SelfForm({ review, onSave }: { review: Review; onSave: (body: unknown) => Promise<void> }) {
  const [form, setForm] = useState({ achievements: review.achievements, goalSummary: review.goalSummary, strengths: review.strengths, improvementAreas: review.improvementAreas, trainingNeeds: review.trainingNeeds, aspirations: review.aspirations, employeeComments: review.employeeComments });
  function set(key: keyof typeof form, value: string) { setForm({ ...form, [key]: value }); }
  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-semibold">Self-assessment</h2>
      <Field label="Key achievements"><Textarea value={form.achievements} onChange={(event) => set("achievements", event.target.value)} /></Field>
      <Field label="Goal completion summary"><Textarea value={form.goalSummary} onChange={(event) => set("goalSummary", event.target.value)} /></Field>
      <Field label="Strengths"><Textarea value={form.strengths} onChange={(event) => set("strengths", event.target.value)} /></Field>
      <Field label="Improvement areas"><Textarea value={form.improvementAreas} onChange={(event) => set("improvementAreas", event.target.value)} /></Field>
      <Field label="Training requirements"><Textarea value={form.trainingNeeds} onChange={(event) => set("trainingNeeds", event.target.value)} /></Field>
      <Field label="Career aspirations"><Textarea value={form.aspirations} onChange={(event) => set("aspirations", event.target.value)} /></Field>
      <Field label="Comments"><Textarea value={form.employeeComments} onChange={(event) => set("employeeComments", event.target.value)} /></Field>
      <div className="flex gap-2"><Button type="button" onClick={() => onSave({ ...form, submit: false })}>Save draft</Button><Button type="button" onClick={() => onSave({ ...form, submit: true })}>Submit</Button></div>
    </Card>
  );
}

function ManagerForm({ id, review, goals, ratings, onSave }: { id: string; review: Review; goals: Goal[]; ratings: { score: number; label: string }[]; onSave: (body: unknown) => Promise<void> }) {
  const [form, setForm] = useState({ communication: review.communication ?? ratings[0]?.score ?? 0, teamwork: review.teamwork ?? ratings[0]?.score ?? 0, technical: review.technical ?? ratings[0]?.score ?? 0, problemSolving: review.problemSolving ?? ratings[0]?.score ?? 0, managerStrengths: review.managerStrengths, managerImprovements: review.managerImprovements, managerComments: review.managerComments, developmentRecommendations: review.developmentRecommendations, proposedRating: review.proposedRating ?? ratings[0]?.score ?? 0 });
  const [scores, setScores] = useState<Record<string, number>>({});
  const choices = ratings.length ? ratings : [{ score: 0, label: "No scale saved" }];
  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-semibold">Manager review</h2>
      {(["communication", "teamwork", "technical", "problemSolving"] as const).map((key) => <Field key={key} label={key.replace(/([A-Z])/g, " $1")}><Select value={form[key]} onChange={(event) => setForm({ ...form, [key]: Number(event.target.value) })}>{choices.map((item) => <option key={item.score} value={item.score}>{item.score} — {item.label}</option>)}</Select></Field>)}
      {goals.map((goal) => <Field key={goal.id} label={`${goal.title} rating`}><Select value={scores[goal.id] ?? choices[0].score} onChange={(event) => setScores({ ...scores, [goal.id]: Number(event.target.value) })}>{choices.map((item) => <option key={item.score} value={item.score}>{item.label}</option>)}</Select></Field>)}
      <Field label="Strengths"><Textarea value={form.managerStrengths} onChange={(event) => setForm({ ...form, managerStrengths: event.target.value })} /></Field>
      <Field label="Improvement areas"><Textarea value={form.managerImprovements} onChange={(event) => setForm({ ...form, managerImprovements: event.target.value })} /></Field>
      <Field label="Comments"><Textarea value={form.managerComments} onChange={(event) => setForm({ ...form, managerComments: event.target.value })} /></Field>
      <Field label="Development recommendations"><Textarea value={form.developmentRecommendations} onChange={(event) => setForm({ ...form, developmentRecommendations: event.target.value })} /></Field>
      <Field label="Proposed rating"><Select value={form.proposedRating} onChange={(event) => setForm({ ...form, proposedRating: Number(event.target.value) })}>{choices.map((item) => <option key={item.score} value={item.score}>{item.label}</option>)}</Select></Field>
      <div className="flex gap-2"><Button type="button" onClick={() => onSave({ ...form, goalScores: goals.map((goal) => ({ goalId: goal.id, score: scores[goal.id] ?? choices[0].score })), submit: false })}>Save draft</Button><Button type="button" onClick={() => onSave({ ...form, goalScores: goals.map((goal) => ({ goalId: goal.id, score: scores[goal.id] ?? choices[0].score })), submit: true })}>Submit review</Button></div>
      <p className="text-xs text-muted">Review {id}</p>
    </Card>
  );
}

function HrPanel({ id, review, permissions, onSave, reload }: { id: string; review: Review; permissions: Payload["permissions"]; onSave: (path: string, body: unknown) => Promise<void>; reload: () => Promise<void> }) {
  const options = useApiData<{ employees: { id: string; name: string }[] }>(permissions.hr || permissions.correct ? "/api/performance/options" : null);
  const [comments, setComments] = useState(review.hrComments ?? "");
  const [reason, setReason] = useState("");
  const [managerId, setManagerId] = useState(review.managerId);
  const [ratingScore, setRatingScore] = useState("");
  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-semibold">HR review</h2>
      <Field label="Reviewer"><Select value={managerId} onChange={(event) => setManagerId(event.target.value)}><option value="">No reviewer</option>{(options.data?.employees ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
      <Button type="button" onClick={() => sendManager()}>Assign reviewer</Button>
      <Field label="HR comments"><Textarea value={comments} onChange={(event) => setComments(event.target.value)} /></Field>
      <Field label="Reason"><Input value={reason} onChange={(event) => setReason(event.target.value)} /></Field>
      {permissions.hr ? <div className="flex flex-wrap gap-2">{(["return_self", "return_manager", "approve", "reject", "finalize"] as const).map((action) => <Button key={action} type="button" onClick={() => onSave(`/api/performance/reviews/${id}/hr`, { action, comments, reason })}>{action.replaceAll("_", " ")}</Button>)}</div> : null}
      {permissions.correct ? (
        <div className="space-y-2">
          <Field label="Corrected rating score"><Input value={ratingScore} onChange={(event) => setRatingScore(event.target.value)} /></Field>
          <Button type="button" onClick={() => onSave(`/api/performance/reviews/${id}/hr`, { action: "correct", comments, reason, ratingScore: ratingScore === "" ? null : Number(ratingScore) })}>Record correction</Button>
        </div>
      ) : null}
    </Card>
  );
  async function sendManager() {
    if (!managerId) return;
    await postJson(`/api/performance/reviews/${id}/reviewer`, { managerId });
    toast("Reviewer assigned.");
    await reload();
  }
}

function Documents({ id, documents, onDone }: { id: string; documents: { id: string; name: string }[]; onDone: () => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-semibold">Supporting documents</h2>
      {documents.length === 0 ? <p className="text-sm text-muted">No documents uploaded.</p> : documents.map((item) => <button key={item.id} className="block text-sm text-brand" type="button" onClick={async () => { const result = await api<{ url: string }>(`/api/performance/documents/${item.id}`); window.open(result.url, "_blank", "noopener"); }}>{item.name}</button>)}
      <input aria-label="Supporting document" type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      <Button type="button" onClick={async () => { if (!file) return; const body = new FormData(); body.set("file", file); await api(`/api/performance/reviews/${id}/documents`, { method: "POST", body }); toast("Document uploaded."); await onDone(); }}>Upload</Button>
    </Card>
  );
}

function Proposal({ id, proposal, onDone }: { id: string; proposal: Payload["proposal"]; onDone: () => Promise<void> }) {
  const structures = useApiData<{ items: { id: string; name: string }[] }>("/api/payroll/structures");
  const [structureId, setStructureId] = useState("");
  const [percent, setPercent] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-semibold">Salary proposal</h2>
      <p className="text-sm text-muted">Choosing a structure records a proposal. Pay changes only when HR approves it and applies it through the existing salary revision. The percentage is a note, not a new salary calculation.</p>
      {proposal ? <p className="text-sm">Current structure {proposal.currentStructureName || "none"} · Proposed {proposal.proposedStructureName} · {proposal.proposedPercent ?? "no"}% · {proposal.status} · {proposal.effectiveFrom}</p> : null}
      <Field label="Existing salary structure"><Select value={structureId} onChange={(event) => setStructureId(event.target.value)}><option value="">Choose</option>{(structures.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
      <Field label="Proposed increment percent"><Input type="number" min={0} value={percent} onChange={(event) => setPercent(event.target.value)} /></Field>
      <Field label="Effective date"><Input type="date" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} /></Field>
      <Field label="Note"><Input value={note} onChange={(event) => setNote(event.target.value)} /></Field>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      <div className="flex flex-wrap gap-2">
        {(["draft", "pending_approval", "approved", "rejected"] as const).map((status) => <Button key={status} type="button" onClick={() => save(status)}>{status.replaceAll("_", " ")}</Button>)}
        {proposal?.status === "approved" ? <Button type="button" onClick={async () => { await postJson(`/api/performance/proposals/${proposal.id}/apply`, {}); toast("Salary revision applied."); await onDone(); }}>Apply through payroll</Button> : null}
      </div>
    </Card>
  );
  async function save(status: "draft" | "pending_approval" | "approved" | "rejected") {
    setMessage("");
    try {
      await postJson("/api/performance/proposals", { reviewId: id, proposedPercent: percent === "" ? null : Number(percent), proposedStructureId: structureId, effectiveFrom, note, status });
      toast("Proposal saved. Salary was not changed.");
      await onDone();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the proposal.");
    }
  }
}

function ReadOnly({ title, lines }: { title: string; lines: string[] }) {
  const visible = lines.filter(Boolean);
  return <Card className="p-4"><h2 className="font-semibold">{title}</h2>{visible.length === 0 ? <p className="mt-2 text-sm text-muted">Nothing submitted.</p> : visible.map((line) => <p key={line} className="mt-2 text-sm">{line}</p>)}</Card>;
}
