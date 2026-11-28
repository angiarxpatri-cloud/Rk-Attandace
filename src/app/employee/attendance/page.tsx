"use client";

import { useState } from "react";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Input, PageHeader, StatusBadge } from "@/components/ui";
import { ATTENDANCE_LABELS } from "@/lib/labels";
import { formatCompanyDate, formatCompanyTime } from "@/lib/time";
import { formatMinutes } from "@/lib/utils";
import type { AttendanceRecord } from "@/types";

export default function EmployeeAttendancePage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const { data, error, loading } = useApiData<{ items: AttendanceRecord[]; timezone: string }>(`/api/attendance?from=${from}&to=${to || from}`);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="My time" title="Attendance history" description="Check-in and check-out come from the gate or an HR correction. You cannot edit these records." />
      <Card className="grid gap-3 p-4 sm:grid-cols-2">
        <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
      </Card>
      <Card>
        {loading ? <p className="p-6 text-sm text-muted">Loading…</p> : error ? <EmptyState title="Unavailable" body={error} /> : (data?.items.length ?? 0) === 0 ? <EmptyState title="No records in this range" body="Punches appear after you use the gate kiosk." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-line text-xs uppercase text-muted"><tr><th className="px-5 py-3">Date</th><th>In</th><th>Out</th><th>Status</th><th>Work</th><th className="px-5">Overtime</th></tr></thead>
              <tbody>
                {data?.items.map((record) => (
                  <tr key={record.id} className="border-b border-line/70">
                    <td className="px-5 py-3">{formatCompanyDate(record.date)}</td>
                    <td>{formatCompanyTime(record.checkInAt, data.timezone)}</td>
                    <td>{formatCompanyTime(record.checkOutAt, data.timezone)}</td>
                    <td><StatusBadge value={record.status} label={ATTENDANCE_LABELS[record.status]} /></td>
                    <td>{formatMinutes(record.workMinutes)}</td>
                    <td className="px-5">{formatMinutes(record.overtimeMinutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
