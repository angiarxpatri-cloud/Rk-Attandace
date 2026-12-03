import { describe, expect, it } from "vitest";
import { canDecideExit, clearanceComplete, isShortNotice, noticeDeadline, settlementTotals } from "@/lib/exit";

describe("exit rules", () => {
  it("does not invent a notice period when none is saved", () => {
    expect(noticeDeadline("2026-01-01", null)).toBeNull();
    expect(isShortNotice("2026-01-02", null)).toBe(false);
    expect(noticeDeadline("2026-01-01", 30)).toBe("2026-01-31");
    expect(isShortNotice("2026-01-15", "2026-01-31")).toBe(true);
  });

  it("blocks self approval and sums only entered settlement lines", () => {
    expect(canDecideExit({ actorEmployeeId: "e1", employeeId: "e1", actorIsHr: true, stage: "pending_hr", currentApproverId: "" })).toBe(false);
    expect(canDecideExit({ actorEmployeeId: "m1", employeeId: "e1", actorIsHr: false, stage: "pending_manager", currentApproverId: "m1" })).toBe(true);
    expect(settlementTotals([{ kind: "payable", amount: 100.005 }, { kind: "deduction", amount: 40 }])).toEqual({ gross: 100.01, deductions: 40, net: 60.01 });
  });

  it("requires every clearance item to be confirmed", () => {
    expect(clearanceComplete([])).toBe(false);
    expect(clearanceComplete([{ status: "pending" }])).toBe(false);
    expect(clearanceComplete([{ status: "completed" }, { status: "not_applicable" }])).toBe(true);
  });
});
