"use client";

import { useState } from "react";
import { toast } from "sonner";
import { RecruitmentNav } from "@/components/recruitment-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { patchJson, postJson } from "@/lib/api";
import { INTERVIEW_TYPES } from "@/lib/recruitment";

type Interview = { id: string; code: string; candidateName: string; jobTitle: string; applicationId: string; round: string; type: string; date: string; startTime: string; endTime: string; status: string; interviewerNames: string[]; meetingUrl: string; location: string };
type Application = { id: string; fullName: string; jobTitle: string };
type Recruiter = { id: string; name: string };

export default function InterviewsPage() {
  const interviews = useApiData<{ items: Interview[] }>("/api/recruitment/interviews");
  const applications = useApiData<{ items: Application[] }>("/api/recruitment/applications?pageSize=100");
  const team = useApiData<{ items: Recruiter[] }>("/api/recruitment/team");
  const [feedbackFor, setFeedbackFor] = useState("");
  async function schedule(form: FormData) {
    const interviewerIds = form.getAll("interviewerIds").map(String);
    await postJson("/api/recruitment/interviews", {
      applicationId: String(form.get("applicationId")),
      round: String(form.get("round")),
      type: String(form.get("type")),
      date: String(form.get("date")),
      startTime: String(form.get("startTime")),
      endTime: String(form.get("endTime")),
      interviewerIds,
      meetingUrl: String(form.get("meetingUrl") || ""),
      location: String(form.get("location") || ""),
      instructions: String(form.get("instructions") || ""),
      notes: String(form.get("notes") || ""),
    });
    toast.success("Interview scheduled");
    interviews.reload();
  }
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hiring" title="Interviews" description="Scheduling an interview moves an open application to Interview. A second active interview for the same candidate, round, and time is rejected." />
      <RecruitmentNav />
      <Card className="p-5">
        <form className="grid gap-3 md:grid-cols-2" onSubmit={async (event) => { event.preventDefault(); try { await schedule(new FormData(event.currentTarget)); event.currentTarget.reset(); } catch (err) { toast.error(err instanceof Error ? err.message : "Could not schedule."); } }}>
          <Field label="Candidate"><Select name="applicationId" required defaultValue=""><option value="">Choose</option>{applications.data?.items.map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.jobTitle}</option>)}</Select></Field>
          <Field label="Round"><Input name="round" required placeholder="Round 1" /></Field>
          <Field label="Type"><Select name="type" defaultValue="hr">{INTERVIEW_TYPES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
          <Field label="Date"><Input name="date" type="date" required /></Field>
          <Field label="Start"><Input name="startTime" type="time" required /></Field>
          <Field label="End"><Input name="endTime" type="time" required /></Field>
          <Field label="Interviewers"><Select name="interviewerIds" multiple required className="h-28">{team.data?.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          <Field label="Location"><Input name="location" /></Field>
          <Field label="Meeting URL"><Input name="meetingUrl" type="url" /></Field>
          <div className="md:col-span-2"><Field label="Instructions"><Textarea name="instructions" /></Field></div>
          <div className="md:col-span-2"><Field label="Internal notes"><Textarea name="notes" /></Field></div>
          <Button className="md:col-span-2" type="submit">Schedule interview</Button>
        </form>
      </Card>
      <div className="grid gap-3">
        {interviews.data?.items.map((item) => (
          <Card key={item.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><p className="font-medium">{item.candidateName} · {item.round}</p><p className="text-sm text-muted">{item.date} {item.startTime}–{item.endTime} · {item.type.replaceAll("_", " ")} · {item.interviewerNames.join(", ")}</p></div>
              <Select aria-label="Interview status" value={item.status} onChange={async (event) => { await patchJson(`/api/recruitment/interviews/${item.id}`, { status: event.target.value }); toast.success("Interview updated"); interviews.reload(); }}>
                {["scheduled", "completed", "rescheduled", "cancelled", "no_show"].map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}
              </Select>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setFeedbackFor(feedbackFor === item.id ? "" : item.id)}>Add feedback</Button>
            {feedbackFor === item.id ? (
              <form className="grid gap-3 md:grid-cols-2" onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const number = (name: string) => Number(form.get(name));
                try {
                  await postJson(`/api/recruitment/interviews/${item.id}/feedback`, { technical: number("technical"), communication: number("communication"), problemSolving: number("problemSolving"), experience: number("experience"), suitability: number("suitability"), overall: number("overall"), strengths: String(form.get("strengths")), improvements: String(form.get("improvements")), comments: String(form.get("comments") || ""), recommendation: String(form.get("recommendation")) });
                  toast.success("Feedback saved");
                  setFeedbackFor("");
                } catch (err) { toast.error(err instanceof Error ? err.message : "Feedback was not saved."); }
              }}>
                {["technical", "communication", "problemSolving", "experience", "suitability", "overall"].map((name) => <Field key={name} label={name.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}><Input name={name} type="number" min={1} max={5} required defaultValue={3} /></Field>)}
                <Field label="Recommendation"><Select name="recommendation" defaultValue="hold"><option value="strong_hire">Strong hire</option><option value="hire">Hire</option><option value="hold">Hold</option><option value="reject">Reject</option></Select></Field>
                <div className="md:col-span-2"><Field label="Strengths"><Textarea name="strengths" required /></Field></div>
                <div className="md:col-span-2"><Field label="Areas of improvement"><Textarea name="improvements" required /></Field></div>
                <div className="md:col-span-2"><Field label="Comments"><Textarea name="comments" /></Field></div>
                <Button type="submit">Submit feedback</Button>
              </form>
            ) : null}
          </Card>
        ))}
      </div>
    </div>
  );
}
