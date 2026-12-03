"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { documentFileProblem } from "@/lib/document-file";
import { APPLICATION_SOURCES } from "@/lib/recruitment";

type Job = { id: string; title: string; departmentName: string; designationName: string; location: string; employmentType: string; openings: number; experience: string; qualification: string; skills: string[]; description: string; responsibilities: string; deadline: string };

export default function CareerDetailPage() {
  const id = String(useParams().id || "");
  const { data, error, loading } = useApiData<Job>(id ? `/api/careers/${id}` : null);
  const [done, setDone] = useState<{ applicationCode: string; candidateCode: string } | null>(null);
  const [message, setMessage] = useState("");
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <Link className="text-sm text-brand" href="/careers">All vacancies</Link>
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading vacancy…</p> : null}
      {data ? (
        <>
          <PageHeader eyebrow={data.departmentName} title={data.title} description={`${data.designationName} · ${data.location} · ${data.employmentType.replaceAll("_", " ")} · ${data.openings} opening${data.openings === 1 ? "" : "s"}${data.deadline ? ` · Apply by ${data.deadline}` : ""}`} />
          <Card className="space-y-3 p-5 text-sm"><p>{data.description}</p><p>{data.responsibilities}</p><p>Experience: {data.experience}. Qualification: {data.qualification}.</p><p>Skills: {data.skills.join(", ")}</p></Card>
          {done ? <Card className="p-5"><h2 className="font-semibold">Application received</h2><p className="mt-2 text-sm">Reference {done.applicationCode}. Candidate {done.candidateCode}. Keep this reference. It does not include information about other candidates.</p></Card> : (
            <Card className="p-5">
              <form className="grid gap-3" onSubmit={async (event) => {
                event.preventDefault();
                setMessage("");
                const form = new FormData(event.currentTarget);
                const resume = form.get("resume");
                if (!(resume instanceof File)) return;
                const problem = documentFileProblem(resume);
                if (problem) { setMessage(problem); return; }
                try {
                  setDone(await api(`/api/careers/${id}/apply`, { method: "POST", body: form }));
                } catch (err) {
                  setMessage(err instanceof Error ? err.message : "The application was not submitted.");
                }
              }}>
                <Field label="Full name"><Input name="fullName" required /></Field>
                <Field label="Email"><Input name="email" type="email" required /></Field>
                <Field label="Mobile"><Input name="mobile" type="tel" inputMode="tel" required /></Field>
                <Field label="Current location"><Input name="location" required /></Field>
                <Field label="Total experience"><Input name="totalExperience" required /></Field>
                <Field label="Relevant experience"><Input name="relevantExperience" required /></Field>
                <Field label="Current CTC"><Input name="currentCtc" /></Field>
                <Field label="Expected CTC"><Input name="expectedCtc" /></Field>
                <Field label="Notice period"><Input name="noticePeriod" required /></Field>
                <Field label="Current employer"><Input name="currentEmployer" /></Field>
                <Field label="Highest qualification"><Input name="qualification" required /></Field>
                <Field label="Skills" hint="Separate skills with commas."><Input name="skills" required /></Field>
                <Field label="Resume" hint="PDF, JPG, PNG, or WebP up to 5 MB."><Input name="resume" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required /></Field>
                <Field label="Cover letter"><Textarea name="coverLetter" /></Field>
                <Field label="LinkedIn"><Input name="linkedin" type="url" /></Field>
                <Field label="Portfolio"><Input name="portfolio" type="url" /></Field>
                <Field label="Where did you hear about this role?"><Select name="source" defaultValue="website">{APPLICATION_SOURCES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
                {message ? <p className="text-sm text-rose-600">{message}</p> : null}
                <Button type="submit">Submit application</Button>
              </form>
            </Card>
          )}
        </>
      ) : null}
    </main>
  );
}
