"use client";

import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TrainingNav } from "@/components/training-nav";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";

type Summary = {
  courses: number; activeCourses: number; draftCourses: number; publishedCourses: number; enrolled: number; learning: number; completed: number; pending: number; overdue: number;
  averageCompletion: number | null; averageScore: number | null; certificates: number;
  months: { name: string; enrolled: number; completed: number }[]; departments: { name: string; percent: number }[]; courseEnrollment: { name: string; count: number }[]; statuses: { name: string; count: number }[];
};

const TILES = [["courses", "Programs"], ["activeCourses", "Active courses"], ["draftCourses", "Drafts"], ["publishedCourses", "Published"], ["enrolled", "Enrolled"], ["learning", "Learning now"], ["completed", "Completed"], ["pending", "Pending"], ["overdue", "Overdue"], ["certificates", "Certificates"]] as const;

export default function TrainingDashboard() {
  const [filters, setFilters] = useState({ from: "", to: "", status: "" });
  const query = new URLSearchParams(filters).toString();
  const { data, error, loading } = useApiData<Summary>(`/api/training/summary?${query}`);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Training" title="Learning dashboard" description="Counts come from stored courses and enrollments. A course is mandatory only after an assignment says so. Average score stays blank until a graded attempt exists." actions={<Link className="text-sm font-medium text-brand" href="/admin/training/courses">Courses</Link>} />
      <TrainingNav />
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="From"><Input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></Field>
        <Field label="To"><Input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></Field>
        <Field label="Enrollment status"><Select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All</option>{["enrolled", "in_progress", "completed"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
      </div>
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading training records…</p> : null}
      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{TILES.map(([key, label]) => <Card key={key} className="p-4"><p className="text-sm text-muted">{label}</p><p className="mt-1 text-2xl font-semibold">{data[key]}</p></Card>)}</div>
          <Card className="p-4 text-sm">Average completion: {data.averageCompletion === null ? "No enrollments yet." : `${data.averageCompletion}%`} · Average assessment score: {data.averageScore === null ? "No graded attempts yet." : `${data.averageScore}%`}</Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Chart title="Monthly enrollment" data={data.months} dataKey="enrolled" />
            <Chart title="Monthly completion" data={data.months} dataKey="completed" />
            <Chart title="Department completion" data={data.departments} dataKey="percent" />
            <Chart title="Course enrollment" data={data.courseEnrollment} dataKey="count" />
            <Chart title="Enrollment status" data={data.statuses} dataKey="count" />
          </div>
        </>
      ) : null}
    </div>
  );
}

function Chart({ title, data, dataKey }: { title: string; data: { name: string }[]; dataKey: string }) {
  return (
    <Card className="p-4">
      <h2 className="font-semibold">{title}</h2>
      {data.length === 0 ? <EmptyState title="No data" body="This chart fills in from stored enrollments." /> : (
        <div className="mt-3 h-52"><ResponsiveContainer width="100%" height="100%"><BarChart data={data}><CartesianGrid strokeDasharray="3 3" stroke="#334155" /><XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 11 }} /><YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} /><Tooltip /><Bar dataKey={dataKey} fill="#6366f1" radius={4} /></BarChart></ResponsiveContainer></div>
      )}
    </Card>
  );
}
