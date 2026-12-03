export const VACANCY_STATUSES = ["draft", "published", "on_hold", "closed", "archived"] as const;
export const JOB_EMPLOYMENT_TYPES = ["full_time", "part_time", "contract", "internship", "temporary"] as const;
export const APPLICATION_SOURCES = ["website", "linkedin", "referral", "job_portal", "walk_in", "email", "other"] as const;
export const APPLICATION_STATUSES = [
  "new",
  "under_review",
  "shortlisted",
  "interview_scheduled",
  "selected",
  "offer_released",
  "offer_accepted",
  "offer_declined",
  "rejected",
  "withdrawn",
  "joined",
] as const;
export const PIPELINE_STAGES = ["new", "under_review", "shortlisted", "interview_scheduled", "selected", "offer_released", "offer_accepted", "joined"] as const;
export const INTERVIEW_TYPES = ["telephonic", "video", "face_to_face", "technical", "hr", "managerial"] as const;
export const INTERVIEW_STATUSES = ["scheduled", "completed", "rescheduled", "cancelled", "no_show"] as const;
export const RECOMMENDATIONS = ["strong_hire", "hire", "hold", "reject"] as const;
export const OFFER_STATUSES = ["draft", "pending_approval", "approved", "released", "accepted", "declined", "expired", "withdrawn"] as const;
export const RECRUITMENT_DOCUMENT_KINDS = ["resume", "cover_letter", "education", "experience", "identity", "other"] as const;

const DRAG_TARGETS = new Set(["new", "under_review", "shortlisted", "interview_scheduled", "selected", "offer_released", "rejected", "withdrawn", "offer_declined"]);

export function stageMoveProblem(from: string, to: string) {
  if (to === "joined") return "Use Convert to Employee after the offer is accepted.";
  if (to === "offer_accepted") return "Record the candidate's response on the offer.";
  if (!APPLICATION_STATUSES.includes(from as never) || !DRAG_TARGETS.has(to)) return "That stage is not available.";
  if (from === to) return "The application is already in that stage.";
  if (from === "joined") return "A joined application stays linked to its employee record.";
  if (to === "offer_released" && from !== "selected" && from !== "offer_declined") return "Select the candidate before releasing an offer.";
  if (from === "rejected" || from === "withdrawn" || from === "offer_declined") {
    return to === "under_review" ? "" : "Move a closed application back to Resume Screening first.";
  }
  return "";
}

export function hireDays(appliedAt: string, joinedAt: string) {
  const start = Date.parse(appliedAt);
  const end = Date.parse(joinedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.round((end - start) / 86_400_000);
}

export function offerAcceptanceRate(accepted: number, declined: number) {
  const decided = accepted + declined;
  if (decided === 0) return null;
  return Math.round((accepted / decided) * 1000) / 10;
}

export function hireRecommendationRate(hire: number, total: number) {
  if (total === 0) return null;
  return Math.round((hire / total) * 1000) / 10;
}

export function publicVacancy<T extends Record<string, unknown>>(job: T) {
  const safe = { ...job };
  delete safe.salaryMin;
  delete safe.salaryMax;
  delete safe.createdBy;
  delete safe.recruiterIds;
  return safe;
}

export function csvCell(value: unknown) {
  const text = String(value ?? "");
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${guarded.replaceAll("\"", "\"\"")}"`;
}
