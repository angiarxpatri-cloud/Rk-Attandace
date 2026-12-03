"use client";

import Link from "next/link";
import { useRef } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { postJson } from "@/lib/api";

type Enrollment = { id: string; code: string; courseTitle: string; status: string; percent: number; overdue: boolean; mandatory: boolean; dueDate: string };
type Course = { id: string; code: string; title: string; description: string; categoryName: string };

export default function MyLearningPage() {
  const mine = useApiData<{ items: Enrollment[]; available: Course[]; certificates: { id: string; code: string; courseTitle: string }[] }>("/api/training/mine");
  const requestId = useRef(crypto.randomUUID());
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Training" title="My learning" description="You can enroll only when a published course is open for self-enrollment and matches your department or designation. Progress is saved per lesson. Opening a video does not complete it." />
      {mine.error ? <p className="text-sm text-rose-600">{mine.error}</p> : null}
      <h2 className="font-semibold">Assigned and in progress</h2>
      {mine.data && mine.data.items.length === 0 ? <EmptyState title="No enrollments" body="Assigned courses and courses you enroll in appear here." /> : <ul className="space-y-2 text-sm">{(mine.data?.items ?? []).map((item) => <li key={item.id}><Link className="text-brand" href={`/employee/training/${item.id}`}>{item.code}</Link> {item.courseTitle} · {item.percent}% {item.dueDate ? `· due ${item.dueDate}` : ""} {item.overdue ? "· overdue" : ""} {item.mandatory ? "· mandatory" : ""} <StatusBadge value={item.status} /></li>)}</ul>}
      <h2 className="font-semibold">Available to enroll</h2>
      {(mine.data?.available ?? []).length === 0 ? <p className="text-sm text-muted">No published course is open for self-enrollment.</p> : (mine.data?.available ?? []).map((item) => (
        <Card key={item.id} className="space-y-2 p-4 text-sm">
          <p className="font-medium">{item.code} · {item.title}</p>
          <p>{item.categoryName || "No category"} · {item.description || "No description yet."}</p>
          <Button type="button" onClick={async () => { const saved = await postJson<{ id: string; code: string }>("/api/training/enrollments/self", { courseId: item.id, clientRequestId: requestId.current }); toast(`Enrolled ${saved.code}.`); requestId.current = crypto.randomUUID(); await mine.reload(); }}>Enroll</Button>
        </Card>
      ))}
      <h2 className="font-semibold">Certificates</h2>
      {(mine.data?.certificates ?? []).length === 0 ? <p className="text-sm text-muted">A certificate appears after the course requirements are met and it is issued.</p> : (mine.data?.certificates ?? []).map((item) => <p key={item.id} className="text-sm"><a className="text-brand" href={`/api/training/certificates/${item.id}`}>{item.code}</a> · {item.courseTitle}</p>)}
    </div>
  );
}
