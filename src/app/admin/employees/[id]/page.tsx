"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EmployeeForm } from "@/components/employee-form";
import { useAuth } from "@/components/auth-provider";
import { useApiData } from "@/components/use-api";
import { Avatar, Button, Card, Dialog, EmptyState, StatusBadge } from "@/components/ui";
import { api, patchJson } from "@/lib/api";
import { ATTENDANCE_LABELS, EMPLOYMENT_LABELS, LEAVE_LABELS } from "@/lib/labels";
import { formatCompanyDate, formatCompanyTime } from "@/lib/time";
import { formatMinutes } from "@/lib/utils";
import type { AttendanceRecord, Department, Designation, Employee, LeaveApplication, LeaveBalance, Shift } from "@/types";
import type { EmployeeInput } from "@/lib/validators";

type Bundle = {
  employee: Employee;
  shift: Shift | null;
  balances: LeaveBalance;
  attendance: AttendanceRecord[];
  leaves: LeaveApplication[];
  timezone: string;
};

export default function EmployeeProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { data, error, loading, reload } = useApiData<Bundle>(`/api/employees/${params.id}`);
  const org = useApiData<{ departments: Department[]; designations: Designation[]; shifts: Shift[] }>("/api/org");
  const [tab, setTab] = useState<"profile" | "attendance" | "leave" | "edit">("profile");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const employee = data?.employee;

  async function save(values: EmployeeInput) {
    await patchJson(`/api/employees/${params.id}`, values);
    toast.success("Employee updated");
    setTab("profile");
    await reload();
  }

  async function upload(file: File) {
    const body = new FormData();
    body.set("file", file);
    await api(`/api/employees/${params.id}/photo`, { method: "POST", body });
    toast.success("Photo updated");
    await reload();
  }

  async function deactivate() {
    if (!employee) return;
    await patchJson(`/api/employees/${employee.id}`, { status: employee.status === "active" ? "inactive" : "active" });
    toast.success(employee.status === "active" ? "Employee deactivated" : "Employee reactivated");
    await reload();
  }

  async function remove() {
    await api(`/api/employees/${params.id}`, { method: "DELETE" });
    toast.success("Employee deleted");
    router.push("/admin/employees");
  }

  if (loading) return <p className="text-sm text-muted">Loading profile…</p>;
  if (error || !employee || !data) return <Card><EmptyState title="Profile unavailable" body={error || "Employee was not found."} /></Card>;

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="h-28 bg-gradient-to-r from-[#07111f] via-blue-900 to-indigo-700" />
        <div className="flex flex-col gap-4 px-6 pb-6 sm:flex-row sm:items-end">
          <Avatar name={employee.fullName} src={employee.photoURL} className="-mt-10 h-24 w-24 text-xl ring-4" />
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold">{employee.fullName}</h1>
              <StatusBadge value={employee.status} />
            </div>
            <p className="text-sm text-muted">{employee.employeeCode} · {employee.designationName} · {employee.departmentName}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex h-11 cursor-pointer items-center rounded-xl border border-line bg-card px-4 text-sm">
              Change photo
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
            </label>
            <Button variant="secondary" onClick={() => void deactivate()}>{employee.status === "active" ? "Deactivate" : "Reactivate"}</Button>
            {user?.role === "super_admin" ? <Button variant="danger" onClick={() => setConfirmDelete(true)}>Delete</Button> : null}
          </div>
        </div>
      </Card>
      <div className="flex gap-2">
        {(["profile", "attendance", "leave", "edit"] as const).map((item) => (
          <button key={item} onClick={() => setTab(item)} className={`rounded-full px-4 py-2 text-sm capitalize ${tab === item ? "bg-blue-600 text-white" : "bg-card text-muted ring-1 ring-line"}`}>{item}</button>
        ))}
      </div>
      {tab === "profile" ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2">
            <h2 className="font-semibold">Personal and employment</h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2 text-sm">
              {[
                ["Email", employee.email],
                ["Mobile", employee.mobile],
                ["Gender", employee.gender],
                ["Date of birth", employee.dateOfBirth],
                ["Address", employee.address],
                ["Joining", formatCompanyDate(employee.joiningDate)],
                ["Type", EMPLOYMENT_LABELS[employee.employmentType]],
                ["Shift", `${employee.shiftName ?? "—"} ${data.shift ? `(${data.shift.startTime}–${data.shift.endTime})` : ""}`],
                ["Emergency", `${employee.emergencyContactName} · ${employee.emergencyContactPhone}`],
              ].map(([label, value]) => (
                <div key={label}><dt className="text-muted">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>
              ))}
            </dl>
          </Card>
          <Card className="p-5">
            <h2 className="font-semibold">Leave balance {data.balances.year}</h2>
            <div className="mt-4 space-y-3 text-sm">
              {(["casual", "sick", "earned", "unpaid"] as const).map((type) => (
                <div key={type} className="flex items-center justify-between">
                  <span>{LEAVE_LABELS[type]}</span>
                  <span className="font-medium">{data.balances[type].allocated - data.balances[type].used} left</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}
      {tab === "attendance" ? (
        <Card>
          {data.attendance.length === 0 ? <EmptyState title="No attendance yet" body="Gate punches and HR corrections will appear here." /> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-line text-xs uppercase text-muted"><tr><th className="px-5 py-3">Date</th><th>In</th><th>Out</th><th>Status</th><th>Work</th><th className="px-5">Source</th></tr></thead>
                <tbody>
                  {data.attendance.map((record) => (
                    <tr key={record.id} className="border-b border-line/70">
                      <td className="px-5 py-3">{formatCompanyDate(record.date)}</td>
                      <td>{formatCompanyTime(record.checkInAt, data.timezone)}</td>
                      <td>{formatCompanyTime(record.checkOutAt, data.timezone)}</td>
                      <td><StatusBadge value={record.status} label={ATTENDANCE_LABELS[record.status]} /></td>
                      <td>{formatMinutes(record.workMinutes)}</td>
                      <td className="px-5 capitalize">{record.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}
      {tab === "leave" ? (
        <Card>
          {data.leaves.length === 0 ? <EmptyState title="No leave history" body="Applications will show here with their approval status." /> : (
            <div className="divide-y divide-line">
              {data.leaves.map((leave) => (
                <div key={leave.id} className="flex items-center justify-between gap-3 px-5 py-4 text-sm">
                  <div>
                    <p className="font-medium">{LEAVE_LABELS[leave.type]} · {leave.days} day(s)</p>
                    <p className="text-muted">{formatCompanyDate(leave.startDate)} – {formatCompanyDate(leave.endDate)}</p>
                  </div>
                  <StatusBadge value={leave.status} />
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}
      {tab === "edit" && org.data ? (
        <Card className="p-6"><EmployeeForm initial={employee} departments={org.data.departments} designations={org.data.designations} shifts={org.data.shifts} submitLabel="Save changes" onSubmit={save} /></Card>
      ) : null}
      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this employee?" description="This is permanent and only works when there is no attendance history. Deactivate is the usual choice.">
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button variant="danger" onClick={() => void remove()}>Delete permanently</Button>
        </div>
      </Dialog>
    </div>
  );
}
