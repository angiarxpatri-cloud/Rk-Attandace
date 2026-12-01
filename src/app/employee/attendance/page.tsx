"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatusBadge } from "@/components/ui";
import { ATTENDANCE_LABELS } from "@/lib/labels";
import { formatCompanyDate, formatCompanyTime } from "@/lib/time";
import { formatMinutes } from "@/lib/utils";
import type { AttendanceRecord } from "@/types";

const PAGE_SIZE = 8;

export default function EmployeeAttendancePage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [month, setMonth] = useState("");
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const range = month ? { from: `${month}-01`, to: lastDay(month) } : { from, to: to || from };
  const path = range.from ? `/api/attendance?from=${range.from}&to=${range.to || range.from}${status ? `&status=${status}` : ""}` : null;
  const { data, error, loading } = useApiData<{ items: AttendanceRecord[]; timezone: string }>(path);
  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data?.items ?? []).filter((record) => !needle || `${record.date} ${record.status}`.includes(needle));
  }, [data, query]);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const visible = items.slice(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE);

  async function download(formatName: "csv" | "pdf") {
    if (!range.from) { toast.error("Choose a month or a date range first."); return; }
    const response = await fetch(`/api/portal/attendance/export?format=${formatName}&from=${range.from}&to=${range.to || range.from}`);
    if (!response.ok) { toast.error("Export failed"); return; }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `my-attendance.${formatName}`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="My time" title="Attendance history" description="These punches come from the gate or an HR correction. You can export only your own records." actions={
        <>
          <Button variant="secondary" onClick={() => void download("csv")}>Export CSV</Button>
          <Button variant="secondary" onClick={() => void download("pdf")}>Export PDF</Button>
        </>
      } />
      <Card className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
        <Field label="Month"><Input type="month" value={month} onChange={(event) => { setMonth(event.target.value); setPage(0); }} /></Field>
        <Field label="From"><Input type="date" value={from} disabled={Boolean(month)} onChange={(event) => { setFrom(event.target.value); setPage(0); }} /></Field>
        <Field label="To"><Input type="date" value={to} disabled={Boolean(month)} onChange={(event) => { setTo(event.target.value); setPage(0); }} /></Field>
        <Field label="Status">
          <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(0); }}>
            <option value="">All statuses</option>
            {Object.entries(ATTENDANCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </Field>
        <Field label="Search"><Input value={query} placeholder="Date or status" onChange={(event) => { setQuery(event.target.value); setPage(0); }} /></Field>
      </Card>
      <Card>
        {loading ? <div className="space-y-3 p-5">{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-12" />)}</div> : error ? <EmptyState title="Unavailable" body={error} /> : items.length === 0 ? <EmptyState title={range.from ? "No records in this range" : "Choose a month"} body="Punches appear after you use the gate kiosk." /> : (
          <>
            <div className="divide-y divide-line md:hidden">
              {visible.map((record) => <AttendanceCard key={record.id} record={record} timezone={data?.timezone || "Asia/Kolkata"} />)}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-line text-xs uppercase text-muted"><tr><th className="px-5 py-3">Date</th><th>Day</th><th>In</th><th>Out</th><th>Hours</th><th>Late</th><th>Early</th><th>Status</th><th className="px-5">Verification</th></tr></thead>
                <tbody>
                  {visible.map((record) => (
                    <tr key={record.id} className="border-b border-line/70">
                      <td className="px-5 py-3">{formatCompanyDate(record.date)}</td>
                      <td>{format(new Date(`${record.date}T12:00:00Z`), "EEE")}</td>
                      <td>{formatCompanyTime(record.checkInAt, data?.timezone || "Asia/Kolkata")}</td>
                      <td>{formatCompanyTime(record.checkOutAt, data?.timezone || "Asia/Kolkata")}</td>
                      <td>{formatMinutes(record.workMinutes)}</td>
                      <td>{record.lateMinutes ? formatMinutes(record.lateMinutes) : "—"}</td>
                      <td>{record.earlyMinutes ? formatMinutes(record.earlyMinutes) : "—"}</td>
                      <td><StatusBadge value={record.status} label={ATTENDANCE_LABELS[record.status]} /></td>
                      <td className="px-5">{verificationLabel(record)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="text-muted">{items.length} records</span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button>
                <Button size="sm" variant="secondary" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>Next</Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

function AttendanceCard({ record, timezone }: { record: AttendanceRecord; timezone: string }) {
  return (
    <div className="space-y-1 px-4 py-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium">{formatCompanyDate(record.date)} · {format(new Date(`${record.date}T12:00:00Z`), "EEE")}</p>
        <StatusBadge value={record.status} label={ATTENDANCE_LABELS[record.status]} />
      </div>
      <p className="text-muted">{formatCompanyTime(record.checkInAt, timezone)} – {formatCompanyTime(record.checkOutAt, timezone)} · {formatMinutes(record.workMinutes)}</p>
      {record.lateMinutes || record.earlyMinutes ? <p className="text-xs text-muted">{record.lateMinutes ? `Late ${formatMinutes(record.lateMinutes)}` : ""}{record.lateMinutes && record.earlyMinutes ? " · " : ""}{record.earlyMinutes ? `Left early ${formatMinutes(record.earlyMinutes)}` : ""}</p> : null}
      <p className="text-xs text-muted">{verificationLabel(record)}</p>
    </div>
  );
}

function verificationLabel(record: AttendanceRecord) {
  if (record.verification.identityMatched && record.verification.livenessPassed) return "Face verified";
  if (record.correction) return "HR correction";
  return "Recorded at gate";
}

function lastDay(month: string) {
  const [year, value] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(year, value, 0)).getUTCDate()).padStart(2, "0")}`;
}
