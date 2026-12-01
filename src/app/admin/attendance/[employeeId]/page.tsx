"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Avatar, Button, Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { api, postJson } from "@/lib/api";
import { addDays, eachDate, formatCompanyDate, formatCompanyTime, shiftMonths, weekdayFromDateString } from "@/lib/time";
import { formatMinutes } from "@/lib/utils";
import type { AttendanceStatus, EvidenceStatus } from "@/types";

type Day = {
  date: string;
  status: AttendanceStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
  workMinutes: number | null;
  lateMinutes: number;
  earlyMinutes: number;
  overtimeMinutes: number;
  verification: string;
  attendanceId: string;
  checkInEvidence: boolean;
  checkOutEvidence: boolean;
  checkInVerificationStatus: EvidenceStatus;
  checkOutVerificationStatus: EvidenceStatus;
};

type Payload = {
  timezone: string;
  employee: {
    fullName: string;
    employeeCode: string;
    photoURL: string;
    departmentName: string;
    designationName: string;
    shiftName: string;
  };
  manualVerificationFallback: boolean;
  summary: {
    present: number;
    absent: number;
    leave: number;
    late: number;
    early: number;
    halfDay: number;
    weeklyOff: number;
    holiday: number;
    workMinutes: number;
    overtimeMinutes: number;
    attendancePercentage: number;
  };
  days: Day[];
  corrections: { id: string; date: string; reason: string; note: string; actorName: string; at: string | null; beforeStatus: string; afterStatus: string }[];
};

const COLORS: Record<string, string> = {
  present: "bg-emerald-500",
  late: "bg-amber-400",
  absent: "bg-rose-500",
  on_leave: "bg-sky-500",
  half_day: "bg-orange-500",
  weekly_off: "bg-slate-300 dark:bg-slate-500",
  holiday: "bg-violet-500",
  incomplete: "bg-orange-300",
};

export default function EmployeeAttendancePage() {
  const params = useParams<{ employeeId: string }>();
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  });
  const from = cursor;
  const to = addDays(shiftMonths(cursor, 1), -1);
  const history = useApiData<Payload>(`/api/attendance/employee?employeeId=${params.employeeId}&from=${from}&to=${to}`);
  const [selected, setSelected] = useState<string>("");
  const [preview, setPreview] = useState<{ label: string; url: string } | null>(null);
  const byDate = useMemo(() => new Map((history.data?.days ?? []).map((day) => [day.date, day])), [history.data?.days]);
  const selectedDay = byDate.get(selected);
  const offset = weekdayFromDateString(from);
  const cells = Array.from({ length: offset }, () => "").concat(eachDate(from, to));

  async function openSelfie(day: Day, kind: "check_in" | "check_out") {
    try {
      const result = await api<{ url: string }>(`/api/attendance/evidence?id=${encodeURIComponent(day.attendanceId)}&kind=${kind}`);
      setPreview({ label: kind === "check_in" ? "Check-in selfie" : "Check-out selfie", url: result.url });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the selfie.");
    }
  }

  async function reviewSelfie(day: Day, kind: "check_in" | "check_out", action: "confirm" | "delete") {
    const verb = action === "confirm" ? "confirm this selfie as an HR review" : "delete this selfie";
    if (!window.confirm(`Do you want to ${verb}? Punch times stay on the record.`)) return;
    try {
      await postJson("/api/attendance/evidence", { action, id: day.attendanceId, kind });
      toast.success(action === "confirm" ? "Marked as confirmed by HR" : "Selfie deleted");
      setPreview(null);
      await history.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the selfie.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="History"
        title={history.data?.employee.fullName ?? "Attendance"}
        description="Month totals use the assigned shift, leave, holidays, and server punch times. Overtime shown here is calculated and is not approved for pay."
        actions={<div className="flex gap-2"><Button variant="secondary" onClick={() => setCursor(shiftMonths(cursor, -1))}>Previous</Button><Button variant="secondary" onClick={() => setCursor(shiftMonths(cursor, 1))}>Next</Button></div>}
      />
      {history.loading ? <p className="text-sm text-muted">Loading this month…</p> : history.error ? <EmptyState title="Could not load this employee" body={history.error} /> : (
        <>
          <Card className="flex flex-wrap items-center gap-4 p-4">
            <Avatar name={history.data?.employee.fullName ?? ""} src={history.data?.employee.photoURL} />
            <div>
              <p className="font-semibold">{history.data?.employee.employeeCode}</p>
              <p className="text-sm text-muted">{history.data?.employee.departmentName} · {history.data?.employee.designationName}</p>
              <p className="text-sm text-muted">{history.data?.employee.shiftName}</p>
            </div>
          </Card>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Present", history.data?.summary.present],
              ["Absent", history.data?.summary.absent],
              ["Leave", history.data?.summary.leave],
              ["Late", history.data?.summary.late],
              ["Early", history.data?.summary.early],
              ["Half day", history.data?.summary.halfDay],
              ["Weekly off", history.data?.summary.weeklyOff],
              ["Holiday", history.data?.summary.holiday],
              ["Work", formatMinutes(history.data?.summary.workMinutes)],
              ["Overtime", formatMinutes(history.data?.summary.overtimeMinutes)],
              ["Attendance", history.data ? `${history.data.summary.attendancePercentage}%` : "—"],
            ].map(([label, value]) => (
              <Card key={String(label)} className="p-4"><p className="text-xs uppercase text-muted">{label}</p><p className="mt-2 text-2xl font-semibold">{value ?? "—"}</p></Card>
            ))}
          </div>
          <Card className="p-4">
            <h2 className="font-semibold">{formatCompanyDate(from)} calendar</h2>
            <div className="mt-3 grid grid-cols-7 gap-2 text-center text-xs text-muted">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div key={day}>{day}</div>)}
            </div>
            <div className="mt-2 grid grid-cols-7 gap-2">
              {cells.map((date, index) => {
                const day = date ? byDate.get(date) : undefined;
                return (
                  <button key={`${date}-${index}`} type="button" disabled={!date} onClick={() => setSelected(date)} className={`min-h-14 rounded-xl border border-line p-2 text-left text-xs ${selected === date ? "ring-2 ring-brand" : ""}`}>
                    <span>{date ? date.slice(-2) : ""}</span>
                    {day ? <span className={`mt-2 block h-2 w-2 rounded-full ${COLORS[day.status] ?? "bg-slate-200"}`} /> : null}
                  </button>
                );
              })}
            </div>
            {selectedDay ? (
              <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                <p>Status <StatusBadge value={selectedDay.status} /></p>
                <p>Check in {formatCompanyTime(selectedDay.checkInAt, history.data?.timezone ?? "Asia/Kolkata")}</p>
                <p>Check out {formatCompanyTime(selectedDay.checkOutAt, history.data?.timezone ?? "Asia/Kolkata")}</p>
                <p>Work {formatMinutes(selectedDay.workMinutes)}</p>
                <p>Late {selectedDay.lateMinutes} min · Early {selectedDay.earlyMinutes} min</p>
                <p>Verification {selectedDay.verification}</p>
                <div className="flex flex-wrap gap-2 sm:col-span-2">
                  {selectedDay.checkInEvidence ? <Button variant="secondary" onClick={() => void openSelfie(selectedDay, "check_in")}>View check-in selfie</Button> : null}
                  {selectedDay.checkOutEvidence ? <Button variant="secondary" onClick={() => void openSelfie(selectedDay, "check_out")}>View check-out selfie</Button> : null}
                  {history.data?.manualVerificationFallback && selectedDay.checkInEvidence && selectedDay.checkInVerificationStatus === "unverified" ? <Button variant="secondary" onClick={() => void reviewSelfie(selectedDay, "check_in", "confirm")}>Confirm check-in</Button> : null}
                  {history.data?.manualVerificationFallback && selectedDay.checkOutEvidence && selectedDay.checkOutVerificationStatus === "unverified" ? <Button variant="secondary" onClick={() => void reviewSelfie(selectedDay, "check_out", "confirm")}>Confirm check-out</Button> : null}
                  {selectedDay.checkInEvidence ? <Button variant="secondary" onClick={() => void reviewSelfie(selectedDay, "check_in", "delete")}>Delete check-in selfie</Button> : null}
                  {selectedDay.checkOutEvidence ? <Button variant="secondary" onClick={() => void reviewSelfie(selectedDay, "check_out", "delete")}>Delete check-out selfie</Button> : null}
                </div>
                {preview ? <div className="sm:col-span-2"><p className="mb-2 text-sm text-muted">{preview.label}. This link expires in 10 minutes and is not a public file URL.</p><img src={preview.url} alt={preview.label} className="max-h-72 rounded-2xl bg-slate-100 object-contain" /></div> : null}
              </div>
            ) : <p className="mt-4 text-sm text-muted">Select a date to see times and verification.</p>}
          </Card>
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-line text-xs uppercase text-muted"><tr>{["Date", "In", "Out", "Work", "Late", "Early", "Status", "Verification"].map((label) => <th key={label} className="px-3 py-2 font-medium">{label}</th>)}</tr></thead>
                <tbody>
                  {(history.data?.days ?? []).map((day) => (
                    <tr key={day.date} className="border-b border-line/70">
                      <td className="px-3 py-2">{formatCompanyDate(day.date)}</td>
                      <td className="px-3 py-2">{formatCompanyTime(day.checkInAt, history.data?.timezone ?? "Asia/Kolkata")}</td>
                      <td className="px-3 py-2">{formatCompanyTime(day.checkOutAt, history.data?.timezone ?? "Asia/Kolkata")}</td>
                      <td className="px-3 py-2">{formatMinutes(day.workMinutes)}</td>
                      <td className="px-3 py-2">{day.lateMinutes ? formatMinutes(day.lateMinutes) : "—"}</td>
                      <td className="px-3 py-2">{day.earlyMinutes ? formatMinutes(day.earlyMinutes) : "—"}</td>
                      <td className="px-3 py-2"><StatusBadge value={day.status} /></td>
                      <td className="px-3 py-2">{day.verification}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card className="p-4">
            <h2 className="font-semibold">Correction history</h2>
            {(history.data?.corrections.length ?? 0) === 0 ? <p className="mt-3 text-sm text-muted">No manual correction was saved in this month.</p> : (
              <ul className="mt-3 divide-y divide-line text-sm">
                {history.data?.corrections.map((item) => (
                  <li key={item.id} className="py-3">
                    <p className="font-medium">{formatCompanyDate(item.date)} · {item.actorName || "HR"}</p>
                    <p className="text-muted">{item.reason}{item.note ? ` · ${item.note}` : ""}</p>
                    <p className="text-xs text-muted">{item.beforeStatus || "—"} → {item.afterStatus || "—"}{item.at ? ` · ${formatCompanyTime(item.at, history.data?.timezone ?? "Asia/Kolkata")}` : ""}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
