"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, Field, Input, PageHeader, Textarea } from "@/components/ui";
import { api, postJson } from "@/lib/api";
import type { Department, Designation } from "@/types";

export default function OrganizationPage() {
  const { data, reload } = useApiData<{ departments: Department[]; designations: Designation[] }>("/api/org");
  const [kind, setKind] = useState<"department" | "designation" | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Organization" title="Departments and designations" description="Used on every employee profile, report, and the gate kiosk." actions={
        <>
          <Button onClick={() => setKind("department")}>Add department</Button>
          <Button variant="secondary" onClick={() => setKind("designation")}>Add designation</Button>
        </>
      } />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-semibold">Departments</h2>
          <div className="mt-4 divide-y divide-line">
            {data?.departments.map((item) => (
              <div key={item.id} className="flex items-center justify-between py-3 text-sm">
                <div><p className="font-medium">{item.name}</p><p className="text-muted">{item.code} · {item.description}</p></div>
                <button className="text-rose-600" onClick={async () => { await api(`/api/departments/${item.id}`, { method: "DELETE" }); toast.success("Department deleted"); await reload(); }}>Delete</button>
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold">Designations</h2>
          <div className="mt-4 divide-y divide-line">
            {data?.designations.map((item) => (
              <div key={item.id} className="flex items-center justify-between py-3 text-sm">
                <div><p className="font-medium">{item.name}</p><p className="text-muted">{item.level || "No level"}</p></div>
                <button className="text-rose-600" onClick={async () => { await api(`/api/designations/${item.id}`, { method: "DELETE" }); toast.success("Designation deleted"); await reload(); }}>Delete</button>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <Dialog open={kind != null} onClose={() => setKind(null)} title={kind === "department" ? "New department" : "New designation"}>
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          if (kind === "department") await postJson("/api/departments", { name: form.get("name"), code: form.get("code"), description: form.get("description"), active: true });
          else await postJson("/api/designations", { name: form.get("name"), level: form.get("level"), active: true });
          toast.success("Saved");
          setKind(null);
          await reload();
        }}>
          <Field label="Name"><Input name="name" required /></Field>
          {kind === "department" ? <Field label="Code"><Input name="code" required /></Field> : <Field label="Level"><Input name="level" placeholder="L2" /></Field>}
          {kind === "department" ? <Field label="Description"><Textarea name="description" /></Field> : null}
          <Button type="submit">Save</Button>
        </form>
      </Dialog>
    </div>
  );
}
