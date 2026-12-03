"use client";

import Link from "next/link";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui";

type Review = { id: string; employeeName: string; cycleName: string; selfStatus: string; managerStatus: string; hrStatus: string; finalRatingLabel: string };
type Goal = { id: string; title: string; progress: number; status: string; dueDate: string };
type Plan = { id: string; planType: string; objective: string; status: string; progress: number; endDate: string };

export default function EmployeePerformancePage() {
  const mine = useApiData<{ items: Review[] }>("/api/performance/reviews?scope=mine");
  const team = useApiData<{ items: Review[] }>("/api/performance/reviews?scope=team");
  const goals = useApiData<{ items: Goal[] }>("/api/performance/goals");
  const plans = useApiData<{ items: Plan[] }>("/api/performance/plans");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Performance" title="My performance" description="You can see your own goals and assessments. Manager feedback appears after HR finalizes the appraisal. HR comments and salary stay hidden unless the saved policy says otherwise." />
      {mine.error ? <p className="text-sm text-rose-600">{mine.error}</p> : null}
      <section>
        <h2 className="font-semibold">My review cycles</h2>
        {mine.data && mine.data.items.length === 0 ? <EmptyState title="No review assigned" body="An appraisal appears here when HR activates a cycle that includes you." /> : (
          <div className="mt-3 grid gap-3">{(mine.data?.items ?? []).map((item) => <Card key={item.id} className="p-4"><Link className="font-medium text-brand" href={`/employee/performance/${item.id}`}>{item.cycleName}</Link><div className="mt-2 flex flex-wrap gap-2"><StatusBadge value={item.selfStatus} /><StatusBadge value={item.hrStatus} />{item.finalRatingLabel ? <span className="text-sm">{item.finalRatingLabel}</span> : null}</div></Card>)}</div>
        )}
      </section>
      <section>
        <h2 className="font-semibold">Goals</h2>
        {(goals.data?.items ?? []).length === 0 ? <p className="mt-2 text-sm text-muted">No goals assigned.</p> : <ul className="mt-2 space-y-2 text-sm">{goals.data?.items.map((item) => <li key={item.id}>{item.title} · {item.progress}% · due {item.dueDate}</li>)}</ul>}
      </section>
      <section>
        <h2 className="font-semibold">Reviews assigned to me</h2>
        {(team.data?.items ?? []).length === 0 ? <p className="mt-2 text-sm text-muted">You have no direct-report appraisals. A reporting manager is taken from the employee record.</p> : (
          <ul className="mt-2 space-y-2 text-sm">{team.data?.items.map((item) => <li key={item.id}><Link className="text-brand" href={`/employee/performance/${item.id}`}>{item.employeeName}</Link> · {item.cycleName} · {item.managerStatus.replaceAll("_", " ")}</li>)}</ul>
        )}
      </section>
      <section>
        <h2 className="font-semibold">Development plans</h2>
        {(plans.data?.items ?? []).length === 0 ? <p className="mt-2 text-sm text-muted">No plan is shared with you.</p> : <ul className="mt-2 space-y-2 text-sm">{plans.data?.items.map((item) => <li key={item.id}>{item.planType} · {item.objective} · {item.progress}% · ends {item.endDate}</li>)}</ul>}
      </section>
    </div>
  );
}
