"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { CalendarDays, Clock3, Palmtree, Percent, Timer, UserX } from "lucide-react";
import { StatCard } from "@/components/stat-card";
import { useApiData } from "@/components/use-api";
import { Avatar, Button, Card, Dialog, EmptyState, Skeleton, StatusBadge } from "@/components/ui";
import { ATTENDANCE_LABELS, LEAVE_LABELS } from "@/lib/labels";
import { formatCompanyDate, formatCompanyTime } from "@/lib/time";
import { formatMinutes } from "@/lib/utils";
import type { Announcement, AttendanceRecord, Employee, LeaveBalance, Shift } from "@/types";

type Day = { date: string; status: string; checkInAt: string | null; checkOutAt: string | null; workMinutes: number | null };
type Home = {
  timezone: string;
  todayDate: string;
  employee: Employee;
  shift: Shift | null;
  balances: LeaveBalance;
  today: AttendanceRecord | null;
  month: { present: number; late: number; halfDay: number; absent: number; leave: number; attendancePercentage: number; remainingLeave: number; workMinutes: number };
  monthLabel: string;
  calendar: Day[];
  announcements: Announcement[];
};

export default function EmployeeDashboard() {
  const [month, setMonth] = useState("");
  const [selected, setSelected] = useState<Day | null>(null);
  const [clock, setClock] = useState("--:--:--");
  const { data, error, loading } = useApiData<Home>(`/api/portal/home${month ? `?month=${month}` : ""}`);

  useEffect(() => {
    const paint = () => setClock(format(new Date(), "hh:mm:ss a"));
    const start = window.setTimeout(paint, 0);
    const timer = window.setInterval(paint, 1000);
    return () => { window.clearTimeout(start); window.clearInterval(timer); };
  }, []);

  function shiftMonth(delta: number) {
    const base = month || data?.todayDate.slice(0, 7) || "";
    if (!base) return;
    const [year, value] = base.split("-").map(Number);
    const next = new Date(Date.UTC(year, value - 1 + delta, 1));
    setMonth(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`);
    setSelected(null);
  }

  if (loading && !data) return <div className="grid gap-3 sm:grid-cols-3">{Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-28" />)}</div>;
  if (error || !data) return <Card><EmptyState title="Portal unavailable" body={error || "Your login is not linked to an employee profile."} /></Card>;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const first = data.calendar[0]?.date ?? `${data.todayDate.slice(0, 7)}-01`;

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-5 bg-[#111827] p-6 text-white sm:flex-row sm:items-center">
          <Avatar name={data.employee.fullName} src={data.employee.photoURL} className="h-16 w-16 text-lg" />
          <div className="flex-1">
            <p className="text-sm text-slate-300">{greeting}</p>
            <h1 className="text-3xl font-semibold tracking-tight">{data.employee.fullName}</h1>
            <p className="text-sm text-slate-300">{data.employee.employeeCode} · {data.employee.designationName} · {data.shift?.name}</p>
          </div>
        </div>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Present days" value={data.month.present} icon={CalendarDays} tone="bg-emerald-50 text-emerald-700" />
        <StatCard label="Absent days" value={data.month.absent} icon={UserX} tone="bg-rose-50 text-rose-700" />
        <StatCard label="Leave days" value={data.month.leave} icon={Palmtree} tone="bg-sky-50 text-sky-700" />
        <StatCard label="Late arrivals" value={data.month.late} icon={Timer} tone="bg-amber-50 text-amber-700" />
        <StatCard label="Attendance" value={`${data.month.attendancePercentage}%`} icon={Percent} tone="bg-brand-soft text-brand-ink" />
        <StatCard label="Leave remaining" value={data.month.remainingLeave} icon={Clock3} tone="bg-violet-50 text-violet-700" />
      </div>
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">Today · {formatCompanyDate(data.todayDate)}</p>
            <p className="mt-1 font-mono text-3xl font-semibold" suppressHydrationWarning>{clock}</p>
          </div>
          <StatusBadge value={data.today?.status || "absent"} label={data.today ? ATTENDANCE_LABELS[data.today.status] : "Not punched"} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Metric label="Check in" value={formatCompanyTime(data.today?.checkInAt, data.timezone)} />
          <Metric label="Check out" value={formatCompanyTime(data.today?.checkOutAt, data.timezone)} />
          <Metric label="Working hours" value={formatMinutes(data.today?.workMinutes)} />
        </div>
        <p className="mt-4 text-sm text-muted">Attendance is recorded at the gate. This screen cannot add or change a punch.</p>
      </Card>
      <div className="grid gap-4 lg:grid-cols-[1.3fr_0.7fr]">
        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">{data.monthLabel}</h2>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => shiftMonth(-1)}>Previous</Button>
              <Button size="sm" variant="secondary" onClick={() => shiftMonth(1)}>Next</Button>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-xs sm:gap-2">
            {["S", "M", "T", "W", "T", "F", "S"].map((day, index) => <div key={`${day}${index}`} className="text-muted">{day}</div>)}
            {Array.from({ length: new Date(`${first}T12:00:00Z`).getUTCDay() }).map((_, index) => <div key={index} />)}
            {data.calendar.map((day) => (
              <button key={day.date} type="button" onClick={() => setSelected(day)} className={`min-h-11 rounded-lg py-2 ${tone(day.status)}`}>{Number(day.date.slice(8))}</button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted">
            <Legend className="bg-emerald-100" label="Present" />
            <Legend className="bg-rose-100" label="Absent" />
            <Legend className="bg-amber-100" label="Late" />
            <Legend className="bg-sky-100" label="Leave" />
            <Legend className="bg-slate-200" label="Weekly off" />
            <Legend className="bg-violet-100" label="Holiday" />
            <Legend className="bg-orange-100" label="Half day" />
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
            <Link href="/employee/leaves" className="mt-4 inline-block text-sm text-brand">Apply for leave</Link>
          </Card>
          <Card className="p-5">
            <h2 className="font-semibold">Announcements</h2>
            <div className="mt-3 space-y-3">
              {data.announcements.length === 0 ? <p className="text-sm text-muted">Nothing new from HR.</p> : data.announcements.map((item) => (
                <div key={item.id}>
                  <p className="text-sm font-medium">{item.title} {item.pinned ? <span className="text-xs text-amber-600">Priority</span> : null}</p>
                  <p className="text-xs text-muted">{item.body}</p>
                  <p className="text-xs text-muted">{item.createdAt ? formatCompanyDate(item.createdAt.slice(0, 10)) : ""}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
      <Dialog open={selected != null} onClose={() => setSelected(null)} title={selected ? formatCompanyDate(selected.date) : "Day"} description={selected ? ATTENDANCE_LABELS[selected.status as keyof typeof ATTENDANCE_LABELS] || selected.status.replaceAll("_", " ") : ""}>
        {selected ? (
          <div className="grid gap-3 text-sm sm:grid-cols-3">
            <Metric label="Check in" value={formatCompanyTime(selected.checkInAt, data.timezone)} />
            <Metric label="Check out" value={formatCompanyTime(selected.checkOutAt, data.timezone)} />
            <Metric label="Hours" value={formatMinutes(selected.workMinutes)} />
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs uppercase tracking-wide text-muted">{label}</p><p className="mt-1 text-lg font-semibold">{value}</p></div>;
}

function Legend({ className, label }: { className: string; label: string }) {
  return <span className="inline-flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-full ${className}`} />{label}</span>;
}

function tone(status: string) {
  if (status === "present") return "bg-emerald-100 text-emerald-800";
  if (status === "late") return "bg-amber-100 text-amber-800";
  if (status === "half_day") return "bg-orange-100 text-orange-800";
  if (status === "absent") return "bg-rose-100 text-rose-800";
  if (status === "on_leave") return "bg-sky-100 text-sky-800";
  if (status === "holiday") return "bg-violet-100 text-violet-800";
  if (status === "weekly_off") return "bg-slate-200 text-slate-600";
  return "bg-slate-50 text-slate-400";
}
