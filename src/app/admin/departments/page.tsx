"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import type { Department, Designation, Employee } from "@/types";

export default function OrganizationPage() {
  const { data, reload } = useApiData<{ departments: Department[]; designations: Designation[] }>("/api/org");
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=all");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"department" | "designation" | null>(null);
  const [editing, setEditing] = useState<Department | Designation | null>(null);
  const departments = useMemo(() => (data?.departments ?? []).filter((item) => `${item.name} ${item.code} ${item.headName ?? ""}`.toLowerCase().includes(query.toLowerCase())), [data, query]);
  const designations = useMemo(() => (data?.designations ?? []).filter((item) => item.name.toLowerCase().includes(query.toLowerCase())), [data, query]);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Organization" title="Departments and designations" description="Loaded from Firestore. These names appear on employee records, reports, and the gate." actions={
        <>
          <Button onClick={() => { setEditing(null); setKind("department"); }}>Add department</Button>
          <Button variant="secondary" onClick={() => { setEditing(null); setKind("designation"); }}>Add designation</Button>
        </>
      } />
      <Card className="p-4"><Field label="Search"><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Department, code, or designation" /></Field></Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-semibold">Departments</h2>
          <div className="mt-4 divide-y divide-line">
            {departments.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">{item.name} <StatusBadge value={item.active ? "active" : "inactive"} /></p>
                  <p className="text-muted">{item.code} · {item.employeeCount ?? 0} people · {item.headName || "No head"}</p>
                  <p className="text-muted">{item.description}</p>
                </div>
                <div className="flex gap-3">
                  <button className="font-medium text-brand" onClick={() => { setKind("department"); setEditing(item); }}>Edit</button>
                  <button className="text-rose-600" onClick={async () => { await api(`/api/departments/${item.id}`, { method: "DELETE" }); toast.success("Department deleted"); await reload(); }}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold">Designations</h2>
          <div className="mt-4 divide-y divide-line">
            {designations.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">{item.name} <StatusBadge value={item.active ? "active" : "inactive"} /></p>
                  <p className="text-muted">{item.level || "No level"} · {data?.departments.find((department) => department.id === item.departmentId)?.name || "Any department"}</p>
                </div>
                <div className="flex gap-3">
                  <button className="font-medium text-brand" onClick={() => { setKind("designation"); setEditing(item); }}>Edit</button>
                  <button className="text-rose-600" onClick={async () => { await api(`/api/designations/${item.id}`, { method: "DELETE" }); toast.success("Designation deleted"); await reload(); }}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <Dialog open={kind != null} onClose={() => setKind(null)} title={editing ? "Edit record" : kind === "department" ? "New department" : "New designation"}>
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            if (kind === "department") {
              const body = { name: form.get("name"), code: form.get("code"), description: form.get("description"), headEmployeeId: form.get("headEmployeeId"), active: form.get("active") === "true" };
              if (editing) await patchJson(`/api/departments/${editing.id}`, body);
              else await postJson("/api/departments", body);
            } else {
              const body = { name: form.get("name"), level: form.get("level"), departmentId: form.get("departmentId"), active: form.get("active") === "true" };
              if (editing) await patchJson(`/api/designations/${editing.id}`, body);
              else await postJson("/api/designations", body);
            }
            toast.success("Saved");
            setKind(null);
            await reload();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not save.");
          }
        }}>
          <Field label="Name"><Input name="name" defaultValue={editing?.name} required /></Field>
          {kind === "department" ? (
            <>
              <Field label="Code"><Input name="code" defaultValue={"code" in (editing ?? {}) ? (editing as Department).code : ""} required /></Field>
              <Field label="Description"><Textarea name="description" defaultValue={"description" in (editing ?? {}) ? (editing as Department).description : ""} /></Field>
              <Field label="Department head">
                <Select name="headEmployeeId" defaultValue={"headEmployeeId" in (editing ?? {}) ? (editing as Department).headEmployeeId : ""}>
                  <option value="">None</option>
                  {people.data?.items.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
                </Select>
              </Field>
            </>
          ) : (
            <>
              <Field label="Level"><Input name="level" defaultValue={"level" in (editing ?? {}) ? (editing as Designation).level : ""} /></Field>
              <Field label="Department">
                <Select name="departmentId" defaultValue={"departmentId" in (editing ?? {}) ? (editing as Designation).departmentId : ""}>
                  <option value="">Any department</option>
                  {data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </Select>
              </Field>
            </>
          )}
          <Field label="Status">
            <Select name="active" defaultValue={editing?.active === false ? "false" : "true"}>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </Select>
          </Field>
          <Button type="submit">Save</Button>
        </form>
      </Dialog>
    </div>
  );
}
