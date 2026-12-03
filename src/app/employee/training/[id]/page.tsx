"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, PageHeader, StatusBadge } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Lesson = { id: string; title: string; kind: string; body: string; externalUrl: string; fileId: string; durationSeconds: number | null };
type Question = { id: string; kind: string; prompt: string; options: { id: string; text: string }[]; marks: number };
type Payload = { enrollment: { id: string; code: string; courseTitle: string; status: string; percent: number; completedLessonIds: string[]; positions: Record<string, number> }; course: { id: string; modules: { id: string; title: string; lessons: Lesson[] }[] }; assessments: { id: string; title: string; passingScore: number | null; questionCount: number }[] };

export default function LearningPlayerPage() {
  const params = useParams<{ id: string }>();
  const { data, error, reload } = useApiData<Payload>(params.id ? `/api/training/enrollments/${params.id}` : null);
  const [position, setPosition] = useState(0);
  const [sources, setSources] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState<{ id: string; questions: Question[] } | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading your course…</p>;
  const enrollment = data.enrollment;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={enrollment.code} title={enrollment.courseTitle} description={`${enrollment.percent}% complete. Marking a lesson complete is saved once. A saved video position is the last number this browser reported. It is not proof that the video was watched.`} />
      <StatusBadge value={enrollment.status} />
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      {data.course.modules.map((module) => (
        <Card key={module.id} className="space-y-3 p-4">
          <h2 className="font-semibold">{module.title}</h2>
          {module.lessons.map((lesson) => {
            const done = enrollment.completedLessonIds.includes(lesson.id);
            const saved = Number(enrollment.positions?.[lesson.id] ?? 0);
            return (
              <div key={lesson.id} className="border-t border-line pt-3 text-sm">
                <p className="font-medium">{lesson.title} {done ? "· complete" : ""}</p>
                {lesson.kind === "text" ? <p className="mt-1 whitespace-pre-wrap">{lesson.body}</p> : null}
                {lesson.externalUrl ? <a className="mt-1 block text-brand" href={lesson.externalUrl} target="_blank" rel="noreferrer">Open external resource</a> : null}
                {lesson.fileId && lesson.kind !== "video" ? <button className="mt-1 block text-brand" type="button" onClick={async () => { const file = await api<{ url: string }>(`/api/training/files/${lesson.fileId}`); window.open(file.url, "_blank", "noopener"); }}>Open material</button> : null}
                {lesson.kind === "video" && lesson.fileId && sources[lesson.id] ? <video className="mt-2 w-full" controls src={sources[lesson.id]} onLoadedMetadata={(event) => { if (saved > 0) event.currentTarget.currentTime = saved; }} onTimeUpdate={(event) => setPosition(Math.floor(event.currentTarget.currentTime))} /> : null}
                {lesson.kind === "video" && lesson.fileId && !sources[lesson.id] ? <Button type="button" onClick={async () => { const file = await api<{ url: string }>(`/api/training/files/${lesson.fileId}`); setSources({ ...sources, [lesson.id]: file.url }); }}>Load video</Button> : null}
                {lesson.kind === "video" ? <p className="mt-1 text-muted">Saved position {saved}s{lesson.durationSeconds ? ` · stated duration ${lesson.durationSeconds}s` : ""}. The position is whatever this browser reports. External videos stay on their own site.</p> : null}
                <div className="mt-2 flex flex-wrap gap-2">
                  {lesson.kind === "video" ? <Button type="button" onClick={async () => { await postJson(`/api/training/enrollments/${enrollment.id}/lessons/${lesson.id}/position`, { seconds: position }); toast("Position saved."); await reload(); }}>Save position</Button> : null}
                  <Button type="button" onClick={async () => { setMessage(""); try { await postJson(`/api/training/enrollments/${enrollment.id}/lessons/${lesson.id}/complete`, {}); toast(done ? "Lesson was already complete." : "Lesson complete."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save progress."); } }}>{done ? "Completed" : "Mark complete"}</Button>
                </div>
              </div>
            );
          })}
        </Card>
      ))}
      <Card className="space-y-3 p-4">
        <h2 className="font-semibold">Assessments</h2>
        <p className="text-sm text-muted">This is not a proctored exam. The timer, when one is saved, is checked from the server start time.</p>
        {(data.assessments ?? []).length === 0 ? <p className="text-sm text-muted">No published assessment.</p> : data.assessments.map((item) => <Button key={item.id} type="button" onClick={async () => { const started = await postJson<{ id: string }>(`/api/training/assessments/${item.id}/attempts`, {}); const loaded = await api<{ attempt: { id: string }; questions: Question[] }>(`/api/training/attempts/${started.id}`); setAttempt({ id: loaded.attempt.id, questions: loaded.questions }); }}>Start {item.title}</Button>)}
        {attempt ? attempt.questions.map((question) => (
          <label key={question.id} className="block text-sm">{question.prompt}
            <select className="mt-1 w-full rounded-md border border-line bg-transparent p-2" value={choices[question.id] ?? ""} onChange={(event) => setChoices({ ...choices, [question.id]: event.target.value })}>
              <option value="">Choose</option>
              {question.options.map((option) => <option key={option.id} value={option.id}>{option.text}</option>)}
            </select>
          </label>
        )) : null}
        {attempt ? <Button type="button" onClick={async () => { setMessage(""); try { const answers = Object.fromEntries(attempt.questions.map((question) => [question.id, choices[question.id] ? [choices[question.id]] : []])); await api(`/api/training/attempts/${attempt.id}`, { method: "PUT", body: JSON.stringify({ answers, shortAnswers: {} }) }); const result = await postJson<{ status: string; percent: number | null }>(`/api/training/attempts/${attempt.id}/submit`, {}); toast(result.percent === null ? `Submitted as ${result.status.replaceAll("_", " ")}.` : `Score ${result.percent}%.`); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not submit."); } }}>Submit answers</Button> : null}
      </Card>
      <Button type="button" onClick={async () => { setMessage(""); try { const result = await postJson<{ code: string }>(`/api/training/enrollments/${enrollment.id}/certificate`, {}); toast(`Certificate ${result.code} is ready.`); } catch (err) { setMessage(err instanceof Error ? err.message : "A certificate cannot be issued yet."); } }}>Issue certificate if eligible</Button>
    </div>
  );
}
