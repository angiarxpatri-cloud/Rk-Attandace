"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EmployeeForm } from "@/components/employee-form";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, PageHeader } from "@/components/ui";
import { api, postJson } from "@/lib/api";
import type { Department, Designation, Employee, Shift } from "@/types";
import type { EmployeeInput } from "@/lib/validators";

export default function NewEmployeePage() {
  const router = useRouter();
  const org = useApiData<{ departments: Department[]; designations: Designation[]; shifts: Shift[] }>("/api/org");
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=all");
  const [created, setCreated] = useState<{ employee: Employee; temporaryPassword: string } | null>(null);

  async function onSubmit(values: EmployeeInput, documents: { file: File; kind: string }[], photo: File | null) {
    const result = await postJson<{ employee: Employee; temporaryPassword: string }>("/api/employees", values);
    if (photo) {
      const body = new FormData();
      body.set("file", photo);
      await api(`/api/employees/${result.employee.id}/photo`, { method: "POST", body });
    }
    for (const document of documents) {
      const body = new FormData();
      body.set("file", document.file);
      body.set("kind", document.kind);
      await api(`/api/employees/${result.employee.id}/documents`, { method: "POST", body });
    }
    setCreated(result);
    toast.success(`${result.employee.fullName} added as ${result.employee.employeeCode}`);
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="People" title="Add employee" description="RK Life Care generates the employee ID and a one-time login password. Share the password securely — it is shown only once." />
      <Card className="p-6">
        {org.data ? <EmployeeForm departments={org.data.departments} designations={org.data.designations} shifts={org.data.shifts} managers={people.data?.items ?? []} submitLabel="Save employee" onSubmit={onSubmit} onCancel={() => router.push("/admin/employees")} /> : <p className="text-sm text-muted">Loading departments and shifts…</p>}
      </Card>
      <Dialog open={Boolean(created)} onClose={() => created && router.push(`/admin/employees/${created.employee.id}`)} title="Login created" description="Copy this temporary password now. It will not be shown again.">
        <p className="rounded-2xl bg-slate-50 px-4 py-3 font-mono text-lg dark:bg-white/5">{created?.temporaryPassword}</p>
        <p className="mt-3 text-sm text-muted">{created?.employee.fullName} · {created?.employee.employeeCode} · {created?.employee.email}</p>
        <Button className="mt-5" onClick={() => { navigator.clipboard.writeText(created?.temporaryPassword ?? ""); toast.success("Password copied"); }}>Copy password</Button>
      </Dialog>
    </div>
  );
}
