"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlarmClock, BadgeCheck, Banknote, CalendarCheck, ClipboardList, Palmtree, Percent, UserPlus, UserX, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "@/components/auth-provider";
import { useApiData } from "@/components/use-api";
import { StatCard } from "@/components/stat-card";
import { DataTable } from "@/components/data-table";
import { AnalyticsBoard } from "@/components/analytics-board";
import { Avatar, Button, Card, EmptyState, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { ATTENDANCE_LABELS } from "@/lib/labels";
import { formatCompanyTime } from "@/lib/time";
import type { AttendanceRecord, Department, Employee } from "@/types";

type Summary = {
  timezone: string;
  date: string;
  companyName: string;
  stats: {
    totalEmployees: number;
    activeEmployees: number;
    inactiveEmployees: number;
    presentToday: number;
    halfDayToday: number;
    absentToday: number;
    onLeave: number;
    lateArrivals: number;
    attendancePercentage: number | null;
    pendingLeaves: number;
    monthlyPayroll: number | null;
    payrollStatus: string;
    payrollScope: string;
    pendingPayrollApprovals: number;
    previousPresent: number | null;
    previousAbsent: number | null;
    previousAttendance: number | null;
    previousPayroll: number | null;
  };
  shifts: { active: number; assigned: number };
  weekly: { label: string; present: number; late: number; halfDay: number; absent: number }[];
  monthly: { month: string; present: number; late: number; halfDay: number; absent: number }[];
  departments: { name: string; count: number }[];
  recentAttendance: AttendanceRecord[];
  recentEmployees: Employee[];
  currentlyPresent: AttendanceRecord[];
  celebrations: { name: string; photoURL: string; kind: string; date: string }[];
  upcomingHolidays: { name: string; date: string; scope: string }[];
  announcements: { id: string; title: string; createdAt: string | null }[];
  activity: { summary: string; actorName: string; action: string; createdAt: string | null }[];
};

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
}

function payrollLabel(status: string) {
  if (status === "NOT_STARTED") return "Not started";
  if (status === "PENDING_APPROVAL") return "Awaiting approval";
  if (status === "PAID") return "Paid";
  if (status === "FINALIZED") return "Finalized";
  if (status === "APPROVED") return "Approved";
  if (status === "DRAFT") return "Draft";
  return status;
}

function change(current: number | undefined, previous: number | null | undefined) {
  if (current === undefined || previous === null || previous === undefined || previous === 0) return null;
  const value = Math.round(((current - previous) / previous) * 1000) / 10;
  return `${value > 0 ? "+" : ""}${value}% vs previous`;
}

const COLORS = ["#4f46e5", "#2563eb", "#10b981", "#f59e0b", "#8b5cf6", "#f43f5e"];

export default function DashboardPage() {
  const { user } = useAuth();
  const [date, setDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [clock, setClock] = useState("--:--");
  const org = useApiData<{ departments: Department[] }>("/api/org");
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  if (departmentId) params.set("departmentId", departmentId);
  const { data, error, loading, reload } = useApiData<Summary>(`/api/dashboard/summary?${params.toString()}`);
  const zone = data?.timezone || "Asia/Kolkata";
  useEffect(() => {
    const paint = () => setClock(new Intl.DateTimeFormat("en-IN", { timeZone: zone, weekday: "short", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()));
    const start = window.setTimeout(paint, 0);
    const timer = window.setInterval(paint, 30000);
    return () => { window.clearTimeout(start); window.clearInterval(timer); };
  }, [zone]);
  const payrollValue = data?.stats.monthlyPayroll == null ? "—" : money(data.stats.monthlyPayroll);
  const stats = [
    ["Total employees", data?.stats.totalEmployees, Users, "bg-brand-soft text-brand-ink", "/admin/employees", "Active and inactive. Terminated profiles are excluded."],
    ["Active employees", data?.stats.activeEmployees, Users, "bg-emerald-50 text-emerald-700", "/admin/employees", null],
    ["Inactive employees", data?.stats.inactiveEmployees, UserX, "bg-slate-100 text-slate-600", "/admin/employees", null],
    ["Present", data?.stats.presentToday, CalendarCheck, "bg-emerald-50 text-emerald-700", "/admin/attendance", ["Includes an open punch. Late and half day are separate.", change(data?.stats.presentToday, data?.stats.previousPresent)].filter(Boolean).join(" ")],
    ["Half day", data?.stats.halfDayToday, CalendarCheck, "bg-orange-50 text-orange-700", "/admin/attendance", null],
    ["Absent", data?.stats.absentToday, UserX, "bg-rose-50 text-rose-700", "/admin/attendance", change(data?.stats.absentToday, data?.stats.previousAbsent)],
    ["On leave", data?.stats.onLeave, Palmtree, "bg-violet-50 text-violet-700", "/admin/leaves", null],
    ["Late arrivals", data?.stats.lateArrivals, AlarmClock, "bg-amber-50 text-amber-700", "/admin/reports", null],
    ["Attendance", data?.stats.attendancePercentage == null ? "—" : `${data.stats.attendancePercentage}%`, Percent, "bg-sky-50 text-sky-700", "/admin/attendance", "Present, open, late, and half day, divided by those plus absent. Weekly off, holiday, approved leave, and a shift that has not started are left out."],
    ["Stored payroll", payrollValue, Banknote, "bg-brand-soft text-brand-ink", "/admin/payroll", data ? `${payrollLabel(data.stats.payrollStatus)}. ${data.stats.payrollScope}` : null],
    ["Pending leave", data?.stats.pendingLeaves, ClipboardList, "bg-amber-50 text-amber-700", "/admin/leaves", null],
    ["Payroll approvals", data?.stats.pendingPayrollApprovals, BadgeCheck, "bg-sky-50 text-sky-700", "/admin/payroll/process", null],
  ] as const;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={data?.companyName || "Overview"} title="Management overview" description={`${clock}. Headcount, attendance, leave, and stored payroll for the selected day.`} actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} className="w-44"><option value="">All departments</option>{org.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
          <Input type="date" value={date || data?.date || ""} onChange={(event) => setDate(event.target.value)} className="w-44" />
          <Button variant="secondary" onClick={() => void reload()}>Refresh</Button>
        </div>
      } />
      {error ? <Card><EmptyState title="Dashboard unavailable" body={error} /></Card> : null}
      <div className="flex flex-wrap gap-2">
        <Link href="/admin/employees/new"><Button>Add employee</Button></Link>
        <Link href="/admin/attendance"><Button variant="secondary">Attendance</Button></Link>
        <Link href="/admin/leaves"><Button variant="secondary">Review leave</Button></Link>
        <Link href="/admin/shifts"><Button variant="secondary">Assign shift</Button></Link>
        <Link href="/admin/holidays"><Button variant="secondary">Holidays</Button></Link>
        <Link href="/admin/payroll/process"><Button variant="secondary">Process payroll</Button></Link>
        <Link href="/admin/announcements"><Button variant="secondary">Announcement</Button></Link>
        <Link href="/admin/reports"><Button variant="secondary">Reports</Button></Link>
        {user?.role === "super_admin" ? <Link href="/admin/audit-logs"><Button variant="secondary">Audit logs</Button></Link> : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {stats.map(([label, value, Icon, tone, href, hint]) => (
          <StatCard key={label} label={label} value={value} icon={Icon} tone={tone} href={href} hint={hint} loading={loading} />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <h2 className="font-semibold">Seven days ending {data?.date || "the selected day"}</h2>
          <p className="text-sm text-muted">Present includes an open punch. Late and half day are counted on their own.</p>
          <div className="mt-4 h-72 min-h-72 w-full min-w-0">
            {loading && !data ? <div className="h-full animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" /> : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.weekly ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="present" stroke="#4f46e5" strokeWidth={2.4} dot={false} />
                <Line type="monotone" dataKey="late" stroke="#f59e0b" strokeWidth={2.4} dot={false} />
                <Line type="monotone" dataKey="halfDay" name="Half day" stroke="#f97316" strokeWidth={2.4} dot={false} />
                <Line type="monotone" dataKey="absent" stroke="#f43f5e" strokeWidth={2.4} dot={false} />
              </LineChart>
            </ResponsiveContainer>
            )}
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold">Departments</h2>
          <div className="mt-2 h-72 min-h-72 w-full min-w-0">
            {(data?.departments.length ?? 0) === 0 ? <EmptyState title="No people on the floor" body="The department mix appears after the first employee is added." /> : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data?.departments} dataKey="count" nameKey="name" innerRadius={58} outerRadius={88} paddingAngle={3}>
                    {data?.departments.map((entry, index) => <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>
      <Card className="p-5">
        <h2 className="font-semibold">Six months ending {data?.date?.slice(0, 7) || "this month"}</h2>
        <div className="mt-4 h-64 min-h-64 w-full min-w-0">
            {loading && !data ? <div className="h-full animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" /> : (
            <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data?.monthly ?? []}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="present" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              <Bar dataKey="late" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              <Bar dataKey="halfDay" name="Half day" fill="#f97316" radius={[6, 6, 0, 0]} />
              <Bar dataKey="absent" fill="#f43f5e" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
            )}
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Recent attendance</h2><Link href="/admin/attendance" className="text-sm text-brand">View all</Link></div>
          {(data?.recentAttendance.length ?? 0) === 0 ? <p className="text-sm text-muted">No punches yet.</p> : (
            <DataTable>
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead><tr><th>Employee</th><th>In</th><th>Status</th></tr></thead>
                <tbody>
                  {data?.recentAttendance.map((record) => (
                    <tr key={record.id}>
                      <td><p className="font-medium">{record.employeeName}</p><p className="text-xs text-muted">{record.employeeCode}</p></td>
                      <td>{formatCompanyTime(record.checkInAt, data.timezone)}</td>
                      <td><StatusBadge value={record.status} label={ATTENDANCE_LABELS[record.status]} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTable>
          )}
        </Card>
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2"><UserPlus className="h-4 w-4 text-brand" /><h2 className="font-semibold">New colleagues</h2></div>
          <div className="space-y-3">
            {(data?.recentEmployees.length ?? 0) === 0 ? <p className="text-sm text-muted">Add the first employee to start the directory.</p> : data?.recentEmployees.map((person) => (
              <Link key={person.id} href={`/admin/employees/${person.id}`} className="flex items-center gap-3">
                <Avatar name={person.fullName} src={person.photoURL} />
                <div>
                  <p className="text-sm font-medium">{person.fullName}</p>
                  <p className="text-xs text-muted">{person.employeeCode} · {person.departmentName}</p>
                </div>
              </Link>
            ))}
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">On site now</h2>
          <div className="space-y-3">
            {(data?.currentlyPresent.length ?? 0) === 0 ? <p className="text-sm text-muted">Nobody has an open session.</p> : data?.currentlyPresent.map((record) => (
              <div key={record.id} className="flex items-center gap-3">
                <Avatar name={record.employeeName} src={record.photoURL} />
                <div>
                  <p className="text-sm font-medium">{record.employeeName}</p>
                  <p className="text-xs text-muted">In since {formatCompanyTime(record.checkInAt, data.timezone)}</p>
                </div>
              </div>
            ))}
          </div>
          <h2 className="mb-3 mt-6 font-semibold">Coming up</h2>
          <div className="space-y-3">
            {(data?.celebrations.length ?? 0) === 0 ? <p className="text-sm text-muted">No birthdays or anniversaries in the next three weeks.</p> : data?.celebrations.map((item) => (
              <div key={`${item.kind}-${item.name}-${item.date}`} className="flex items-center justify-between text-sm">
                <span>{item.name}</span>
                <span className="text-xs text-muted">{item.kind} · {item.date.slice(5)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-4">
        <Card className="p-5">
          <h2 className="font-semibold">Shifts</h2>
          <p className="mt-3 text-sm">{data ? `${data.shifts.assigned} active ${data.shifts.assigned === 1 ? "person has" : "people have"} a shift. ${data.shifts.active} ${data.shifts.active === 1 ? "shift is" : "shifts are"} active.` : "—"}</p>
          <Link href="/admin/shifts" className="mt-3 inline-block text-sm text-brand">Open shifts</Link>
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold">Holidays in 30 days</h2>
          <div className="mt-3 space-y-2 text-sm">{(data?.upcomingHolidays.length ?? 0) === 0 ? <p className="text-muted">No holiday in the next 30 days.</p> : data?.upcomingHolidays.map((item) => <p key={`${item.name}-${item.date}`}>{item.name} · {item.date.slice(5)} · {item.scope}</p>)}</div>
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold">Announcements</h2>
          <div className="mt-3 space-y-2 text-sm">{(data?.announcements.length ?? 0) === 0 ? <p className="text-muted">No published announcement.</p> : data?.announcements.map((item) => <p key={item.id}>{item.title}</p>)}</div>
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold">Recent activity</h2>
          <div className="mt-3 space-y-2 text-sm">{(data?.activity.length ?? 0) === 0 ? <p className="text-muted">No audit entry yet.</p> : data?.activity.map((item, index) => <p key={`${item.action}-${item.createdAt}-${index}`}>{item.summary}<span className="block text-xs text-muted">{item.actorName} · {formatCompanyTime(item.createdAt, zone)}</span></p>)}</div>
        </Card>
      </div>
      <AnalyticsBoard departmentId={departmentId} />
    </div>
  );
}
