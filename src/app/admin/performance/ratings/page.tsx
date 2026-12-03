"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PerformanceNav } from "@/components/performance-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { EXAMPLE_RATINGS, type RatingLevel } from "@/lib/performance";

type Policy = {
  configured: boolean;
  ratings: RatingLevel[];
  scoringMethod: "unconfigured" | "competency_average" | "weighted_goals";
  weightageTotal: number | null;
  shareHrComments: boolean;
  allowSelfManagerReview: boolean;
  sharePipWithEmployee: boolean;
};

export default function RatingsPage() {
  const { data, error, reload } = useApiData<Policy>("/api/performance/policy");
  const [draft, setDraft] = useState<Policy | null>(null);
  const [message, setMessage] = useState("");
  const policy = draft ?? data;
  const ratings = policy && policy.ratings.length >= 2 ? policy.ratings : [{ score: 1, label: "", description: "" }, { score: 2, label: "", description: "" }];
  const method = policy?.scoringMethod ?? "unconfigured";
  const weightage = policy?.weightageTotal == null ? "" : String(policy.weightageTotal);
  const shareHrComments = policy?.shareHrComments ?? false;
  const allowSelf = policy?.allowSelfManagerReview ?? false;
  const sharePip = policy?.sharePipWithEmployee ?? false;

  function update(next: Partial<Policy>, weightageText?: string) {
    const base: Policy = policy ?? { configured: false, ratings, scoringMethod: method, weightageTotal: null, shareHrComments, allowSelfManagerReview: allowSelf, sharePipWithEmployee: sharePip };
    const weightageTotal = weightageText === undefined ? base.weightageTotal : weightageText === "" ? null : Number(weightageText);
    setDraft({ ...base, ...next, weightageTotal });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    try {
      await api("/api/performance/policy", { method: "PUT", body: JSON.stringify({ ratings, scoringMethod: method, weightageTotal: weightage === "" ? null : Number(weightage), shareHrComments, allowSelfManagerReview: allowSelf, sharePipWithEmployee: sharePip }) });
      toast("Review policy saved.");
      setDraft(null);
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not save the policy.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Performance" title="Rating configuration" description="Scores are calculated only after this policy is saved. Competency average uses communication, teamwork, technical competency, and problem solving. Weighted goals use goal ratings and the total weightage entered here. Attendance is never added automatically." />
      <PerformanceNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {!data?.configured ? <Card className="p-4 text-sm">No rating scale is saved. Appraisals can be collected, and the overall score stays blank.</Card> : null}
      <form className="space-y-4" onSubmit={save}>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => update({ ratings: EXAMPLE_RATINGS.map((item) => ({ ...item })) })}>Use the example 5-level scale</Button>
          <Button type="button" onClick={() => update({ ratings: [...ratings, { score: ratings.length + 1, label: "", description: "" }] })}>Add level</Button>
        </div>
        {ratings.map((level, index) => (
          <Card key={index} className="grid gap-3 p-4 md:grid-cols-3">
            <Field label="Score"><Input type="number" value={level.score} onChange={(event) => update({ ratings: ratings.map((item, itemIndex) => itemIndex === index ? { ...item, score: Number(event.target.value) } : item) })} required /></Field>
            <Field label="Label"><Input value={level.label} onChange={(event) => update({ ratings: ratings.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item) })} required /></Field>
            <Field label="Description"><Textarea value={level.description} onChange={(event) => update({ ratings: ratings.map((item, itemIndex) => itemIndex === index ? { ...item, description: event.target.value } : item) })} /></Field>
          </Card>
        ))}
        <Card className="grid gap-3 p-4 md:grid-cols-2">
          <Field label="Scoring method"><Select value={method} onChange={(event) => update({ scoringMethod: event.target.value as Policy["scoringMethod"] })}><option value="unconfigured">Do not calculate an overall score</option><option value="competency_average">Average of four competencies</option><option value="weighted_goals">Weighted goal ratings</option></Select></Field>
          <Field label="Required weightage total" hint="Leave blank unless weighted scoring is selected."><Input type="number" min={1} value={weightage} onChange={(event) => update({}, event.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={shareHrComments} onChange={(event) => update({ shareHrComments: event.target.checked })} />Show HR comments to the employee after finalizing</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allowSelf} onChange={(event) => update({ allowSelfManagerReview: event.target.checked })} />Allow a person to review their own appraisal</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sharePip} onChange={(event) => update({ sharePipWithEmployee: event.target.checked })} />Show PIP details to the employee</label>
        </Card>
        {message ? <p className="text-sm text-rose-600">{message}</p> : null}
        <Button type="submit">Save review policy</Button>
      </form>
    </div>
  );
}
