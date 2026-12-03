import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { getBytes, ref, uploadBytes } from "firebase/storage";
import { afterAll, beforeAll, describe, it } from "vitest";

const ready = Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_STORAGE_EMULATOR_HOST);
const suite = ready ? describe : describe.skip;

suite("firebase security rules", () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: "demo-hrms",
      firestore: { rules: readFileSync("firestore.rules", "utf8") },
      storage: { rules: readFileSync("storage.rules", "utf8") },
    });
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, "users/empA"), { role: "employee", isActive: true, active: true, employeeId: "e1" });
      await setDoc(doc(db, "users/empB"), { role: "employee", isActive: true, active: true, employeeId: "e2" });
      await setDoc(doc(db, "users/hr"), { role: "hr_admin", isActive: true, active: true, employeeId: "" });
      await setDoc(doc(db, "users/super"), { role: "super_admin", isActive: true, active: true, employeeId: "" });
      await setDoc(doc(db, "users/kiosk"), { role: "kiosk", isActive: true, active: true, employeeId: "" });
      await setDoc(doc(db, "users/disabled"), { role: "employee", isActive: false, active: false, employeeId: "e3" });
      await setDoc(doc(db, "employees/e1"), { authUid: "empA", fullName: "Employee A" });
      await setDoc(doc(db, "employees/e2"), { authUid: "empB", fullName: "Employee B" });
      await setDoc(doc(db, "employees/e3"), { authUid: "disabled", fullName: "Disabled" });
      await setDoc(doc(db, "attendance/e1_2026-12-03"), { authUid: "empA", employeeId: "e1" });
      await setDoc(doc(db, "attendance/e2_2026-12-03"), { authUid: "empB", employeeId: "e2" });
      await setDoc(doc(db, "payrollRecords/p1"), { employeeId: "e1", net: 1 });
      await setDoc(doc(db, "employeeDocuments/d1"), { employeeId: "e1" });
      await setDoc(doc(db, "auditLogs/a1"), { action: "test" });
      const bytes = new Uint8Array([1, 2, 3]);
      const storage = context.storage();
      await uploadBytes(ref(storage, "attendance-evidence/e1/2026-12-03/check-in/a.jpg"), bytes);
      await uploadBytes(ref(storage, "attendance/e1/2026-12-03/old.jpg"), bytes);
      await uploadBytes(ref(storage, "payslips/e1/slip.pdf"), bytes);
      await uploadBytes(ref(storage, "employee-documents/e1/id.pdf"), bytes);
      await uploadBytes(ref(storage, "employee-photos/e1/photo.jpg"), bytes);
      await uploadBytes(ref(storage, "employee-photos/e2/photo.jpg"), bytes);
      await uploadBytes(ref(storage, "company/logo.png"), bytes);
    });
  }, 60_000);

  afterAll(async () => {
    await env?.cleanup();
  });

  it("denies an unauthenticated employee read", async () => {
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "employees/e1")));
  });

  it("denies an unauthenticated payroll, document, and audit read", async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, "payrollRecords/p1")));
    await assertFails(getDoc(doc(db, "employeeDocuments/d1")));
    await assertFails(getDoc(doc(db, "auditLogs/a1")));
  });

  it("lets an employee read only their own profile and attendance", async () => {
    const db = env.authenticatedContext("empA").firestore();
    await assertSucceeds(getDoc(doc(db, "employees/e1")));
    await assertSucceeds(getDoc(doc(db, "attendance/e1_2026-12-03")));
    await assertFails(getDoc(doc(db, "employees/e2")));
    await assertFails(getDoc(doc(db, "attendance/e2_2026-12-03")));
  });

  it("denies an employee payroll, documents, audit logs, and client writes", async () => {
    const db = env.authenticatedContext("empA").firestore();
    await assertFails(getDoc(doc(db, "payrollRecords/p1")));
    await assertFails(getDoc(doc(db, "employeeDocuments/d1")));
    await assertFails(getDoc(doc(db, "auditLogs/a1")));
    await assertFails(setDoc(doc(db, "employees/e1"), { fullName: "Changed" }));
  });

  it("lets HR read employee records but not audit logs or client writes", async () => {
    const db = env.authenticatedContext("hr").firestore();
    await assertSucceeds(getDoc(doc(db, "employees/e2")));
    await assertFails(getDoc(doc(db, "auditLogs/a1")));
    await assertFails(setDoc(doc(db, "employees/e2"), { fullName: "Changed" }));
  });

  it("lets a super admin read audit logs but not write them from the client", async () => {
    const db = env.authenticatedContext("super").firestore();
    await assertSucceeds(getDoc(doc(db, "auditLogs/a1")));
    await assertFails(setDoc(doc(db, "auditLogs/a1"), { action: "changed" }));
  });

  it("denies a kiosk payroll, documents, and employee profiles", async () => {
    const db = env.authenticatedContext("kiosk").firestore();
    await assertFails(getDoc(doc(db, "payrollRecords/p1")));
    await assertFails(getDoc(doc(db, "employeeDocuments/d1")));
    await assertFails(getDoc(doc(db, "employees/e1")));
  });

  it("denies a disabled employee their own profile", async () => {
    const db = env.authenticatedContext("disabled").firestore();
    await assertFails(getDoc(doc(db, "employees/e3")));
  });

  it("denies client reads of confidential storage, including the legacy attendance path", async () => {
    const storage = env.authenticatedContext("empA").storage();
    await assertSucceeds(getBytes(ref(storage, "employee-photos/e1/photo.jpg")));
    await assertFails(getBytes(ref(storage, "employee-photos/e2/photo.jpg")));
    await assertFails(getBytes(ref(storage, "attendance-evidence/e1/2026-12-03/check-in/a.jpg")));
    await assertFails(getBytes(ref(storage, "attendance/e1/2026-12-03/old.jpg")));
    await assertFails(getBytes(ref(storage, "payslips/e1/slip.pdf")));
    await assertFails(getBytes(ref(storage, "employee-documents/e1/id.pdf")));
    await assertFails(uploadBytes(ref(storage, "employee-documents/e1/new.pdf"), new Uint8Array([9])));
  });

  it("denies a kiosk confidential files and allows an active user to read company branding", async () => {
    const kiosk = env.authenticatedContext("kiosk").storage();
    await assertFails(getBytes(ref(kiosk, "payslips/e1/slip.pdf")));
    await assertFails(getBytes(ref(kiosk, "employee-documents/e1/id.pdf")));
    await assertSucceeds(getBytes(ref(kiosk, "company/logo.png")));
    await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), "company/logo.png")));
  });
});
