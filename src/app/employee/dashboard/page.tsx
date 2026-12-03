"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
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
  todayStatus?: string;
  employee: Employee;
  shift: Shift | null;
  balances: LeaveBalance;
  today: AttendanceRecord | null;
  month: { present: number; late: number; halfDay: number; absent: number; leave: number; attendancePercentage: number; remainingLeave: number; workMinutes: number };
  monthLabel: string;
  calendar: Day[];
  announcements: Announcement[];
  upcomingHolidays?: { name: string; date: string }[];
  payslip?: { period: string; net: number; status: string } | null;
  pendingLeave?: number;
  upcomingShift?: { date: string; name: string; startTime: string; endTime: string } | null;
};

export default function EmployeeDashboard() {
  const [month, setMonth] = useState("");
  const [selected, setSelected] = useState<Day | null>(null);
  const [clock, setClock] = useState("--:--:--");
  const { data, error, loading } = useApiData<Home>(`/api/portal/home${month ? `?month=${month}` : ""}`);
  const notes = useApiData<{ items: { id: string; title: string; read: boolean }[] }>("/api/notifications");

  useEffect(() => {
    const zone = data?.timezone || "Asia/Kolkata";
    const paint = () => setClock(new Intl.DateTimeFormat("en-IN", { timeZone: zone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date()));
    const start = window.setTimeout(paint, 0);
    const timer = window.setInterval(paint, 1000);
    return () => { window.clearTimeout(start); window.clearInterval(timer); };
  }, [data?.timezone]);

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
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: data.timezone, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const first = data.calendar[0]?.date ?? `${data.todayDate.slice(0, 7)}-01`;
  const todayStatus = data.todayStatus || data.today?.status || "empty";

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-5 bg-[#111827] p-6 text-white sm:flex-row sm:items-center">
          <Avatar name={data.employee.fullName} src={data.employee.photoURL} className="h-16 w-16 text-lg" />
          <div className="flex-1">
            <p className="text-sm text-slate-300">{greeting}</p>
            <h1 className="text-3xl font-semibold tracking-tight">{data.employee.fullName}</h1>
            <p className="text-sm text-slate-300">{data.employee.employeeCode} · {data.employee.designationName} · {data.employee.departmentName}</p>
            <p className="text-sm text-slate-400">Reports to {data.employee.reportingManagerName || "—"} · {data.shift ? `${data.shift.name} ${data.shift.startTime}–${data.shift.endTime}` : "No shift assigned"}</p>
          </div>
        </div>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Present days" value={data.month.present} icon={CalendarDays} tone="bg-emerald-50 text-emerald-700" />
        <StatCard label="Late arrivals" value={data.month.late} icon={Timer} tone="bg-amber-50 text-amber-700" />
        <StatCard label="Half days" value={data.month.halfDay} icon={Timer} tone="bg-orange-50 text-orange-700" />
        <StatCard label="Absent days" value={data.month.absent} icon={UserX} tone="bg-rose-50 text-rose-700" />
        <StatCard label="Leave days" value={data.month.leave} icon={Palmtree} tone="bg-sky-50 text-sky-700" />
        <StatCard label="Attendance" value={data.month.present + data.month.late + data.month.halfDay + data.month.absent === 0 ? "—" : `${data.month.attendancePercentage}%`} icon={Percent} tone="bg-brand-soft text-brand-ink" hint="Present, late, and half day, divided by those plus absent. An open punch is not included until the day is classified." />
        <StatCard label="Hours this month" value={formatMinutes(data.month.workMinutes)} icon={Clock3} tone="bg-sky-50 text-sky-700" />
        <StatCard label="Leave remaining" value={data.month.remainingLeave} icon={Clock3} tone="bg-violet-50 text-violet-700" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5"><h2 className="font-semibold">Upcoming holidays</h2><div className="mt-3 space-y-2 text-sm">{(data.upcomingHolidays?.length ?? 0) === 0 ? <p className="text-muted">No holiday in the next 30 days.</p> : data.upcomingHolidays?.map((item) => <p key={item.date}>{item.name} · {formatCompanyDate(item.date)}</p>)}</div></Card>
        <Card className="p-5">
          <h2 className="font-semibold">Latest payslip</h2>
          {data.payslip ? <p className="mt-3 text-sm">{data.payslip.period} · net {rupees(data.payslip.net)} · {data.payslip.status === "PAID" ? "Paid" : "Finalized"}</p> : <p className="mt-3 text-sm text-muted">A payslip appears after payroll is finalized.</p>}
          <p className="mt-2 text-sm text-muted">{data.pendingLeave ? `${data.pendingLeave} leave request${data.pendingLeave === 1 ? "" : "s"} waiting on HR.` : "No leave request is waiting on HR."}</p>
          {data.upcomingShift ? <p className="mt-2 text-sm text-muted">Next shift: {data.upcomingShift.name} from {formatCompanyDate(data.upcomingShift.date)}, {data.upcomingShift.startTime}–{data.upcomingShift.endTime}.</p> : null}
          <Link href="/employee/payslips" className="mt-3 inline-block text-sm text-brand">Open payslips</Link>
        </Card>
      </div>
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">Today · {formatCompanyDate(data.todayDate)}</p>
            <p className="mt-1 font-mono text-3xl font-semibold" suppressHydrationWarning>{clock}</p>
          </div>
          <StatusBadge value={todayStatus === "empty" ? "upcoming" : todayStatus} label={todayStatus === "empty" ? "No attendance expected" : ATTENDANCE_LABELS[todayStatus as keyof typeof ATTENDANCE_LABELS] ?? todayStatus.replaceAll("_", " ")} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Metric label="Check in" value={formatCompanyTime(data.today?.checkInAt, data.timezone)} />
          <Metric label="Check out" value={formatCompanyTime(data.today?.checkOutAt, data.timezone)} />
          <Metric label="Working hours" value={formatMinutes(data.today?.workMinutes)} />
        </div>
        <p className="mt-4 text-sm text-muted">Attendance is recorded at the gate. This screen cannot add or change a punch.</p>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <Link href="/employee/attendance" className="font-medium text-brand">Attendance history</Link>
          <Link href="/employee/leaves" className="font-medium text-brand">Apply for leave</Link>
          <Link href="/employee/profile" className="font-medium text-brand">My documents</Link>
        </div>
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
            <Legend className="bg-emerald-500" label="Present" />
            <Legend className="bg-rose-500" label="Absent" />
            <Legend className="bg-amber-500" label="Late" />
            <Legend className="bg-sky-500" label="Leave" />
            <Legend className="bg-slate-400" label="Weekly off" />
            <Legend className="bg-violet-500" label="Holiday" />
            <Legend className="bg-orange-500" label="Half day" />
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
            <h2 className="font-semibold">Notifications</h2>
            <div className="mt-3 space-y-2">
              {notes.loading ? <p className="text-sm text-muted">Loading…</p> : notes.error ? <p className="text-sm text-muted">{notes.error}</p> : (notes.data?.items.length ?? 0) === 0 ? <p className="text-sm text-muted">No notifications yet.</p> : notes.data?.items.slice(0, 3).map((item) => (
                <p key={item.id} className={item.read ? "text-sm text-muted" : "text-sm font-medium"}>{item.title}</p>
              ))}
            </div>
            <Link href="/employee/notifications" className="mt-4 inline-block text-sm text-brand">Open notifications</Link>
          </Card>
          <Card className="p-5">
            <h2 className="font-semibold">Announcements</h2>
            <div className="mt-3 space-y-3">
              {data.announcements.length === 0 ? <p className="text-sm text-muted">Nothing new from HR.</p> : data.announcements.map((item) => (
                <div key={item.id}>
                  <Link href={`/employee/announcements/${item.id}`} className="text-sm font-medium">{item.title} {item.pinned ? <span className="text-xs text-amber-600">Priority</span> : null}</Link>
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

function rupees(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
}

function tone(status: string) {
  if (status === "present") return "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200";
  if (status === "late") return "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200";
  if (status === "half_day") return "bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-200";
  if (status === "absent") return "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200";
  if (status === "on_leave") return "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200";
  if (status === "holiday") return "bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-200";
  if (status === "weekly_off") return "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300";
  return "bg-slate-50 text-slate-400 dark:bg-white/5 dark:text-slate-500";
}
