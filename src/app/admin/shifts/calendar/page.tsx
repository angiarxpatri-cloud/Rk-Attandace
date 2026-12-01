"use client";

import { useMemo, useState } from "react";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { formatCompanyDate } from "@/lib/time";
import type { Department, Employee, Shift } from "@/types";

type Day = { date: string; shiftName: string; color: string; weeklyOff: boolean; holiday: boolean; changed: boolean };
type Row = { employee: Employee; days: Day[] };

function localDate(dayOffset: number) {
  const date = new Date();
  date.setDate(date.getDate() - date.getDay() + dayOffset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function ShiftCalendarPage() {
  const [from, setFrom] = useState(() => localDate(0));
  const [to, setTo] = useState(() => localDate(6));
  const [departmentId, setDepartmentId] = useState("");
  const [shiftId, setShiftId] = useState("");
  const org = useApiData<{ departments: Department[]; shifts: Shift[] }>("/api/org");
  const query = useMemo(() => `/api/shifts/calendar?from=${from}&to=${to}&departmentId=${departmentId}&shiftId=${shiftId}`, [from, to, departmentId, shiftId]);
  const { data, error, loading } = useApiData<{ dates: string[]; rows: Row[] }>(query);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Time" title="Shift calendar" description="Daily coverage by person. A dot marks a shift change, and weekly offs and holidays stay visible." />
      <Card className="grid gap-3 p-4 md:grid-cols-4">
        <Field label="From"><Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
        <Field label="To"><Input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
        <Field label="Department"><Select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}><option value="">All</option>{org.data?.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</Select></Field>
        <Field label="Shift"><Select value={shiftId} onChange={(event) => setShiftId(event.target.value)}><option value="">All</option>{org.data?.shifts.map((shift) => <option key={shift.id} value={shift.id}>{shift.name}</option>)}</Select></Field>
      </Card>
      <Card>
        {loading ? <p className="p-6 text-sm text-muted">Loading the calendar…</p> : error ? <EmptyState title="Could not load the calendar" body={error} /> : (data?.rows.length ?? 0) === 0 ? <EmptyState title="No people in this view" body="Widen the filters or add employees." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead><tr><th className="px-4 py-3">Employee</th>{data?.dates.map((date) => <th key={date} className="px-3 py-3 font-medium">{formatCompanyDate(date)}</th>)}</tr></thead>
              <tbody>
                {data?.rows.map((row) => (
                  <tr key={row.employee.id} className="border-t border-line">
                    <td className="px-4 py-3 font-medium">{row.employee.fullName}</td>
                    {row.days.map((day) => (
                      <td key={day.date} className="px-3 py-3">
                        <span className="inline-flex items-center gap-2 rounded-full px-2 py-1 text-xs" style={{ background: `${day.color}22`, color: day.color }}>
                          {day.holiday ? "Holiday" : day.weeklyOff ? "Weekly off" : day.shiftName}
                          {day.changed ? " •" : ""}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
