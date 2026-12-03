"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PerformanceNav } from "@/components/performance-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { postJson } from "@/lib/api";

type Person = { id: string; name: string };
type Plan = { id: string; code: string; employeeName: string; planType: string; objective: string; status: string; progress: number; endDate: string };

export default function PlansPage() {
  const options = useApiData<{ employees: Person[] }>("/api/performance/options");
  const plans = useApiData<{ items: Plan[] }>("/api/performance/plans");
  const training = useApiData<{ items: { id: string; employeeName: string; skillGap: string; recommendation: string }[] }>("/api/performance/training");
  const [form, setForm] = useState({ employeeId: "", cycleId: "", planType: "skill", objective: "", improvementAreas: "", actions: "", successCriteria: "", startDate: "", endDate: "", managerId: "", progress: 0, notes: "", status: "draft" });
  const [train, setTrain] = useState({ employeeId: "", cycleId: "", planId: "", skillGap: "", recommendation: "", source: "review" });
  const [message, setMessage] = useState("");

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Performance" title="Development plans" description="A performance improvement plan is visible to HR and the assigned reviewer. It does not change the employee status or mark anyone as being under discipline. A training recommendation stays a note. It does not enroll the employee in a course." />
      <PerformanceNav />
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      <Card className="grid gap-3 p-5 md:grid-cols-2">
        <Field label="Employee"><Select value={form.employeeId} onChange={(event) => setForm({ ...form, employeeId: event.target.value })} required><option value="">Choose</option>{(options.data?.employees ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Plan type"><Select value={form.planType} onChange={(event) => setForm({ ...form, planType: event.target.value })}><option value="pip">Performance improvement plan</option><option value="skill">Skill development</option><option value="leadership">Leadership development</option><option value="career">Career growth</option></Select></Field>
        <Field label="Objective"><Textarea value={form.objective} onChange={(event) => setForm({ ...form, objective: event.target.value })} /></Field>
        <Field label="Improvement areas"><Textarea value={form.improvementAreas} onChange={(event) => setForm({ ...form, improvementAreas: event.target.value })} /></Field>
        <Field label="Required actions"><Textarea value={form.actions} onChange={(event) => setForm({ ...form, actions: event.target.value })} /></Field>
        <Field label="Success criteria"><Textarea value={form.successCriteria} onChange={(event) => setForm({ ...form, successCriteria: event.target.value })} /></Field>
        <Field label="Start"><Input type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} /></Field>
        <Field label="End"><Input type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} /></Field>
        <Field label="Assigned reviewer"><Select value={form.managerId} onChange={(event) => setForm({ ...form, managerId: event.target.value })}><option value="">None</option>{(options.data?.employees ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Progress"><Input type="number" min={0} max={100} value={form.progress} onChange={(event) => setForm({ ...form, progress: Number(event.target.value) })} /></Field>
        <div className="md:col-span-2"><Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/performance/plans", form); toast("Plan saved."); await plans.reload(); } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save the plan."); } }}>Save plan</Button></div>
      </Card>
      {plans.data && plans.data.items.length === 0 ? <EmptyState title="No plans" body="Create a plan when a review shows a development need." /> : (
        <ul className="space-y-2 text-sm">{(plans.data?.items ?? []).map((item) => <li key={item.id} className="flex flex-wrap items-center gap-2"><span>{item.code} · {item.employeeName} · {item.planType} · {item.objective}</span><StatusBadge value={item.status} /><span>{item.progress}%</span></li>)}</ul>
      )}
      <Card className="grid gap-3 p-5 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Training recommendation</h2>
        <Field label="Employee"><Select value={train.employeeId} onChange={(event) => setTrain({ ...train, employeeId: event.target.value })}><option value="">Choose</option>{(options.data?.employees ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Source"><Select value={train.source} onChange={(event) => setTrain({ ...train, source: event.target.value })}><option value="review">Performance review</option><option value="plan">Development plan</option><option value="career">Career goal</option></Select></Field>
        <Field label="Skill gap"><Input value={train.skillGap} onChange={(event) => setTrain({ ...train, skillGap: event.target.value })} /></Field>
        <Field label="Recommendation"><Input value={train.recommendation} onChange={(event) => setTrain({ ...train, recommendation: event.target.value })} /></Field>
        <div><Button type="button" onClick={async () => { await postJson("/api/performance/training", train); toast("Recommendation stored."); await training.reload(); }}>Save recommendation</Button></div>
      </Card>
      <ul className="space-y-1 text-sm">{(training.data?.items ?? []).map((item) => <li key={item.id}>{item.employeeName}: {item.skillGap} — {item.recommendation}</li>)}</ul>
    </div>
  );
}
