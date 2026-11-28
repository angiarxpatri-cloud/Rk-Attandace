"use client";

import { useState } from "react";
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
};

export function EmployeeForm({
  initial,
  departments,
  designations,
  shifts,
  submitLabel,
  onSubmit,
}: {
  initial?: Employee;
  departments: Department[];
  designations: Designation[];
  shifts: Shift[];
  submitLabel: string;
  onSubmit: (values: EmployeeInput) => Promise<void>;
}) {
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
  } : empty);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function set<K extends keyof EmployeeInput>(key: K, value: EmployeeInput[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  return (
    <form className="grid gap-4 md:grid-cols-2" onSubmit={async (event) => {
      event.preventDefault();
      setPending(true);
      setError("");
      try { await onSubmit(values); } catch (err) { setError(err instanceof Error ? err.message : "Could not save."); } finally { setPending(false); }
    }}>
      <Field label="Full name"><Input value={values.fullName} onChange={(event) => set("fullName", event.target.value)} required /></Field>
      <Field label="Work email"><Input type="email" value={values.email} onChange={(event) => set("email", event.target.value)} required /></Field>
      <Field label="Mobile"><Input value={values.mobile} onChange={(event) => set("mobile", event.target.value)} required /></Field>
      <Field label="Gender">
        <Select value={values.gender} onChange={(event) => set("gender", event.target.value as EmployeeInput["gender"])}>
          <option value="female">Female</option>
          <option value="male">Male</option>
          <option value="other">Other</option>
        </Select>
      </Field>
      <Field label="Date of birth"><Input type="date" value={values.dateOfBirth} onChange={(event) => set("dateOfBirth", event.target.value)} required /></Field>
      <Field label="Joining date"><Input type="date" value={values.joiningDate} onChange={(event) => set("joiningDate", event.target.value)} required /></Field>
      <Field label="Department">
        <Select value={values.departmentId} onChange={(event) => set("departmentId", event.target.value)} required>
          <option value="">Select</option>
          {departments.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
      </Field>
      <Field label="Designation">
        <Select value={values.designationId} onChange={(event) => set("designationId", event.target.value)} required>
          <option value="">Select</option>
          {designations.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
      </Field>
      <Field label="Employment type">
        <Select value={values.employmentType} onChange={(event) => set("employmentType", event.target.value as EmployeeInput["employmentType"])}>
          <option value="full_time">Full time</option>
          <option value="part_time">Part time</option>
          <option value="contract">Contract</option>
          <option value="intern">Intern</option>
        </Select>
      </Field>
      <Field label="Shift">
        <Select value={values.shiftId} onChange={(event) => {
          const shift = shifts.find((item) => item.id === event.target.value);
          setValues((current) => ({ ...current, shiftId: event.target.value, weeklyOff: shift?.weeklyOff ?? current.weeklyOff }));
        }} required>
          <option value="">Select</option>
          {shifts.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name} · {item.startTime}–{item.endTime}</option>)}
        </Select>
      </Field>
      <div className="md:col-span-2">
        <Field label="Address"><Textarea value={values.address} onChange={(event) => set("address", event.target.value)} required /></Field>
      </div>
      <Field label="Emergency contact"><Input value={values.emergencyContactName} onChange={(event) => set("emergencyContactName", event.target.value)} required /></Field>
      <Field label="Emergency phone"><Input value={values.emergencyContactPhone} onChange={(event) => set("emergencyContactPhone", event.target.value)} required /></Field>
      <div className="md:col-span-2">
        <p className="mb-2 text-sm font-medium">Weekly off</p>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((day, index) => {
            const selected = values.weeklyOff.includes(index);
            return (
              <button type="button" key={day} onClick={() => set("weeklyOff", selected ? values.weeklyOff.filter((item) => item !== index) : [...values.weeklyOff, index])} className={`rounded-full px-3 py-1.5 text-sm ${selected ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200"}`}>
                {day}
              </button>
            );
          })}
        </div>
      </div>
      {initial ? (
        <Field label="Status">
          <Select value={values.status} onChange={(event) => set("status", event.target.value as EmployeeInput["status"])}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="terminated">Terminated</option>
          </Select>
        </Field>
      ) : null}
      {error ? <p className="text-sm text-rose-600 md:col-span-2">{error}</p> : null}
      <div className="md:col-span-2"><Button disabled={pending}>{pending ? "Saving…" : submitLabel}</Button></div>
    </form>
  );
}
