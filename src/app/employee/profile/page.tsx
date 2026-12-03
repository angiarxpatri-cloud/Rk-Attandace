"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { ChangePasswordForm } from "@/components/change-password-form";
import { useApiData } from "@/components/use-api";
import Link from "next/link";
import { SalaryPanel } from "@/components/salary-panel";
import { Avatar, Button, Card, EmptyState, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { api, patchJson } from "@/lib/api";
import { DOCUMENT_KINDS, documentFileProblem, documentKindLabel, documentSize } from "@/lib/document-file";
import type { EmployeeDocument } from "@/types";
import { EMPLOYMENT_LABELS } from "@/lib/labels";
import { formatCompanyDate } from "@/lib/time";
import type { Employee } from "@/types";

export default function EmployeeProfilePage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApiData<{ employee: Employee }>(user?.employeeId ? `/api/employees/${user.employeeId}` : null);
  const [formKey, setFormKey] = useState(0);
  const documents = useApiData<{ items: EmployeeDocument[] }>(user?.employeeId ? `/api/employees/${user.employeeId}/documents` : null);
  const [uploading, setUploading] = useState(false);
  const uploadLock = useRef(false);
  const employee = data?.employee;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Account" title="My profile" description="Update your contact details. Department, shift, and attendance stay with HR." actions={user?.employeeId ? <Link href="/employee/payslips" className="text-sm text-brand">Payslips</Link> : null} />
      {loading ? <p className="text-sm text-muted">Loading profile…</p> : error ? <EmptyState title="Profile unavailable" body={error} /> : !employee ? <EmptyState title="No employee record" body="This login is not linked to an employee profile." /> : (
        <Card className="p-6">
          <div className="mb-6 flex items-center gap-4">
            <Avatar name={employee.fullName} src={employee.photoURL} className="h-16 w-16" />
            <div>
              <h2 className="text-xl font-semibold">{employee.fullName}</h2>
              <p className="text-sm text-muted">{employee.employeeCode} · {EMPLOYMENT_LABELS[employee.employmentType]} · {employee.departmentName}</p>
            </div>
            <label className="ml-auto cursor-pointer text-sm text-brand">
              Update photo
              <input type="file" accept="image/*" className="hidden" onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file || !user?.employeeId) return;
                if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
                  toast.error("Upload a JPG, PNG, or WebP image.");
                  return;
                }
                if (file.size > 1_500_000) {
                  toast.error("Image must be smaller than 1.5 MB.");
                  return;
                }
                const body = new FormData();
                body.set("file", file);
                try {
                  await api(`/api/employees/${user.employeeId}/photo`, { method: "POST", body });
                  toast.success("Photo updated");
                  await reload();
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Could not update the photo.");
                }
              }} />
            </label>
          </div>
          <form key={formKey} className="grid gap-4 md:grid-cols-2" method="post" onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await patchJson("/api/account/profile", { mobile: form.get("mobile"), address: form.get("address"), emergencyContactName: form.get("emergencyContactName"), emergencyContactPhone: form.get("emergencyContactPhone"), personalEmail: form.get("personalEmail"), bloodGroup: form.get("bloodGroup"), permanentAddress: form.get("permanentAddress") });
              toast.success("Profile saved");
              await reload();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not save the profile.");
            }
          }}>
            <Field label="Mobile"><Input name="mobile" type="tel" inputMode="tel" autoComplete="tel" defaultValue={employee.mobile} required /></Field>
            <Field label="Emergency contact"><Input name="emergencyContactName" defaultValue={employee.emergencyContactName} required /></Field>
            <Field label="Emergency phone"><Input name="emergencyContactPhone" type="tel" inputMode="tel" autoComplete="tel" defaultValue={employee.emergencyContactPhone} required /></Field>
            <div className="md:col-span-2"><Field label="Address"><Textarea name="address" defaultValue={employee.address} required /></Field></div>
            <Field label="Personal email"><Input name="personalEmail" type="email" defaultValue={employee.personalEmail} /></Field>
            <Field label="Blood group"><Input name="bloodGroup" defaultValue={employee.bloodGroup} /></Field>
            <div className="md:col-span-2"><Field label="Permanent address"><Textarea name="permanentAddress" defaultValue={employee.permanentAddress} /></Field></div>
            <div className="flex gap-2"><Button type="submit">Save contact details</Button><Button type="button" variant="secondary" onClick={() => setFormKey((value) => value + 1)}>Cancel</Button></div>
          </form>
        </Card>
      )}
      {employee ? (
        <Card className="p-6">
          <h2 className="font-semibold">Employment information</h2>
          <p className="mt-1 text-sm text-muted">Official records stay with HR. These fields are read-only.</p>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            {[
              ["Employee ID", employee.employeeCode],
              ["Full name", employee.fullName],
              ["Date of birth", employee.dateOfBirth ? formatCompanyDate(employee.dateOfBirth) : "—"],
              ["Official email", employee.email],
              ["Department", employee.departmentName],
              ["Designation", employee.designationName],
              ["Joining date", formatCompanyDate(employee.joiningDate)],
              ["Employment type", EMPLOYMENT_LABELS[employee.employmentType]],
              ["Status", employee.status.replace(/^./, (letter) => letter.toUpperCase())],
              ["Reporting manager", employee.reportingManagerName || "—"],
              ["Work location", employee.workLocation || "—"],
              ["Category", employee.employeeCategory || "—"],
              ["Shift", employee.shiftName || "—"],
            ].map(([label, value]) => (
              <div key={label}><dt className="text-muted">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>
            ))}
          </dl>
        </Card>
      ) : null}
      {user?.employeeId ? <SalaryPanel employeeId={user.employeeId} canEdit={false} /> : null}
      <Card className="p-6">
        <h2 className="font-semibold">My documents</h2>
        <p className="mt-1 text-sm text-muted">Files stay private. Opening one creates a short-lived link. You can add a PDF or image, up to 5 MB. Removing a file stays with HR.</p>
        <form className="mt-4 grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end" onSubmit={async (event) => {
          event.preventDefault();
          if (!user?.employeeId) return;
          const form = new FormData(event.currentTarget);
          const file = form.get("file");
          if (!(file instanceof File) || file.size === 0) { toast.error("Choose a PDF or image."); return; }
          const problem = documentFileProblem(file);
          if (problem) { toast.error(problem); return; }
          if (uploadLock.current) return;
          uploadLock.current = true;
          setUploading(true);
          try {
            await api(`/api/employees/${user.employeeId}/documents`, { method: "POST", body: form });
            toast.success("Document uploaded");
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
        {documents.loading ? <p className="mt-4 text-sm text-muted">Loading documents…</p> : documents.error ? <EmptyState title="Documents unavailable" body={documents.error} /> : (documents.data?.items.length ?? 0) === 0 ? <EmptyState title="No documents yet" body="Upload a resume, identity proof, or certificate. HR can see the same private file." /> : (
          <div className="mt-4 divide-y divide-line">
            {documents.data?.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div><p className="font-medium">{documentKindLabel(item.kind)}</p><p className="text-muted">{item.name}{item.size ? ` · ${documentSize(item.size)}` : ""}{item.createdAt ? ` · ${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.createdAt))}` : ""}</p></div>
                <button className="font-medium text-brand" onClick={async () => {
                  if (!user?.employeeId) return;
                  try {
                    const result = await api<{ url: string }>(`/api/employees/${user.employeeId}/documents/${item.id}`);
                    window.open(result.url, "_blank", "noopener");
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Could not open the document.");
                  }
                }}>Open</button>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card className="p-6">
        <h2 className="font-semibold">Change password</h2>
        <p className="mt-1 text-sm text-muted">This checks your current password, then signs you out on every device.</p>
        <div className="mt-4 max-w-md">
          <ChangePasswordForm />
        </div>
      </Card>
    </div>
  );
}
