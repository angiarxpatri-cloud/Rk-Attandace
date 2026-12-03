import { describe, expect, it } from "vitest";
import { csvCell, hireDays, hireRecommendationRate, offerAcceptanceRate, publicVacancy, stageMoveProblem } from "@/lib/recruitment";

describe("recruitment stage moves", () => {
  it("blocks joined, offer acceptance, and a release before selection", () => {
    expect(stageMoveProblem("selected", "offer_accepted")).toMatch(/offer/);
    expect(stageMoveProblem("offer_accepted", "joined")).toMatch(/employee/i);
    expect(stageMoveProblem("joined", "rejected")).toMatch(/joined/i);
    expect(stageMoveProblem("shortlisted", "offer_released")).toMatch(/Select/);
    expect(stageMoveProblem("selected", "offer_released")).toBe("");
    expect(stageMoveProblem("new", "shortlisted")).toBe("");
    expect(stageMoveProblem("rejected", "selected")).toMatch(/Resume Screening/);
    expect(stageMoveProblem("rejected", "under_review")).toBe("");
  });
});

describe("recruitment metrics", () => {
  it("omits a rate when there is nothing to decide", () => {
    expect(offerAcceptanceRate(0, 0)).toBeNull();
    expect(offerAcceptanceRate(1, 1)).toBe(50);
    expect(hireRecommendationRate(0, 0)).toBeNull();
    expect(hireDays("2026-01-01T00:00:00.000Z", "2026-01-11T00:00:00.000Z")).toBe(10);
    expect(hireDays("2026-02-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z")).toBeNull();
  });

  it("removes pay and internal ownership from a public vacancy", () => {
    const job = publicVacancy({ title: "Officer", salaryMin: 100, salaryMax: 200, createdBy: "uid", recruiterIds: ["a"], location: "Plant" });
    expect(job).toEqual({ title: "Officer", location: "Plant" });
    expect(csvCell("=cmd")).toBe("\"'=cmd\"");
  });
});
