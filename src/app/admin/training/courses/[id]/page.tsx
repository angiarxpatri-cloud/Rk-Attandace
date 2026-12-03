"use client";

import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { TrainingNav } from "@/components/training-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Lesson = { id: string; title: string; kind: string; published: boolean; fileId: string; externalUrl: string; durationSeconds: number | null };
type Module = { id: string; title: string; published: boolean; lessons: Lesson[] };
type Payload = { course: { id: string; code: string; title: string; status: string; description: string; selfEnrollment: boolean; certificateEligible: boolean; modules: Module[]; lessonCount: number }; assessments: { id: string; title: string; status: string; passingScore: number | null; questionCount: number }[] };

export default function CourseBuilderPage() {
  const params = useParams<{ id: string }>();
  const { data, error, reload } = useApiData<Payload>(params.id ? `/api/training/courses/${params.id}` : null);
  const requestId = useRef(crypto.randomUUID());
  const [moduleTitle, setModuleTitle] = useState("");
  const [lesson, setLesson] = useState({ moduleId: "", title: "", kind: "text", body: "", externalUrl: "" });
  const [enroll, setEnroll] = useState({ employeeIds: "", departmentId: "", dueDate: "", mandatory: false });
  const [assessment, setAssessment] = useState({ title: "", prompt: "", correct: "Yes", wrong: "No", passingScore: "" });
  const [message, setMessage] = useState("");
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading course…</p>;
  const course = data.course;
  return (
    <div className="space-y-6">
      <TrainingNav />
      <PageHeader eyebrow={course.code} title={course.title} description={`${course.lessonCount} published lessons. Publishing requires one published lesson. A certificate is issued only when certificate eligibility is turned on and the requirements are met.`} />
      <div className="flex flex-wrap gap-2"><StatusBadge value={course.status} /><span className="text-sm text-muted">Self-enrollment {course.selfEnrollment ? "open" : "closed"} · Certificate {course.certificateEligible ? "enabled" : "off"}</span></div>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={async () => { await postJson(`/api/training/courses/${course.id}/status`, { status: "published" }); toast("Course published."); await reload(); }}>Publish</Button>
        <Button type="button" onClick={async () => { await postJson(`/api/training/courses/${course.id}/status`, { status: "draft" }); toast("Course unpublished."); await reload(); }}>Unpublish</Button>
        <Button type="button" onClick={async () => { await postJson(`/api/training/courses/${course.id}/status`, { status: "archived" }); toast("Course archived."); await reload(); }}>Archive</Button>
        <Button type="button" onClick={async () => { const copy = await postJson<{ code: string }>(`/api/training/courses/${course.id}/duplicate`, {}); toast(`Draft ${copy.code} created. Files were not copied.`); }}>Duplicate</Button>
      </div>
      <Card className="space-y-3 p-4">
        <Field label="Module title"><Input value={moduleTitle} onChange={(event) => setModuleTitle(event.target.value)} /></Field>
        <Button type="button" onClick={async () => { setMessage(""); try { await postJson(`/api/training/courses/${course.id}/modules`, { title: moduleTitle, summary: "", published: true }); setModuleTitle(""); toast("Module saved."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save the module."); } }}>Add module</Button>
        {course.modules.map((item) => (
          <div key={item.id} className="border-t border-line pt-3 text-sm">
            <p className="font-medium">{item.title} <StatusBadge value={item.published ? "published" : "draft"} /></p>
            <ul className="mt-1 space-y-1">{item.lessons.map((row) => <li key={row.id}>{row.title} · {row.kind} {row.durationSeconds ? `· ${row.durationSeconds}s` : ""} {row.externalUrl ? "· external link" : ""} {row.fileId ? "· file attached" : ""}</li>)}</ul>
            {course.status === "draft" ? <Button type="button" onClick={async () => { await api(`/api/training/courses/${course.id}/modules/${item.id}`, { method: "DELETE" }); toast("Module deleted."); await reload(); }}>Delete module</Button> : null}
          </div>
        ))}
      </Card>
      <Card className="grid gap-3 p-4">
        <Field label="Module"><Select value={lesson.moduleId} onChange={(event) => setLesson({ ...lesson, moduleId: event.target.value })}><option value="">Choose</option>{course.modules.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</Select></Field>
        <Field label="Lesson"><Input value={lesson.title} onChange={(event) => setLesson({ ...lesson, title: event.target.value })} /></Field>
        <Field label="Kind"><Select value={lesson.kind} onChange={(event) => setLesson({ ...lesson, kind: event.target.value })}>{["text", "pdf", "image", "video", "link"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="Text or notes"><Textarea value={lesson.body} onChange={(event) => setLesson({ ...lesson, body: event.target.value })} /></Field>
        <Field label="External https link" hint="Used for a link lesson or an external video. Playback on another site is controlled by that site."><Input value={lesson.externalUrl} onChange={(event) => setLesson({ ...lesson, externalUrl: event.target.value })} /></Field>
        <Button type="button" onClick={async () => { setMessage(""); try { await postJson(`/api/training/courses/${course.id}/lessons`, { ...lesson, published: true, durationSeconds: null }); toast("Lesson saved."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save the lesson."); } }}>Add lesson</Button>
      </Card>
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Enrollment</h2>
        <p className="text-sm text-muted md:col-span-2">People are enrolled only from this action. Duplicate active enrollments are skipped. Prerequisite courses must already be completed.</p>
        <Field label="Employee ids" hint="Comma-separated. Leave blank when using a department."><Input value={enroll.employeeIds} onChange={(event) => setEnroll({ ...enroll, employeeIds: event.target.value })} /></Field>
        <Field label="Department id"><Input value={enroll.departmentId} onChange={(event) => setEnroll({ ...enroll, departmentId: event.target.value })} /></Field>
        <Field label="Due date"><Input type="date" value={enroll.dueDate} onChange={(event) => setEnroll({ ...enroll, dueDate: event.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enroll.mandatory} onChange={(event) => setEnroll({ ...enroll, mandatory: event.target.checked })} /> Mandatory assignment</label>
        <Button type="button" onClick={async () => { setMessage(""); try { const result = await postJson<{ enrolled: number; skippedDuplicate: number }>(`/api/training/enrollments`, { courseId: course.id, employeeIds: enroll.employeeIds.split(",").map((item) => item.trim()).filter(Boolean), departmentId: enroll.departmentId, dueDate: enroll.dueDate, mandatory: enroll.mandatory, clientRequestId: requestId.current }); toast(`${result.enrolled} enrolled. ${result.skippedDuplicate} already enrolled.`); requestId.current = crypto.randomUUID(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not enroll."); } }}>Enroll</Button>
      </Card>
      <Card className="grid gap-3 p-4">
        <h2 className="font-semibold">Assessment</h2>
        <p className="text-sm text-muted">This saves a draft with one single-choice question. Leave the passing score blank and no pass mark is applied. Correct answers are stored for HR and are not sent to the learner before submission.</p>
        <Field label="Title"><Input value={assessment.title} onChange={(event) => setAssessment({ ...assessment, title: event.target.value })} /></Field>
        <Field label="Question"><Input value={assessment.prompt} onChange={(event) => setAssessment({ ...assessment, prompt: event.target.value })} /></Field>
        <Field label="Correct option"><Input value={assessment.correct} onChange={(event) => setAssessment({ ...assessment, correct: event.target.value })} /></Field>
        <Field label="Other option"><Input value={assessment.wrong} onChange={(event) => setAssessment({ ...assessment, wrong: event.target.value })} /></Field>
        <Field label="Passing percent" hint="Optional."><Input value={assessment.passingScore} onChange={(event) => setAssessment({ ...assessment, passingScore: event.target.value })} /></Field>
        <Button type="button" onClick={async () => { setMessage(""); try { const correctId = crypto.randomUUID(); const wrongId = crypto.randomUUID(); await postJson(`/api/training/courses/${course.id}/assessments`, { title: assessment.title, passingScore: assessment.passingScore === "" ? null : Number(assessment.passingScore), attemptLimit: null, timeLimitMinutes: null, randomize: false, revealAnswers: false, status: "draft", questions: [{ kind: "single", prompt: assessment.prompt, marks: 1, options: [{ id: correctId, text: assessment.correct }, { id: wrongId, text: assessment.wrong }], correctOptionIds: [correctId] }] }); toast("Assessment draft saved."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save the assessment."); } }}>Save assessment draft</Button>
        {data.assessments.length === 0 ? <p className="text-sm text-muted">No assessment yet.</p> : data.assessments.map((item) => <p key={item.id} className="text-sm">{item.title} · {item.questionCount} questions · passing {item.passingScore ?? "not set"} <StatusBadge value={item.status} /></p>)}
      </Card>
    </div>
  );
}
