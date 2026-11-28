"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { firebaseDb, isFirebaseConfigured } from "@/lib/firebase/client";
import { Cake, CalendarCheck, Clock3, Percent, UserPlus, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApiData } from "@/components/use-api";
import { StatCard } from "@/components/stat-card";
import { DataTable } from "@/components/data-table";
import { Avatar, Button, Card, EmptyState, Input, PageHeader, StatusBadge } from "@/components/ui";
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

const COLORS = ["#4f46e5", "#2563eb", "#10b981", "#f59e0b", "#8b5cf6", "#f43f5e"];

export default function DashboardPage() {
  const [date, setDate] = useState("");
  const { data, error, loading, reload } = useApiData<Summary>(`/api/dashboard/summary${date ? `?date=${date}` : ""}`);
  useEffect(() => {
    const today = data?.date;
    if (!today || !isFirebaseConfigured() || (date && date !== today)) return;
    let first = true;
    const live = onSnapshot(query(collection(firebaseDb(), "attendance"), where("date", "==", today)), () => {
      if (first) { first = false; return; }
      void reload();
    }, () => undefined);
    return () => live();
  }, [data?.date, date, reload]);
  const stats = [
    ["Total employees", data?.stats.totalEmployees, Users, "bg-brand-soft text-brand-ink"],
    ["Present today", data?.stats.presentToday, CalendarCheck, "bg-emerald-50 text-emerald-700"],
    ["Absent today", data?.stats.absentToday, Clock3, "bg-rose-50 text-rose-700"],
    ["On leave", data?.stats.onLeave, Cake, "bg-violet-50 text-violet-700"],
    ["Late arrivals", data?.stats.lateArrivals, Clock3, "bg-amber-50 text-amber-700"],
    ["Attendance", data ? `${data.stats.attendancePercentage}%` : "—", Percent, "bg-sky-50 text-sky-700"],
  ] as const;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Overview" title="Today on the floor" description="Live headcount, attendance, and the people who just came through the gate." actions={
        <Input type="date" value={date || data?.date || ""} onChange={(event) => setDate(event.target.value)} className="w-44" />
      } />
      {error ? <Card><EmptyState title="Dashboard unavailable" body={error} /></Card> : null}
      <div className="flex flex-wrap gap-2">
        <Link href="/admin/employees/new"><Button>Add employee</Button></Link>
        <Link href="/admin/attendance"><Button variant="secondary">Attendance</Button></Link>
        <Link href="/admin/leaves"><Button variant="secondary">Review leave</Button></Link>
        <Link href="/admin/announcements"><Button variant="secondary">Announcement</Button></Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map(([label, value, Icon, tone]) => (
          <StatCard key={label} label={label} value={value} icon={Icon} tone={tone} loading={loading} />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <h2 className="font-semibold">Weekly attendance</h2>
          <div className="mt-4 h-72 min-h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.weekly ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Line type="monotone" dataKey="present" stroke="#4f46e5" strokeWidth={2.4} dot={false} />
                <Line type="monotone" dataKey="late" stroke="#f59e0b" strokeWidth={2.4} dot={false} />
                <Line type="monotone" dataKey="absent" stroke="#f43f5e" strokeWidth={2.4} dot={false} />
              </LineChart>
            </ResponsiveContainer>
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
        <h2 className="font-semibold">Monthly trend</h2>
        <div className="mt-4 h-64 min-h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data?.monthly ?? []}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="present" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              <Bar dataKey="late" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              <Bar dataKey="absent" fill="#f43f5e" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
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
    </div>
  );
}
