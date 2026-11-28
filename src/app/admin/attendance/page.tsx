"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Avatar, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { postJson } from "@/lib/api";
import { ATTENDANCE_LABELS } from "@/lib/labels";
import { formatCompanyTime } from "@/lib/time";
import { formatMinutes } from "@/lib/utils";
import type { AttendanceRecord, Department, Employee } from "@/types";

export default function AttendancePage() {
  const [date, setDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const org = useApiData<{ departments: Department[] }>("/api/org");
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=all");
  const query = `/api/attendance?date=${date}&from=${date}&to=${date}&departmentId=${departmentId}&status=${status}`;
  const { data, error, loading, reload } = useApiData<{ items: AttendanceRecord[]; timezone: string }>(query);
  const [open, setOpen] = useState(false);
  const rows = (data?.items ?? []).filter((item) => `${item.employeeName} ${item.employeeCode}`.toLowerCase().includes(q.toLowerCase()));

  async function correct(form: FormData) {
    await postJson("/api/attendance/correct", {
      employeeId: String(form.get("employeeId")),
      date: String(form.get("date")),
      checkIn: String(form.get("checkIn") || ""),
      checkOut: String(form.get("checkOut") || ""),
      reason: String(form.get("reason")),
    });
    toast.success("Attendance corrected");
    setOpen(false);
    await reload();
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Time" title="Attendance" description="Daily punches, lateness, working hours, and HR corrections. Absences are calculated from who was expected and did not punch." actions={<Button onClick={() => setOpen(true)}>Correct attendance</Button>} />
      <Card className="grid gap-3 p-4 md:grid-cols-4">
        <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        <Select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
          <option value="">All departments</option>
          {org.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
        <Select value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          <option value="present">Present</option>
          <option value="late">Late</option>
          <option value="half_day">Half day</option>
        </Select>
        <Input placeholder="Filter loaded rows" value={q} onChange={(event) => setQ(event.target.value)} />
      </Card>
      <Card>
        {loading ? <p className="p-6 text-sm text-muted">Loading attendance…</p> : error ? <EmptyState title="Could not load attendance" body={error} /> : rows.length === 0 ? <EmptyState title="No punches in this view" body="Choose another date, or add a correction if someone forgot the kiosk." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="border-b border-line text-xs uppercase text-muted"><tr><th className="px-5 py-3">Employee</th><th>Date</th><th>In</th><th>Out</th><th>Status</th><th>Late</th><th>Work</th><th className="px-5">OT</th></tr></thead>
              <tbody>
                {rows.map((record) => (
                  <tr key={record.id} className="border-b border-line/70">
                    <td className="px-5 py-3"><div className="flex items-center gap-3"><Avatar name={record.employeeName} src={record.photoURL} /><span><span className="block font-medium">{record.employeeName}</span><span className="text-xs text-muted">{record.employeeCode}</span></span></div></td>
                    <td>{record.date}</td>
                    <td>{formatCompanyTime(record.checkInAt, data?.timezone || "Asia/Kolkata")}</td>
                    <td>{formatCompanyTime(record.checkOutAt, data?.timezone || "Asia/Kolkata")}</td>
                    <td><StatusBadge value={record.status} label={ATTENDANCE_LABELS[record.status]} /></td>
                    <td>{record.lateMinutes ? `${record.lateMinutes}m` : "—"}</td>
                    <td>{formatMinutes(record.workMinutes)}</td>
                    <td className="px-5">{formatMinutes(record.overtimeMinutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Dialog open={open} onClose={() => setOpen(false)} title="Manual correction" description="Times are read in the company timezone and stored from the server. This is not biometric verification.">
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void correct(new FormData(event.currentTarget)); }}>
          <Field label="Employee">
            <Select name="employeeId" required>
              <option value="">Select</option>
              {people.data?.items.map((person) => <option key={person.id} value={person.id}>{person.fullName} · {person.employeeCode}</option>)}
            </Select>
          </Field>
          <Field label="Date"><Input name="date" type="date" required defaultValue={date} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Check in"><Input name="checkIn" type="time" /></Field>
            <Field label="Check out"><Input name="checkOut" type="time" /></Field>
          </div>
          <Field label="Reason"><Textarea name="reason" required placeholder="Forgot to punch at the gate" /></Field>
          <Button type="submit">Save correction</Button>
        </form>
      </Dialog>
    </div>
  );
}
