"use client";

import Link from "next/link";
import { useApiData } from "@/components/use-api";
import { Avatar, Card, EmptyState, StatusBadge } from "@/components/ui";
import { ATTENDANCE_LABELS, LEAVE_LABELS } from "@/lib/labels";
import { formatCompanyTime } from "@/lib/time";
import { formatMinutes } from "@/lib/utils";
import type { Announcement, AttendanceRecord, Employee, LeaveBalance, Shift } from "@/types";

type Home = {
  timezone: string;
  employee: Employee;
  shift: Shift | null;
  balances: LeaveBalance;
  today: AttendanceRecord | null;
  month: { present: number; late: number; halfDay: number; absent: number; leave: number; workMinutes: number; overtimeMinutes: number };
  calendar: { date: string; status: string }[];
  announcements: Announcement[];
};

export default function EmployeeDashboard() {
  const { data, error, loading } = useApiData<Home>("/api/portal/home");
  if (loading) return <p className="text-sm text-muted">Loading your day…</p>;
  if (error || !data) return <Card><EmptyState title="Portal unavailable" body={error || "Your login is not linked to an employee profile."} /></Card>;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-5 bg-gradient-to-br from-[#07111f] to-blue-800 p-6 text-white sm:flex-row sm:items-center">
          <Avatar name={data.employee.fullName} src={data.employee.photoURL} className="h-16 w-16 text-lg" />
          <div className="flex-1">
            <p className="text-sm text-blue-100">{greeting}</p>
            <h1 className="text-3xl font-semibold tracking-tight">{data.employee.fullName}</h1>
            <p className="text-sm text-blue-100">{data.employee.employeeCode} · {data.employee.designationName} · {data.shift?.name}</p>
          </div>
          <StatusBadge value={data.today?.status || "absent"} label={data.today ? ATTENDANCE_LABELS[data.today.status] : "Not punched"} />
        </div>
        <div className="grid gap-4 p-6 sm:grid-cols-4">
          <Metric label="Check in" value={formatCompanyTime(data.today?.checkInAt, data.timezone)} />
          <Metric label="Check out" value={formatCompanyTime(data.today?.checkOutAt, data.timezone)} />
          <Metric label="Worked today" value={formatMinutes(data.today?.workMinutes)} />
          <Metric label="Month hours" value={formatMinutes(data.month.workMinutes)} />
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-[1.3fr_0.7fr]">
        <Card className="p-5">
          <h2 className="font-semibold">This month</h2>
          <div className="mt-4 grid grid-cols-7 gap-2 text-center text-xs">
            {["S", "M", "T", "W", "T", "F", "S"].map((day, index) => <div key={`${day}${index}`} className="text-muted">{day}</div>)}
            {Array.from({ length: new Date(`${data.calendar[0]?.date ?? "2026-01-01"}T12:00:00Z`).getUTCDay() }).map((_, index) => <div key={index} />)}
            {data.calendar.map((day) => (
              <div key={day.date} title={day.status} className={`rounded-lg py-2 ${tone(day.status)}`}>{Number(day.date.slice(8))}</div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            <Metric label="Present" value={String(data.month.present)} />
            <Metric label="Late" value={String(data.month.late)} />
            <Metric label="Half day" value={String(data.month.halfDay)} />
            <Metric label="Absent" value={String(data.month.absent)} />
            <Metric label="Leave" value={String(data.month.leave)} />
          </div>
        </Card>
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="font-semibold">Leave balance</h2>
            <div className="mt-3 space-y-2 text-sm">
              {(["casual", "sick", "earned", "unpaid"] as const).map((type) => (
                <div key={type} className="flex justify-between"><span>{LEAVE_LABELS[type]}</span><span className="font-medium">{data.balances[type].allocated - data.balances[type].used} left</span></div>
              ))}
            </div>
            <Link href="/employee/leaves" className="mt-4 inline-block text-sm text-blue-600">Apply for leave</Link>
          </Card>
          <Card className="p-5">
            <h2 className="font-semibold">Announcements</h2>
            <div className="mt-3 space-y-3">
              {data.announcements.length === 0 ? <p className="text-sm text-muted">Nothing new from HR.</p> : data.announcements.map((item) => (
                <div key={item.id}><p className="text-sm font-medium">{item.title}</p><p className="text-xs text-muted">{item.body}</p></div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs uppercase tracking-wide text-muted">{label}</p><p className="mt-1 text-lg font-semibold">{value}</p></div>;
}

function tone(status: string) {
  if (status === "present") return "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200";
  if (status === "late") return "bg-amber-100 text-amber-800 dark:bg-amber-500/15";
  if (status === "half_day") return "bg-sky-100 text-sky-800";
  if (status === "absent") return "bg-rose-100 text-rose-800";
  if (status === "on_leave") return "bg-violet-100 text-violet-800";
  return "bg-slate-100 text-slate-500 dark:bg-white/5";
}
