export const COURSE_STATUSES = ["draft", "published", "archived"] as const;
export const LESSON_KINDS = ["text", "pdf", "image", "video", "link"] as const;
export const STANDARD_TRAINING_CATEGORIES = [
  "Employee Orientation",
  "Company Policies",
  "IT and Cybersecurity",
  "Workplace Safety",
  "Technical Skills",
  "Leadership and Management",
  "Communication Skills",
  "Compliance Training",
  "Quality and Process Training",
  "Professional Development",
] as const;

export type TrainingQuestion = {
  id: string;
  kind: "single" | "multiple" | "true_false" | "short";
  prompt: string;
  options: { id: string; text: string }[];
  correctOptionIds: string[];
  marks: number;
};

export function publishedLessonIds(modules: { published?: boolean; lessons?: { id: string; published?: boolean }[] }[]) {
  const ids: string[] = [];
  for (const section of modules) {
    if (section.published === false) continue;
    for (const lesson of section.lessons ?? []) {
      if (lesson.published === false || !lesson.id) continue;
      ids.push(lesson.id);
    }
  }
  return ids;
}

export function completionPercent(completedIds: string[], lessonIds: string[]) {
  if (lessonIds.length === 0) return 0;
  const done = new Set(completedIds);
  const count = lessonIds.filter((id) => done.has(id)).length;
  return Math.round((count / lessonIds.length) * 100);
}

export function audienceAllows(course: { departmentIds: string[]; designationIds: string[] }, employee: { departmentId: string; designationId: string }) {
  const departmentOk = course.departmentIds.length === 0 || course.departmentIds.includes(employee.departmentId);
  const designationOk = course.designationIds.length === 0 || course.designationIds.includes(employee.designationId);
  return departmentOk && designationOk;
}

export function canSelfEnroll(course: { status: string; selfEnrollment: boolean; departmentIds: string[]; designationIds: string[] }, employee: { departmentId: string; designationId: string; status: string }) {
  return course.status === "published" && course.selfEnrollment && employee.status === "active" && audienceAllows(course, employee);
}

export function isOverdue(dueDate: string, status: string, today: string) {
  return Boolean(dueDate) && status !== "completed" && status !== "withdrawn" && dueDate < today;
}

export function attemptAllowed(limit: number | null, used: number) {
  if (limit === null) return true;
  return used < limit;
}

export function orderQuestions(ids: string[], seed: string, randomize: boolean) {
  const copy = [...ids];
  if (!randomize) return copy;
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  for (let index = copy.length - 1; index > 0; index -= 1) {
    state = Math.imul(state ^ (state >>> 15), 2246822507);
    const swap = (state >>> 0) % (index + 1);
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

export function sameChoice(left: string[], right: string[]) {
  const a = [...new Set(left)].sort();
  const b = [...new Set(right)].sort();
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

export function gradeObjective(questions: TrainingQuestion[], answers: Record<string, string[]>) {
  let earned = 0;
  let possible = 0;
  let pendingShort = false;
  for (const question of questions) {
    const marks = Number.isFinite(question.marks) && question.marks > 0 ? question.marks : 0;
    if (question.kind === "short") {
      pendingShort = true;
      possible += marks;
      continue;
    }
    possible += marks;
    if (sameChoice(answers[question.id] ?? [], question.correctOptionIds)) earned += marks;
  }
  return { earned, possible, pendingShort };
}

export function scorePercent(earned: number, possible: number) {
  if (possible <= 0) return null;
  return Math.round((earned / possible) * 100);
}

export function meetsPassingScore(percent: number | null, passingScore: number | null) {
  if (passingScore === null) return true;
  return percent !== null && percent >= passingScore;
}

export function prerequisitesMet(requiredIds: string[], completedCourseIds: string[]) {
  const done = new Set(completedCourseIds);
  return requiredIds.every((id) => done.has(id));
}

export function certificateReady(input: { enabled: boolean; lessonPercent: number; publishedLessons: number; prerequisitesMet: boolean; assessmentsMet: boolean }) {
  return input.enabled && input.publishedLessons > 0 && input.lessonPercent === 100 && input.prerequisitesMet && input.assessmentsMet;
}
