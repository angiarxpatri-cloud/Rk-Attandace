"use client";

import { useEffect, useState } from "react";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { formatCompanyDateTime } from "@/lib/time";
import type { AuditChange, AuditLog } from "@/types";

type AuditResponse = {
  items: AuditLog[];
  pageSize: number;
  nextCursor: string;
  rangeCount: number | null;
  summary: {
    page: number;
    success: number;
    failure: number;
    modules: { name: string; count: number }[];
    actions: { name: string; count: number }[];
    roles: { name: string; count: number }[];
  };
};

const modules = ["employees", "attendance", "leaveApplications", "leaveBalances", "leaveTypes", "shifts", "holidays", "announcements", "notifications", "companySettings", "payrollRuns", "payrollRecords", "payrollSettings", "salaryStructures", "employeeSalaryProfiles", "statutorySettings", "users", "departments", "designations", "kioskDevices", "recruitment", "performance", "assets", "helpdesk", "expenses", "training", "exit", "auditLogs"];
const actions = ["auth", "employee", "attendance", "leave", "shift", "holiday", "payroll", "settings", "announcement", "user", "department", "designation", "kiosk", "notification"];

function show(value: AuditChange["before"]) {
  if (value == null || value === "") return "—";
  return String(value);
}

export default function AuditLogsPage() {
  const [moduleName, setModuleName] = useState("");
  const [role, setRole] = useState("");
  const [action, setAction] = useState("");
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [cursor, setCursor] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [selected, setSelected] = useState<AuditLog | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);
  const settings = useApiData<{ settings: { timezone: string } }>("/api/settings");
  const zone = settings.data?.settings.timezone || "Asia/Kolkata";
  const params = new URLSearchParams({ module: moduleName, role, action, status, q: appliedQuery, from, to });
  if (cursor) params.set("cursor", cursor);
  const logs = useApiData<AuditResponse>(`/api/audit?${params.toString()}`);
  const summary = logs.data?.summary;

  function resetPage() {
    setCursor("");
    setHistory([]);
  }

  function clearFilters() {
    setModuleName("");
    setRole("");
    setAction("");
    setStatus("");
    setQuery("");
    setAppliedQuery("");
    setFrom("");
    setTo("");
    resetPage();
  }

  const exportHref = `/api/audit?format=csv&module=${moduleName}&role=${role}&action=${action}&status=${status}&q=${encodeURIComponent(appliedQuery)}&from=${from}&to=${to}`;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Security"
        title="Audit logs"
        description="Server-written activity. These records stay in place: the app cannot edit or delete them."
        actions={<a href={exportHref} className="inline-flex h-11 items-center justify-center rounded-xl border border-line bg-card px-4 text-sm font-medium text-ink hover:bg-slate-50 dark:hover:bg-white/5">Export CSV</a>}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4"><p className="text-xs text-muted">Stored in this date range</p><p className="mt-1 text-2xl font-semibold">{logs.data?.rangeCount ?? "—"}</p><p className="mt-1 text-xs text-muted">Date range only. The list below also uses the other filters.</p></Card>
        <Card className="p-4"><p className="text-xs text-muted">On this page</p><p className="mt-1 text-2xl font-semibold">{summary?.page ?? 0}</p></Card>
        <Card className="p-4"><p className="text-xs text-muted">Successful on this page</p><p className="mt-1 text-2xl font-semibold">{summary?.success ?? 0}</p></Card>
        <Card className="p-4"><p className="text-xs text-muted">Failed on this page</p><p className="mt-1 text-2xl font-semibold">{summary?.failure ?? 0}</p></Card>
      </div>
      <Card className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="From"><Input type="date" value={from} onChange={(event) => { setFrom(event.target.value); resetPage(); }} /></Field>
        <Field label="To"><Input type="date" value={to} onChange={(event) => { setTo(event.target.value); resetPage(); }} /></Field>
        <Field label="Module"><Select value={moduleName} onChange={(event) => { setModuleName(event.target.value); resetPage(); }}><option value="">All</option>{modules.map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="Action"><Select value={action} onChange={(event) => { setAction(event.target.value); resetPage(); }}><option value="">All</option>{actions.map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="Role"><Select value={role} onChange={(event) => { setRole(event.target.value); resetPage(); }}><option value="">All</option><option value="super_admin">Super admin</option><option value="hr_admin">HR admin</option><option value="employee">Employee</option><option value="kiosk">Kiosk</option></Select></Field>
        <Field label="Result"><Select value={status} onChange={(event) => { setStatus(event.target.value); resetPage(); }}><option value="">All</option><option value="success">Success</option><option value="failure">Failure</option></Select></Field>
        <Field label="Search"><Input value={query} onChange={(event) => { setQuery(event.target.value); resetPage(); }} placeholder="Name, action, or record" /></Field>
        <div className="flex items-end"><Button variant="secondary" onClick={clearFilters}>Clear filters</Button></div>
      </Card>
      {(summary?.modules.length || summary?.actions.length || summary?.roles.length) ? (
        <div className="grid gap-3 lg:grid-cols-3">
          {[["Modules", summary?.modules ?? []], ["Actions", summary?.actions ?? []], ["Roles", summary?.roles ?? []]].map(([title, rows]) => (
            <Card key={String(title)} className="p-4">
              <p className="text-sm font-medium">{title as string}</p>
              <div className="mt-3 space-y-2">
                {(rows as { name: string; count: number }[]).length === 0 ? <p className="text-sm text-muted">None on this page.</p> : (rows as { name: string; count: number }[]).map((row) => (
                  <p key={row.name} className="flex justify-between gap-3 text-sm"><span className="truncate">{row.name || "Unknown"}</span><span className="text-muted">{row.count}</span></p>
                ))}
              </div>
            </Card>
          ))}
        </div>
      ) : null}
      <Card>
        {logs.loading ? <p className="p-6 text-sm text-muted">Loading activity…</p> : logs.error ? <EmptyState title="Unavailable" body={logs.error} /> : (logs.data?.items.length ?? 0) === 0 ? <EmptyState title="No activity" body="Leave decisions, attendance corrections, and setting updates appear here after they are saved." /> : (
          <div className="divide-y divide-line">
            {logs.data?.items.map((item) => (
              <button key={item.id} className="block w-full px-4 py-4 text-left sm:px-5" onClick={() => setSelected(item)}>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{item.summary}</p>
                  <StatusBadge value={item.result === "failure" ? "rejected" : "approved"} label={item.result === "failure" ? "Failed" : "Saved"} />
                </div>
                <p className="mt-1 text-xs text-muted">{item.actorName || "System"}{item.actorRole ? ` · ${item.actorRole}` : ""} · {item.action} · {formatCompanyDateTime(item.createdAt, zone)}</p>
              </button>
            ))}
          </div>
        )}
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">CSV export includes up to 1,000 matching records. The stored-count card is shown to a super administrator.</p>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={history.length === 0} onClick={() => { const previous = history[history.length - 1] ?? ""; setHistory((items) => items.slice(0, -1)); setCursor(previous); }}>Newer</Button>
          <Button variant="secondary" disabled={!logs.data?.nextCursor} onClick={() => { setHistory((items) => [...items, cursor]); setCursor(logs.data?.nextCursor || ""); }}>Older</Button>
        </div>
      </div>
      <Dialog open={Boolean(selected)} onClose={() => setSelected(null)} title="Activity detail" description={selected?.action} wide>
        {selected ? (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge value={selected.result === "failure" ? "rejected" : "approved"} label={selected.result === "failure" ? "Failed" : "Saved"} />
              <span className="text-muted">{formatCompanyDateTime(selected.createdAt, zone)}</span>
            </div>
            <p>{selected.summary}</p>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div><dt className="text-xs text-muted">Who</dt><dd>{selected.actorName || "System"}{selected.actorRole ? ` · ${selected.actorRole}` : ""}</dd></div>
              <div><dt className="text-xs text-muted">Module</dt><dd>{selected.module}</dd></div>
              <div><dt className="text-xs text-muted">Record</dt><dd className="break-all">{selected.entity} · {selected.entityId || "—"}</dd></div>
              <div><dt className="text-xs text-muted">Account</dt><dd className="break-all">{selected.actorUid || "—"}</dd></div>
            </dl>
            {selected.reason ? <p>Reason: {selected.reason}</p> : null}
            {selected.changes.length ? (
              <div className="overflow-x-auto">
                <p className="mb-2 text-xs text-muted">A dash means that side was not stored. It does not mean the field was blank.</p>
                <table className="w-full min-w-[280px] text-left text-sm">
                  <thead><tr className="text-xs text-muted"><th className="py-2 pr-3 font-medium">Field</th><th className="py-2 pr-3 font-medium">Previous</th><th className="py-2 font-medium">New</th></tr></thead>
                  <tbody>
                    {selected.changes.map((change) => (
                      <tr key={change.field} className="border-t border-line align-top">
                        <td className="py-2 pr-3">{change.field}</td>
                        <td className="py-2 pr-3">{show(change.before)}</td>
                        <td className="py-2">{show(change.after)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="text-muted">This entry has no field-level changes. A dash in a comparison means that side was not stored, not that the field was blank.</p>}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
