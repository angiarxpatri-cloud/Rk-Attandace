"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PerformanceNav } from "@/components/performance-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { postJson } from "@/lib/api";

type Option = { id: string; name: string };
type Cycle = { id: string; name: string; status: string };
type Goal = { id: string; code: string; employeeName: string; title: string; category: string; weightage: number; progress: number; status: string; dueDate: string };

const CATEGORIES = ["productivity", "quality", "technical_skills", "communication", "leadership", "teamwork", "attendance_discipline", "other"];

export default function GoalsPage() {
  const options = useApiData<{ employees: Option[]; policy: { weightageTotal: number | null; scoringMethod: string } }>("/api/performance/options");
  const cycles = useApiData<{ items: Cycle[] }>("/api/performance/cycles");
  const goals = useApiData<{ items: Goal[] }>("/api/performance/goals");
  const [form, setForm] = useState({ employeeId: "", cycleId: "", title: "", description: "", category: "productivity", measurementType: "number", targetValue: "", currentValue: "", weightage: 0, startDate: "", dueDate: "", progress: 0, status: "not_started" });
  const [message, setMessage] = useState("");
  const policy = options.data?.policy;

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    try {
      await postJson("/api/performance/goals", form);
      toast("Goal assigned.");
      await goals.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the goal.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Performance" title="Goals and KPIs" description={policy?.weightageTotal == null ? "No required weightage total is saved. Weights are stored, and a weighted score is not calculated." : `The saved policy requires goal weights to total ${policy.weightageTotal} before a weighted score can be submitted.`} />
      <PerformanceNav />
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      <Card className="p-5">
        <form className="grid gap-3 md:grid-cols-2" onSubmit={create}>
          <Field label="Employee"><Select value={form.employeeId} onChange={(event) => setForm({ ...form, employeeId: event.target.value })} required><option value="">Choose</option>{(options.data?.employees ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          <Field label="Review cycle"><Select value={form.cycleId} onChange={(event) => setForm({ ...form, cycleId: event.target.value })} required><option value="">Choose</option>{(cycles.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          <Field label="Title"><Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></Field>
          <Field label="Category"><Select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{CATEGORIES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
          <Field label="Description" ><Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} required /></Field>
          <Field label="Measurement"><Select value={form.measurementType} onChange={(event) => setForm({ ...form, measurementType: event.target.value })}>{["number", "percent", "boolean", "text"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
          <Field label="Target"><Input value={form.targetValue} onChange={(event) => setForm({ ...form, targetValue: event.target.value })} required /></Field>
          <Field label="Current value"><Input value={form.currentValue} onChange={(event) => setForm({ ...form, currentValue: event.target.value })} /></Field>
          <Field label="Weightage"><Input type="number" min={0} value={form.weightage} onChange={(event) => setForm({ ...form, weightage: Number(event.target.value) })} required /></Field>
          <Field label="Progress %"><Input type="number" min={0} max={100} value={form.progress} onChange={(event) => setForm({ ...form, progress: Number(event.target.value) })} required /></Field>
          <Field label="Start"><Input type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} required /></Field>
          <Field label="Due"><Input type="date" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} required /></Field>
          <div><Button type="submit">Assign goal</Button></div>
        </form>
      </Card>
      {goals.data && goals.data.items.length === 0 ? <EmptyState title="No goals" body="Assigned goals appear in the employee self-assessment." /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-muted"><tr><th className="py-2">Goal</th><th>Employee</th><th>Weight</th><th>Progress</th><th>Due</th><th>Status</th></tr></thead>
            <tbody>{(goals.data?.items ?? []).map((item) => <tr key={item.id} className="border-t border-line"><td className="py-2">{item.title}<div className="text-xs text-muted">{item.code} · {item.category.replaceAll("_", " ")}</div></td><td>{item.employeeName}</td><td>{item.weightage}</td><td>{item.progress}%</td><td>{item.dueDate}</td><td><StatusBadge value={item.status} /></td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
