import "server-only";
import { createHash, randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { jsPDF } from "jspdf";
import { HR_ROLES, type SessionUser } from "@/types";
import { hireDays, hireRecommendationRate, offerAcceptanceRate, publicVacancy, stageMoveProblem, csvCell } from "@/lib/recruitment";
import { companyToday } from "@/lib/time";
import type { EmployeeInput } from "@/lib/validators";
import { adminDb } from "@/lib/firebase/admin";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso } from "@/lib/server/mappers";
import { notifyRoles } from "@/lib/server/notify";
import { createEmployee } from "@/lib/server/people";
import { getSettings } from "@/lib/server/settings";
import { assertDocument, deleteStoredFile, signedReadUrl, uploadPrivate } from "@/lib/server/storage";

const ACTIVE_INTERVIEW = new Set(["scheduled", "rescheduled"]);

async function nextCode(counter: string, prefix: string) {
  const ref = adminDb().collection("counters").doc(counter);
  const seq = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const next = Number(snap.data()?.seq ?? 0) + 1;
    tx.set(ref, { seq: next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return next;
  });
  return `${prefix}-${String(seq).padStart(4, "0")}`;
}

async function record(actor: SessionUser, action: string, entity: string, entityId: string, summary: string, refs: { applicationId?: string; jobId?: string } = {}) {
  await adminDb().collection("recruitmentActivities").add({
    summary,
    action,
    actorUid: actor.uid,
    actorName: actor.displayName,
    applicationId: refs.applicationId ?? "",
    jobId: refs.jobId ?? "",
    createdAt: FieldValue.serverTimestamp(),
  }).catch(() => undefined);
  await audit(actor, { action, entity, entityId, summary, module: "recruitment" }).catch(() => undefined);
}

function jobView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    code: String(data.code ?? ""),
    title: String(data.title ?? ""),
    departmentId: String(data.departmentId ?? ""),
    departmentName: String(data.departmentName ?? ""),
    designationId: String(data.designationId ?? ""),
    designationName: String(data.designationName ?? ""),
    employmentType: String(data.employmentType ?? ""),
    location: String(data.location ?? ""),
    openings: Number(data.openings ?? 1),
    experience: String(data.experience ?? ""),
    qualification: String(data.qualification ?? ""),
    skills: Array.isArray(data.skills) ? data.skills.map(String) : [],
    description: String(data.description ?? ""),
    responsibilities: String(data.responsibilities ?? ""),
    salaryMin: data.salaryMin == null ? null : Number(data.salaryMin),
    salaryMax: data.salaryMax == null ? null : Number(data.salaryMax),
    deadline: String(data.deadline ?? ""),
    status: String(data.status ?? "draft"),
    createdBy: String(data.createdBy ?? ""),
    createdByName: String(data.createdByName ?? ""),
    recruiterIds: Array.isArray(data.recruiterIds) ? data.recruiterIds.map(String) : [],
    publishedAt: iso(data.publishedAt),
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
  };
}

function applicationView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    code: String(data.code ?? ""),
    candidateId: String(data.candidateId ?? ""),
    candidateCode: String(data.candidateCode ?? ""),
    jobId: String(data.jobId ?? ""),
    jobTitle: String(data.jobTitle ?? ""),
    departmentId: String(data.departmentId ?? ""),
    departmentName: String(data.departmentName ?? ""),
    fullName: String(data.fullName ?? ""),
    email: String(data.email ?? ""),
    mobile: String(data.mobile ?? ""),
    location: String(data.location ?? ""),
    totalExperience: String(data.totalExperience ?? ""),
    relevantExperience: String(data.relevantExperience ?? ""),
    currentCtc: String(data.currentCtc ?? ""),
    expectedCtc: String(data.expectedCtc ?? ""),
    noticePeriod: String(data.noticePeriod ?? ""),
    currentEmployer: String(data.currentEmployer ?? ""),
    qualification: String(data.qualification ?? ""),
    skills: Array.isArray(data.skills) ? data.skills.map(String) : [],
    coverLetter: String(data.coverLetter ?? ""),
    linkedin: String(data.linkedin ?? ""),
    portfolio: String(data.portfolio ?? ""),
    source: String(data.source ?? "website"),
    status: String(data.status ?? "new"),
    assignedRecruiterId: String(data.assignedRecruiterId ?? ""),
    assignedRecruiterName: String(data.assignedRecruiterName ?? ""),
    employeeId: String(data.employeeId ?? ""),
    stageHistory: Array.isArray(data.stageHistory) ? data.stageHistory : [],
    notes: Array.isArray(data.notes) ? data.notes : [],
    appliedAt: iso(data.appliedAt),
    joinedAt: iso(data.joinedAt),
  };
}

async function names() {
  const [departments, designations, users] = await Promise.all([
    adminDb().collection("departments").get(),
    adminDb().collection("designations").get(),
    adminDb().collection("users").where("role", "in", ["hr_admin", "super_admin"]).get(),
  ]);
  return {
    department: new Map(departments.docs.map((doc) => [doc.id, String(doc.data().name ?? "")])),
    designation: new Map(designations.docs.map((doc) => [doc.id, String(doc.data().name ?? "")])),
    users: users.docs.filter((doc) => doc.data().active !== false && doc.data().isActive !== false).map((doc) => ({
      id: doc.id,
      name: String(doc.data().fullName || doc.data().displayName || doc.data().email || "HR"),
    })),
  };
}

export async function recruitmentSummary() {
  const settings = await getSettings();
  const today = companyToday(settings.timezone);
  const [jobs, applications, interviews, offers, activity] = await Promise.all([
    adminDb().collection("jobOpenings").get(),
    adminDb().collection("jobApplications").get(),
    adminDb().collection("interviews").get(),
    adminDb().collection("jobOffers").get(),
    adminDb().collection("recruitmentActivities").orderBy("createdAt", "desc").limit(12).get(),
  ]);
  const openings = jobs.docs.map((doc) => jobView(doc.id, doc.data()));
  const apps = applications.docs.map((doc) => applicationView(doc.id, doc.data()));
  const count = (status: string) => apps.filter((item) => item.status === status).length;
  const byDepartment = new Map<string, number>();
  const byJob = new Map<string, number>();
  for (const item of apps) {
    byDepartment.set(item.departmentName || "Unassigned", (byDepartment.get(item.departmentName || "Unassigned") ?? 0) + 1);
    byJob.set(item.jobTitle || "Untitled", (byJob.get(item.jobTitle || "Untitled") ?? 0) + 1);
  }
  const upcoming = interviews.docs
    .map((doc) => {
      const data = doc.data();
      return { id: doc.id, date: String(data.date ?? ""), status: String(data.status ?? ""), startTime: String(data.startTime ?? ""), endTime: String(data.endTime ?? ""), candidateName: String(data.candidateName ?? ""), jobTitle: String(data.jobTitle ?? ""), round: String(data.round ?? ""), type: String(data.type ?? "") };
    })
    .filter((item) => ACTIVE_INTERVIEW.has(item.status) && item.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
    .slice(0, 8);
  return {
    stats: {
      openings: openings.filter((item) => item.status !== "archived").length,
      active: openings.filter((item) => item.status === "published").length,
      applicants: apps.length,
      newApplications: count("new"),
      shortlisted: count("shortlisted"),
      interviewsScheduled: interviews.docs.filter((doc) => doc.data().status === "scheduled").length,
      selected: count("selected"),
      rejected: count("rejected"),
      offersPending: offers.docs.filter((doc) => ["pending_approval", "approved", "released"].includes(String(doc.data().status))).length,
      offersAccepted: offers.docs.filter((doc) => doc.data().status === "accepted").length,
      joined: count("joined"),
    },
    funnel: ["new", "under_review", "shortlisted", "interview_scheduled", "selected", "offer_released", "offer_accepted", "joined"].map((status) => ({ status, count: count(status) })),
    byDepartment: [...byDepartment.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total),
    byJob: [...byJob.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total).slice(0, 8),
    recent: apps.sort((a, b) => String(b.appliedAt).localeCompare(String(a.appliedAt))).slice(0, 8),
    upcoming,
    activity: activity.docs.map((doc) => ({ id: doc.id, summary: String(doc.data().summary ?? ""), actorName: String(doc.data().actorName ?? ""), createdAt: iso(doc.data().createdAt) })),
  };
}

export async function listOpenings() {
  const snap = await adminDb().collection("jobOpenings").get();
  return snap.docs.map((doc) => jobView(doc.id, doc.data())).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export async function saveOpening(actor: SessionUser, input: Record<string, unknown>, id?: string) {
  const org = await names();
  const departmentName = org.department.get(String(input.departmentId));
  const designationName = org.designation.get(String(input.designationId));
  if (!departmentName) throw new ApiError(400, "Choose an active department.");
  if (!designationName) throw new ApiError(400, "Choose an active designation.");
  const ref = id ? adminDb().collection("jobOpenings").doc(id) : adminDb().collection("jobOpenings").doc();
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Job opening was not found.");
  const status = String(input.status ?? current?.data()?.status ?? "draft");
  const wasPublished = current?.data()?.status === "published";
  await ref.set({
    ...input,
    code: current?.data()?.code ?? await nextCode("jobOpening", "JOB"),
    departmentName,
    designationName,
    status,
    publishedAt: status === "published" ? current?.data()?.publishedAt ?? FieldValue.serverTimestamp() : current?.data()?.publishedAt ?? null,
    recruiterIds: current?.data()?.recruiterIds ?? [actor.uid],
    createdBy: current?.data()?.createdBy ?? actor.uid,
    createdByName: current?.data()?.createdByName ?? actor.displayName,
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, wasPublished && status !== "published" ? "recruitment.unpublish" : `recruitment.opening.${status}`, "jobOpenings", ref.id, `${input.title} is ${status.replaceAll("_", " ")}.`, { jobId: ref.id });
  const saved = await ref.get();
  return jobView(ref.id, saved.data() ?? {});
}

export async function duplicateOpening(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("jobOpenings").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Job opening was not found.");
  const data = snap.data() ?? {};
  const copy = await saveOpening(actor, {
    title: `${data.title} copy`,
    departmentId: data.departmentId,
    designationId: data.designationId,
    employmentType: data.employmentType,
    location: data.location,
    openings: data.openings,
    experience: data.experience,
    qualification: data.qualification,
    skills: data.skills,
    description: data.description,
    responsibilities: data.responsibilities,
    salaryMin: data.salaryMin ?? null,
    salaryMax: data.salaryMax ?? null,
    deadline: data.deadline ?? "",
    status: "draft",
  });
  return copy;
}

export async function publicOpenings(url: URL) {
  const snap = await adminDb().collection("jobOpenings").where("status", "==", "published").get();
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const department = url.searchParams.get("department") || "";
  const location = (url.searchParams.get("location") || "").trim().toLowerCase();
  const type = url.searchParams.get("type") || "";
  const items = snap.docs.map((doc) => publicVacancy(jobView(doc.id, doc.data()))).filter((job) => {
    if (q && !String(job.title).toLowerCase().includes(q)) return false;
    if (department && job.departmentId !== department) return false;
    if (location && !String(job.location).toLowerCase().includes(location)) return false;
    if (type && job.employmentType !== type) return false;
    return true;
  });
  const departments = [...new Map(snap.docs.map((doc) => [String(doc.data().departmentId ?? ""), String(doc.data().departmentName ?? "")])).entries()].filter(([id, name]) => id && name).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  return { items, departments };
}

export async function publicOpening(id: string) {
  const snap = await adminDb().collection("jobOpenings").doc(id).get();
  if (!snap.exists || snap.data()?.status !== "published") throw new ApiError(404, "This vacancy is not open.");
  return publicVacancy(jobView(snap.id, snap.data() ?? {}));
}

export async function submitApplication(jobId: string, input: Record<string, string>, resume: { buffer: Buffer; contentType: string; name: string }) {
  const settings = await getSettings();
  const jobSnap = await adminDb().collection("jobOpenings").doc(jobId).get();
  if (!jobSnap.exists || jobSnap.data()?.status !== "published") throw new ApiError(404, "This vacancy is not open.");
  const deadline = String(jobSnap.data()?.deadline ?? "");
  if (deadline && deadline < companyToday(settings.timezone)) throw new ApiError(409, "The application deadline has passed.");
  const email = input.email.toLowerCase();
  const applicationId = createHash("sha256").update(`${jobId}:${email}`).digest("hex").slice(0, 40);
  const existing = await adminDb().collection("jobApplications").doc(applicationId).get();
  if (existing.exists) throw new ApiError(409, "An application for this email and vacancy is already on file.");
  const type = assertDocument(resume.buffer, resume.contentType);
  const candidateSnap = await adminDb().collection("candidates").where("email", "==", email).limit(1).get();
  const candidateRef = candidateSnap.empty ? adminDb().collection("candidates").doc() : candidateSnap.docs[0].ref;
  const candidateCode = candidateSnap.empty ? await nextCode("candidate", "CND") : String(candidateSnap.docs[0].data().code);
  const applicationCode = await nextCode("jobApplication", "APP");
  const path = `recruitment/${candidateRef.id}/${randomUUID()}-${resume.name.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 80)}`;
  await uploadPrivate(path, resume.buffer, type);
  const skills = input.skills.split(",").map((item) => item.trim()).filter(Boolean);
  const job = jobSnap.data() ?? {};
  try {
    await adminDb().runTransaction(async (tx) => {
      const again = await tx.get(adminDb().collection("jobApplications").doc(applicationId));
      if (again.exists) throw new ApiError(409, "An application for this email and vacancy is already on file.");
      tx.set(candidateRef, {
        code: candidateCode,
        fullName: input.fullName,
        email,
        mobile: input.mobile,
        location: input.location,
        qualification: input.qualification,
        skills,
        updatedAt: FieldValue.serverTimestamp(),
        createdAt: candidateSnap.empty ? FieldValue.serverTimestamp() : candidateSnap.docs[0].data().createdAt ?? FieldValue.serverTimestamp(),
      }, { merge: true });
      tx.set(adminDb().collection("jobApplications").doc(applicationId), {
        code: applicationCode,
        candidateId: candidateRef.id,
        candidateCode,
        jobId,
        jobTitle: String(job.title ?? ""),
        departmentId: String(job.departmentId ?? ""),
        departmentName: String(job.departmentName ?? ""),
        fullName: input.fullName,
        email,
        mobile: input.mobile,
        location: input.location,
        totalExperience: input.totalExperience,
        relevantExperience: input.relevantExperience,
        currentCtc: input.currentCtc,
        expectedCtc: input.expectedCtc,
        noticePeriod: input.noticePeriod,
        currentEmployer: input.currentEmployer,
        qualification: input.qualification,
        skills,
        coverLetter: input.coverLetter,
        linkedin: input.linkedin,
        portfolio: input.portfolio,
        source: input.source || "website",
        status: "new",
        assignedRecruiterId: "",
        assignedRecruiterName: "",
        employeeId: "",
        stageHistory: [{ from: "", to: "new", byName: "Applicant", at: new Date().toISOString() }],
        notes: [],
        appliedAt: FieldValue.serverTimestamp(),
      });
      tx.set(adminDb().collection("recruitmentDocuments").doc(), {
        candidateId: candidateRef.id,
        applicationId,
        kind: "resume",
        name: resume.name,
        path,
        contentType: type,
        size: resume.buffer.length,
        uploadedByName: "Applicant",
        createdAt: FieldValue.serverTimestamp(),
      });
    });
  } catch (error) {
    await deleteStoredFile(path);
    throw error;
  }
  await notifyRoles(HR_ROLES, {
    title: "New job application",
    body: `${input.fullName} applied for ${String(job.title ?? "a vacancy")}.`,
    type: "recruitment",
    href: `/admin/recruitment/candidates/${applicationId}`,
    dedupeKey: `application:${applicationId}`,
  }).catch(() => undefined);
  await adminDb().collection("recruitmentActivities").add({
    summary: `${input.fullName} applied for ${String(job.title ?? "a vacancy")}.`,
    action: "recruitment.apply",
    actorUid: "public",
    actorName: input.fullName,
    applicationId,
    jobId,
    createdAt: FieldValue.serverTimestamp(),
  }).catch(() => undefined);
  return { applicationCode, candidateCode, jobTitle: String(job.title ?? "") };
}

export async function listApplications(url: URL) {
  const snap = await adminDb().collection("jobApplications").get();
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const status = url.searchParams.get("status") || "";
  const jobId = url.searchParams.get("jobId") || "";
  const recruiterId = url.searchParams.get("recruiterId") || "";
  const source = url.searchParams.get("source") || "";
  const items = snap.docs.map((doc) => applicationView(doc.id, doc.data())).filter((item) => {
    if (status && item.status !== status) return false;
    if (jobId && item.jobId !== jobId) return false;
    if (recruiterId && item.assignedRecruiterId !== recruiterId) return false;
    if (source && item.source !== source) return false;
    if (q && !`${item.fullName} ${item.email} ${item.code} ${item.jobTitle}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const sort = url.searchParams.get("sort") || "appliedAt";
  const dir = url.searchParams.get("dir") === "asc" ? 1 : -1;
  items.sort((a, b) => String(a[sort as "fullName"] ?? "").localeCompare(String(b[sort as "fullName"] ?? "")) * dir);
  const page = Math.max(0, Number(url.searchParams.get("page") || "0") || 0);
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") || "25") || 25));
  return { items: items.slice(page * pageSize, page * pageSize + pageSize), total: items.length, page, pageSize };
}

export async function getApplication(id: string) {
  const snap = await adminDb().collection("jobApplications").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Application was not found.");
  const [interviews, feedback, offers, documents] = await Promise.all([
    adminDb().collection("interviews").where("applicationId", "==", id).get(),
    adminDb().collection("interviewFeedback").where("applicationId", "==", id).get(),
    adminDb().collection("jobOffers").where("applicationId", "==", id).get(),
    adminDb().collection("recruitmentDocuments").where("applicationId", "==", id).get(),
  ]);
  return {
    application: applicationView(snap.id, snap.data() ?? {}),
    interviews: interviews.docs.map((doc) => interviewView(doc.id, doc.data())).sort((a, b) => b.date.localeCompare(a.date)),
    feedback: feedback.docs.map((doc) => feedbackView(doc.id, doc.data())),
    offers: offers.docs.map((doc) => offerView(doc.id, doc.data())),
    documents: documents.docs.map((doc) => documentView(doc.id, doc.data())),
  };
}

function interviewView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    code: String(data.code ?? ""),
    applicationId: String(data.applicationId ?? ""),
    candidateId: String(data.candidateId ?? ""),
    candidateName: String(data.candidateName ?? ""),
    jobId: String(data.jobId ?? ""),
    jobTitle: String(data.jobTitle ?? ""),
    round: String(data.round ?? ""),
    type: String(data.type ?? ""),
    date: String(data.date ?? ""),
    startTime: String(data.startTime ?? ""),
    endTime: String(data.endTime ?? ""),
    interviewerIds: Array.isArray(data.interviewerIds) ? data.interviewerIds.map(String) : [],
    interviewerNames: Array.isArray(data.interviewerNames) ? data.interviewerNames.map(String) : [],
    meetingUrl: String(data.meetingUrl ?? ""),
    location: String(data.location ?? ""),
    instructions: String(data.instructions ?? ""),
    notes: String(data.notes ?? ""),
    status: String(data.status ?? "scheduled"),
    feedbackCount: Number(data.feedbackCount ?? 0),
  };
}

function feedbackView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    interviewId: String(data.interviewId ?? ""),
    interviewerId: String(data.interviewerId ?? ""),
    interviewerName: String(data.interviewerName ?? ""),
    technical: Number(data.technical ?? 0),
    communication: Number(data.communication ?? 0),
    problemSolving: Number(data.problemSolving ?? 0),
    experience: Number(data.experience ?? 0),
    suitability: Number(data.suitability ?? 0),
    overall: Number(data.overall ?? 0),
    strengths: String(data.strengths ?? ""),
    improvements: String(data.improvements ?? ""),
    comments: String(data.comments ?? ""),
    recommendation: String(data.recommendation ?? ""),
    createdAt: iso(data.createdAt),
  };
}

function offerView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    code: String(data.code ?? ""),
    applicationId: String(data.applicationId ?? ""),
    candidateName: String(data.candidateName ?? ""),
    jobTitle: String(data.jobTitle ?? ""),
    ctc: Number(data.ctc ?? 0),
    joiningDate: String(data.joiningDate ?? ""),
    validUntil: String(data.validUntil ?? ""),
    status: String(data.status ?? "draft"),
    notes: String(data.notes ?? ""),
    history: Array.isArray(data.history) ? data.history : [],
    releasedAt: iso(data.releasedAt),
    respondedAt: iso(data.respondedAt),
  };
}

function documentView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    candidateId: String(data.candidateId ?? ""),
    applicationId: String(data.applicationId ?? ""),
    kind: String(data.kind ?? "other"),
    name: String(data.name ?? ""),
    contentType: String(data.contentType ?? ""),
    size: Number(data.size ?? 0),
    uploadedByName: String(data.uploadedByName ?? ""),
    createdAt: iso(data.createdAt),
  };
}

export async function updateApplication(actor: SessionUser, id: string, input: { assignedRecruiterId?: string; note?: string }) {
  const ref = adminDb().collection("jobApplications").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Application was not found.");
  const patch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
  if (input.assignedRecruiterId !== undefined) {
    const org = await names();
    const recruiter = org.users.find((user) => user.id === input.assignedRecruiterId);
    if (input.assignedRecruiterId && !recruiter) throw new ApiError(400, "Choose an HR user as the recruiter.");
    patch.assignedRecruiterId = input.assignedRecruiterId;
    patch.assignedRecruiterName = recruiter?.name ?? "";
  }
  if (input.note) {
    const notes = Array.isArray(snap.data()?.notes) ? snap.data()?.notes as unknown[] : [];
    patch.notes = [...notes, { id: randomUUID(), body: input.note, authorId: actor.uid, authorName: actor.displayName, at: new Date().toISOString() }].slice(-50);
  }
  await ref.set(patch, { merge: true });
  await record(actor, input.note ? "recruitment.note" : "recruitment.assign", "jobApplications", id, input.note ? "Added an internal recruitment note." : "Assigned a recruiter.", { applicationId: id, jobId: String(snap.data()?.jobId ?? "") });
  if (input.assignedRecruiterId) {
    await notifyRoles(HR_ROLES, { title: "Candidate assigned", body: `${snap.data()?.fullName} was assigned to a recruiter.`, type: "recruitment", href: `/admin/recruitment/candidates/${id}`, dedupeKey: `assign:${id}:${input.assignedRecruiterId}` }).catch(() => undefined);
  }
  return getApplication(id);
}

export async function moveStage(actor: SessionUser, id: string, status: string) {
  const ref = adminDb().collection("jobApplications").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Application was not found.");
  const from = String(snap.data()?.status ?? "");
  const problem = stageMoveProblem(from, status);
  if (problem) throw new ApiError(409, problem);
  if (status === "offer_released") {
    const offers = await adminDb().collection("jobOffers").where("applicationId", "==", id).get();
    if (!offers.docs.some((doc) => ["approved", "released", "accepted"].includes(String(doc.data().status)))) {
      throw new ApiError(409, "Approve an offer before moving this application to Offer Released.");
    }
  }
  const history = Array.isArray(snap.data()?.stageHistory) ? snap.data()?.stageHistory as unknown[] : [];
  await ref.set({
    status,
    stageHistory: [...history, { from, to: status, by: actor.uid, byName: actor.displayName, at: new Date().toISOString() }].slice(-100),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, "recruitment.stage", "jobApplications", id, `${snap.data()?.fullName} moved from ${from.replaceAll("_", " ")} to ${status.replaceAll("_", " ")}.`, { applicationId: id, jobId: String(snap.data()?.jobId ?? "") });
  await notifyRoles(HR_ROLES, { title: "Candidate stage updated", body: `${snap.data()?.fullName} is now ${status.replaceAll("_", " ")}.`, type: "recruitment", href: `/admin/recruitment/candidates/${id}`, dedupeKey: `stage:${id}:${status}` }).catch(() => undefined);
  return getApplication(id);
}

export async function listInterviews(url: URL) {
  const snap = await adminDb().collection("interviews").get();
  const status = url.searchParams.get("status") || "";
  const jobId = url.searchParams.get("jobId") || "";
  return snap.docs.map((doc) => interviewView(doc.id, doc.data()))
    .filter((item) => (!status || item.status === status) && (!jobId || item.jobId === jobId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
}

export async function saveInterview(actor: SessionUser, input: Record<string, unknown>, id?: string) {
  const application = await adminDb().collection("jobApplications").doc(String(input.applicationId ?? "")).get();
  if (!id && !application.exists) throw new ApiError(404, "Application was not found.");
  const current = id ? await adminDb().collection("interviews").doc(id).get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Interview was not found.");
  const app = application.exists ? application.data() ?? {} : {};
  const applicationId = String(input.applicationId ?? current?.data()?.applicationId ?? "");
  const round = String(input.round ?? current?.data()?.round ?? "");
  const date = String(input.date ?? current?.data()?.date ?? "");
  const startTime = String(input.startTime ?? current?.data()?.startTime ?? "");
  const status = String(input.status ?? current?.data()?.status ?? "scheduled");
  if (ACTIVE_INTERVIEW.has(status)) {
    const same = await adminDb().collection("interviews").where("applicationId", "==", applicationId).get();
    const clash = same.docs.find((doc) => doc.id !== id && doc.data().round === round && doc.data().date === date && doc.data().startTime === startTime && ACTIVE_INTERVIEW.has(String(doc.data().status)));
    if (clash) throw new ApiError(409, "This candidate already has an active interview for that round and time.");
  }
  const org = await names();
  const interviewerIds = (input.interviewerIds as string[] | undefined) ?? (current?.data()?.interviewerIds as string[] | undefined) ?? [];
  const interviewerNames = interviewerIds.map((userId) => org.users.find((user) => user.id === userId)?.name ?? "");
  if (interviewerNames.some((name) => !name)) throw new ApiError(400, "Choose interviewers from HR users.");
  const ref = id ? adminDb().collection("interviews").doc(id) : adminDb().collection("interviews").doc();
  await ref.set({
    ...(input.applicationId ? {
      applicationId,
      candidateId: String(app.candidateId ?? current?.data()?.candidateId ?? ""),
      candidateName: String(app.fullName ?? current?.data()?.candidateName ?? ""),
      jobId: String(app.jobId ?? current?.data()?.jobId ?? ""),
      jobTitle: String(app.jobTitle ?? current?.data()?.jobTitle ?? ""),
    } : {}),
    ...input,
    interviewerNames,
    code: current?.data()?.code ?? await nextCode("interview", "INT"),
    status,
    feedbackCount: current?.data()?.feedbackCount ?? 0,
    updatedAt: FieldValue.serverTimestamp(),
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(),
  }, { merge: true });
  if (!id && application.exists && !["joined", "rejected", "withdrawn", "offer_declined"].includes(String(app.status))) {
    const history = Array.isArray(app.stageHistory) ? app.stageHistory as unknown[] : [];
    await application.ref.set({ status: "interview_scheduled", stageHistory: [...history, { from: app.status, to: "interview_scheduled", by: actor.uid, byName: actor.displayName, at: new Date().toISOString() }] }, { merge: true });
  }
  const action = !id ? "scheduled" : status === "cancelled" ? "cancelled" : status === "rescheduled" ? "rescheduled" : "updated";
  await record(actor, `recruitment.interview.${action}`, "interviews", ref.id, `Interview ${action} for ${app.fullName || current?.data()?.candidateName}.`, { applicationId, jobId: String(app.jobId ?? "") });
  await notifyRoles(HR_ROLES, { title: `Interview ${action}`, body: `${app.fullName || current?.data()?.candidateName} · ${date} ${startTime}`, type: "recruitment", href: `/admin/recruitment/interviews`, dedupeKey: `interview:${ref.id}:${status}:${date}:${startTime}` }).catch(() => undefined);
  const saved = await ref.get();
  return interviewView(ref.id, saved.data() ?? {});
}

export async function submitFeedback(actor: SessionUser, interviewId: string, input: Record<string, unknown>) {
  const interview = await adminDb().collection("interviews").doc(interviewId).get();
  if (!interview.exists) throw new ApiError(404, "Interview was not found.");
  const interviewerIds = (interview.data()?.interviewerIds as string[] | undefined) ?? [];
  if (!interviewerIds.includes(actor.uid) && !HR_ROLES.includes(actor.role)) throw new ApiError(403, "Only an assigned interviewer or HR can submit this feedback.");
  const ref = adminDb().collection("interviewFeedback").doc(createHash("sha256").update(`${interviewId}:${actor.uid}`).digest("hex").slice(0, 40));
  try {
    await ref.create({
      ...input,
      interviewId,
      applicationId: String(interview.data()?.applicationId ?? ""),
      interviewerId: actor.uid,
      interviewerName: actor.displayName,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code === "6" || code === "already-exists") throw new ApiError(409, "Feedback from this person is already on file and cannot be replaced.");
    throw error;
  }
  await interview.ref.set({ feedbackCount: Number(interview.data()?.feedbackCount ?? 0) + 1, status: interview.data()?.status === "scheduled" ? "completed" : interview.data()?.status }, { merge: true });
  await record(actor, "recruitment.feedback", "interviewFeedback", ref.id, `${actor.displayName} submitted interview feedback.`, { applicationId: String(interview.data()?.applicationId ?? "") });
  return feedbackView(ref.id, (await ref.get()).data() ?? {});
}

export async function listOffers() {
  const snap = await adminDb().collection("jobOffers").get();
  return snap.docs.map((doc) => offerView(doc.id, doc.data())).sort((a, b) => b.code.localeCompare(a.code));
}

const OFFER_NEXT: Record<string, string[]> = {
  draft: ["pending_approval", "withdrawn"],
  pending_approval: ["approved", "draft", "withdrawn"],
  approved: ["released", "withdrawn"],
  released: ["accepted", "declined", "expired", "withdrawn"],
};

export async function saveOffer(actor: SessionUser, input: Record<string, unknown>, id?: string) {
  const current = id ? await adminDb().collection("jobOffers").doc(id).get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Offer was not found.");
  const applicationId = String(input.applicationId ?? current?.data()?.applicationId ?? "");
  const application = await adminDb().collection("jobApplications").doc(applicationId).get();
  if (!application.exists) throw new ApiError(404, "Application was not found.");
  const from = String(current?.data()?.status ?? "draft");
  const status = String(input.status ?? from);
  if (id && status !== from && !(OFFER_NEXT[from] ?? []).includes(status)) throw new ApiError(409, "That offer status change is not available.");
  if (!id && application.data()?.status === "joined") throw new ApiError(409, "This candidate has already joined.");
  if (from !== "draft" && (input.ctc != null || input.joiningDate || input.validUntil)) throw new ApiError(409, "Only a draft offer can be edited. Record a new offer version instead.");
  const ref = id ? adminDb().collection("jobOffers").doc(id) : adminDb().collection("jobOffers").doc();
  const history = Array.isArray(current?.data()?.history) ? current?.data()?.history as unknown[] : [];
  await ref.set({
    applicationId,
    candidateId: String(application.data()?.candidateId ?? ""),
    candidateName: String(application.data()?.fullName ?? ""),
    jobId: String(application.data()?.jobId ?? ""),
    jobTitle: String(application.data()?.jobTitle ?? ""),
    ctc: input.ctc ?? current?.data()?.ctc,
    joiningDate: input.joiningDate ?? current?.data()?.joiningDate,
    validUntil: input.validUntil ?? current?.data()?.validUntil,
    notes: input.notes ?? current?.data()?.notes ?? "",
    status,
    code: current?.data()?.code ?? await nextCode("jobOffer", "OFR"),
    history: status === from ? history : [...history, { from, to: status, by: actor.uid, byName: actor.displayName, at: new Date().toISOString() }],
    releasedAt: status === "released" ? FieldValue.serverTimestamp() : current?.data()?.releasedAt ?? null,
    respondedAt: status === "accepted" || status === "declined" ? FieldValue.serverTimestamp() : current?.data()?.respondedAt ?? null,
    version: Number(current?.data()?.version ?? 1),
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  if (status === "released" || status === "accepted" || status === "declined") {
    const next = status === "released" ? "offer_released" : status === "accepted" ? "offer_accepted" : "offer_declined";
    const appStatus = String(application.data()?.status ?? "");
    if (!stageMoveProblem(appStatus, next)) {
      const stageHistory = Array.isArray(application.data()?.stageHistory) ? application.data()?.stageHistory as unknown[] : [];
      await application.ref.set({ status: next, stageHistory: [...stageHistory, { from: appStatus, to: next, by: actor.uid, byName: actor.displayName, at: new Date().toISOString() }] }, { merge: true });
    }
  }
  await record(actor, `recruitment.offer.${status}`, "jobOffers", ref.id, `Offer ${status.replaceAll("_", " ")} for ${application.data()?.fullName}.`, { applicationId });
  await notifyRoles(HR_ROLES, { title: `Offer ${status.replaceAll("_", " ")}`, body: `${application.data()?.fullName} · ${application.data()?.jobTitle}`, type: "recruitment", href: `/admin/recruitment/offers`, dedupeKey: `offer:${ref.id}:${status}` }).catch(() => undefined);
  return { offer: offerView(ref.id, (await ref.get()).data() ?? {}), delivery: status === "released" ? "No email integration is configured. The offer is marked released inside HRMS only." : "" };
}

export async function offerLetter(id: string) {
  const snap = await adminDb().collection("jobOffers").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Offer was not found.");
  const data = snap.data() ?? {};
  const settings = await getSettings();
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setFontSize(16);
  doc.text(settings.companyName || "Company", 40, 56);
  doc.setFontSize(11);
  doc.text("Internal offer record", 40, 78);
  doc.setFontSize(10);
  const lines = [
    "This document records the offer fields entered in HRMS.",
    "It is not a legal offer letter and does not add terms beyond the fields below.",
    "",
    `Candidate: ${data.candidateName}`,
    `Role: ${data.jobTitle}`,
    `Offered CTC: ${Number(data.ctc ?? 0).toFixed(2)}`,
    `Joining date: ${data.joiningDate}`,
    `Valid until: ${data.validUntil}`,
    `Status: ${String(data.status ?? "").replaceAll("_", " ")}`,
    `Notes: ${data.notes || "—"}`,
  ];
  lines.forEach((line, index) => doc.text(line, 40, 120 + index * 18));
  return { filename: `offer-${data.code}.pdf`, buffer: Buffer.from(doc.output("arraybuffer")) };
}

export async function addRecruitmentDocument(actor: SessionUser, applicationId: string, kind: string, file: { buffer: Buffer; contentType: string; name: string }) {
  const application = await adminDb().collection("jobApplications").doc(applicationId).get();
  if (!application.exists) throw new ApiError(404, "Application was not found.");
  if (!["resume", "cover_letter", "education", "experience", "identity", "other"].includes(kind)) throw new ApiError(400, "Choose a document type.");
  const type = assertDocument(file.buffer, file.contentType);
  const candidateId = String(application.data()?.candidateId ?? "");
  const path = `recruitment/${candidateId}/${randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 80)}`;
  await uploadPrivate(path, file.buffer, type);
  const ref = adminDb().collection("recruitmentDocuments").doc();
  try {
    await ref.set({
      candidateId,
      applicationId,
      kind,
      name: file.name,
      path,
      contentType: type,
      size: file.buffer.length,
      uploadedBy: actor.uid,
      uploadedByName: actor.displayName,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    await deleteStoredFile(path);
    throw error;
  }
  return documentView(ref.id, (await ref.get()).data() ?? {});
}

export async function openRecruitmentDocument(id: string) {
  const snap = await adminDb().collection("recruitmentDocuments").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Document was not found.");
  const path = String(snap.data()?.path ?? "");
  if (!path.startsWith(`recruitment/${snap.data()?.candidateId}/`)) throw new ApiError(404, "The stored file is not available.");
  return { url: await signedReadUrl(path), name: String(snap.data()?.name ?? "document") };
}

export async function conversionPrefill(id: string) {
  const snap = await adminDb().collection("jobApplications").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Application was not found.");
  const data = snap.data() ?? {};
  const offers = await adminDb().collection("jobOffers").where("applicationId", "==", id).get();
  const accepted = offers.docs.find((doc) => doc.data().status === "accepted");
  const job = await adminDb().collection("jobOpenings").doc(String(data.jobId ?? "")).get();
  const employment = String(job.data()?.employmentType ?? "");
  const mapped = employment === "internship" ? "intern" : ["full_time", "part_time", "contract"].includes(employment) ? employment : "";
  const eligible = data.status === "offer_accepted" && Boolean(accepted) && !data.employeeId;
  return {
    eligible,
    reason: data.employeeId ? "This application is already linked to an employee." : data.status !== "offer_accepted" || !accepted ? "Accept an offer before converting this candidate." : "",
    employeeId: String(data.employeeId ?? ""),
    vacancyType: employment,
    seed: {
      fullName: String(data.fullName ?? ""),
      email: String(data.email ?? ""),
      mobile: String(data.mobile ?? ""),
      address: String(data.location ?? ""),
      departmentId: String(data.departmentId ?? ""),
      designationId: String(job.data()?.designationId ?? ""),
      joiningDate: String(accepted?.data()?.joiningDate ?? ""),
      employmentType: mapped,
      workLocation: String(job.data()?.location ?? ""),
      status: "inactive",
      loginEnabled: false,
      personalEmail: String(data.email ?? ""),
    },
  };
}

export async function convertApplication(actor: SessionUser, id: string, input: EmployeeInput) {
  const ref = adminDb().collection("jobApplications").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Application was not found.");
  const data = snap.data() ?? {};
  if (data.employeeId) {
    const employee = await adminDb().collection("employees").doc(String(data.employeeId)).get();
    return { employeeId: String(data.employeeId), employeeCode: String(employee.data()?.employeeCode ?? ""), temporaryPassword: "", alreadyLinked: true };
  }
  const offers = await adminDb().collection("jobOffers").where("applicationId", "==", id).get();
  if (data.status !== "offer_accepted" || !offers.docs.some((doc) => doc.data().status === "accepted")) {
    throw new ApiError(409, "Accept an offer before converting this candidate.");
  }
  let created: { employee: { id: string; employeeCode: string }; temporaryPassword: string };
  try {
    created = await createEmployee(actor, input);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    const email = input.email.trim();
    const [byEmail, byOfficial] = await Promise.all([
      adminDb().collection("employees").where("email", "==", email).limit(1).get(),
      adminDb().collection("employees").where("officialEmail", "==", email).limit(1).get(),
    ]);
    const found = byEmail.docs[0] ?? byOfficial.docs[0];
    if (!found) throw error;
    const linked = await adminDb().collection("jobApplications").where("employeeId", "==", found.id).limit(1).get();
    if (!linked.empty && linked.docs[0].id !== id) throw new ApiError(409, "That employee is already linked to another candidate.");
    created = { employee: { id: found.id, employeeCode: String(found.data().employeeCode ?? "") }, temporaryPassword: "" };
  }
  const history = Array.isArray(data.stageHistory) ? data.stageHistory as unknown[] : [];
  await ref.set({
    employeeId: created.employee.id,
    status: "joined",
    joinedAt: FieldValue.serverTimestamp(),
    stageHistory: [...history, { from: data.status, to: "joined", by: actor.uid, byName: actor.displayName, at: new Date().toISOString() }],
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await adminDb().collection("candidates").doc(String(data.candidateId)).set({ employeeId: created.employee.id, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await record(actor, "recruitment.convert", "jobApplications", id, `${data.fullName} was linked to ${created.employee.employeeCode}.`, { applicationId: id, jobId: String(data.jobId ?? "") });
  await notifyRoles(HR_ROLES, { title: "Candidate joined", body: `${data.fullName} is now ${created.employee.employeeCode}.`, type: "recruitment", href: `/admin/employees/${created.employee.id}`, dedupeKey: `convert:${id}` }).catch(() => undefined);
  return { employeeId: created.employee.id, employeeCode: created.employee.employeeCode, temporaryPassword: created.temporaryPassword, alreadyLinked: false };
}

export async function recruitmentTeam() {
  const org = await names();
  const [applications, interviews, offers] = await Promise.all([
    adminDb().collection("jobApplications").get(),
    adminDb().collection("interviews").get(),
    adminDb().collection("jobOffers").get(),
  ]);
  return org.users.map((user) => {
    const assigned = applications.docs.filter((doc) => doc.data().assignedRecruiterId === user.id);
    return {
      id: user.id,
      name: user.name,
      assigned: assigned.length,
      screened: assigned.filter((doc) => !["new", "withdrawn"].includes(String(doc.data().status))).length,
      interviews: interviews.docs.filter((doc) => (doc.data().interviewerIds as string[] | undefined)?.includes(user.id) || doc.data().createdBy === user.id).length,
      offersReleased: offers.docs.filter((doc) => doc.data().releasedBy === user.id || (Array.isArray(doc.data().history) && (doc.data().history as { to?: string; by?: string }[]).some((item) => item.to === "released" && item.by === user.id))).length,
      joined: assigned.filter((doc) => doc.data().status === "joined").length,
    };
  });
}

export async function recruitmentReport(url: URL) {
  const from = url.searchParams.get("from") || "";
  const to = url.searchParams.get("to") || "";
  const departmentId = url.searchParams.get("departmentId") || "";
  const jobId = url.searchParams.get("jobId") || "";
  const recruiterId = url.searchParams.get("recruiterId") || "";
  const [applications, feedback, offers, jobs] = await Promise.all([
    adminDb().collection("jobApplications").get(),
    adminDb().collection("interviewFeedback").get(),
    adminDb().collection("jobOffers").get(),
    adminDb().collection("jobOpenings").get(),
  ]);
  const inRange = (value: string | null) => (!from || String(value ?? "") >= from) && (!to || String(value ?? "").slice(0, 10) <= to);
  let apps = applications.docs.map((doc) => applicationView(doc.id, doc.data())).filter((item) => inRange(item.appliedAt));
  if (departmentId) apps = apps.filter((item) => item.departmentId === departmentId);
  if (jobId) apps = apps.filter((item) => item.jobId === jobId);
  if (recruiterId) apps = apps.filter((item) => item.assignedRecruiterId === recruiterId);
  const appIds = new Set(apps.map((item) => item.id));
  const offerRows = offers.docs.map((doc) => offerView(doc.id, doc.data())).filter((item) => appIds.has(item.applicationId));
  const accepted = offerRows.filter((item) => item.status === "accepted").length;
  const declined = offerRows.filter((item) => item.status === "declined").length;
  const feedbackRows = feedback.docs.filter((doc) => appIds.has(String(doc.data().applicationId ?? ""))).map((doc) => feedbackView(doc.id, doc.data()));
  const hireFeedback = feedbackRows.filter((item) => item.recommendation === "hire" || item.recommendation === "strong_hire").length;
  const joined = apps.filter((item) => item.status === "joined" && item.joinedAt);
  const hireTimes = joined.map((item) => hireDays(String(item.appliedAt ?? ""), String(item.joinedAt ?? ""))).filter((days): days is number => days != null);
  const rows = apps.map((item) => [item.code, item.fullName, item.jobTitle, item.departmentName, item.source, item.status, item.appliedAt ?? "", item.joinedAt ?? ""]);
  return {
    applicationsByJob: countBy(apps, (item) => item.jobTitle),
    applicationsByDepartment: countBy(apps, (item) => item.departmentName || "Unassigned"),
    sources: countBy(apps, (item) => item.source),
    funnel: ["new", "under_review", "shortlisted", "interview_scheduled", "selected", "offer_released", "offer_accepted", "joined"].map((status) => ({ name: status, total: apps.filter((item) => item.status === status).length })),
    interviewRecommendationRate: hireRecommendationRate(hireFeedback, feedbackRows.length),
    feedbackCount: feedbackRows.length,
    offerAcceptanceRate: offerAcceptanceRate(accepted, declined),
    decidedOffers: accepted + declined,
    timeToHireDays: hireTimes.length ? Math.round(hireTimes.reduce((sum, days) => sum + days, 0) / hireTimes.length) : null,
    timeToHireCount: hireTimes.length,
    vacancies: jobs.docs.map((doc) => ({ status: String(doc.data().status ?? ""), title: String(doc.data().title ?? "") })),
    joining: joined.map((item) => ({ name: item.fullName, job: item.jobTitle, employeeId: item.employeeId, joinedAt: item.joinedAt })),
    columns: ["Application", "Name", "Job", "Department", "Source", "Status", "Applied", "Joined"],
    rows,
    csv: [ ["Application", "Name", "Job", "Department", "Source", "Status", "Applied", "Joined"].map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(",")) ].join("\n"),
  };
}

function countBy<T>(items: T[], key: (item: T) => string) {
  const map = new Map<string, number>();
  for (const item of items) map.set(key(item), (map.get(key(item)) ?? 0) + 1);
  return [...map.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total);
}

export async function listRecruiters() {
  return (await names()).users;
}
