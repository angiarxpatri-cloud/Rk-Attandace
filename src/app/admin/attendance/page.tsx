"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Clock, DoorOpen, Palmtree, Timer, UserCheck, UserX, Users, Percent } from "lucide-react";
import { useLiveAttendance } from "@/components/live-attendance";
import { StatCard } from "@/components/stat-card";
import { useApiData } from "@/components/use-api";
import { Avatar, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { postJson } from "@/lib/api";
import { ATTENDANCE_LABELS } from "@/lib/labels";
import { formatCompanyTime } from "@/lib/time";
import { formatMinutes } from "@/lib/utils";
import type { AttendanceStatus, Department, Designation, Employee, Shift } from "@/types";

type Row = {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  photoURL: string;
  departmentId: string;
  departmentName: string;
  designationId: string;
  designationName: string;
  shiftId: string;
  shiftName: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  workMinutes: number | null;
  lateMinutes: number;
  earlyMinutes: number;
  overtimeMinutes: number;
  status: AttendanceStatus;
  source: string;
  remark: string;
  openSession: boolean;
  verification: string;
};

type Register = {
  date: string;
  timezone: string;
  stats: {
    totalEmployees: number;
    presentToday: number;
    absentToday: number;
    onLeave: number;
    lateArrivals: number;
    halfDay: number;
    earlyDepartures: number;
    checkedOut: number;
    inside: number;
    attendancePercentage: number;
  };
  hourly: { hour: string; count: number }[];
  departments: { name: string; present: number; absent: number }[];
  inside: Row[];
  recentIn: Row[];
  recentOut: Row[];
  late: Row[];
  early: Row[];
  rows: Row[];
};

const PAGE = 12;

export default function AttendancePage() {
  const [date, setDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [designationId, setDesignationId] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"name" | "in" | "late">("name");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(false);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const org = useApiData<{ departments: Department[]; designations: Designation[]; shifts: Shift[] }>("/api/org");
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=all");
  const register = useApiData<Register>(`/api/attendance/register?date=${date}`);
  useLiveAttendance(register.data?.date ?? "", register.reload);
  const zone = register.data?.timezone;

  const rows = useMemo(() => {
    const source = (register.data?.rows ?? []).filter((row) => {
      if (departmentId && row.departmentId !== departmentId) return false;
      if (designationId && row.designationId !== designationId) return false;
      if (shiftId && row.shiftId !== shiftId) return false;
      if (status && row.status !== status) return false;
      return `${row.employeeName} ${row.employeeCode}`.toLowerCase().includes(q.toLowerCase());
    });
    return [...source].sort((a, b) => {
      if (sort === "late") return b.lateMinutes - a.lateMinutes;
      if (sort === "in") return (a.checkInAt ?? "9").localeCompare(b.checkInAt ?? "9");
      return a.employeeName.localeCompare(b.employeeName);
    });
  }, [register.data?.rows, departmentId, designationId, shiftId, status, q, sort]);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = rows.slice(currentPage * PAGE, currentPage * PAGE + PAGE);
  const stats = register.data?.stats;

  async function correct(form: FormData) {
    if (!window.confirm("Save this correction? The calculated times stay in the audit log.")) return;
    await postJson("/api/attendance/correct", {
      employeeId: String(form.get("employeeId")),
      date: String(form.get("date") || register.data?.date || ""),
      checkIn: String(form.get("checkIn") || ""),
      checkOut: String(form.get("checkOut") || ""),
      reason: String(form.get("reason")),
      note: String(form.get("note") || ""),
      status: String(form.get("status") || "") || undefined,
    });
    toast.success("Correction saved. The original times stay in the audit log.");
    setOpen(false);
    void register.reload();
  }

  async function addHoliday(form: FormData) {
    await postJson("/api/holidays", { date: String(form.get("date")), name: String(form.get("name")) });
    toast.success("Holiday added.");
    setHolidayOpen(false);
    void register.reload();
  }

  function exportHref(format: string) {
    const day = register.data?.date ?? "";
    const params = new URLSearchParams({ type: "daily", from: day, to: day, departmentId, designationId, shiftId, status, format });
    if (q.trim()) params.set("q", q.trim());
    return `/api/reports?${params.toString()}`;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Time"
        title="Attendance"
        description="Today’s register is calculated from shifts, leave, holidays, and real punch records."
        actions={<><Button variant="secondary" onClick={() => setHolidayOpen(true)}>Add holiday</Button><Button onClick={() => setOpen(true)}>Correct a record</Button></>}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total employees" value={stats?.totalEmployees} icon={Users} tone="bg-indigo-50 text-indigo-700" loading={register.loading} />
        <StatCard label="Present today" value={stats?.presentToday} icon={UserCheck} tone="bg-emerald-50 text-emerald-700" loading={register.loading} />
        <StatCard label="Absent today" value={stats?.absentToday} icon={UserX} tone="bg-rose-50 text-rose-700" loading={register.loading} />
        <StatCard label="On leave" value={stats?.onLeave} icon={Palmtree} tone="bg-sky-50 text-sky-700" loading={register.loading} />
        <StatCard label="Late arrivals" value={stats?.lateArrivals} icon={Timer} tone="bg-amber-50 text-amber-800" loading={register.loading} />
        <StatCard label="Half day" value={stats?.halfDay} icon={Clock} tone="bg-orange-50 text-orange-800 dark:bg-orange-500/15 dark:text-orange-200" loading={register.loading} />
        <StatCard label="Early departures" value={stats?.earlyDepartures} icon={Timer} tone="bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200" loading={register.loading} />
        <StatCard label="Checked out" value={stats?.checkedOut} icon={DoorOpen} tone="bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200" loading={register.loading} />
        <StatCard label="Attendance" value={stats ? `${stats.attendancePercentage}%` : null} icon={Percent} tone="bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200" loading={register.loading} />
        <StatCard label="Currently inside" value={stats?.inside} icon={DoorOpen} tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200" loading={register.loading} />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="p-4">
          <h2 className="font-semibold">Hourly check-ins</h2>
          <div className="mt-3 h-56">
            {(register.data?.hourly.length ?? 0) === 0 ? <EmptyState title="No check-ins yet" body="Punches appear here by the hour they were recorded." /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={register.data?.hourly}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} width={28} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
        <Card className="p-4">
          <h2 className="font-semibold">Department attendance</h2>
          <div className="mt-3 h-56">
            {(register.data?.departments.length ?? 0) === 0 ? <EmptyState title="No departments in today’s register" body="Active employees show up after their shift has started." /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={register.data?.departments}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} width={28} />
                  <Tooltip />
                  <Bar dataKey="present" fill="#059669" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="absent" fill="#e11d48" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Activity title="Currently inside" rows={register.data?.inside ?? []} zone={zone} empty="Nobody is checked in without a check-out." />
        <Activity title="Recent check-ins" rows={register.data?.recentIn ?? []} zone={zone} empty="No check-ins for this date." />
        <Activity title="Recent check-outs" rows={register.data?.recentOut ?? []} zone={zone} empty="No check-outs for this date." />
        <Activity title="Late arrivals" rows={register.data?.late ?? []} zone={zone} empty="No late arrivals." late />
        <Activity title="Early departures" rows={register.data?.early ?? []} zone={zone} empty="No early departures." early />
      </div>
      <Card>
        <div className="grid gap-3 border-b border-line p-4 md:grid-cols-3 xl:grid-cols-6">
          <Field label="Date"><Input type="date" value={date || register.data?.date || ""} onChange={(event) => { setDate(event.target.value); setPage(0); }} /></Field>
          <Field label="Search"><Input value={q} onChange={(event) => { setQ(event.target.value); setPage(0); }} placeholder="Name or ID" /></Field>
          <Field label="Department"><Select value={departmentId} onChange={(event) => { setDepartmentId(event.target.value); setPage(0); }}><option value="">All</option>{org.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          <Field label="Designation"><Select value={designationId} onChange={(event) => { setDesignationId(event.target.value); setPage(0); }}><option value="">All</option>{org.data?.designations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          <Field label="Shift"><Select value={shiftId} onChange={(event) => { setShiftId(event.target.value); setPage(0); }}><option value="">All</option>{org.data?.shifts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          <Field label="Status"><Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(0); }}><option value="">All</option>{Object.entries(ATTENDANCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex gap-2 text-sm">
            <button className={sort === "name" ? "font-semibold" : "text-muted"} onClick={() => setSort("name")} type="button">Name</button>
            <button className={sort === "in" ? "font-semibold" : "text-muted"} onClick={() => setSort("in")} type="button">Check-in</button>
            <button className={sort === "late" ? "font-semibold" : "text-muted"} onClick={() => setSort("late")} type="button">Late</button>
          </div>
          <div className="flex gap-2">
            <a className="text-sm font-medium text-brand" href={exportHref("xlsx")}>Excel</a>
            <a className="text-sm font-medium text-brand" href={exportHref("csv")}>CSV</a>
            <a className="text-sm font-medium text-brand" href={exportHref("pdf")}>PDF</a>
          </div>
        </div>
        {register.loading ? <p className="p-6 text-sm text-muted">Loading the register…</p> : register.error ? <EmptyState title="Attendance could not load" body={register.error} /> : rows.length === 0 ? <EmptyState title="Nothing for this filter" body="Try another date, or wait until the shift and grace period have started." /> : (
          <>
            <div className="space-y-3 p-4 md:hidden">
              {visible.map((row) => (
                <Link key={row.employeeId} href={`/admin/attendance/${row.employeeId}`} className="block rounded-2xl border border-line p-3">
                  <span className="flex items-center justify-between gap-2"><span className="font-medium">{row.employeeName}</span><StatusBadge value={row.status} /></span>
                  <span className="mt-1 block text-xs text-muted">{row.employeeCode} · {row.departmentName} · {row.designationName}</span>
                  <span className="mt-2 block text-sm">{formatCompanyTime(row.checkInAt, zone ?? "Asia/Kolkata")} – {formatCompanyTime(row.checkOutAt, zone ?? "Asia/Kolkata")} · {formatMinutes(row.workMinutes)}</span>
                  <span className="mt-1 block text-xs text-muted">{row.source}{row.lateMinutes ? ` · Late ${formatMinutes(row.lateMinutes)}` : ""}{row.earlyMinutes ? ` · Early ${formatMinutes(row.earlyMinutes)}` : ""}{row.remark ? ` · ${row.remark}` : ""}</span>
                </Link>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[1200px] text-left text-sm">
              <thead className="border-y border-line text-xs uppercase text-muted">
                <tr>
                  {["ID", "Employee", "Department", "Designation", "Shift", "In", "Out", "Work", "Late", "Early", "Overtime", "Status", "Source", "Remarks", "Verification", ""].map((label) => <th key={label || "open"} className="px-3 py-2 font-medium">{label}</th>)}
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.employeeId} className="border-b border-line/70">
                    <td className="px-3 py-2">{row.employeeCode}</td>
                    <td className="px-3 py-2"><Link href={`/admin/attendance/${row.employeeId}`} className="flex items-center gap-2 font-medium"><Avatar name={row.employeeName} src={row.photoURL} /><span>{row.employeeName}</span></Link></td>
                    <td className="px-3 py-2">{row.departmentName}</td>
                    <td className="px-3 py-2">{row.designationName}</td>
                    <td className="px-3 py-2">{row.shiftName}</td>
                    <td className="px-3 py-2">{formatCompanyTime(row.checkInAt, zone ?? "Asia/Kolkata")}</td>
                    <td className="px-3 py-2">{formatCompanyTime(row.checkOutAt, zone ?? "Asia/Kolkata")}</td>
                    <td className="px-3 py-2">{formatMinutes(row.workMinutes)}</td>
                    <td className="px-3 py-2">{row.lateMinutes ? formatMinutes(row.lateMinutes) : "—"}</td>
                    <td className="px-3 py-2">{row.earlyMinutes ? formatMinutes(row.earlyMinutes) : "—"}</td>
                    <td className="px-3 py-2">{row.overtimeMinutes ? formatMinutes(row.overtimeMinutes) : "—"}</td>
                    <td className="px-3 py-2"><StatusBadge value={row.status} /></td>
                    <td className="px-3 py-2">{row.source}</td>
                    <td className="px-3 py-2">{row.remark || "—"}</td>
                    <td className="px-3 py-2">{row.verification}</td>
                    <td className="px-3 py-2"><Link className="text-brand" href={`/admin/attendance/${row.employeeId}`}>History</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        )}
        <div className="flex items-center justify-between px-4 py-3 text-sm">
          <span className="text-muted">{rows.length} people</span>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button>
            <Button variant="secondary" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</Button>
          </div>
        </div>
      </Card>
      <Dialog open={open} onClose={() => setOpen(false)} title="Correct attendance">
        <form className="grid gap-3" action={(form) => void correct(form).catch((error) => toast.error(error instanceof Error ? error.message : "Could not save"))}>
          <Field label="Employee"><Select name="employeeId" required><option value="">Choose</option>{people.data?.items.map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}</Select></Field>
          <Field label="Date"><Input name="date" type="date" required defaultValue={register.data?.date} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Check in"><Input name="checkIn" type="time" /></Field>
            <Field label="Check out"><Input name="checkOut" type="time" /></Field>
          </div>
          <Field label="Status override"><Select name="status" defaultValue=""><option value="">Keep calculated status</option>{Object.entries(ATTENDANCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
          <Field label="Reason"><Textarea name="reason" required minLength={3} /></Field>
          <Field label="Notes"><Textarea name="note" /></Field>
          <p className="text-xs text-muted">Original times and selfie evidence stay on the record. This writes an immutable correction log.</p>
          <Button type="submit">Save correction</Button>
        </form>
      </Dialog>
      <Dialog open={holidayOpen} onClose={() => setHolidayOpen(false)} title="Company holiday">
        <form className="grid gap-3" action={(form) => void addHoliday(form).catch((error) => toast.error(error instanceof Error ? error.message : "Could not save"))}>
          <Field label="Date"><Input name="date" type="date" required /></Field>
          <Field label="Name"><Input name="name" required minLength={2} /></Field>
          <Button type="submit">Add holiday</Button>
        </form>
      </Dialog>
    </div>
  );
}

function Activity({ title, rows, zone, empty, late, early }: { title: string; rows: Row[]; zone?: string; empty: string; late?: boolean; early?: boolean }) {
  return (
    <Card className="p-4">
      <h2 className="font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="mt-3 text-sm text-muted">{empty}</p> : (
        <ul className="mt-3 divide-y divide-line">
          {rows.slice(0, 6).map((row) => (
            <li key={`${title}-${row.employeeId}`} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="flex items-center gap-2"><Avatar name={row.employeeName} src={row.photoURL} /><span><span className="block font-medium">{row.employeeName}</span><span className="text-xs text-muted">{row.employeeCode} · {row.departmentName}</span></span></span>
              <span className="text-right text-xs text-muted">{late ? `${row.lateMinutes} min late` : early ? `${row.earlyMinutes} min early` : formatCompanyTime(row.checkOutAt && title.includes("out") ? row.checkOutAt : row.checkInAt, zone ?? "Asia/Kolkata")}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
