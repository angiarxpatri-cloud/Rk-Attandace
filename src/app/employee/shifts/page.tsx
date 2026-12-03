"use client";

import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Skeleton } from "@/components/ui";
import { scheduledMinutes } from "@/lib/attendance-calc";
import type { Shift } from "@/types";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function EmployeeShiftsPage() {
  const { data, error, loading } = useApiData<{ shift: Shift | null; employee: { fullName: string; employeeCode: string }; upcomingShift?: { date: string; name: string; startTime: string; endTime: string } | null }>("/api/portal/home");
  if (loading) return <div className="space-y-3"><Skeleton className="h-8 w-40" /><Skeleton className="h-40 w-full" /></div>;
  if (error) return <EmptyState title="Shift unavailable" body={error} />;
  if (!data?.shift) return <EmptyState title="No shift assigned" body="HR has not assigned a shift to this profile yet." />;
  const shift = data.shift;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Assigned shift</h1>
        <p className="text-sm text-muted">{data.employee.fullName} · {data.employee.employeeCode}</p>
      </div>
      <Card className="p-5">
        <p className="text-sm text-muted">{shift.code}</p>
        <h2 className="mt-1 text-xl font-semibold">{shift.name}</h2>
        <p className="mt-3 text-lg">{shift.startTime} – {shift.endTime}{shift.endTime <= shift.startTime ? " next day" : ""}</p>
        <p className="mt-2 text-sm text-muted">Grace {shift.graceMinutes} minutes · Break {shift.breakMinutes} minutes · {Math.floor(scheduledMinutes(shift) / 60)}h {String(scheduledMinutes(shift) % 60).padStart(2, "0")}m after break</p>
        <p className="mt-4 text-sm">Weekly off: {shift.weeklyOff.length ? shift.weeklyOff.map((day) => DAYS[day]).join(", ") : "None"}</p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {DAYS.map((day, index) => {
            const off = shift.weeklyOff.includes(index) || !shift.workingDays.includes(index);
            return <div key={day} className={`rounded-xl border border-line px-3 py-2 text-sm ${off ? "bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200"}`}><p className="font-medium">{day.slice(0, 3)}</p><p>{off ? "Off" : `${shift.startTime}–${shift.endTime}`}</p></div>;
          })}
        </div>
        {data.upcomingShift ? <p className="mt-4 text-sm">Upcoming change: {data.upcomingShift.name}, {data.upcomingShift.startTime}–{data.upcomingShift.endTime}, from {data.upcomingShift.date}.</p> : <p className="mt-4 text-sm text-muted">No later shift change is scheduled.</p>}
      </Card>
    </div>
  );
}
