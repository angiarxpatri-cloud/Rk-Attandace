"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { patchJson, postJson } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/labels";
import type { DirectoryUser, UserRole } from "@/types";

const ROLES = Object.entries(ROLE_LABELS) as [UserRole, string][];

export default function UsersPage() {
  const { user } = useAuth();
  const accounts = useApiData<{ items: DirectoryUser[] }>("/api/users");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("all");
  const [issued, setIssued] = useState("");

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (accounts.data?.items ?? []).filter((account) => {
      const matchesRole = role === "all" || account.role === role;
      const matchesQuery = !needle || `${account.displayName} ${account.email}`.toLowerCase().includes(needle);
      return matchesRole && matchesQuery;
    });
  }, [accounts.data?.items, query, role]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Access"
        title="User accounts"
        description="Create HR and kiosk logins here. Employee logins are created with the employee record. Passwords are shown once and are never written to the audit log."
        actions={<Link href="/admin/employees/new"><Button variant="secondary">Add employee</Button></Link>}
      />
      <Card className="p-6">
        <h2 className="font-semibold">New HR or kiosk account</h2>
        <form className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_180px_auto]" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            const created = await postJson<{ temporaryPassword: string }>("/api/users", {
              fullName: form.get("fullName"),
              email: form.get("email"),
              role: form.get("role"),
            });
            setIssued(created.temporaryPassword);
            toast.success("Account created");
            event.currentTarget.reset();
            await accounts.reload();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not create the account.");
          }
        }}>
          <Input name="fullName" placeholder="Full name" required />
          <Input name="email" type="email" placeholder="Work email" required />
          <Select name="role" defaultValue="hr_admin">
            <option value="hr_admin">HR Admin</option>
            <option value="kiosk">Attendance Kiosk</option>
          </Select>
          <Button type="submit">Create account</Button>
        </form>
        {issued ? <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">Temporary password: <span className="font-mono">{issued}</span></p> : null}
      </Card>
      <Card className="p-6">
        <div className="grid gap-3 md:grid-cols-[1fr_220px]">
          <Field label="Search"><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or email" /></Field>
          <Field label="Role">
            <Select value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="all">All roles</option>
              {ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
          </Field>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs uppercase text-muted"><tr><th className="py-2">Name</th><th>Role</th><th>Status</th><th>Last login</th><th /></tr></thead>
            <tbody>
              {items.map((account) => (
                <tr key={account.uid} className="border-t border-line">
                  <td className="py-3"><p className="font-medium">{account.displayName}</p><p className="text-xs text-muted">{account.email}</p></td>
                  <td>
                    <Select value={account.role} disabled={account.uid === user?.uid} onChange={async (event) => {
                      await patchJson(`/api/users/${account.uid}`, { role: event.target.value, employeeId: account.employeeId });
                      toast.success("Role updated");
                      await accounts.reload();
                    }}>
                      {ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </Select>
                  </td>
                  <td><StatusBadge value={account.active ? "active" : "inactive"} label={account.active ? "Active" : "Disabled"} /></td>
                  <td className="text-muted">{account.lastLoginAt ? format(new Date(account.lastLoginAt), "d MMM yyyy, HH:mm") : "Never"}</td>
                  <td className="space-x-2 text-right">
                    <Button size="sm" variant="secondary" disabled={account.uid === user?.uid} onClick={async () => {
                      await patchJson(`/api/users/${account.uid}`, { active: !account.active });
                      toast.success(account.active ? "Account disabled" : "Account enabled");
                      await accounts.reload();
                    }}>{account.active ? "Disable" : "Enable"}</Button>
                    <Button size="sm" variant="secondary" onClick={async () => {
                      const result = await postJson<{ temporaryPassword?: string }>(`/api/users/${account.uid}/password`, { generate: true });
                      setIssued(result.temporaryPassword ?? "");
                      toast.success("Temporary password issued");
                    }}>Reset password</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {items.length === 0 ? <p className="py-6 text-sm text-muted">No accounts match.</p> : null}
        </div>
      </Card>
    </div>
  );
}
