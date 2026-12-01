"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { patchJson, postJson } from "@/lib/api";

type Component = { code: string; name: string; kind: "earning" | "deduction" | "employer"; method: "fixed" | "percent"; value: number; percentOf: "basic" | "gross"; statutoryCode: string };

const blank: Component = { code: "basic", name: "Basic", kind: "earning", method: "fixed", value: 0, percentOf: "basic", statutoryCode: "" };

export default function SalaryStructuresPage() {
  const { data, error, loading, reload } = useApiData<{ items: { id: string; name: string; code: string; active: boolean; components: Component[] }[] }>("/api/payroll/structures");
  const [components, setComponents] = useState<Component[]>([blank]);
  const [editing, setEditing] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [active, setActive] = useState(true);

  function update(index: number, patch: Partial<Component>) {
    setComponents((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Payroll" title="Salary structures" description="Earnings, employee deductions, and employer contributions are separate. Basic must be a fixed amount." />
      <Card className="p-5">
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          try {
            const payload = { name, code, active, components };
            if (editing) await patchJson(`/api/payroll/structures/${editing}`, payload);
            else await postJson("/api/payroll/structures", payload);
            toast.success("Salary structure saved");
            setEditing("");
            setName("");
            setCode("");
            setActive(true);
            setComponents([blank]);
            await reload();
          } catch (caught) {
            toast.error(caught instanceof Error ? caught.message : "Could not save the structure.");
          }
        }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><Input value={name} onChange={(event) => setName(event.target.value)} required /></Field>
            <Field label="Code"><Input value={code} onChange={(event) => setCode(event.target.value)} required /></Field>
          </div>
          {components.map((component, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <Input value={component.name} onChange={(event) => update(index, { name: event.target.value })} placeholder="Name" />
              <Input value={component.code} onChange={(event) => update(index, { code: event.target.value })} placeholder="Code" />
              <Select value={component.kind} onChange={(event) => update(index, { kind: event.target.value as Component["kind"] })}><option value="earning">Earning</option><option value="deduction">Deduction</option><option value="employer">Employer</option></Select>
              <Select value={component.method} onChange={(event) => update(index, { method: event.target.value as Component["method"] })}><option value="fixed">Fixed</option><option value="percent">Percent</option></Select>
              {component.method === "percent" ? <Select value={component.percentOf} onChange={(event) => update(index, { percentOf: event.target.value as Component["percentOf"] })}><option value="basic">% of basic</option><option value="gross">% of gross</option></Select> : null}
              <Input type="number" min={0} value={component.value} onChange={(event) => update(index, { value: Number(event.target.value) })} />
              <Input value={component.statutoryCode} onChange={(event) => update(index, { statutoryCode: event.target.value })} placeholder="Statutory code" />
              <Button type="button" variant="ghost" onClick={() => setComponents((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove</Button>
            </div>
          ))}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Active structure</label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => setComponents((current) => [...current, { ...blank, code: "", name: "" }])}>Add component</Button>
            <Button type="submit">{editing ? "Update structure" : "Save structure"}</Button>
            {editing ? <Button type="button" variant="ghost" onClick={() => { setEditing(""); setName(""); setCode(""); setActive(true); setComponents([blank]); }}>Cancel</Button> : null}
          </div>
        </form>
      </Card>
      <Card>
        {loading ? <p className="p-6 text-sm text-muted">Loading…</p> : error ? <EmptyState title="Unavailable" body={error} /> : (data?.items.length ?? 0) === 0 ? <EmptyState title="No structures" body="Create a template before assigning it to an employee." /> : (
          <div className="divide-y divide-line">
            {data?.items.map((item) => (
              <button key={item.id} className="block w-full px-5 py-4 text-left" onClick={() => { setEditing(item.id); setName(item.name); setCode(item.code); setActive(item.active); setComponents(item.components.map((component) => ({ ...blank, ...component }))); }}>
                <p className="font-medium">{item.name} · {item.code}{item.active ? "" : " · Inactive"}</p>
                <p className="text-sm text-muted">{item.components.map((component) => component.name).join(", ")}</p>
              </button>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
