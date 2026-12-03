import { describe, expect, it } from "vitest";
import { admitLeave, type OpenLeave } from "@/lib/leave-admission";
import { payrollCalculationClaim, payrollStatusStep } from "@/lib/payroll-lock";

const request = {
  employeeId: "e1",
  type: "casual",
  startDate: "2026-12-10",
  endDate: "2026-12-10",
  days: 1,
  paid: true,
  remaining: 1,
};

describe("leave admission", () => {
  it("rejects overlap, keeps rejected dates free, and reserves pending days once", () => {
    const existing: OpenLeave[] = [
      { id: "a", employeeId: "e1", status: "rejected", type: "casual", startDate: "2026-12-10", endDate: "2026-12-10", days: 1 },
      { id: "b", employeeId: "e1", status: "pending", type: "casual", startDate: "2026-12-12", endDate: "2026-12-12", days: 1 },
    ];
    expect(admitLeave(existing, { ...request, remaining: 2 }).ok).toBe(true);
    expect(admitLeave(existing, { ...request, startDate: "2026-12-12", endDate: "2026-12-12", remaining: 2 }).ok).toBe(false);
    expect(admitLeave(existing, { ...request, startDate: "2026-12-11", endDate: "2026-12-11" }).ok).toBe(false);
  });

  it("returns the original request when the same client key is retried", () => {
    const existing: OpenLeave[] = [
      { id: "saved", employeeId: "e1", status: "pending", type: "casual", startDate: "2026-12-10", endDate: "2026-12-10", days: 1, clientRequestId: "req-1" },
    ];
    expect(admitLeave(existing, { ...request, clientRequestId: "req-1" })).toEqual({ ok: true, replayId: "saved", replayDays: 1 });
  });

  it("lets two overlapping reads both pass, then the shared revision lets only one commit", async () => {
    const store: { revision: number; leaves: OpenLeave[] } = { revision: 0, leaves: [] };
    let reads = 0;
    let release: () => void = () => undefined;
    const bothRead = new Promise<void>((resolve) => { release = resolve; });

    async function contended(id: string) {
      const seen = store.leaves.slice();
      const revision = store.revision;
      const decision = admitLeave(seen, request);
      reads += 1;
      if (reads === 2) release();
      await bothRead;
      if (!decision.ok) throw new Error(decision.message);
      if (store.revision !== revision) {
        const again = admitLeave(store.leaves, request);
        if (!again.ok) throw new Error(again.message);
      }
      store.revision += 1;
      store.leaves.push({ id, employeeId: "e1", status: "pending", type: "casual", startDate: request.startDate, endDate: request.endDate, days: 1 });
      return id;
    }

    const settled = await Promise.allSettled([contended("one"), contended("two")]);
    const saved = settled.filter((item) => item.status === "fulfilled");
    const rejected = settled.filter((item) => item.status === "rejected");
    expect(saved).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(store.leaves).toHaveLength(1);
    expect(rejected[0]?.status === "rejected" ? rejected[0].reason : "").toBeInstanceOf(Error);
  });
});

describe("payroll lock", () => {
  it("blocks a second calculation while the first claim is fresh and allows it after the claim expires", () => {
    expect(payrollCalculationClaim({ status: "DRAFT", calculating: true, startedAtMs: 1_000, now: 2_000 })).toBe("busy");
    expect(payrollCalculationClaim({ status: "DRAFT", calculating: true, startedAtMs: 1_000, now: 1_000 + 10 * 60 * 1000 })).toBe("ok");
    expect(payrollCalculationClaim({ status: "FINALIZED", calculating: false, startedAtMs: 0, now: 5_000 })).toBe("locked");
    expect(payrollCalculationClaim({ status: "APPROVED", calculating: false, startedAtMs: 0, now: 5_000 })).toBe("reopen");
  });

  it("resumes a status that already committed and rejects a backward move", () => {
    expect(payrollStatusStep("FINALIZED", ["APPROVED"], "FINALIZED")).toBe("resume");
    expect(payrollStatusStep("APPROVED", ["APPROVED"], "FINALIZED")).toBe("transition");
    expect(payrollStatusStep("PAID", ["APPROVED"], "FINALIZED")).toBe("reject");
  });
});
