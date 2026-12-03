import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { writeLogicalBackup, readLogicalBackup, type LogicalBundle } from "@/lib/backup/bundle";
import { PRODUCTION_PROJECT_ID } from "@/lib/backup/inventory";
import { acquireBackupLock } from "@/lib/backup/lock";
import { assertTarget, BackupSafetyError, redactSecrets } from "@/lib/backup/safety";

const synthetic: LogicalBundle = {
  documents: [
    {
      collection: "employees",
      id: "emp-a",
      fields: {
        employeeCode: "EMP-TEST-A",
        fullName: "Asha Test",
        departmentId: "dept-qa",
        designationId: "des-qa",
        authUid: "uid-a",
        status: "active",
      },
    },
    {
      collection: "attendance",
      id: "emp-a_2026-12-01",
      fields: {
        employeeId: "emp-a",
        date: "2026-12-01",
        checkInAt: { __kind: "timestamp", value: { seconds: 1764556200, nanos: 0 } },
        checkOutAt: { __kind: "timestamp", value: { seconds: 1764585000, nanos: 0 } },
        status: "present",
        evidence: { __kind: "reference", value: { path: "attendance-evidence/emp-a/2026-12-01/check-in/sample.bin" } },
      },
    },
    {
      collection: "leaveBalances",
      id: "emp-a_CL",
      fields: { employeeId: "emp-a", code: "CL", remaining: 8.5 },
    },
    {
      collection: "payrollRecords",
      id: "emp-a_2026-11",
      fields: {
        employeeId: "emp-a",
        period: "2026-11",
        gross: 30000,
        deductions: 2000,
        net: 28000,
        status: "finalized",
        location: { __kind: "geopoint", value: { latitude: 28.61, longitude: 77.2 } },
      },
    },
    {
      collection: "users",
      id: "uid-a",
      fields: {
        role: "employee",
        disabled: false,
        passwordHash: "synthetic-hash-not-a-password",
      },
    },
  ],
  files: [
    {
      path: "attendance-evidence/emp-a/2026-12-01/check-in/sample.bin",
      contentType: "application/octet-stream",
      base64: Buffer.from("synthetic-evidence").toString("base64"),
    },
    {
      path: "employee-documents/emp-a/id.txt",
      contentType: "text/plain",
      base64: Buffer.from("synthetic identity document").toString("base64"),
    },
    {
      path: "payslips/emp-a/2026-11.txt",
      contentType: "text/plain",
      base64: Buffer.from("net 28000").toString("base64"),
    },
  ],
};

describe("backup safety", () => {
  it("refuses a missing project and the production project", () => {
    expect(() => assertTarget({ purpose: "backup", projectId: undefined, emulatorHost: "127.0.0.1:8080" })).toThrow(BackupSafetyError);
    try {
      assertTarget({ purpose: "backup", projectId: PRODUCTION_PROJECT_ID, emulatorHost: "127.0.0.1:8080" });
    } catch (error) {
      expect((error as BackupSafetyError).code).toBe("production-blocked");
    }
    expect(() => assertTarget({ purpose: "backup", projectId: "demo-hrms" })).toThrow(/FIRESTORE_EMULATOR_HOST/);
  });

  it("blocks a restore into production or into the source project", () => {
    expect(() => assertTarget({
      purpose: "restore",
      projectId: "demo-hrms",
      destinationProjectId: PRODUCTION_PROJECT_ID,
      emulatorHost: "127.0.0.1:8080",
    })).toThrow(/production/i);
    expect(() => assertTarget({
      purpose: "restore",
      projectId: "demo-hrms",
      destinationProjectId: "demo-hrms",
      emulatorHost: "127.0.0.1:8080",
    })).toThrow(/source project/i);
    expect(() => assertTarget({
      purpose: "restore",
      projectId: "demo-hrms",
      destinationProjectId: "demo-hrms-restore",
      emulatorHost: "127.0.0.1:8080",
    })).not.toThrow();
  });

  it("redacts secrets", () => {
    const text = redactSecrets('{"passwordHash":"synthetic-hash-not-a-password","private_key":"abc"} -----BEGIN PRIVATE KEY-----\nsecret\n-----END PRIVATE KEY-----');
    expect(text).not.toContain("synthetic-hash");
    expect(text).not.toContain("secret");
    expect(text).toContain("[redacted]");
  });
});

describe("logical backup round trip", () => {
  it("restores synthetic records, types, and file checksums", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "hrms-backup-"));
    const started = performance.now();
    try {
      const manifest = writeLogicalBackup(directory, synthetic, "demo-hrms", "demo-hrms-restore");
      const restored = readLogicalBackup(directory);
      const elapsed = performance.now() - started;
      expect(elapsed).toBeLessThan(5000);
      expect(manifest.status).toBe("complete");
      expect(restored.manifest.payloadSha256).toBe(manifest.payloadSha256);
      expect(restored.bundle.documents.map((document) => document.id).sort()).toEqual(synthetic.documents.map((document) => document.id).sort());
      expect(restored.bundle.files.map((file) => file.path).sort()).toEqual(synthetic.files.map((file) => file.path).sort());
      const attendance = restored.bundle.documents.find((document) => document.id === "emp-a_2026-12-01");
      expect(attendance?.fields.checkInAt).toEqual({ __kind: "timestamp", value: { seconds: "1764556200", nanos: 0 } });
      const payroll = restored.bundle.documents.find((document) => document.collection === "payrollRecords");
      expect(payroll?.fields.net).toBe(28000);
      expect(payroll?.fields.status).toBe("finalized");
      const evidence = restored.bundle.files.find((file) => file.path.includes("attendance-evidence"));
      expect(Buffer.from(evidence?.base64 ?? "", "base64").toString()).toBe("synthetic-evidence");
      writeFileSync(path.join(directory, "payload.json"), readFileSync(path.join(directory, "payload.json"), "utf8").replace("Asha", "Changed"));
      expect(() => readLogicalBackup(directory)).toThrow(/checksum/i);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe("backup lock", () => {
  it("rejects an overlapping run and recovers a stale lock", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "hrms-lock-"));
    try {
      const first = acquireBackupLock(directory, 60_000);
      expect(() => acquireBackupLock(directory, 60_000)).toThrow(/already held/);
      first.release();
      writeFileSync(path.join(directory, "backup.lock"), JSON.stringify({ id: "old", startedAt: Date.now() - 120_000 }));
      const recovered = acquireBackupLock(directory, 60_000);
      recovered.release();
      expect(() => acquireBackupLock(directory, 60_000)).not.toThrow();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
