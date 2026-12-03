"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { StatCard } from "@/components/stat-card";
import { useApiData } from "@/components/use-api";
import { Avatar, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Skeleton, StatusBadge } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import { EMPLOYMENT_LABELS } from "@/lib/labels";
import type { Department, Designation, Employee } from "@/types";
import { Building2, UserCheck, UserMinus, UserPlus, Users } from "lucide-react";

type Directory = {
  items: Employee[];
  stats: { total: number; active: number; inactive: number; joinedThisMonth: number; departments: number };
};

const PAGE_SIZE = 8;

export default function EmployeesPage() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const searchTimer = useRef<number | null>(null);
  const [status, setStatus] = useState("all");
  const [departmentId, setDepartmentId] = useState("");
  const [designationId, setDesignationId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<"name" | "code" | "joining">("name");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Employee | null>(null);
  const [preview, setPreview] = useState<{ total: number; valid: number; invalid: number; rows: { row: number; name: string; email: string; employeeCode: string; errors: string[]; valid: boolean }[] } | null>(null);
  const org = useApiData<{ departments: Department[]; designations: Designation[] }>("/api/org");
  const path = `/api/employees?status=${status}&q=${encodeURIComponent(query)}&departmentId=${departmentId}&designationId=${designationId}&from=${from}&to=${to}`;
  const { data, error, loading, reload } = useApiData<Directory>(path);
  const items = useMemo(() => {
    const rows = [...(data?.items ?? [])];
    rows.sort((a, b) => {
      if (sort === "code") return a.employeeCode.localeCompare(b.employeeCode);
      if (sort === "joining") return b.joiningDate.localeCompare(a.joiningDate);
      return a.fullName.localeCompare(b.fullName);
    });
    return rows;
  }, [data, sort]);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const visible = items.slice(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE);
  const stats = data?.stats;

  async function updateEmployment(person: Employee) {
    const next = person.status === "active" ? "inactive" : "active";
    try {
      await patchJson(`/api/employees/${person.id}`, { status: next });
      toast.success(next === "inactive" ? "Employee deactivated" : "Employee reactivated");
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update this employee.");
    }
  }

  async function download(format: "csv" | "xlsx" | "pdf") {
    try {
    const response = await fetch(`/api/employees/export?format=${format}`);
    if (!response.ok) { toast.error("Export failed"); return; }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `employees.${format === "xlsx" ? "xlsx" : format}`;
    link.click();
    URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed");
    }
  }

  async function previewImport(file: File) {
    const body = new FormData();
    body.set("file", file);
    body.set("mode", "preview");
    const result = await api<NonNullable<typeof preview>>("/api/employees/import", { method: "POST", body });
    setPreview(result);
  }

  async function commitImport() {
    if (!importFile) return;
    const body = new FormData();
    body.set("file", importFile);
    body.set("mode", "commit");
    const result = await api<{ created: number; skipped: number }>("/api/employees/import", { method: "POST", body });
    toast.success(`Imported ${result.created}. Skipped ${result.skipped}.`);
    setPreview(null);
    setImportFile(null);
    await reload();
  }

  async function bulk(next: "active" | "inactive") {
    await postJson("/api/employees/bulk", { ids: selected, status: next });
    toast.success(next === "active" ? "Selected employees activated" : "Selected employees deactivated");
    setSelected([]);
    await reload();
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="People" title="Employee Management" description="Manage employee information, employment records and organizational structure." actions={
        <>
          <Link href="/admin/employees/new"><Button>Add Employee</Button></Link>
          <Button variant="secondary" onClick={() => void download("xlsx")}>Export Excel</Button>
          <Button variant="secondary" onClick={() => void download("csv")}>Export CSV</Button>
          <Button variant="secondary" onClick={() => void download("pdf")}>Export PDF</Button>
        </>
      } />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Total employees" value={stats?.total} icon={Users} tone="bg-brand-soft text-brand-ink" loading={loading} />
        <StatCard label="Active" value={stats?.active} icon={UserCheck} tone="bg-emerald-50 text-emerald-700" loading={loading} />
        <StatCard label="Inactive" value={stats?.inactive} icon={UserMinus} tone="bg-rose-50 text-rose-700" loading={loading} />
        <StatCard label="Joined this month" value={stats?.joinedThisMonth} icon={UserPlus} tone="bg-amber-50 text-amber-700" loading={loading} />
        <StatCard label="Departments" value={org.data ? org.data.departments.filter((item) => item.active).length : stats?.departments} icon={Building2} tone="bg-sky-50 text-sky-700" loading={!org.data && loading} />
      </div>
      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Search"><Input placeholder="Name, employee ID, email, or phone" value={q} onChange={(event) => {
            const value = event.target.value;
            setQ(value);
            if (searchTimer.current) window.clearTimeout(searchTimer.current);
            searchTimer.current = window.setTimeout(() => { setQuery(value); setPage(0); }, 300);
          }} /></Field>
          <Field label="Status"><Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(0); }}>
            <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="terminated">Terminated</option>
          </Select></Field>
          <Field label="Department"><Select value={departmentId} onChange={(event) => { setDepartmentId(event.target.value); setPage(0); }}>
            <option value="">All departments</option>
            {org.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select></Field>
          <Field label="Designation"><Select value={designationId} onChange={(event) => { setDesignationId(event.target.value); setPage(0); }}>
            <option value="">All designations</option>
            {org.data?.designations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select></Field>
          <Field label="Joined from"><Input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(0); }} /></Field>
          <Field label="Joined to"><Input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(0); }} /></Field>
          <Field label="Sort"><Select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
            <option value="name">Name</option><option value="code">Employee ID</option><option value="joining">Joining date</option>
          </Select></Field>
          <Field label="Import CSV or Excel">
            <Input type="file" accept=".csv,.xlsx" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              setImportFile(file);
              void previewImport(file).catch((err) => toast.error(err instanceof Error ? err.message : "Could not read the file."));
            }} />
          </Field>
        </div>
      </Card>
      {preview ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">Import preview</h2>
              <p className="text-sm text-muted">{preview.valid} ready · {preview.invalid} need attention. Existing emails and IDs are never overwritten.</p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => { setPreview(null); setImportFile(null); }}>Cancel</Button>
              <Button disabled={preview.valid === 0} onClick={() => void commitImport().catch((err) => toast.error(err instanceof Error ? err.message : "Import failed."))}>Import {preview.valid} valid</Button>
            </div>
          </div>
          <div className="mt-4 max-h-72 overflow-auto">
            <table className="w-full text-left text-sm">
              <thead><tr><th>Row</th><th>Name</th><th>Email</th><th>Result</th></tr></thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.row} className="border-t border-line">
                    <td className="py-2">{row.row}</td>
                    <td>{row.name || "—"}</td>
                    <td>{row.email || "—"}</td>
                    <td className={row.valid ? "text-emerald-700" : "text-rose-600"}>{row.valid ? "Ready" : row.errors.join(" ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
      {selected.length ? (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card px-4 py-3 text-sm">
          <span>{selected.length} selected</span>
          <Button size="sm" variant="secondary" onClick={() => void bulk("active").catch((err) => toast.error(err.message))}>Activate</Button>
          <Button size="sm" variant="secondary" onClick={() => void bulk("inactive").catch((err) => toast.error(err.message))}>Deactivate</Button>
        </div>
      ) : null}
      <Card>
        {loading ? <div className="space-y-3 p-5">{Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-12" />)}</div> : error ? <EmptyState title="Could not load employees" body={error} /> : items.length === 0 ? <EmptyState title="No employees match" body="Add someone, import a file, or clear the filters." /> : (
          <>
            <div className="divide-y divide-line md:hidden">
              {visible.map((person) => (
                <div key={person.id} className="space-y-3 px-4 py-4">
                  <div className="flex items-center gap-3">
                    <input type="checkbox" checked={selected.includes(person.id)} onChange={(event) => setSelected(event.target.checked ? [...selected, person.id] : selected.filter((id) => id !== person.id))} />
                    <Avatar name={person.fullName} src={person.photoURL} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{person.fullName}</p>
                      <p className="font-mono text-xs text-muted">{person.employeeCode}</p>
                    </div>
                    <StatusBadge value={person.status} />
                  </div>
                  <p className="text-sm text-muted">{person.departmentName} · {person.designationName}</p>
                  <p className="text-sm">{person.mobile}</p>
                  <div className="flex flex-wrap gap-3 text-sm">
                    <Link href={`/admin/employees/${person.id}`} className="font-medium text-brand">View</Link>
                    <Link href={`/admin/employees/${person.id}`} className="font-medium text-brand" onClick={() => sessionStorage.setItem("employee-tab", "edit")}>Edit</Link>
                    <button className="text-rose-600" onClick={() => void updateEmployment(person)}>{person.status === "active" ? "Deactivate" : "Activate"}</button>
                    {user?.role === "super_admin" ? <button className="text-rose-600" onClick={() => setPendingDelete(person)}>Delete</button> : null}
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1100px] text-left text-sm">
                <thead className="border-b border-line bg-brand-soft/70 text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-3"><input type="checkbox" checked={visible.length > 0 && visible.every((person) => selected.includes(person.id))} onChange={(event) => setSelected(event.target.checked ? [...new Set([...selected, ...visible.map((person) => person.id)])] : selected.filter((id) => !visible.some((person) => person.id === id)))} /></th>
                    <th className="px-3 py-3">Employee ID</th>
                    <th className="px-3 py-3">Employee</th>
                    <th className="px-3 py-3">Phone</th>
                    <th className="px-3 py-3">Department</th>
                    <th className="px-3 py-3">Designation</th>
                    <th className="px-3 py-3">Joined</th>
                    <th className="px-3 py-3">Type</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((person) => (
                    <tr key={person.id} className="border-b border-line/70 last:border-0 hover:bg-slate-50/80">
                      <td className="px-4 py-3"><input type="checkbox" checked={selected.includes(person.id)} onChange={(event) => setSelected(event.target.checked ? [...selected, person.id] : selected.filter((id) => id !== person.id))} /></td>
                      <td className="px-3 py-3 font-mono text-xs">{person.employeeCode}</td>
                      <td className="px-3 py-3">
                        <Link href={`/admin/employees/${person.id}`} className="flex items-center gap-3">
                          <Avatar name={person.fullName} src={person.photoURL} />
                          <span><span className="block font-medium">{person.fullName}</span><span className="text-xs text-muted">{person.email}</span></span>
                        </Link>
                      </td>
                      <td className="px-3 py-3">{person.mobile}</td>
                      <td className="px-3 py-3">{person.departmentName}</td>
                      <td className="px-3 py-3">{person.designationName}</td>
                      <td className="px-3 py-3">{person.joiningDate}</td>
                      <td className="px-3 py-3">{EMPLOYMENT_LABELS[person.employmentType]}</td>
                      <td className="px-3 py-3"><StatusBadge value={person.status} /></td>
                      <td className="px-4 py-3">
                        <div className="flex gap-3">
                          <Link href={`/admin/employees/${person.id}`} className="font-medium text-brand">View</Link>
                          <Link href={`/admin/employees/${person.id}`} className="font-medium text-brand" onClick={() => sessionStorage.setItem("employee-tab", "edit")}>Edit</Link>
                          <button className="text-rose-600" onClick={() => void updateEmployment(person)}>
                            {person.status === "active" ? "Deactivate" : "Activate"}
                          </button>
                          {user?.role === "super_admin" ? <button className="text-rose-600" onClick={() => setPendingDelete(person)}>Delete</button> : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="text-muted">{items.length} employees</span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button>
                <Button size="sm" variant="secondary" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>Next</Button>
              </div>
            </div>
          </>
        )}
      </Card>
      <Dialog open={pendingDelete != null} onClose={() => setPendingDelete(null)} title="Delete this employee?" description="This is permanent. It is refused when attendance, leave, payroll, asset, or expense history exists. Deactivate is the usual choice.">
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setPendingDelete(null)}>Cancel</Button>
          <Button variant="danger" onClick={async () => {
            if (!pendingDelete) return;
            try {
              await api(`/api/employees/${pendingDelete.id}`, { method: "DELETE" });
              toast.success("Employee deleted");
              setPendingDelete(null);
              await reload();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not delete.");
            }
          }}>Delete permanently</Button>
        </div>
      </Dialog>
    </div>
  );
}
