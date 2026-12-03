"use client";

import { useState } from "react";
import { DOCUMENT_KINDS, documentFileProblem } from "@/lib/document-file";
import { WEEKDAYS } from "@/lib/labels";
import type { Department, Designation, Employee, Shift } from "@/types";
import type { EmployeeInput } from "@/lib/validators";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";

const empty: EmployeeInput = {
  fullName: "",
  email: "",
  mobile: "",
  gender: "female",
  dateOfBirth: "",
  address: "",
  departmentId: "",
  designationId: "",
  joiningDate: "",
  employmentType: "full_time",
  shiftId: "",
  emergencyContactName: "",
  emergencyContactPhone: "",
  weeklyOff: [0],
  status: "active",
  bloodGroup: "",
  personalEmail: "",
  permanentAddress: "",
  reportingManagerId: "",
  employeeCategory: "",
  workLocation: "",
  probationMonths: 0,
  loginEnabled: true,
};

const STEPS = ["Personal", "Employment", "Account", "Documents", "Review"];

export function EmployeeForm({
  initial,
  seed,
  departments,
  designations,
  shifts,
  managers = [],
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Employee;
  seed?: Partial<EmployeeInput>;
  departments: Department[];
  designations: Designation[];
  shifts: Shift[];
  managers?: { id: string; fullName: string; employeeCode: string }[];
  submitLabel: string;
  onSubmit: (values: EmployeeInput, documents: { file: File; kind: string }[], photo: File | null) => Promise<void>;
  onCancel?: () => void;
}) {
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<EmployeeInput>(initial ? {
    fullName: initial.fullName,
    email: initial.email,
    mobile: initial.mobile,
    gender: initial.gender,
    dateOfBirth: initial.dateOfBirth,
    address: initial.address,
    departmentId: initial.departmentId,
    designationId: initial.designationId,
    joiningDate: initial.joiningDate,
    employmentType: initial.employmentType,
    shiftId: initial.shiftId,
    emergencyContactName: initial.emergencyContactName,
    emergencyContactPhone: initial.emergencyContactPhone,
    weeklyOff: initial.weeklyOff,
    status: initial.status,
    bloodGroup: initial.bloodGroup,
    personalEmail: initial.personalEmail,
    permanentAddress: initial.permanentAddress,
    reportingManagerId: initial.reportingManagerId,
    employeeCategory: initial.employeeCategory,
    workLocation: initial.workLocation,
    probationMonths: initial.probationMonths,
    loginEnabled: initial.loginEnabled,
  } : { ...empty, ...seed });
  const [documents, setDocuments] = useState<{ file: File; kind: string }[]>([]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function set<K extends keyof EmployeeInput>(key: K, value: EmployeeInput[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function validate(index: number) {
    if (index === 0 && (!values.fullName.trim() || !values.mobile.trim() || !values.dateOfBirth || !values.address.trim() || !values.emergencyContactName.trim() || !values.emergencyContactPhone.trim())) {
      return "Complete the name, mobile, date of birth, address, and emergency contact.";
    }
    if (index === 1 && (!values.joiningDate || !values.departmentId || !values.designationId || !values.shiftId)) {
      return "Choose a joining date, department, designation, and shift.";
    }
    if (index === 2 && !values.email.trim()) return "Official email is the login address.";
    return "";
  }

  const department = departments.find((item) => item.id === values.departmentId);
  const designation = designations.find((item) => item.id === values.designationId);
  const shift = shifts.find((item) => item.id === values.shiftId);
  const manager = managers.find((item) => item.id === values.reportingManagerId);

  return (
    <form onSubmit={async (event) => {
      event.preventDefault();
      const problem = [0, 1, 2].map(validate).find(Boolean);
      if (problem) { setError(problem); return; }
      setPending(true);
      setError("");
      try { await onSubmit(values, documents, photo); } catch (err) { setError(err instanceof Error ? err.message : "Could not save."); } finally { setPending(false); }
    }}>
      <div className="mb-6 flex flex-wrap gap-2">
        {STEPS.map((label, index) => (
          <button type="button" key={label} aria-current={step === index ? "step" : undefined} onClick={() => { const problem = validate(step); if (index > step && problem) { setError(problem); return; } setError(""); setStep(index); }} className={`rounded-full px-3 py-1.5 text-sm ${step === index ? "bg-brand-fill text-white" : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200"}`}>
            {index + 1}. {label}
          </button>
        ))}
      </div>
      {step === 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Full name"><Input value={values.fullName} onChange={(event) => set("fullName", event.target.value)} required /></Field>
          <Field label="Employee ID"><Input value={initial?.employeeCode ?? "Assigned on save"} disabled /></Field>
          <div className="md:col-span-2">
            <Field label="Profile photo" hint="PNG, JPEG, or WebP. Uploaded after the record is saved.">
              <Input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setPhoto(event.target.files?.[0] ?? null)} />
            </Field>
            {photo ? <p className="mt-1 text-xs text-muted">{photo.name}</p> : null}
          </div>
          <Field label="Gender">
            <Select value={values.gender} onChange={(event) => set("gender", event.target.value as EmployeeInput["gender"])}>
              <option value="female">Female</option><option value="male">Male</option><option value="other">Other</option>
            </Select>
          </Field>
          <Field label="Date of birth"><Input type="date" value={values.dateOfBirth} onChange={(event) => set("dateOfBirth", event.target.value)} required /></Field>
          <Field label="Blood group"><Input value={values.bloodGroup} onChange={(event) => set("bloodGroup", event.target.value)} placeholder="Optional" /></Field>
          <Field label="Personal email"><Input type="email" value={values.personalEmail} onChange={(event) => set("personalEmail", event.target.value)} placeholder="Optional" /></Field>
          <Field label="Mobile number"><Input type="tel" inputMode="tel" autoComplete="tel" value={values.mobile} onChange={(event) => set("mobile", event.target.value)} required /></Field>
          <Field label="Emergency contact"><Input value={values.emergencyContactName} onChange={(event) => set("emergencyContactName", event.target.value)} required /></Field>
          <Field label="Emergency phone"><Input type="tel" inputMode="tel" autoComplete="tel" value={values.emergencyContactPhone} onChange={(event) => set("emergencyContactPhone", event.target.value)} required /></Field>
          <div className="md:col-span-2"><Field label="Current address"><Textarea value={values.address} onChange={(event) => set("address", event.target.value)} required /></Field></div>
          <div className="md:col-span-2"><Field label="Permanent address"><Textarea value={values.permanentAddress} onChange={(event) => set("permanentAddress", event.target.value)} /></Field></div>
        </div>
      ) : null}
      {step === 1 ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Joining date"><Input type="date" value={values.joiningDate} onChange={(event) => set("joiningDate", event.target.value)} required /></Field>
          <Field label="Employment status">
            <Select value={values.status} onChange={(event) => set("status", event.target.value as EmployeeInput["status"])}>
              <option value="active">Active</option><option value="inactive">Inactive</option><option value="terminated">Terminated</option>
            </Select>
          </Field>
          <Field label="Department">
            <Select value={values.departmentId} onChange={(event) => set("departmentId", event.target.value)} required>
              <option value="">Select</option>
              {departments.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </Select>
          </Field>
          <Field label="Designation">
            <Select value={values.designationId} onChange={(event) => set("designationId", event.target.value)} required>
              <option value="">Select</option>
              {designations.filter((item) => item.active && (!item.departmentId || item.departmentId === values.departmentId)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </Select>
          </Field>
          <Field label="Reporting manager">
            <Select value={values.reportingManagerId} onChange={(event) => set("reportingManagerId", event.target.value)}>
              <option value="">None</option>
              {managers.filter((item) => item.id !== initial?.id).map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.employeeCode}</option>)}
            </Select>
          </Field>
          <Field label="Employment type">
            <Select value={values.employmentType} onChange={(event) => set("employmentType", event.target.value as EmployeeInput["employmentType"])}>
              <option value="full_time">Full time</option><option value="part_time">Part time</option><option value="contract">Contract</option><option value="intern">Intern</option>
            </Select>
          </Field>
          <Field label="Employee category"><Input value={values.employeeCategory} onChange={(event) => set("employeeCategory", event.target.value)} placeholder="Staff, worker, executive" /></Field>
          <Field label="Work location"><Input value={values.workLocation} onChange={(event) => set("workLocation", event.target.value)} placeholder="Plant, office" /></Field>
          <Field label="Probation (months)"><Input type="number" min={0} max={24} value={values.probationMonths} onChange={(event) => set("probationMonths", Number(event.target.value))} /></Field>
          <Field label="Shift">
            <Select value={values.shiftId} onChange={(event) => {
              const next = shifts.find((item) => item.id === event.target.value);
              setValues((current) => ({ ...current, shiftId: event.target.value, weeklyOff: next?.weeklyOff ?? current.weeklyOff }));
            }} required>
              <option value="">Select</option>
              {shifts.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name} · {item.startTime}–{item.endTime}</option>)}
            </Select>
          </Field>
          <div className="md:col-span-2">
            <p className="mb-2 text-sm font-medium">Weekly off</p>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((day, index) => {
                const selected = values.weeklyOff.includes(index);
                return <button type="button" key={day} aria-pressed={selected} onClick={() => set("weeklyOff", selected ? values.weeklyOff.filter((item) => item !== index) : [...values.weeklyOff, index])} className={`rounded-full px-3 py-1.5 text-sm ${selected ? "bg-brand-fill text-white" : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200"}`}>{day}</button>;
              })}
            </div>
          </div>
        </div>
      ) : null}
      {step === 2 ? (
        <div className="grid max-w-xl gap-4">
          <Field label="Official email" hint="This becomes the Firebase login. It is not shown as a public directory secret."><Input type="email" value={values.email} onChange={(event) => set("email", event.target.value)} required /></Field>
          <Field label="Username"><Input value={initial?.employeeCode ?? "Created with the employee ID"} disabled /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={values.loginEnabled} onChange={(event) => set("loginEnabled", event.target.checked)} /> Allow this person to sign in</label>
          <p className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-muted">The server creates the Firebase account and a one-time password. The password is shown once and is never stored in Firestore.</p>
        </div>
      ) : null}
      {step === 3 ? (
        <div className="space-y-4">
          <p className="text-sm text-muted">PDF or image, up to 5 MB. Private files are stored under employee-documents and opened with a short-lived link.</p>
          <div className="grid gap-3 md:grid-cols-[180px_1fr_auto]">
            <Select id="doc-kind" defaultValue="resume">{DOCUMENT_KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
            <Input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(event) => {
              const file = event.target.files?.[0];
              const kind = (document.getElementById("doc-kind") as HTMLSelectElement | null)?.value || "other";
              if (file) {
                const problem = documentFileProblem(file);
                if (problem) setError(problem);
                else { setError(""); setDocuments((current) => [...current, { file, kind }]); }
              }
              event.target.value = "";
            }} />
          </div>
          <ul className="space-y-2 text-sm">
            {documents.map((item, index) => (
              <li key={`${item.file.name}-${index}`} className="flex items-center justify-between rounded-xl border border-line px-3 py-2">
                <span>{item.kind} · {item.file.name}</span>
                <button type="button" className="text-rose-600" onClick={() => setDocuments((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove</button>
              </li>
            ))}
            {documents.length === 0 ? <li className="text-muted">No documents queued.</li> : null}
          </ul>
        </div>
      ) : null}
      {step === 4 ? (
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          {[
            ["Name", values.fullName],
            ["Employee ID", initial?.employeeCode ?? "Assigned on save"],
            ["Official email", values.email],
            ["Mobile", values.mobile],
            ["Department", department?.name ?? "—"],
            ["Designation", designation?.name ?? "—"],
            ["Manager", manager ? manager.fullName : "—"],
            ["Shift", shift ? `${shift.name} · ${shift.startTime}–${shift.endTime}` : "—"],
            ["Joining", values.joiningDate],
            ["Status", values.status],
            ["Login", values.loginEnabled ? "Enabled" : "Disabled"],
            ["Documents", String(documents.length)],
          ].map(([label, value]) => <div key={label}><dt className="text-muted">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>)}
        </dl>
      ) : null}
      {error ? <p className="mt-4 text-sm text-rose-600">{error}</p> : null}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button type="button" variant="secondary" disabled={step === 0} onClick={() => setStep((current) => Math.max(0, current - 1))}>Previous</Button>
        {onCancel ? <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button> : null}
        {step < STEPS.length - 1 ? <Button type="button" onClick={() => { const problem = validate(step); if (problem) { setError(problem); return; } setError(""); setStep((current) => current + 1); }}>Next</Button> : <Button disabled={pending}>{pending ? "Saving…" : submitLabel}</Button>}
      </div>
    </form>
  );
}
