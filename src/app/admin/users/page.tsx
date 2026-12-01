"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { FormDialog } from "@/components/form-dialog";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/labels";
import type { DirectoryUser, Employee, UserRole } from "@/types";

const ROLES = Object.entries(ROLE_LABELS) as [UserRole, string][];

export default function UsersPage() {
  const { user } = useAuth();
  const accounts = useApiData<{ items: DirectoryUser[] }>("/api/users");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("all");
  const [issued, setIssued] = useState("");
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [confirm, setConfirm] = useState<{ account: DirectoryUser; action: "disable" | "enable" | "reset" } | null>(null);
  const [linkAccount, setLinkAccount] = useState<DirectoryUser | null>(null);

  const items = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (accounts.data?.items ?? []).filter((account) => {
      const matchesRole = role === "all" || account.role === role;
      const matchesQuery = !needle || `${account.displayName} ${account.email}`.toLowerCase().includes(needle);
      return matchesRole && matchesQuery;
    });
  }, [accounts.data?.items, query, role]);

  async function saveRole(account: DirectoryUser, nextRole: UserRole, employeeId: string | null) {
    setBusyId(account.uid);
    try {
      await patchJson(`/api/users/${account.uid}`, { role: nextRole, employeeId });
      toast.success(nextRole === "employee" ? "Employee profile linked" : "Role updated");
      setLinkAccount(null);
      await accounts.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not change the role.");
      await accounts.reload();
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Access"
        title="User accounts"
        description="Create HR and kiosk logins here. Employee logins are created with the employee record, then linked to that profile. Passwords are shown once and are never written to the audit log."
        actions={<Link href="/admin/employees/new"><Button variant="secondary">Add employee</Button></Link>}
      />
      <Card className="p-6">
        <h2 className="font-semibold">New HR or kiosk account</h2>
        <form method="post" className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_180px_auto]" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setCreating(true);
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
          } finally {
            setCreating(false);
          }
        }}>
          <Input name="fullName" placeholder="Full name" required />
          <Input name="email" type="email" placeholder="Work email" required />
          <Select name="role" defaultValue="hr_admin" aria-label="Role">
            <option value="hr_admin">HR Admin</option>
            <option value="kiosk">Attendance Kiosk</option>
          </Select>
          <Button type="submit" disabled={creating}>{creating ? "Creating…" : "Create account"}</Button>
        </form>
        {issued ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-950 dark:text-amber-100">
            <p>Temporary password: <span className="font-mono">{issued}</span></p>
            <Button type="button" size="sm" variant="secondary" onClick={async () => {
              try {
                await navigator.clipboard.writeText(issued);
                toast.success("Password copied");
              } catch {
                toast.error("Could not copy the password.");
              }
            }}><Copy className="h-4 w-4" /> Copy</Button>
          </div>
        ) : null}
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
        {accounts.loading ? <p className="mt-6 text-sm text-muted">Loading accounts…</p> : null}
        {accounts.error ? <p className="mt-6 text-sm text-rose-600" role="alert">{accounts.error}</p> : null}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs uppercase text-muted"><tr><th className="py-2">Name</th><th>Role</th><th>Status</th><th>Last login</th><th /></tr></thead>
            <tbody>
              {items.map((account) => (
                <tr key={account.uid} className="border-t border-line align-top">
                  <td className="py-3 pr-3"><p className="font-medium">{account.displayName}</p><p className="text-xs text-muted">{account.email}</p></td>
                  <td className="py-3 pr-3">
                    <Select value={account.role} disabled={account.uid === user?.uid || busyId === account.uid} aria-label={`Role for ${account.displayName}`} onChange={(event) => {
                      const nextRole = event.target.value as UserRole;
                      if (nextRole === account.role) return;
                      if (nextRole === "employee") {
                        setLinkAccount(account);
                        return;
                      }
                      void saveRole(account, nextRole, null);
                    }}>
                      {ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </Select>
                    {account.role === "employee" ? (
                      <button type="button" className="mt-1 text-xs font-medium text-brand" disabled={account.uid === user?.uid} onClick={() => setLinkAccount(account)}>
                        {account.employeeId ? "Change linked profile" : "Link employee profile"}
                      </button>
                    ) : null}
                  </td>
                  <td className="py-3"><StatusBadge value={account.active ? "active" : "inactive"} label={account.active ? "Active" : "Disabled"} /></td>
                  <td className="py-3 text-muted">{account.lastLoginAt ? format(new Date(account.lastLoginAt), "d MMM yyyy, HH:mm") : "Never"}</td>
                  <td className="py-3">
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button size="sm" variant="secondary" disabled={account.uid === user?.uid || busyId === account.uid} onClick={() => setConfirm({ account, action: account.active ? "disable" : "enable" })}>
                        {account.active ? "Disable" : "Enable"}
                      </Button>
                      <Button size="sm" variant="secondary" disabled={busyId === account.uid} onClick={() => setConfirm({ account, action: "reset" })}>Reset password</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!accounts.loading && items.length === 0 ? <p className="py-6 text-sm text-muted">No accounts match.</p> : null}
        </div>
      </Card>
      <FormDialog
        open={Boolean(confirm)}
        title={confirm?.action === "reset" ? "Reset password" : confirm?.action === "disable" ? "Disable account" : "Enable account"}
        description={confirm ? confirm.account.email : undefined}
        onClose={() => setConfirm(null)}
      >
        <p className="text-sm text-muted">
          {confirm?.action === "reset"
            ? "A temporary password will be shown once. The current sessions for this account will end."
            : confirm?.action === "disable"
              ? "This person will be signed out and cannot open the workspace until the account is enabled."
              : "This restores sign-in for the account."}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button variant={confirm?.action === "disable" ? "danger" : "primary"} disabled={!confirm || busyId === confirm.account.uid} onClick={async () => {
            if (!confirm) return;
            setBusyId(confirm.account.uid);
            try {
              if (confirm.action === "reset") {
                const result = await postJson<{ temporaryPassword?: string }>(`/api/users/${confirm.account.uid}/password`, { generate: true });
                setIssued(result.temporaryPassword ?? "");
                toast.success("Temporary password issued");
              } else {
                await patchJson(`/api/users/${confirm.account.uid}`, { active: confirm.action === "enable" });
                toast.success(confirm.action === "enable" ? "Account enabled" : "Account disabled");
                await accounts.reload();
              }
              setConfirm(null);
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not update the account.");
            } finally {
              setBusyId("");
            }
          }}>{confirm?.action === "reset" ? "Issue password" : confirm?.action === "disable" ? "Disable" : "Enable"}</Button>
        </div>
      </FormDialog>
      {linkAccount ? (
        <LinkEmployeeDialog
          key={linkAccount.uid}
          account={linkAccount}
          busy={busyId === linkAccount.uid}
          onClose={() => setLinkAccount(null)}
          onSave={(employeeId) => void saveRole(linkAccount, "employee", employeeId)}
        />
      ) : null}
    </div>
  );
}

function LinkEmployeeDialog({
  account,
  busy,
  onClose,
  onSave,
}: {
  account: DirectoryUser;
  busy: boolean;
  onClose: () => void;
  onSave: (employeeId: string) => void;
}) {
  const [people, setPeople] = useState<Employee[]>([]);
  const [employeeId, setEmployeeId] = useState(account.employeeId ?? "");
  const [error, setError] = useState("");
  const linkedUid = account.uid;

  useEffect(() => {
    let active = true;
    api<{ items: Employee[] }>("/api/employees?status=all")
      .then((result) => {
        if (!active) return;
        setPeople(result.items.filter((person) => !person.authUid || person.authUid === linkedUid));
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load employees.");
      });
    return () => {
      active = false;
    };
  }, [linkedUid]);

  return (
    <FormDialog open title="Link an employee profile" description={`Choose the employee record for ${account.email}.`} onClose={onClose}>
      <form method="post" className="grid gap-3" onSubmit={(event) => {
        event.preventDefault();
        if (!employeeId) {
          setError("Choose an employee profile.");
          return;
        }
        onSave(employeeId);
      }}>
        <Field label="Employee">
          <Select value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} required>
            <option value="">Select a profile</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>{person.fullName} · {person.employeeCode}</option>
            ))}
          </Select>
        </Field>
        {people.length === 0 && !error ? <p className="text-sm text-muted">No unlinked employee profiles are available.</p> : null}
        {error ? <p className="text-sm text-rose-600" role="alert">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || !employeeId}>{busy ? "Linking…" : "Link profile"}</Button>
        </div>
      </form>
    </FormDialog>
  );
}
