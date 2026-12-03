export const REVIEW_TYPES = ["monthly", "quarterly", "half_yearly", "annual", "probation", "custom"] as const;
export const CYCLE_STATUSES = ["draft", "active", "paused", "completed", "archived"] as const;
export const GOAL_CATEGORIES = ["productivity", "quality", "technical_skills", "communication", "leadership", "teamwork", "attendance_discipline", "other"] as const;
export const GOAL_STATUSES = ["not_started", "in_progress", "completed", "on_hold", "cancelled"] as const;
export const SELF_STATUSES = ["draft", "submitted", "returned", "locked"] as const;
export const PLAN_TYPES = ["pip", "skill", "leadership", "career"] as const;
export const PLAN_STATUSES = ["draft", "active", "under_review", "completed", "closed"] as const;
export const SCORING_METHODS = ["unconfigured", "competency_average", "weighted_goals"] as const;

export type RatingLevel = { score: number; label: string; description: string };
export type ScoringMethod = (typeof SCORING_METHODS)[number];

export type PerformancePolicy = {
  configured: boolean;
  ratings: RatingLevel[];
  scoringMethod: ScoringMethod;
  weightageTotal: number | null;
  shareHrComments: boolean;
  allowSelfManagerReview: boolean;
  sharePipWithEmployee: boolean;
  updatedAt: string | null;
  updatedBy: string;
};

export const EMPTY_POLICY: PerformancePolicy = {
  configured: false,
  ratings: [],
  scoringMethod: "unconfigured",
  weightageTotal: null,
  shareHrComments: false,
  allowSelfManagerReview: false,
  sharePipWithEmployee: false,
  updatedAt: null,
  updatedBy: "",
};

export const EXAMPLE_RATINGS: RatingLevel[] = [
  { score: 1, label: "Needs Significant Improvement", description: "Results are well below the agreed expectations." },
  { score: 2, label: "Partially Meets Expectations", description: "Some expectations are met and material gaps remain." },
  { score: 3, label: "Meets Expectations", description: "Agreed expectations are met." },
  { score: 4, label: "Exceeds Expectations", description: "Results are above the agreed expectations." },
  { score: 5, label: "Outstanding", description: "Results are consistently exceptional." },
];

export function cycleDateProblem(input: { periodStart: string; periodEnd: string; selfDeadline: string; managerDeadline: string; hrDeadline: string }) {
  if (input.periodStart > input.periodEnd) return "The review period ends before it starts.";
  if (input.selfDeadline < input.periodStart) return "The self-assessment deadline is before the review period starts.";
  if (input.selfDeadline > input.managerDeadline) return "The manager deadline is before the self-assessment deadline.";
  if (input.managerDeadline > input.hrDeadline) return "The HR deadline is before the manager deadline.";
  return "";
}

export function periodsOverlap(leftStart: string, leftEnd: string, rightStart: string, rightEnd: string) {
  return leftStart <= rightEnd && rightStart <= leftEnd;
}

export function weightageProblem(required: number | null, weights: number[]) {
  if (required == null) return "";
  const sum = Math.round(weights.reduce((total, value) => total + value, 0) * 1000) / 1000;
  if (Math.abs(sum - required) > 0.001) return `Goal weightage totals ${sum}. The saved review policy requires ${required}.`;
  return "";
}

export function goalProgressProblem(progress: number) {
  if (!Number.isFinite(progress) || progress < 0 || progress > 100) return "Progress must be between 0 and 100.";
  return "";
}

function nearestRating(overall: number, ratings: RatingLevel[]) {
  const sorted = [...ratings].sort((left, right) => left.score - right.score);
  let best = sorted[0];
  let distance = Math.abs(overall - best.score);
  for (const level of sorted.slice(1)) {
    const next = Math.abs(overall - level.score);
    if (next < distance) {
      best = level;
      distance = next;
    }
  }
  return best;
}

export function scoreReview(policy: PerformancePolicy, input: {
  communication: number | null;
  teamwork: number | null;
  technical: number | null;
  problemSolving: number | null;
  goals: { weight: number; score: number | null; status: string; progress: number }[];
}) {
  const openGoals = input.goals.filter((goal) => goal.status !== "cancelled");
  const goalAchievement = openGoals.length ? Math.round(openGoals.reduce((total, goal) => total + goal.progress, 0) / openGoals.length) : null;
  const blank = { overall: null as number | null, ratingScore: null as number | null, ratingLabel: null as string | null, goalAchievement, reason: "" };
  if (!policy.configured || policy.ratings.length < 2 || policy.scoringMethod === "unconfigured") {
    return { ...blank, reason: "No scoring method is saved in the review policy, so an overall score is not calculated." };
  }
  const allowed = new Set(policy.ratings.map((level) => level.score));
  if (policy.scoringMethod === "competency_average") {
    const values = [input.communication, input.teamwork, input.technical, input.problemSolving].flatMap((value) => value == null ? [] : [value]);
    if (values.length !== 4 || values.some((value) => !allowed.has(value))) {
      return { ...blank, reason: "All four competency ratings must use a level from the saved scale." };
    }
    const overall = Math.round((values.reduce((total, value) => total + value, 0) / values.length) * 100) / 100;
    const rating = nearestRating(overall, policy.ratings);
    return { overall, ratingScore: rating.score, ratingLabel: rating.label, goalAchievement, reason: "Overall score is the average of communication, teamwork, technical competency, and problem solving. The final rating is the saved level closest to that average. An equal distance uses the lower level. Goal progress is shown separately and is not part of this average. Attendance is not included." };
  }
  const weightError = weightageProblem(policy.weightageTotal, openGoals.map((goal) => goal.weight));
  if (weightError || policy.weightageTotal == null) {
    return { ...blank, reason: weightError || "Weighted scoring needs a required total weightage in the review policy." };
  }
  if (openGoals.some((goal) => goal.score == null || !allowed.has(goal.score))) {
    return { ...blank, reason: "Every active goal needs a rating from the saved scale before a weighted score can be calculated." };
  }
  const overall = Math.round((openGoals.reduce((total, goal) => total + Number(goal.score) * goal.weight, 0) / policy.weightageTotal) * 100) / 100;
  const rating = nearestRating(overall, policy.ratings);
  return { overall, ratingScore: rating.score, ratingLabel: rating.label, goalAchievement, reason: `Overall score is the weight-adjusted average of goal ratings. Weights must total ${policy.weightageTotal}. The final rating is the saved level closest to that average. An equal distance uses the lower level. Attendance is not included.` };
}

const EMPLOYEE_HIDDEN = ["hrComments", "hrReason", "currentGross", "currentNet", "proposedGross", "proposedNet", "salaryNote"];

export function reviewForViewer(review: Record<string, unknown>, viewer: "hr" | "employee" | "manager", policy: Pick<PerformancePolicy, "shareHrComments">) {
  if (viewer === "hr") return { ...review };
  const copy: Record<string, unknown> = { ...review };
  for (const key of EMPLOYEE_HIDDEN) delete copy[key];
  if (!policy.shareHrComments) delete copy.hrComments;
  if (viewer === "employee" && copy.hrStatus !== "finalized") {
    for (const key of ["communication", "teamwork", "technical", "problemSolving", "managerStrengths", "managerImprovements", "managerComments", "developmentRecommendations", "proposedRating", "overallScore", "finalRatingLabel", "scoreNote"]) delete copy[key];
  }
  return copy;
}

export function csvCell(value: unknown) {
  const text = String(value ?? "");
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${guarded.replaceAll("\"", "\"\"")}"`;
}
