"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { RecruitmentNav } from "@/components/recruitment-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import { documentFileProblem } from "@/lib/document-file";
import { RECRUITMENT_DOCUMENT_KINDS } from "@/lib/recruitment";

type Detail = {
  application: { id: string; code: string; fullName: string; email: string; mobile: string; location: string; jobTitle: string; status: string; source: string; totalExperience: string; relevantExperience: string; currentCtc: string; expectedCtc: string; noticePeriod: string; currentEmployer: string; qualification: string; skills: string[]; coverLetter: string; linkedin: string; portfolio: string; assignedRecruiterId: string; employeeId: string; stageHistory: { from: string; to: string; byName: string; at: string }[]; notes: { id: string; body: string; authorName: string; at: string }[] };
  interviews: { id: string; round: string; date: string; startTime: string; status: string; type: string }[];
  feedback: { id: string; interviewerName: string; recommendation: string; overall: number; strengths: string; improvements: string; comments: string }[];
  offers: { id: string; code: string; status: string; ctc: number; joiningDate: string }[];
  documents: { id: string; name: string; kind: string; uploadedByName: string }[];
};

const MOVES = ["under_review", "shortlisted", "interview_scheduled", "selected", "offer_released", "rejected", "withdrawn", "offer_declined"];

export default function CandidateDetailPage() {
  const id = String(useParams().id || "");
  const { data, error, loading, reload } = useApiData<Detail>(id ? `/api/recruitment/applications/${id}` : null);
  const team = useApiData<{ items: { id: string; name: string }[] }>("/api/recruitment/team");
  const [note, setNote] = useState("");
  const [kind, setKind] = useState("education");
  const application = data?.application;
  async function move(status: string) {
    try {
      await postJson(`/api/recruitment/applications/${id}/stage`, { status });
      toast.success("Stage saved");
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The stage was not changed.");
    }
  }
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hiring" title={application?.fullName || "Candidate"} description={application ? `${application.code} · ${application.jobTitle}` : ""} actions={application ? <Link href={`/admin/employees/new?application=${id}`}><Button>Convert to Employee</Button></Link> : null} />
      <RecruitmentNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading application…</p> : null}
      {application ? (
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <div className="space-y-4">
            <Card className="space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-2"><StatusBadge value={application.status} /><span className="text-sm capitalize text-muted">{application.source.replaceAll("_", " ")}</span></div>
              <p className="text-sm">{application.email} · {application.mobile} · {application.location}</p>
              <p className="text-sm">Experience {application.totalExperience} total, {application.relevantExperience} relevant. Notice {application.noticePeriod}.</p>
              <p className="text-sm">Current CTC {application.currentCtc || "—"} · Expected CTC {application.expectedCtc || "—"} · {application.currentEmployer || "No current employer listed"}</p>
              <p className="text-sm">{application.qualification} · {application.skills.join(", ")}</p>
              {application.coverLetter ? <p className="text-sm text-muted">{application.coverLetter}</p> : null}
              <div className="flex flex-wrap gap-2">{application.linkedin ? <a className="text-sm text-brand" href={application.linkedin}>LinkedIn</a> : null}{application.portfolio ? <a className="text-sm text-brand" href={application.portfolio}>Portfolio</a> : null}</div>
              <div className="flex flex-wrap gap-2">{MOVES.map((status) => <Button key={status} size="sm" variant="secondary" onClick={() => move(status)}>{status.replaceAll("_", " ")}</Button>)}</div>
            </Card>
            <Card className="p-5">
              <h2 className="font-semibold">Documents</h2>
              <ul className="mt-3 space-y-2 text-sm">{data.documents.map((item) => <li key={item.id} className="flex justify-between gap-3"><span>{item.name} · {item.kind.replaceAll("_", " ")}</span><button className="text-brand" onClick={async () => { const file = await api<{ url: string }>(`/api/recruitment/documents/${item.id}`); window.open(file.url, "_blank", "noopener"); }}>Open</button></li>)}</ul>
              <form className="mt-4 flex flex-col gap-3 sm:flex-row" onSubmit={async (event) => {
                event.preventDefault();
                const file = new FormData(event.currentTarget).get("file");
                if (!(file instanceof File)) return;
                const problem = documentFileProblem(file);
                if (problem) { toast.error(problem); return; }
                const body = new FormData();
                body.set("file", file);
                body.set("kind", kind);
                await api(`/api/recruitment/applications/${id}/documents`, { method: "POST", body });
                toast.success("Document stored");
                reload();
              }}>
                <Select value={kind} onChange={(event) => setKind(event.target.value)} aria-label="Document type">{RECRUITMENT_DOCUMENT_KINDS.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select>
                <Input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required />
                <Button type="submit" variant="secondary">Upload</Button>
              </form>
            </Card>
            <Card className="p-5">
              <h2 className="font-semibold">Internal notes</h2>
              <ul className="mt-3 space-y-2 text-sm">{application.notes.map((item) => <li key={item.id}><span className="font-medium">{item.authorName}</span> · {item.body}</li>)}</ul>
              <form className="mt-3 space-y-3" onSubmit={async (event) => { event.preventDefault(); await patchJson(`/api/recruitment/applications/${id}`, { note }); setNote(""); toast.success("Note saved"); reload(); }}>
                <Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Visible to HR only" />
                <Button type="submit" variant="secondary" disabled={note.trim().length < 2}>Add note</Button>
              </form>
            </Card>
          </div>
          <div className="space-y-4">
            <Card className="space-y-3 p-5">
              <Field label="Recruiter"><Select value={application.assignedRecruiterId} onChange={async (event) => { await patchJson(`/api/recruitment/applications/${id}`, { assignedRecruiterId: event.target.value }); toast.success("Recruiter saved"); reload(); }}><option value="">Unassigned</option>{team.data?.items.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</Select></Field>
              {application.employeeId ? <Link className="text-sm text-brand" href={`/admin/employees/${application.employeeId}`}>Open employee record</Link> : <p className="text-sm text-muted">Convert is available after an offer is accepted. The employee form still has to be completed.</p>}
            </Card>
            <Card className="p-5"><h2 className="font-semibold">Stage history</h2><ul className="mt-3 space-y-2 text-sm">{application.stageHistory.map((item, index) => <li key={`${item.at}-${index}`}>{item.byName}: {(item.from || "start").replaceAll("_", " ")} → {item.to.replaceAll("_", " ")}</li>)}</ul></Card>
            <Card className="p-5"><h2 className="font-semibold">Interviews</h2><ul className="mt-3 space-y-2 text-sm">{data.interviews.map((item) => <li key={item.id}>{item.date} {item.startTime} · {item.round} · {item.status.replaceAll("_", " ")}</li>)}{!data.interviews.length ? <li className="text-muted">No interviews yet.</li> : null}</ul><Link className="mt-3 inline-block text-sm text-brand" href="/admin/recruitment/interviews">Schedule</Link></Card>
            <Card className="p-5"><h2 className="font-semibold">Feedback</h2><ul className="mt-3 space-y-2 text-sm">{data.feedback.map((item) => <li key={item.id}>{item.interviewerName}: {item.recommendation.replaceAll("_", " ")} · {item.overall}/5</li>)}{!data.feedback.length ? <li className="text-muted">No feedback yet.</li> : null}</ul></Card>
            <Card className="p-5"><h2 className="font-semibold">Offers</h2><ul className="mt-3 space-y-2 text-sm">{data.offers.map((item) => <li key={item.id}>{item.code} · {item.status.replaceAll("_", " ")} · {item.ctc}</li>)}{!data.offers.length ? <li className="text-muted">No offer yet.</li> : null}</ul></Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
