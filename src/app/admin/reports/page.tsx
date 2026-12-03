"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { addDays, companyToday, shiftMonths, weekdayFromDateString } from "@/lib/time";
import { downloadBlob, filenameFromDisposition } from "@/lib/utils";
import type { Department, Designation, Employee, ReportTable, Shift } from "@/types";

const GROUPS = [
  ["Employees", [["master", "Employee master"], ["status", "Employee status"], ["designation", "By designation"], ["joining", "New joiners"], ["exit", "Terminated employees"]]],
  ["Attendance", [["daily", "Daily attendance"], ["monthly", "Monthly attendance"], ["employee", "Employee attendance"], ["department", "Department attendance"], ["late", "Late arrivals"], ["early", "Early leaving"], ["absentee", "Absent employees"], ["half", "Half day"], ["incomplete", "Missing punches"], ["corrections", "Attendance corrections"], ["overtime", "Overtime"]]],
  ["Leave", [["leave", "Leave applications"], ["upcoming", "Upcoming approved leave"], ["unpaidleave", "Unpaid leave"], ["balance", "Leave balances"]]],
  ["Shifts", [["shiftmaster", "Shift master"], ["shift", "Shift allocation"], ["shiftchange", "Shift changes"], ["weeklyoff", "Weekly offs"]]],
  ["Holidays", [["holiday", "Holiday calendar"]]],
  ["Payroll", [["payroll", "Payroll register"], ["payrollpay", "Payroll payments"], ["revisions", "Salary revisions"]]],
  ["Audit", [["audit", "Activity"]]],
] as const;

const DATED = new Set(["joining", "daily", "monthly", "employee", "department", "late", "early", "absentee", "half", "overtime", "incomplete", "corrections", "leave", "unpaidleave", "upcoming", "shiftchange", "holiday", "payroll", "payrollpay", "revisions", "audit"]);
const DESIGNATION = new Set(["master", "status", "designation", "joining", "exit", "daily", "monthly", "employee", "department", "late", "early", "absentee", "half", "overtime", "incomplete", "corrections", "shift", "weeklyoff", "shiftchange"]);
const SHIFT = new Set(["daily", "monthly", "employee", "department", "late", "early", "absentee", "half", "overtime", "incomplete", "shift", "weeklyoff", "shiftchange"]);
const PERSON = new Set(["master", "status", "designation", "joining", "exit", "balance", "daily", "monthly", "employee", "department", "late", "early", "absentee", "half", "overtime", "incomplete", "corrections", "leave", "unpaidleave", "upcoming", "shift", "weeklyoff", "shiftchange", "payroll", "payrollpay", "revisions"]);

const HINTS: Record<string, string> = {
  master: "Current employee records. The date range is not applied.",
  status: "Current employment status. Choose Active, Inactive, or Terminated to narrow the list.",
  designation: "Current employees grouped by designation and department.",
  exit: "Everyone whose status is terminated. No exit date is stored, so the date range is not applied.",
  shift: "The shift stored on each employee profile today.",
  shiftmaster: "Current shift records, including start, end, grace, and weekly off.",
  weeklyoff: "The weekly off stored on each employee profile.",
  balance: "Stored leave allocation and use for the current leave year. Remaining is allocation minus use, and it is never shown below zero.",
  late: "Days the attendance policy classifies as late, including a status override.",
  early: "Days with stored early-departure minutes. A missing punch is not treated as an early departure.",
  absentee: "Days the attendance policy classifies as absent. Weekly offs, holidays, approved leave, and days that are not yet due are excluded. Limited to 31 days.",
  incomplete: "Days with a punch that the attendance policy still treats as incomplete.",
  corrections: "Saved attendance corrections in the date range.",
  payroll: "Stored payroll rows for each month in the range. A month with 500 stored rows is marked incomplete.",
  payrollpay: "A payment date, reference, and method appear only when the stored status is Paid.",
  revisions: "Salary revisions whose effective date falls in the range.",
  upcoming: "Approved leave that starts today or later and overlaps the selected range.",
  holiday: "Company holidays, plus department holidays when a department is selected.",
  audit: "Activity stored in the audit log. HR does not see sign-in or password events.",
  monthly: "Present includes an open punch. Late and half day stay in their own columns. A terminated profile appears only for days that still have an attendance record.",
  daily: "A terminated profile appears only for days that still have an attendance record. Days before a shift starts are not marked absent.",
};

type Preview = ReportTable & { total?: number; page?: number; pageSize?: number; generatedAt?: string };
type SavedReport = { name: string; type: string; from: string; to: string; departmentId: string; designationId: string; shiftId: string; status: string; employeeId: string; q: string };

export default function ReportsPage() {
  const org = useApiData<{ departments: Department[]; designations: Designation[]; shifts: Shift[] }>("/api/org");
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=all");
  const settings = useApiData<{ timezone?: string }>("/api/settings");
  const [type, setType] = useState("daily");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [designationId, setDesignationId] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [status, setStatus] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("");
  const [columns, setColumns] = useState<string[]>([]);
  const [table, setTable] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const exporting = useRef(false);
  const [saved, setSaved] = useState<SavedReport[]>(() => {
    if (typeof window === "undefined") return [];
    try { return JSON.parse(localStorage.getItem("rk-report-configs") || "[]") as SavedReport[]; } catch { return []; }
  });

  const zone = settings.data?.timezone || "Asia/Kolkata";
  const showDates = DATED.has(type);
  const showDepartment = type !== "shiftmaster" && type !== "audit";
  const showDesignation = DESIGNATION.has(type);
  const showShift = SHIFT.has(type);
  const showPerson = PERSON.has(type);

  function query(format?: string, pageOverride = page, sortOverride = sort) {
    const params = new URLSearchParams({ type, from, to, departmentId, designationId, shiftId, status, employeeId, q, page: String(pageOverride), sort: sortOverride });
    if (columns.length) params.set("columns", columns.join(","));
    if (format) params.set("format", format);
    return `/api/reports?${params.toString()}`;
  }

  async function preview(pageOverride = page, sortOverride = sort) {
    setLoading(true);
    try { setTable(await api<Preview>(query(undefined, pageOverride, sortOverride))); } catch (error) { toast.error(error instanceof Error ? error.message : "Report failed"); } finally { setLoading(false); }
  }

  async function download(format: "xlsx" | "pdf" | "csv") {
    if (exporting.current) return;
    exporting.current = true;
    try {
      const response = await fetch(query(format));
      if (!response.ok) {
        const payload = await response.json().catch(() => ({ error: "Export failed" }));
        toast.error(payload.error || "Export failed");
        return;
      }
      downloadBlob(await response.blob(), filenameFromDisposition(response.headers.get("Content-Disposition"), `report.${format}`));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed");
    } finally {
      exporting.current = false;
    }
  }

  function applyRange(preset: "today" | "week" | "month" | "previous") {
    const today = companyToday(zone);
    if (preset === "today") { setFrom(today); setTo(today); }
    if (preset === "week") {
      const weekday = weekdayFromDateString(today);
      setFrom(addDays(today, weekday === 0 ? -6 : 1 - weekday));
      setTo(today);
    }
    if (preset === "month") { setFrom(`${today.slice(0, 7)}-01`); setTo(today); }
    if (preset === "previous") {
      setFrom(shiftMonths(`${today.slice(0, 7)}-01`, -1));
      setTo(addDays(`${today.slice(0, 7)}-01`, -1));
    }
    setPage(1);
    setTable(null);
  }

  function reset() {
    setType("daily");
    setFrom("");
    setTo("");
    setDepartmentId("");
    setDesignationId("");
    setShiftId("");
    setStatus("");
    setEmployeeId("");
    setQ("");
    setPage(1);
    setSort("");
    setColumns([]);
    setTable(null);
  }

  function restore(item: SavedReport) {
    setType(item.type);
    setFrom(item.from);
    setTo(item.to);
    setDepartmentId(item.departmentId);
    setDesignationId(item.designationId);
    setShiftId(item.shiftId);
    setStatus(item.status);
    setEmployeeId(item.employeeId);
    setQ(item.q);
    setPage(1);
    setTable(null);
  }

  const departmentName = org.data?.departments.find((item) => item.id === departmentId)?.name;
  const designationName = org.data?.designations.find((item) => item.id === designationId)?.name;
  const shiftName = org.data?.shifts.find((item) => item.id === shiftId)?.name;
  const employeeName = people.data?.items.find((item) => item.id === employeeId)?.fullName;
  const applied = [showDates ? (from || to ? `${from || "company today"} to ${to || from || "company today"}` : "Company today") : "", departmentName, designationName, shiftName, status, employeeName, q].filter(Boolean).join(" · ");
  const pageSize = table?.pageSize ?? 50;
  const total = table?.total ?? table?.rows.length ?? 0;
  const lastPage = !table || page * pageSize >= total;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Insight" title="Reports" description="Preview a report, then export the same rows to Excel, PDF, or CSV. Exports follow the filters on this page." />
      <Card className="space-y-4 p-4 print:hidden">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Field label="Report"><Select value={type} onChange={(event) => { setType(event.target.value); setStatus(""); setPage(1); setColumns([]); setSort(""); setTable(null); }}>{GROUPS.map(([group, items]) => <optgroup key={group} label={group}>{items.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</optgroup>)}</Select></Field>
          {showDates ? <Field label="From"><Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field> : null}
          {showDates ? <Field label="To"><Input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field> : null}
          {showDepartment ? <Field label="Department"><Select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}><option value="">All</option>{org.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field> : null}
          {showDesignation ? <Field label="Designation"><Select value={designationId} onChange={(event) => setDesignationId(event.target.value)}><option value="">All</option>{org.data?.designations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field> : null}
          {showShift ? <Field label="Shift"><Select value={shiftId} onChange={(event) => setShiftId(event.target.value)}><option value="">All</option>{org.data?.shifts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field> : null}
          <StatusField type={type} status={status} onChange={setStatus} />
          {showPerson ? <Field label="Employee"><Select value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}><option value="">All</option>{people.data?.items.map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}</Select></Field> : null}
          {type !== "holiday" && type !== "shiftmaster" ? <Field label="Search"><Input value={q} onChange={(event) => setQ(event.target.value)} placeholder={type === "audit" ? "Actor, action, or summary" : "Name or employee ID"} /></Field> : null}
        </div>
        {showDates ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => applyRange("today")}>Today</Button>
            <Button size="sm" variant="secondary" onClick={() => applyRange("week")}>This week</Button>
            <Button size="sm" variant="secondary" onClick={() => applyRange("month")}>This month</Button>
            <Button size="sm" variant="secondary" onClick={() => applyRange("previous")}>Previous month</Button>
          </div>
        ) : null}
        <p className="text-sm text-muted">{HINTS[type] ?? "The preview uses the filters above. Export downloads every row in that result, up to the report limit."}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => { setPage(1); void preview(1); }} disabled={loading}>{loading ? "Building…" : "Preview"}</Button>
          <Button variant="secondary" onClick={() => void download("xlsx")}>Excel</Button>
          <Button variant="secondary" onClick={() => void download("pdf")}>PDF</Button>
          <Button variant="secondary" onClick={() => void download("csv")}>CSV</Button>
          <Button variant="ghost" onClick={() => window.print()}>Print</Button>
          <Button variant="ghost" onClick={reset}>Reset</Button>
          <Button variant="ghost" onClick={() => {
            const next = [{ name: `${type} ${from || "today"}`, type, from, to, departmentId, designationId, shiftId, status, employeeId, q }, ...saved].slice(0, 8);
            localStorage.setItem("rk-report-configs", JSON.stringify(next));
            setSaved(next);
            toast.success("Report filters saved in this browser");
          }}>Save filters</Button>
        </div>
        {saved.length ? <div className="flex flex-wrap gap-2">{saved.map((item) => <Button key={`${item.name}-${item.type}-${item.from}`} size="sm" variant="secondary" onClick={() => restore(item)}>{item.name}</Button>)}</div> : null}
      </Card>
      <Card>
        {!table ? <EmptyState title={loading ? "Building the report" : "No preview yet"} body={loading ? "Reading the stored records for the selected filters." : "Choose a report and preview it. Blank dates use the company timezone's today."} /> : table.rows.length === 0 ? (
          <EmptyState title="No matching records" body={`${table.title}. ${applied || "No extra filters."} ${table.truncated ? "The source also reached its read limit." : ""}`} />
        ) : (
          <div className="overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
              <div>
                <h2 className="font-semibold">{table.title}</h2>
                <p className="text-xs text-muted">{applied}{table.generatedAt ? ` · Generated ${table.generatedAt}` : ""} · {total} {total === 1 ? "row" : "rows"} · page {page}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={page <= 1 || loading} onClick={() => { const next = Math.max(1, page - 1); setPage(next); void preview(next); }}>Previous</Button>
                <Button size="sm" variant="secondary" disabled={lastPage || loading} onClick={() => { const next = page + 1; setPage(next); void preview(next); }}>Next</Button>
              </div>
            </div>
            {table.truncated ? <p className="px-5 pb-3 text-sm text-amber-700 dark:text-amber-300">This result reached the report limit. Narrow the dates or filters before treating it as the full set. The export contains these same rows.</p> : null}
            <div className="flex flex-wrap gap-2 px-5 pb-3">{table.columns.map((column) => <label key={column} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={columns.length === 0 || columns.includes(column)} onChange={(event) => setColumns((current) => { const base = current.length ? current : table.columns; return event.target.checked ? [...new Set([...base, column])] : base.filter((item) => item !== column); })} />{column}</label>)}<Select value={sort} onChange={(event) => { setSort(event.target.value); void preview(page, event.target.value); }} className="h-8 w-44"><option value="">Sort</option>{table.columns.map((column) => <option key={column} value={`${column}:asc`}>{column} A–Z</option>)}{table.columns.map((column) => <option key={`${column}-desc`} value={`${column}:desc`}>{column} Z–A</option>)}</Select></div>
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-y border-line text-xs uppercase text-muted"><tr>{table.columns.map((column) => <th key={column} className="px-3 py-2 font-medium">{column}</th>)}</tr></thead>
              <tbody>{table.rows.map((row, index) => <tr key={index} className="border-b border-line/70">{row.map((cell, cellIndex) => <td key={cellIndex} className="px-3 py-2">{cell}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function StatusField({ type, status, onChange }: { type: string; status: string; onChange: (value: string) => void }) {
  const options = type === "leave" || type === "unpaidleave"
    ? [["pending", "Pending"], ["approved", "Approved"], ["rejected", "Rejected"], ["cancelled", "Cancelled"], ["info_requested", "Needs information"]]
    : type === "master" || type === "status" || type === "designation"
      ? [["active", "Active"], ["inactive", "Inactive"], ["terminated", "Terminated"]]
      : type === "payroll" || type === "payrollpay"
        ? [["DRAFT", "Draft"], ["PENDING_APPROVAL", "Awaiting approval"], ["APPROVED", "Approved"], ["FINALIZED", "Finalized"], ["PAID", "Paid"]]
        : type === "audit"
          ? [["success", "Success"], ["failure", "Failure"]]
          : ["daily", "employee", "late", "early", "absentee", "half", "overtime", "incomplete"].includes(type)
            ? [["present", "Present"], ["late", "Late"], ["half_day", "Half day"], ["absent", "Absent"], ["on_leave", "On leave"], ["incomplete", "Incomplete"], ["weekly_off", "Weekly off"], ["holiday", "Holiday"]]
            : [];
  if (!options.length) return null;
  return <Field label="Status"><Select value={status} onChange={(event) => onChange(event.target.value)}><option value="">All</option>{options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>;
}
