import { describe, expect, it } from "vitest";
import { conditionToAssetStatus, displayAllocationStatus, maskSecret, nextStock, warrantyBucket } from "@/lib/assets";

describe("asset rules", () => {
  it("keeps a damaged return out of available stock", () => {
    expect(conditionToAssetStatus("damaged")).toBe("damaged");
    expect(conditionToAssetStatus("non_functional")).toBe("damaged");
    expect(conditionToAssetStatus("incomplete")).toBe("under_maintenance");
    expect(conditionToAssetStatus("good")).toBe("available");
  });

  it("shows overdue without changing the stored allocation", () => {
    expect(displayAllocationStatus("allocated", "2026-01-01", "2026-02-01")).toBe("overdue");
    expect(displayAllocationStatus("returned", "2026-01-01", "2026-02-01")).toBe("returned");
  });

  it("rejects a stock movement below zero and masks license secrets", () => {
    expect(nextStock(2, "issue", 3).error).toMatch(/negative/);
    expect(nextStock(2, "inward", 4).quantity).toBe(6);
    expect(nextStock(5, "adjustment", 1).quantity).toBe(1);
    expect(nextStock(5, "transfer", 0).quantity).toBe(5);
    expect(maskSecret("ABCD-1234-WXYZ")).toBe("••••••••••WXYZ");
    expect(warrantyBucket("2026-01-01", "2026-02-01")).toBe("expired");
    expect(warrantyBucket("2026-02-15", "2026-02-01")).toBe("within_30");
  });
});
