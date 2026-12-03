"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { EmployeeForm } from "@/components/employee-form";
import { SalaryPanel } from "@/components/salary-panel";
import { useAuth } from "@/components/auth-provider";
import { useApiData } from "@/components/use-api";
import { Avatar, Button, Card, Dialog, EmptyState, Field, Select, StatusBadge } from "@/components/ui";
import { api, patchJson } from "@/lib/api";
import { DOCUMENT_KINDS, documentFileProblem, documentKindLabel, documentSize } from "@/lib/document-file";
import type { EmployeeDocument } from "@/types";
import { ATTENDANCE_LABELS, EMPLOYMENT_LABELS, LEAVE_LABELS, leaveLabel } from "@/lib/labels";
import { formatCompanyDate, formatCompanyTime } from "@/lib/time";
import { formatMinutes } from "@/lib/utils";
import type { AttendanceRecord, Department, Designation, Employee, LeaveApplication, LeaveBalance, Shift } from "@/types";
import type { EmployeeInput } from "@/lib/validators";

type Bundle = {
  summary: { present: number; absent: number; leaveDays: number; attendancePercentage: number };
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
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=all");
  const [tab, setTab] = useState<"overview" | "personal" | "employment" | "attendance" | "leave" | "documents" | "account" | "salary" | "edit">("overview");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (sessionStorage.getItem("employee-tab") === "edit") {
        sessionStorage.removeItem("employee-tab");
        setTab("edit");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  const documents = useApiData<{ items: EmployeeDocument[] }>(tab === "documents" ? `/api/employees/${params.id}/documents` : null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [documentToRemove, setDocumentToRemove] = useState<EmployeeDocument | null>(null);
  const [uploading, setUploading] = useState(false);
  const uploadLock = useRef(false);
  const employee = data?.employee;

  async function save(values: EmployeeInput, files: { file: File; kind: string }[], photo: File | null) {
    await patchJson(`/api/employees/${params.id}`, values);
    if (photo) {
      const body = new FormData();
      body.set("file", photo);
      await api(`/api/employees/${params.id}/photo`, { method: "POST", body });
    }
    const failed: string[] = [];
    for (const file of files) {
      const body = new FormData();
      body.set("file", file.file);
      body.set("kind", file.kind);
      try { await api(`/api/employees/${params.id}/documents`, { method: "POST", body }); } catch { failed.push(file.file.name); }
    }
    if (failed.length) throw new Error(`The profile was saved. These files were not stored: ${failed.join(", ")}.`);
    toast.success("Employee updated");
    setTab("overview");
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
        <div className="h-28 bg-[#111827]" />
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
            <Button variant="secondary" onClick={() => setTab("edit")}>Edit profile</Button>
            <Button variant="secondary" onClick={() => void deactivate()}>{employee.status === "active" ? "Deactivate" : "Reactivate"}</Button>
            {user?.role === "super_admin" ? <Button variant="danger" onClick={() => setConfirmDelete(true)}>Delete</Button> : null}
          </div>
        </div>
      </Card>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(["overview", "personal", "employment", "attendance", "leave", "salary", "documents", "account", "edit"] as const).map((item) => (
          <button key={item} onClick={() => setTab(item)} className={`shrink-0 rounded-full px-4 py-2 text-sm capitalize ${tab === item ? "bg-brand-fill text-white" : "bg-card text-muted ring-1 ring-line"}`}>{item}</button>
        ))}
      </div>
      {tab === "overview" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Joining date", employee.joiningDate],
            ["Present days", String(data.summary.present)],
            ["Absent days", String(data.summary.absent)],
            ["Leave days", String(data.summary.leaveDays)],
            ["Attendance", `${data.summary.attendancePercentage}%`],
          ].map(([label, value]) => (
            <Card key={label} className="p-4"><p className="text-xs uppercase tracking-wide text-muted">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p></Card>
          ))}
          <Card className="p-5 sm:col-span-2 lg:col-span-4">
            <h2 className="font-semibold">Employment timeline</h2>
            <ol className="mt-4 space-y-3 text-sm">
              <li><span className="font-medium">{employee.joiningDate}</span> <span className="text-muted">Joined {employee.departmentName} as {employee.designationName}.</span></li>
              {employee.createdAt ? <li><span className="font-medium">{employee.createdAt.slice(0, 10)}</span> <span className="text-muted">Employee record created.</span></li> : null}
            </ol>
          </Card>
        </div>
      ) : null}
      {tab === "salary" && employee ? <SalaryPanel employeeId={employee.id} canEdit /> : null}
      {tab === "personal" || tab === "employment" ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2">
            <h2 className="font-semibold">{tab === "personal" ? "Personal information" : "Employment details"}</h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2 text-sm">
              {(tab === "personal" ? [
                ["Official email", employee.email],
                ["Personal email", employee.personalEmail || "—"],
                ["Mobile", employee.mobile],
                ["Gender", employee.gender],
                ["Date of birth", employee.dateOfBirth],
                ["Blood group", employee.bloodGroup || "—"],
                ["Current address", employee.address],
                ["Permanent address", employee.permanentAddress || "—"],
                ["Emergency", `${employee.emergencyContactName} · ${employee.emergencyContactPhone}`],
              ] : [
                ["Department", employee.departmentName],
                ["Designation", employee.designationName],
                ["Joining", formatCompanyDate(employee.joiningDate)],
                ["Type", EMPLOYMENT_LABELS[employee.employmentType]],
                ["Status", employee.status],
                ["Shift", `${employee.shiftName ?? "—"} ${data.shift ? `(${data.shift.startTime}–${data.shift.endTime})` : ""}`],
                ["Manager", employee.reportingManagerName || "—"],
                ["Location", employee.workLocation || "—"],
                ["Category", employee.employeeCategory || "—"],
                ["Probation", employee.probationMonths ? `${employee.probationMonths} months` : "—"],
              ]).map(([label, value]) => (
                <div key={label}><dt className="text-muted">{label}</dt><dd className="mt-1 font-medium capitalize">{value}</dd></div>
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
                    <p className="font-medium">{leaveLabel(leave.type)} · {leave.days} day(s)</p>
                    <p className="text-muted">{formatCompanyDate(leave.startDate)} – {formatCompanyDate(leave.endDate)}</p>
                  </div>
                  <StatusBadge value={leave.status} />
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}
      {tab === "documents" ? (
        <Card className="p-5">
          <form className="mb-5 grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end" onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const file = form.get("file");
            if (!(file instanceof File) || file.size === 0) { toast.error("Choose a PDF or image."); return; }
            const problem = documentFileProblem(file);
            if (problem) { toast.error(problem); return; }
            if (uploadLock.current) return;
            uploadLock.current = true;
            form.set("kind", String(form.get("kind") || "other"));
            setUploading(true);
            try {
              await api(`/api/employees/${params.id}/documents`, { method: "POST", body: form });
              toast.success("Document saved");
              event.currentTarget.reset();
              await documents.reload();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not upload the document.");
            } finally {
              uploadLock.current = false;
              setUploading(false);
            }
          }}>
            <Field label="Kind"><Select name="kind" defaultValue="resume">{DOCUMENT_KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
            <Field label="File"><input name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required className="block w-full text-sm" /></Field>
            <Button type="submit" disabled={uploading}>{uploading ? "Uploading…" : "Upload"}</Button>
          </form>
          {documents.loading ? <p className="text-sm text-muted">Loading documents…</p> : documents.error ? <EmptyState title="Documents unavailable" body={documents.error} /> : (documents.data?.items.length ?? 0) === 0 ? <EmptyState title="No documents" body="Upload a resume, identity proof, or certificate. Files stay private and open with a short-lived link." /> : (
            <div className="divide-y divide-line">
              {documents.data?.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div><p className="font-medium">{documentKindLabel(item.kind)}</p><p className="text-muted">{item.name}{item.size ? ` · ${documentSize(item.size)}` : ""}{item.createdAt ? ` · ${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.createdAt))}` : ""}{item.uploadedByName ? ` · ${item.uploadedByName}` : ""}</p></div>
                  <div className="flex gap-3">
                    <button className="font-medium text-brand" onClick={async () => {
                      try {
                        const result = await api<{ url: string }>(`/api/employees/${employee.id}/documents/${item.id}`);
                        window.open(result.url, "_blank", "noopener");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Could not open the document.");
                      }
                    }}>Open</button>
                    <button className="text-rose-600" onClick={() => setDocumentToRemove(item)}>Remove</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}
      {tab === "account" ? (
        <Card className="p-5 text-sm">
          <p><span className="text-muted">Login email</span> <span className="ml-2 font-medium">{employee.email}</span></p>
          <p className="mt-2"><span className="text-muted">Username</span> <span className="ml-2 font-medium">{employee.employeeCode}</span></p>
          <p className="mt-2"><span className="text-muted">Sign-in</span> <span className="ml-2 font-medium">{employee.loginEnabled ? "Enabled" : "Disabled"}</span></p>
          <p className="mt-3 text-muted">Passwords are issued once from the server and are not stored in the employee record. Use Edit profile to turn login access on or off.</p>
        </Card>
      ) : null}
      {tab === "edit" && org.data ? (
        <Card className="p-6"><EmployeeForm initial={employee} departments={org.data.departments} designations={org.data.designations} shifts={org.data.shifts} managers={people.data?.items ?? []} submitLabel="Save changes" onSubmit={save} onCancel={() => setTab("overview")} /></Card>
      ) : null}
      <Dialog open={Boolean(documentToRemove)} onClose={() => setDocumentToRemove(null)} title="Remove this document?" description="The private file is deleted. This does not change the employee record.">
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDocumentToRemove(null)}>Cancel</Button>
          <Button variant="danger" onClick={async () => {
            if (!documentToRemove || !employee) return;
            try {
              await api(`/api/employees/${employee.id}/documents/${documentToRemove.id}`, { method: "DELETE" });
              toast.success("Document removed");
              setDocumentToRemove(null);
              await documents.reload();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not remove the document.");
            }
          }}>Remove</Button>
        </div>
      </Dialog>
      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this employee?" description="This is permanent and only works when there is no attendance history. Deactivate is the usual choice.">
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button variant="danger" onClick={() => void remove()}>Delete permanently</Button>
        </div>
      </Dialog>
    </div>
  );
}
