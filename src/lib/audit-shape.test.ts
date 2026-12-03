import { describe, expect, it } from "vitest";
import { auditChanges, auditResult, csvCell, scrubAudit } from "@/lib/audit-shape";
import { companyToday, zonedDateTimeToUtc } from "@/lib/time";

describe("audit records", () => {
  it("marks failed security actions and keeps committed updates successful", () => {
    expect(auditResult("auth.login_failed")).toBe("failure");
    expect(auditResult("auth.forbidden")).toBe("failure");
    expect(auditResult("attendance.rejected")).toBe("failure");
    expect(auditResult("leave.rejected")).toBe("success");
    expect(auditResult("employee.update")).toBe("success");
    expect(auditResult("auth.login", "success")).toBe("success");
  });

  it("stores only changed safe fields", () => {
    expect(scrubAudit({ companyName: "RK", password: "secret", token: "abc", photoURL: "https://example.test/file" })).toEqual({ companyName: "RK" });
    expect(auditChanges({ policy: { casual: 8, password: "old" } }, { policy: { casual: 12, password: "new" } })[0]?.after).toBe("casual: 12");
    expect(auditChanges(
      { status: "active", departmentId: "ops", password: "old" },
      { status: "inactive", departmentId: "ops", password: "new" },
    )).toEqual([{ field: "status", before: "active", after: "inactive" }]);
  });

  it("keeps spreadsheet formulas from executing in an export", () => {
    expect(csvCell("=cmd")).toBe("\"'=cmd\"");
    expect(csvCell("Updated settings")).toBe("\"Updated settings\"");
  });

  it("places a company date on the matching UTC instant", () => {
    const start = zonedDateTimeToUtc("2026-12-01", "00:00", "Asia/Kolkata");
    expect(start.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(companyToday("Asia/Kolkata", start)).toBe("2026-12-01");
  });
});
