import { describe, expect, it } from "vitest";
import { advanceBalance, amountsArePartial, canDecide, claimTotal, duplicateClaimId, invalidApprovedAmount, isApprovalOverdue, needsManager } from "@/lib/expenses";

describe("expense rules", () => {
  it("totals claims on the server and rejects an approved amount above the claim", () => {
    expect(claimTotal([10.125, 20])).toBe(30.13);
    expect(invalidApprovedAmount(100, 100.004)).toBe(false);
    expect(invalidApprovedAmount(100, 100.01)).toBe(true);
    expect(amountsArePartial([{ amount: 100, approvedAmount: 80 }])).toBe(true);
  });

  it("blocks self approval and follows the saved route", () => {
    expect(canDecide({ actorEmployeeId: "e1", claimEmployeeId: "e1", actorIsHr: true, stage: "pending_hr", currentApproverId: "" })).toBe(false);
    expect(canDecide({ actorEmployeeId: "m1", claimEmployeeId: "e1", actorIsHr: false, stage: "pending_manager", currentApproverId: "m1" })).toBe(true);
    expect(canDecide({ actorEmployeeId: "m2", claimEmployeeId: "e1", actorIsHr: false, stage: "pending_manager", currentApproverId: "m1" })).toBe(false);
    expect(needsManager("hr", 5000, null)).toBe(false);
    expect(needsManager("manager_then_hr", 5000, 10000)).toBe(false);
    expect(needsManager("manager_then_hr", 10000, 10000)).toBe(true);
  });

  it("flags a matching claim without treating the flag as a rejection", () => {
    const match = duplicateClaimId(
      { employeeId: "e1", items: [{ date: "2026-01-02", amount: 500, categoryId: "food", receiptHashes: ["abc"] }] },
      [{ id: "c1", employeeId: "e1", items: [{ date: "2026-01-02", amount: 500, categoryId: "food", receiptHashes: [] }] }],
    );
    expect(match).toBe("c1");
    expect(duplicateClaimId(
      { employeeId: "e1", items: [{ date: "2026-01-02", amount: 500, categoryId: "food", receiptHashes: [] }] },
      [{ id: "c2", employeeId: "e2", items: [{ date: "2026-01-02", amount: 500, categoryId: "food", receiptHashes: [] }] }],
    )).toBe("");
  });

  it("counts overdue approvals only after a saved number of days", () => {
    const submitted = new Date("2026-01-01T00:00:00.000Z").toISOString();
    const now = new Date("2026-01-04T00:00:00.000Z");
    expect(isApprovalOverdue(submitted, "submitted", now, null)).toBe(false);
    expect(isApprovalOverdue(submitted, "submitted", now, 2)).toBe(true);
    expect(isApprovalOverdue(submitted, "approved", now, 2)).toBe(false);
    expect(advanceBalance(1000, 700)).toBe(300);
  });
});