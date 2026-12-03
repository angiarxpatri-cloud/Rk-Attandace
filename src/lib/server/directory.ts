import "server-only";
import { randomUUID } from "crypto";
import ExcelJS from "exceljs";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { createEmployee, listEmployees, updateEmployee } from "@/lib/server/people";
import { ownsDocumentPath } from "@/lib/document-file";
import { assertDocument, deleteStoredFile, signedReadUrl, uploadPrivate } from "@/lib/server/storage";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { notifyRoles, notifyUser } from "@/lib/server/notify";
import { iso } from "@/lib/server/mappers";
import { employeeSchema, type EmployeeInput } from "@/lib/validators";
import type { EmployeeDocument, SessionUser } from "@/types";

const KINDS = ["resume", "aadhaar", "pan", "education", "experience", "other"] as const;
type DocumentKind = (typeof KINDS)[number];

export async function bulkEmployeeStatus(actor: SessionUser, ids: string[], status: "active" | "inactive") {
  for (const id of ids) await updateEmployee(actor, id, { status });
  await audit(actor, {
    action: status === "active" ? "employee.bulk_activate" : "employee.bulk_deactivate",
    entity: "employees",
    entityId: ids[0] ?? "",
    summary: `${status === "active" ? "Activated" : "Deactivated"} ${ids.length} employee account(s).`,
  });
}

export async function exportEmployees() {
  const { items } = await listEmployees(new URL("http://local/api/employees?status=all"));
  return {
    title: "Employee directory",
    filename: "employees",
    columns: ["Employee ID", "Name", "Official email", "Phone", "Department", "Designation", "Joining date", "Employment type", "Status"],
    rows: items.map((person) => [
      person.employeeCode,
      person.fullName,
      person.email,
      person.mobile,
      person.departmentName ?? "",
      person.designationName ?? "",
      person.joiningDate,
      person.employmentType,
      person.status,
    ]),
    truncated: items.length >= 1000,
  };
}

function cell(value: unknown) {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === "\"" && text[index + 1] === "\"") { current += "\""; index += 1; }
      else if (char === "\"") quoted = false;
      else current += char;
    } else if (char === "\"") quoted = true;
    else if (char === ",") { row.push(current); current = ""; }
    else if (char === "\n") { row.push(current); rows.push(row); row = []; current = ""; }
    else if (char !== "\r") current += char;
  }
  if (current || row.length) { row.push(current); rows.push(row); }
  return rows.filter((item) => item.some((value) => value.trim()));
}

async function rowsFromFile(buffer: Buffer, filename: string) {
  if (filename.toLowerCase().endsWith(".csv")) return parseCsv(buffer.toString("utf8"));
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];
  const rows: string[][] = [];
  sheet.eachRow((row) => {
    const values = Array.isArray(row.values) ? row.values.slice(1) : [];
    rows.push(values.map(cell));
  });
  return rows;
}

export async function previewEmployeeImport(buffer: Buffer, filename: string) {
  const rows = await rowsFromFile(buffer, filename);
  if (rows.length < 2) throw new ApiError(400, "The file needs a header row and at least one employee.");
  if (rows.length > 201) throw new ApiError(400, "Import up to 200 employees at a time.");
  const headers = rows[0].map((header) => header.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const at = (row: string[], name: string) => {
    const position = headers.indexOf(name);
    return position >= 0 ? String(row[position] ?? "").trim() : "";
  };
  const existing = await adminDb().collection("employees").get();
  const emails = new Set(existing.docs.map((doc) => String(doc.data().email ?? "").toLowerCase()));
  const codes = new Set(existing.docs.map((doc) => String(doc.data().employeeCode ?? "").toUpperCase()));
  const [departments, designations, shifts] = await Promise.all([
    adminDb().collection("departments").get(),
    adminDb().collection("designations").get(),
    adminDb().collection("shifts").get(),
  ]);
  const departmentOf = (value: string) => departments.docs.find((doc) => {
    const data = doc.data();
    return String(data.name).toLowerCase() === value.toLowerCase() || String(data.code).toLowerCase() === value.toLowerCase();
  });
  const designationOf = (value: string) => designations.docs.find((doc) => String(doc.data().name).toLowerCase() === value.toLowerCase());
  const shiftOf = (value: string) => shifts.docs.find((doc) => {
    const data = doc.data();
    return String(data.name).toLowerCase() === value.toLowerCase() || String(data.code).toLowerCase() === value.toLowerCase();
  });
  const seenEmails = new Set<string>();
  const seenCodes = new Set<string>();
  const preview = rows.slice(1).map((row, index) => {
    const errors: string[] = [];
    const email = at(row, "email") || at(row, "officialemail");
    const code = (at(row, "employeeid") || at(row, "employeecode")).toUpperCase();
    const fullName = at(row, "fullname") || at(row, "name");
    const department = departmentOf(at(row, "department"));
    const designation = designationOf(at(row, "designation"));
    const shift = shiftOf(at(row, "shift"));
    if (!fullName) errors.push("Full name is required.");
    if (!email) errors.push("Official email is required.");
    if (email && emails.has(email.toLowerCase())) errors.push("Email already exists.");
    if (email && seenEmails.has(email.toLowerCase())) errors.push("Email is repeated in this file.");
    if (code && codes.has(code)) errors.push("Employee ID already exists.");
    if (code && seenCodes.has(code)) errors.push("Employee ID is repeated in this file.");
    if (!department) errors.push("Department was not found.");
    if (!designation) errors.push("Designation was not found.");
    if (!shift) errors.push("Shift was not found.");
    const candidate = {
      fullName,
      email,
      mobile: at(row, "mobile") || at(row, "phone"),
      gender: (at(row, "gender") || "other").toLowerCase(),
      dateOfBirth: at(row, "dateofbirth"),
      address: at(row, "address") || at(row, "currentaddress"),
      departmentId: department?.id ?? "",
      designationId: designation?.id ?? "",
      joiningDate: at(row, "joiningdate"),
      employmentType: (at(row, "employmenttype") || "full_time").toLowerCase().replace(/\s+/g, "_"),
      shiftId: shift?.id ?? "",
      emergencyContactName: at(row, "emergencycontact") || at(row, "emergencycontactname"),
      emergencyContactPhone: at(row, "emergencyphone") || at(row, "emergencycontactphone"),
      weeklyOff: Array.isArray(shift?.data().weeklyOff) ? (shift.data().weeklyOff as unknown[]).map(Number) : [0],
      status: "active" as const,
      bloodGroup: at(row, "bloodgroup"),
      personalEmail: at(row, "personalemail"),
      permanentAddress: at(row, "permanentaddress"),
      workLocation: at(row, "worklocation"),
      employeeCategory: at(row, "employeecategory"),
      loginEnabled: true,
    };
    const parsed = employeeSchema.safeParse(candidate);
    if (!parsed.success) errors.push(...parsed.error.issues.map((issue) => issue.message));
    if (email) seenEmails.add(email.toLowerCase());
    if (code) seenCodes.add(code);
    return {
      row: index + 2,
      name: fullName,
      email,
      employeeCode: code,
      errors,
      valid: errors.length === 0,
      input: parsed.success ? parsed.data : null,
    };
  });
  return {
    total: preview.length,
    valid: preview.filter((item) => item.valid).length,
    invalid: preview.filter((item) => !item.valid).length,
    rows: preview.map((item) => ({
      row: item.row,
      name: item.name,
      email: item.email,
      employeeCode: item.employeeCode,
      errors: item.errors,
      valid: item.valid,
    })),
    ready: preview.filter((item) => item.valid && item.input).map((item) => item.input as EmployeeInput),
  };
}

export async function commitEmployeeImport(actor: SessionUser, buffer: Buffer, filename: string) {
  const preview = await previewEmployeeImport(buffer, filename);
  const created: string[] = [];
  for (const input of preview.ready) {
    const result = await createEmployee(actor, input);
    created.push(result.employee.employeeCode);
  }
  await audit(actor, {
    action: "employee.import",
    entity: "employees",
    entityId: created[0] ?? "",
    summary: `Imported ${created.length} employee(s). ${preview.invalid} row(s) were skipped.`,
  });
  return { created: created.length, skipped: preview.invalid, employeeCodes: created };
}

export async function listDocuments(employeeId: string): Promise<EmployeeDocument[]> {
  const snap = await adminDb().collection("employeeDocuments").where("employeeId", "==", employeeId).get();
  return snap.docs
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        employeeId,
        name: String(data.name ?? ""),
        kind: (KINDS.includes(data.kind) ? data.kind : "other") as DocumentKind,
        path: String(data.path ?? ""),
        contentType: String(data.contentType ?? ""),
        size: Number(data.size ?? 0),
        uploadedByName: String(data.uploadedByName ?? ""),
        createdAt: iso(data.createdAt),
      };
    })
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

export async function addDocument(actor: SessionUser, employeeId: string, file: { buffer: Buffer; contentType: string; name: string }, kind: string) {
  if (!ownsDocumentPath(employeeId, `employee-documents/${employeeId}/file`)) throw new ApiError(400, "Choose a valid employee.");
  const employee = await adminDb().collection("employees").doc(employeeId).get();
  if (!employee.exists) throw new ApiError(404, "Employee was not found.");
  const safeKind = (KINDS.includes(kind as DocumentKind) ? kind : "other") as DocumentKind;
  const storedType = assertDocument(file.buffer, file.contentType);
  const cleanName = file.name.replace(/[^\w.\- ]+/g, "").slice(0, 80) || "document";
  const path = `employee-documents/${employeeId}/${randomUUID()}-${cleanName}`;
  await uploadPrivate(path, file.buffer, storedType);
  const ref = adminDb().collection("employeeDocuments").doc();
  try {
    await ref.set({
      employeeId,
      name: cleanName,
      kind: safeKind,
      path,
      contentType: storedType,
      size: file.buffer.length,
      uploadedBy: actor.uid,
      uploadedByName: actor.displayName,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    await deleteStoredFile(path);
    throw error;
  }
  const person = String(employee.data()?.fullName ?? employeeId);
  await audit(actor, { action: "employee.document", entity: "employees", entityId: employeeId, summary: `Uploaded ${safeKind} for ${person}.` }).catch(() => undefined);
  const authUid = String(employee.data()?.authUid ?? "");
  if (actor.role === "employee") {
    await notifyRoles(["super_admin", "hr_admin"], {
      title: "Document uploaded",
      body: `${person} added a document to their profile.`,
      type: "employee",
      href: `/admin/employees/${employeeId}`,
      dedupeKey: `employee-document:${ref.id}`,
    }).catch(() => undefined);
  } else if (authUid) {
    await notifyUser(authUid, {
      title: "Document added",
      body: "A document was added to your profile.",
      type: "employee",
      href: "/employee/profile",
      dedupeKey: `employee-document:${ref.id}`,
    }).catch(() => undefined);
  }
  return { id: ref.id };
}

export async function openDocument(employeeId: string, documentId: string) {
  const snap = await adminDb().collection("employeeDocuments").doc(documentId).get();
  const path = String(snap.data()?.path ?? "");
  if (!snap.exists || snap.data()?.employeeId !== employeeId || !ownsDocumentPath(employeeId, path)) throw new ApiError(404, "Document was not found.");
  return { url: await signedReadUrl(path), name: String(snap.data()?.name ?? "document") };
}

export async function removeDocument(actor: SessionUser, employeeId: string, documentId: string) {
  const snap = await adminDb().collection("employeeDocuments").doc(documentId).get();
  const path = String(snap.data()?.path ?? "");
  if (!snap.exists || snap.data()?.employeeId !== employeeId) throw new ApiError(404, "Document was not found.");
  const kind = String(snap.data()?.kind ?? "document");
  await snap.ref.delete();
  if (ownsDocumentPath(employeeId, path)) await deleteStoredFile(path);
  await audit(actor, { action: "employee.document_delete", entity: "employees", entityId: employeeId, summary: `Removed a ${kind}.` });
}
