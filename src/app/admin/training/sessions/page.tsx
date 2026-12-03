"use client";

import { useState } from "react";
import { toast } from "sonner";
import { TrainingNav } from "@/components/training-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, StatusBadge } from "@/components/ui";
import { postJson } from "@/lib/api";

type Session = { id: string; code: string; title: string; date: string; startTime: string; endTime: string; location: string; status: string; participantIds: string[]; attendance: { employeeId: string; status: string; recordedBy: string }[] };

export default function SessionsPage() {
  const sessions = useApiData<{ items: Session[] }>("/api/training/sessions");
  const [form, setForm] = useState({ title: "", date: "", startTime: "", endTime: "", location: "" });
  const [attendance, setAttendance] = useState({ sessionId: "", employeeId: "", status: "present" });
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Training" title="Instructor-led sessions" description="Attendance stays blank until someone records present or absent. Registering for a session does not mark anyone present." />
      <TrainingNav />
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Title"><Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
        <Field label="Date"><Input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></Field>
        <Field label="Start"><Input type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} /></Field>
        <Field label="End"><Input type="time" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} /></Field>
        <Field label="Location"><Input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></Field>
        {message ? <p className="text-sm text-rose-600 md:col-span-2">{message}</p> : null}
        <Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/training/sessions", { ...form, courseId: "", instructorName: "", meetingLink: "", capacity: null }); toast("Session scheduled."); await sessions.reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not schedule the session."); } }}>Schedule session</Button>
      </Card>
      {sessions.data && sessions.data.items.length === 0 ? <EmptyState title="No sessions" body="Scheduled sessions appear here." /> : (sessions.data?.items ?? []).map((item) => (
        <Card key={item.id} className="space-y-2 p-4 text-sm">
          <p className="font-medium">{item.code} · {item.title} <StatusBadge value={item.status} /></p>
          <p>{item.date} {item.startTime}–{item.endTime} · {item.location || "No location"} · {item.participantIds.length} registered</p>
          <p>Attendance records: {item.attendance.length === 0 ? "none yet" : item.attendance.map((row) => `${row.status} by ${row.recordedBy}`).join(", ")}</p>
          {item.status === "scheduled" ? <Button type="button" onClick={async () => { await postJson(`/api/training/sessions/${item.id}/cancel`, {}); toast("Session cancelled."); await sessions.reload(); }}>Cancel session</Button> : null}
        </Card>
      ))}
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Field label="Session id"><Input value={attendance.sessionId} onChange={(event) => setAttendance({ ...attendance, sessionId: event.target.value })} /></Field>
        <Field label="Employee id"><Input value={attendance.employeeId} onChange={(event) => setAttendance({ ...attendance, employeeId: event.target.value })} /></Field>
        <Field label="Status"><Input value={attendance.status} onChange={(event) => setAttendance({ ...attendance, status: event.target.value })} /></Field>
        <Button type="button" onClick={async () => { await postJson(`/api/training/sessions/${attendance.sessionId}/attendance`, { employeeId: attendance.employeeId, status: attendance.status }); toast("Attendance recorded."); await sessions.reload(); }}>Record attendance</Button>
      </Card>
    </div>
  );
}
