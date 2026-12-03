import { describe, expect, it } from "vitest";
import { attemptAllowed, canSelfEnroll, certificateReady, completionPercent, gradeObjective, isOverdue, meetsPassingScore, orderQuestions, prerequisitesMet, type TrainingQuestion } from "@/lib/training";

const questions: TrainingQuestion[] = [
  { id: "q1", kind: "single", prompt: "One", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], correctOptionIds: ["b"], marks: 1 },
  { id: "q2", kind: "multiple", prompt: "Many", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], correctOptionIds: ["a", "b"], marks: 2 },
  { id: "q3", kind: "short", prompt: "Explain", options: [], correctOptionIds: [], marks: 3 },
];

describe("training rules", () => {
  it("calculates completion from published lessons and blocks an empty course", () => {
    expect(completionPercent(["l1"], ["l1", "l2"])).toBe(50);
    expect(completionPercent([], [])).toBe(0);
    expect(completionPercent(["l1", "l1"], ["l1"])).toBe(100);
  });

  it("scores objective answers without treating a short answer as graded", () => {
    const graded = gradeObjective(questions, { q1: ["b"], q2: ["b", "a"], q3: ["because"] });
    expect(graded.earned).toBe(3);
    expect(graded.pendingShort).toBe(true);
    expect(meetsPassingScore(null, 70)).toBe(false);
    expect(meetsPassingScore(70, null)).toBe(true);
    expect(meetsPassingScore(69, 70)).toBe(false);
  });

  it("keeps self-enrollment closed until the course allows it", () => {
    const employee = { departmentId: "d1", designationId: "g1", status: "active" };
    expect(canSelfEnroll({ status: "published", selfEnrollment: false, departmentIds: [], designationIds: [] }, employee)).toBe(false);
    expect(canSelfEnroll({ status: "draft", selfEnrollment: true, departmentIds: [], designationIds: [] }, employee)).toBe(false);
    expect(canSelfEnroll({ status: "published", selfEnrollment: true, departmentIds: ["d2"], designationIds: [] }, employee)).toBe(false);
    expect(canSelfEnroll({ status: "published", selfEnrollment: true, departmentIds: ["d1"], designationIds: [] }, employee)).toBe(true);
  });

  it("gates certificates and keeps question order stable", () => {
    expect(isOverdue("2026-01-01", "in_progress", "2026-01-02")).toBe(true);
    expect(isOverdue("", "in_progress", "2026-01-02")).toBe(false);
    expect(attemptAllowed(null, 4)).toBe(true);
    expect(attemptAllowed(1, 1)).toBe(false);
    expect(prerequisitesMet(["c1"], ["c1"])).toBe(true);
    expect(certificateReady({ enabled: false, lessonPercent: 100, publishedLessons: 2, prerequisitesMet: true, assessmentsMet: true })).toBe(false);
    expect(certificateReady({ enabled: true, lessonPercent: 100, publishedLessons: 0, prerequisitesMet: true, assessmentsMet: true })).toBe(false);
    const order = orderQuestions(["a", "b", "c", "d"], "attempt-1", true);
    expect(orderQuestions(["a", "b", "c", "d"], "attempt-1", true)).toEqual(order);
    expect(orderQuestions(["a", "b", "c", "d"], "attempt-1", false)).toEqual(["a", "b", "c", "d"]);
  });
});
