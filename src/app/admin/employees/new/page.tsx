"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { EmployeeForm } from "@/components/employee-form";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, PageHeader } from "@/components/ui";
import { api, postJson } from "@/lib/api";
import type { Department, Designation, Employee, Shift } from "@/types";
import type { EmployeeInput } from "@/lib/validators";

type Prefill = { eligible: boolean; reason: string; vacancyType: string; seed: Partial<EmployeeInput> };

export default function NewEmployeePage() {
  const router = useRouter();
  const applicationId = useSearchParams().get("application");
  const prefill = useApiData<Prefill>(applicationId ? `/api/recruitment/applications/${applicationId}/prefill` : null);
  const org = useApiData<{ departments: Department[]; designations: Designation[]; shifts: Shift[] }>("/api/org");
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=all");
  const [created, setCreated] = useState<{ employee: Employee; temporaryPassword: string } | null>(null);
  const saved = useRef<{ employee: Employee; temporaryPassword: string } | null>(null);

  async function onSubmit(values: EmployeeInput, documents: { file: File; kind: string }[], photo: File | null) {
    if (saved.current) {
      throw new Error(`${saved.current.employee.employeeCode} is already saved. Open that profile to add any missing files.`);
    }
    const result = applicationId
      ? await postJson<{ employeeId: string; employeeCode: string; temporaryPassword: string; alreadyLinked: boolean }>(`/api/recruitment/applications/${applicationId}/convert`, values).then((linked) => ({ employee: { id: linked.employeeId, employeeCode: linked.employeeCode, fullName: values.fullName } as Employee, temporaryPassword: linked.temporaryPassword, alreadyLinked: linked.alreadyLinked }))
      : await postJson<{ employee: Employee; temporaryPassword: string }>("/api/employees", values).then((created) => ({ ...created, alreadyLinked: false }));
    saved.current = result;
    const failed: string[] = [];
    if (photo) {
      const body = new FormData();
      body.set("file", photo);
      try { await api(`/api/employees/${result.employee.id}/photo`, { method: "POST", body }); } catch { failed.push(photo.name); }
    }
    for (const document of documents) {
      const body = new FormData();
      body.set("file", document.file);
      body.set("kind", document.kind);
      try { await api(`/api/employees/${result.employee.id}/documents`, { method: "POST", body }); } catch { failed.push(document.file.name); }
    }
    setCreated(result);
    if (result.alreadyLinked) toast.success(`${result.employee.employeeCode} was already linked. No second employee was created.`);
    else if (failed.length) toast.error(`The employee was saved. These files were not stored: ${failed.join(", ")}. Upload them from the profile.`);
    else toast.success(`${result.employee.fullName} added as ${result.employee.employeeCode}`);
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="People" title={applicationId ? "Convert candidate" : "Add employee"} description={applicationId ? "Review the prefilled fields. Login stays off and the employee stays inactive until you change those choices. Attendance access follows that choice." : "RK Life Care generates the employee ID and a one-time login password. Share the password securely — it is shown only once."} />
      {applicationId && prefill.data && !prefill.data.eligible ? <Card className="p-6 text-sm">{prefill.data.reason}</Card> : null}
      {applicationId && prefill.data?.vacancyType ? <p className="text-sm text-muted">Vacancy employment type: {prefill.data.vacancyType.replaceAll("_", " ")}. The employee record uses the employment types already supported by HRMS.</p> : null}
      <Card className="p-6">
        {org.data && (!applicationId || prefill.data?.eligible) ? <EmployeeForm seed={prefill.data?.seed ? { ...prefill.data.seed, employmentType: prefill.data.seed.employmentType || "full_time" } : undefined} departments={org.data.departments} designations={org.data.designations} shifts={org.data.shifts} managers={people.data?.items ?? []} submitLabel={applicationId ? "Create employee from candidate" : "Save employee"} onSubmit={onSubmit} onCancel={() => router.push(applicationId ? `/admin/recruitment/candidates/${applicationId}` : "/admin/employees")} /> : <p className="text-sm text-muted">Loading departments and shifts…</p>}
      </Card>
      <Dialog open={Boolean(created)} onClose={() => created && router.push(`/admin/employees/${created.employee.id}`)} title="Login created" description="Copy this temporary password now. It will not be shown again.">
        {created?.temporaryPassword ? <p className="rounded-2xl bg-slate-50 px-4 py-3 font-mono text-lg dark:bg-white/5">{created.temporaryPassword}</p> : <p className="text-sm">This candidate is linked to the existing employee. A second login was not created.</p>}
        <p className="mt-3 text-sm text-muted">{created?.employee.fullName} · {created?.employee.employeeCode} · {created?.employee.email}</p>
        <Button className="mt-5" onClick={() => { navigator.clipboard.writeText(created?.temporaryPassword ?? ""); toast.success("Password copied"); }}>Copy password</Button>
      </Dialog>
    </div>
  );
}
