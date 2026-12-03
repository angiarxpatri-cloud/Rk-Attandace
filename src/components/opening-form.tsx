"use client";

import { useState } from "react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { JOB_EMPLOYMENT_TYPES, VACANCY_STATUSES } from "@/lib/recruitment";
import type { Department, Designation } from "@/types";

export type OpeningValues = {
  title: string;
  departmentId: string;
  designationId: string;
  employmentType: string;
  location: string;
  openings: number;
  experience: string;
  qualification: string;
  skills: string[];
  description: string;
  responsibilities: string;
  salaryMin: number | null;
  salaryMax: number | null;
  deadline: string;
  status: string;
};

const empty: OpeningValues = { title: "", departmentId: "", designationId: "", employmentType: "full_time", location: "", openings: 1, experience: "", qualification: "", skills: [], description: "", responsibilities: "", salaryMin: null, salaryMax: null, deadline: "", status: "draft" };

export function OpeningForm({ initial, departments, designations, onSubmit }: { initial?: Partial<OpeningValues>; departments: Department[]; designations: Designation[]; onSubmit: (values: OpeningValues) => Promise<void> }) {
  const [values, setValues] = useState<OpeningValues>({ ...empty, ...initial, skills: initial?.skills ?? [] });
  const [skills, setSkills] = useState((initial?.skills ?? []).join(", "));
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const set = (patch: Partial<OpeningValues>) => setValues((current) => ({ ...current, ...patch }));
  return (
    <form className="grid gap-4 md:grid-cols-2" onSubmit={async (event) => {
      event.preventDefault();
      setPending(true);
      setError("");
      try {
        await onSubmit({ ...values, skills: skills.split(",").map((item) => item.trim()).filter(Boolean) });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save the vacancy.");
      } finally {
        setPending(false);
      }
    }}>
      <Field label="Job title"><Input value={values.title} onChange={(event) => set({ title: event.target.value })} required /></Field>
      <Field label="Department"><Select value={values.departmentId} onChange={(event) => set({ departmentId: event.target.value })} required><option value="">Choose</option>{departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
      <Field label="Designation"><Select value={values.designationId} onChange={(event) => set({ designationId: event.target.value })} required><option value="">Choose</option>{designations.filter((item) => !values.departmentId || item.departmentId === values.departmentId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
      <Field label="Employment type"><Select value={values.employmentType} onChange={(event) => set({ employmentType: event.target.value })}>{JOB_EMPLOYMENT_TYPES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
      <Field label="Work location"><Input value={values.location} onChange={(event) => set({ location: event.target.value })} required /></Field>
      <Field label="Openings"><Input type="number" min={1} value={values.openings} onChange={(event) => set({ openings: Number(event.target.value) })} required /></Field>
      <Field label="Experience required"><Input value={values.experience} onChange={(event) => set({ experience: event.target.value })} required /></Field>
      <Field label="Minimum qualification"><Input value={values.qualification} onChange={(event) => set({ qualification: event.target.value })} required /></Field>
      <Field label="Skills" hint="Separate skills with commas."><Input value={skills} onChange={(event) => setSkills(event.target.value)} required /></Field>
      <Field label="Application deadline"><Input type="date" value={values.deadline} onChange={(event) => set({ deadline: event.target.value })} /></Field>
      <Field label="Salary minimum" hint="Optional. Hidden on the public page."><Input type="number" min={0} value={values.salaryMin ?? ""} onChange={(event) => set({ salaryMin: event.target.value ? Number(event.target.value) : null })} /></Field>
      <Field label="Salary maximum"><Input type="number" min={0} value={values.salaryMax ?? ""} onChange={(event) => set({ salaryMax: event.target.value ? Number(event.target.value) : null })} /></Field>
      <Field label="Status"><Select value={values.status} onChange={(event) => set({ status: event.target.value })}>{VACANCY_STATUSES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
      <div className="md:col-span-2"><Field label="Job description"><Textarea value={values.description} onChange={(event) => set({ description: event.target.value })} required /></Field></div>
      <div className="md:col-span-2"><Field label="Responsibilities"><Textarea value={values.responsibilities} onChange={(event) => set({ responsibilities: event.target.value })} required /></Field></div>
      {error ? <p className="text-sm text-rose-600 md:col-span-2">{error}</p> : null}
      <Button className="md:col-span-2" disabled={pending} type="submit">{pending ? "Saving…" : "Save vacancy"}</Button>
    </form>
  );
}
