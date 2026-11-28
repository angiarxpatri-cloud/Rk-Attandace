"use client";

import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { useApiData } from "@/components/use-api";
import { Avatar, Button, Card, Field, Input, PageHeader, Textarea } from "@/components/ui";
import { api, patchJson } from "@/lib/api";
import { EMPLOYMENT_LABELS } from "@/lib/labels";
import type { Employee } from "@/types";

export default function EmployeeProfilePage() {
  const { user, firebaseUser } = useAuth();
  const { data, reload } = useApiData<{ employee: Employee }>(user?.employeeId ? `/api/employees/${user.employeeId}` : null);
  const employee = data?.employee;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Account" title="My profile" description="Update your contact details. Department, shift, and attendance stay with HR." />
      {employee ? (
        <Card className="p-6">
          <div className="mb-6 flex items-center gap-4">
            <Avatar name={employee.fullName} src={employee.photoURL} className="h-16 w-16" />
            <div>
              <h2 className="text-xl font-semibold">{employee.fullName}</h2>
              <p className="text-sm text-muted">{employee.employeeCode} · {EMPLOYMENT_LABELS[employee.employmentType]} · {employee.departmentName}</p>
            </div>
            <label className="ml-auto cursor-pointer text-sm text-blue-600">
              Update photo
              <input type="file" accept="image/*" className="hidden" onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file || !user?.employeeId) return;
                const body = new FormData();
                body.set("file", file);
                await api(`/api/employees/${user.employeeId}/photo`, { method: "POST", body });
                toast.success("Photo updated");
                await reload();
              }} />
            </label>
          </div>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            await patchJson("/api/account/profile", { mobile: form.get("mobile"), address: form.get("address"), emergencyContactName: form.get("emergencyContactName"), emergencyContactPhone: form.get("emergencyContactPhone") });
            toast.success("Profile saved");
            await reload();
          }}>
            <Field label="Mobile"><Input name="mobile" defaultValue={employee.mobile} required /></Field>
            <Field label="Emergency contact"><Input name="emergencyContactName" defaultValue={employee.emergencyContactName} required /></Field>
            <Field label="Emergency phone"><Input name="emergencyContactPhone" defaultValue={employee.emergencyContactPhone} required /></Field>
            <div className="md:col-span-2"><Field label="Address"><Textarea name="address" defaultValue={employee.address} required /></Field></div>
            <Button type="submit">Save contact details</Button>
          </form>
        </Card>
      ) : <p className="text-sm text-muted">Loading profile…</p>}
      <Card className="p-6">
        <h2 className="font-semibold">Change password</h2>
        <form className="mt-4 grid max-w-md gap-3" onSubmit={async (event) => {
          event.preventDefault();
          if (!firebaseUser?.email) { toast.error("Sign in again to change your password."); return; }
          const form = new FormData(event.currentTarget);
          const credential = EmailAuthProvider.credential(firebaseUser.email, String(form.get("current")));
          await reauthenticateWithCredential(firebaseUser, credential);
          await updatePassword(firebaseUser, String(form.get("next")));
          toast.success("Password updated");
          event.currentTarget.reset();
        }}>
          <Field label="Current password"><Input name="current" type="password" required /></Field>
          <Field label="New password"><Input name="next" type="password" minLength={8} required /></Field>
          <Button type="submit">Update password</Button>
        </form>
      </Card>
    </div>
  );
}
