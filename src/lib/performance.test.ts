import { describe, expect, it } from "vitest";
import { EXAMPLE_RATINGS, cycleDateProblem, periodsOverlap, reviewForViewer, scoreReview, weightageProblem, type PerformancePolicy } from "@/lib/performance";

const policy: PerformancePolicy = {
  configured: true,
  ratings: EXAMPLE_RATINGS,
  scoringMethod: "competency_average",
  weightageTotal: 100,
  shareHrComments: false,
  allowSelfManagerReview: false,
  sharePipWithEmployee: false,
  updatedAt: null,
  updatedBy: "HR",
};

describe("performance policy", () => {
  it("rejects an invalid cycle calendar", () => {
    expect(cycleDateProblem({ periodStart: "2026-04-01", periodEnd: "2026-03-01", selfDeadline: "2026-04-10", managerDeadline: "2026-04-20", hrDeadline: "2026-04-30" })).toMatch(/ends before/);
    expect(cycleDateProblem({ periodStart: "2026-01-01", periodEnd: "2026-03-31", selfDeadline: "2026-04-10", managerDeadline: "2026-04-01", hrDeadline: "2026-04-30" })).toMatch(/manager deadline/);
  });

  it("does not calculate a score until a method is saved", () => {
    const result = scoreReview({ ...policy, configured: false, scoringMethod: "unconfigured" }, {
      communication: 4, teamwork: 4, technical: 4, problemSolving: 4, goals: [],
    });
    expect(result.overall).toBeNull();
    expect(result.reason).toMatch(/not calculated/);
  });

  it("averages only the four competencies and keeps goal progress separate", () => {
    const result = scoreReview(policy, {
      communication: 5, teamwork: 3, technical: 4, problemSolving: 4,
      goals: [{ weight: 100, score: 1, status: "completed", progress: 80 }],
    });
    expect(result.overall).toBe(4);
    expect(result.ratingLabel).toBe("Exceeds Expectations");
    expect(result.goalAchievement).toBe(80);
    expect(result.reason).toMatch(/Attendance is not included/);
  });

  it("uses the lower rating when a weighted score is equally close", () => {
    const result = scoreReview({ ...policy, scoringMethod: "weighted_goals" }, {
      communication: null, teamwork: null, technical: null, problemSolving: null,
      goals: [
        { weight: 50, score: 3, status: "in_progress", progress: 40 },
        { weight: 50, score: 4, status: "in_progress", progress: 60 },
      ],
    });
    expect(result.overall).toBe(3.5);
    expect(result.ratingScore).toBe(3);
  });

  it("blocks a weighted score when the saved total is not met", () => {
    expect(weightageProblem(100, [40])).toMatch(/requires 100/);
    const result = scoreReview({ ...policy, scoringMethod: "weighted_goals" }, {
      communication: null, teamwork: null, technical: null, problemSolving: null,
      goals: [{ weight: 40, score: 4, status: "in_progress", progress: 10 }],
    });
    expect(result.overall).toBeNull();
  });

  it("hides manager feedback and salary fields from the employee until the appraisal is finalized", () => {
    const hidden = reviewForViewer({ hrStatus: "pending", hrComments: "private", currentGross: 10, managerComments: "draft", overallScore: 4 }, "employee", policy);
    expect(hidden.hrComments).toBeUndefined();
    expect(hidden.currentGross).toBeUndefined();
    expect(hidden.managerComments).toBeUndefined();
    const visible = reviewForViewer({ hrStatus: "finalized", hrComments: "private", managerComments: "done" }, "employee", policy);
    expect(visible.managerComments).toBe("done");
    expect(visible.hrComments).toBeUndefined();
    expect(periodsOverlap("2026-01-01", "2026-03-31", "2026-03-31", "2026-06-30")).toBe(true);
  });
});
