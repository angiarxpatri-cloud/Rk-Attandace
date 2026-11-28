"use client";

import Link from "next/link";
import { useState } from "react";
import { Cake, CalendarCheck, Clock3, Percent, UserPlus, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApiData } from "@/components/use-api";
import { Avatar, Card, EmptyState, PageHeader, Skeleton, StatusBadge } from "@/components/ui";
import { ATTENDANCE_LABELS } from "@/lib/labels";
import { formatCompanyTime } from "@/lib/time";
import type { AttendanceRecord, Employee } from "@/types";

type Summary = {
  timezone: string;
  date: string;
  stats: { totalEmployees: number; presentToday: number; absentToday: number; onLeave: number; lateArrivals: number; attendancePercentage: number };
  weekly: { label: string; present: number; late: number; absent: number }[];
  monthly: { month: string; present: number; late: number; halfDay: number; absent: number }[];
  departments: { name: string; count: number }[];
  recentAttendance: AttendanceRecord[];
  recentEmployees: Employee[];
  currentlyPresent: AttendanceRecord[];
  celebrations: { name: string; photoURL: string; kind: string; date: string }[];
};

const COLORS = ["#2563eb", "#0ea5e9", "#10b981", "#f59e0b", "#8b5cf6", "#f43f5e"];

export default function DashboardPage() {
  const [date, setDate] = useState("");
  const { data, error, loading } = useApiData<Summary>(`/api/dashboard/summary${date ? `?date=${date}` : ""}`);
  const stats = [
    ["Total employees", data?.stats.totalEmployees, Users, "bg-blue-50 text-blue-700"],
    ["Present today", data?.stats.presentToday, CalendarCheck, "bg-emerald-50 text-emerald-700"],
    ["Absent today", data?.stats.absentToday, Clock3, "bg-rose-50 text-rose-700"],
    ["On leave", data?.stats.onLeave, Cake, "bg-violet-50 text-violet-700"],
    ["Late arrivals", data?.stats.lateArrivals, Clock3, "bg-amber-50 text-amber-700"],
    ["Attendance", data ? `${data.stats.attendancePercentage}%` : "—", Percent, "bg-sky-50 text-sky-700"],
  ] as const;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Overview" title="Today on the floor" description="Live headcount, attendance, and the people who just came through the gate." actions={
        <>
          <input type="date" value={date || data?.date || ""} onChange={(event) => setDate(event.target.value)} className="h-11 rounded-xl border border-line bg-card px-3 text-sm" />
          <Link href="/admin/employees/new" className="inline-flex h-11 items-center rounded-xl bg-blue-600 px-4 text-sm font-medium text-white">Add employee</Link>
          <Link href="/admin/leaves" className="inline-flex h-11 items-center rounded-xl border border-line bg-card px-4 text-sm">Review leave</Link>
        </>
      } />
      {error ? <Card><EmptyState title="Dashboard unavailable" body={error} /></Card> : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {stats.map(([label, value, Icon, tone]) => (
          <Card key={label} className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
              <span className={`grid h-9 w-9 place-items-center rounded-xl ${tone}`}><Icon className="h-4 w-4" /></span>
            </div>
            {loading ? <Skeleton className="mt-4 h-8 w-16" /> : <p className="mt-4 text-3xl font-semibold tracking-tight">{value ?? "—"}</p>}
          </Card>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <h2 className="font-semibold">Weekly attendance</h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.weekly ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="present" stackId="a" fill="#2563eb" radius={[0, 0, 0, 0]} />
                <Bar dataKey="late" stackId="a" fill="#f59e0b" />
                <Bar dataKey="absent" stackId="a" fill="#fb7185" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold">Departments</h2>
          <div className="mt-2 h-72">
            {(data?.departments.length ?? 0) === 0 ? <EmptyState title="No departments yet" body="They appear after workspace setup." /> : (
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
        <h2 className="font-semibold">Monthly trend</h2>
        <div className="mt-4 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data?.monthly ?? []}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Line type="monotone" dataKey="present" stroke="#2563eb" strokeWidth={2.4} dot={false} />
              <Line type="monotone" dataKey="late" stroke="#f59e0b" strokeWidth={2.4} dot={false} />
              <Line type="monotone" dataKey="absent" stroke="#fb7185" strokeWidth={2.4} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Recent punches</h2><Link href="/admin/attendance" className="text-sm text-blue-600">View all</Link></div>
          <div className="space-y-3">
            {(data?.recentAttendance.length ?? 0) === 0 ? <p className="text-sm text-muted">No punches yet.</p> : data?.recentAttendance.map((record) => (
              <div key={record.id} className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{record.employeeName}</p>
                  <p className="text-xs text-muted">{formatCompanyTime(record.checkInAt, data.timezone)} · {record.employeeCode}</p>
                </div>
                <StatusBadge value={record.status} label={ATTENDANCE_LABELS[record.status]} />
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2"><UserPlus className="h-4 w-4 text-blue-600" /><h2 className="font-semibold">New colleagues</h2></div>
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
    </div>
  );
}
