"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { TrainingNav } from "@/components/training-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, StatusBadge, Textarea } from "@/components/ui";
import { postJson } from "@/lib/api";

type Course = { id: string; code: string; title: string; status: string; categoryName: string; selfEnrollment: boolean };

export default function CoursesPage() {
  const courses = useApiData<{ items: Course[] }>("/api/training/courses");
  const requestId = useRef(crypto.randomUUID());
  const [form, setForm] = useState({ title: "", description: "" });
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Training" title="Courses" description="A new course is a draft. It is not assigned to anyone, and self-enrollment stays closed until you open it." />
      <TrainingNav />
      <Card className="grid gap-3 p-4">
        <Field label="Title"><Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
        <Field label="Description"><Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field>
        {message ? <p className="text-sm text-rose-600">{message}</p> : null}
        <Button type="button" onClick={async () => { setMessage(""); try { const saved = await postJson<{ id: string; code: string }>("/api/training/courses", { ...form, clientRequestId: requestId.current }); toast(`Draft ${saved.code} saved.`); requestId.current = crypto.randomUUID(); await courses.reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save the course."); } }}>Save draft</Button>
      </Card>
      {courses.error ? <p className="text-sm text-rose-600">{courses.error}</p> : null}
      {courses.data && courses.data.items.length === 0 ? <EmptyState title="No courses" body="A saved draft appears here." /> : <ul className="space-y-2 text-sm">{(courses.data?.items ?? []).map((item) => <li key={item.id}><Link className="text-brand" href={`/admin/training/courses/${item.id}`}>{item.code}</Link> {item.title} · {item.categoryName || "No category"} · self-enrollment {item.selfEnrollment ? "open" : "closed"} <StatusBadge value={item.status} /></li>)}</ul>}
    </div>
  );
}
