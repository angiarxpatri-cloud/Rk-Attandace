import "server-only";
import { createHash, randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { HR_ROLES, type SessionUser } from "@/types";
import { EMPTY_POLICY, csvCell, cycleDateProblem, goalProgressProblem, periodsOverlap, reviewForViewer, scoreReview, weightageProblem, type PerformancePolicy, type RatingLevel, type ScoringMethod } from "@/lib/performance";
import { priceStructure, type PricedComponent } from "@/lib/payroll-math";
import { companyToday } from "@/lib/time";
import { adminDb } from "@/lib/firebase/admin";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso } from "@/lib/server/mappers";
import { notifyRoles, notifyUser } from "@/lib/server/notify";
import { assignSalary } from "@/lib/server/payroll";
import { getSettings } from "@/lib/server/settings";
import { assertDocument, signedReadUrl, uploadPrivate } from "@/lib/server/storage";

const HR = new Set(HR_ROLES);

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}
function num(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function reviewId(cycleId: string, employeeId: string) {
  return createHash("sha256").update(`${cycleId}:${employeeId}`).digest("hex").slice(0, 40);
}
function isHr(actor: SessionUser) {
  return HR.has(actor.role);
}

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

async function record(actor: SessionUser, action: string, entity: string, entityId: string, summary: string) {
  await adminDb().collection("performanceActivities").add({
    summary, action, entity, entityId, actorUid: actor.uid, actorName: actor.displayName, createdAt: FieldValue.serverTimestamp(),
  }).catch(() => undefined);
  await audit(actor, { action, entity, entityId, summary, module: "performance" }).catch(() => undefined);
}

async function userIdFor(employeeId: string) {
  if (!employeeId) return "";
  const snap = await adminDb().collection("users").where("employeeId", "==", employeeId).limit(1).get();
  return snap.docs[0]?.id ?? "";
}

function mapPolicy(data: FirebaseFirestore.DocumentData | undefined): PerformancePolicy {
  if (!data) return EMPTY_POLICY;
  const ratings = Array.isArray(data.ratings) ? data.ratings.flatMap((item) => {
    const row = item as { score?: unknown; label?: unknown; description?: unknown };
    const score = Number(row.score);
    if (!Number.isFinite(score) || !text(row.label)) return [];
    return [{ score, label: text(row.label), description: text(row.description) }];
  }) : [];
  const method = text(data.scoringMethod);
  return {
    configured: ratings.length >= 2,
    ratings,
    scoringMethod: method === "competency_average" || method === "weighted_goals" ? method : "unconfigured",
    weightageTotal: num(data.weightageTotal),
    shareHrComments: data.shareHrComments === true,
    allowSelfManagerReview: data.allowSelfManagerReview === true,
    sharePipWithEmployee: data.sharePipWithEmployee === true,
    updatedAt: iso(data.updatedAt),
    updatedBy: text(data.updatedBy),
  };
}

export async function getPolicy() {
  const snap = await adminDb().collection("performancePolicy").doc("current").get();
  return mapPolicy(snap.data());
}

export async function savePolicy(actor: SessionUser, input: { ratings: RatingLevel[]; scoringMethod: ScoringMethod; weightageTotal: number | null; shareHrComments: boolean; allowSelfManagerReview: boolean; sharePipWithEmployee: boolean }) {
  if (!isHr(actor)) throw new ApiError(403, "Only HR can configure the review policy.");
  const scores = input.ratings.map((level) => level.score);
  if (input.ratings.length < 2 || new Set(scores).size !== scores.length) throw new ApiError(400, "Save at least two rating levels with different scores.");
  if (input.scoringMethod === "weighted_goals" && (input.weightageTotal == null || input.weightageTotal <= 0)) {
    throw new ApiError(400, "Weighted scoring needs the total weightage this company uses.");
  }
  await adminDb().collection("performancePolicy").doc("current").set({
    ...input,
    configured: true,
    updatedBy: actor.displayName,
    updatedAt: FieldValue.serverTimestamp(),
  });
  await record(actor, "performance.policy", "performancePolicy", "current", "Saved the performance review policy.");
  return getPolicy();
}

function cycleView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    code: text(data.code),
    name: text(data.name),
    periodStart: text(data.periodStart),
    periodEnd: text(data.periodEnd),
    selfDeadline: text(data.selfDeadline),
    managerDeadline: text(data.managerDeadline),
    hrDeadline: text(data.hrDeadline),
    departmentIds: Array.isArray(data.departmentIds) ? data.departmentIds.map(String) : [],
    employeeIds: Array.isArray(data.employeeIds) ? data.employeeIds.map(String) : [],
    assignedEmployeeIds: Array.isArray(data.assignedEmployeeIds) ? data.assignedEmployeeIds.map(String) : [],
    reviewType: text(data.reviewType),
    status: text(data.status || "draft"),
    createdBy: text(data.createdBy),
    createdAt: iso(data.createdAt),
    publishedAt: iso(data.activatedAt),
  };
}

async function activeEmployees() {
  const snap = await adminDb().collection("employees").get();
  return snap.docs.filter((doc) => doc.data().status === "active");
}

function chosenEmployees(docs: FirebaseFirestore.QueryDocumentSnapshot[], departmentIds: string[], employeeIds: string[]) {
  const picked = new Set(employeeIds);
  const departments = new Set(departmentIds);
  return docs.filter((doc) => picked.has(doc.id) || departments.has(text(doc.data().departmentId)));
}

export async function performanceOptions() {
  const [employees, departments, designations] = await Promise.all([
    activeEmployees(),
    adminDb().collection("departments").get(),
    adminDb().collection("designations").get(),
  ]);
  return {
    policy: await getPolicy(),
    departments: departments.docs.filter((doc) => doc.data().active !== false).map((doc) => ({ id: doc.id, name: text(doc.data().name) })),
    designations: designations.docs.filter((doc) => doc.data().active !== false).map((doc) => ({ id: doc.id, name: text(doc.data().name) })),
    employees: employees.map((doc) => ({
      id: doc.id,
      name: text(doc.data().fullName),
      departmentId: text(doc.data().departmentId),
      designationId: text(doc.data().designationId),
      reportingManagerId: text(doc.data().reportingManagerId),
    })),
  };
}

export async function listCycles() {
  const snap = await adminDb().collection("performanceCycles").get();
  return { items: snap.docs.map((doc) => cycleView(doc.id, doc.data())).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")) };
}

export async function saveCycle(actor: SessionUser, id: string | null, input: {
  name: string; periodStart: string; periodEnd: string; selfDeadline: string; managerDeadline: string; hrDeadline: string;
  departmentIds: string[]; employeeIds: string[]; reviewType: string;
}) {
  const problem = cycleDateProblem(input);
  if (problem) throw new ApiError(400, problem);
  if (input.departmentIds.length + input.employeeIds.length === 0) throw new ApiError(400, "Choose at least one department or employee. A cycle is not assigned to everyone automatically.");
  const ref = id ? adminDb().collection("performanceCycles").doc(id) : adminDb().collection("performanceCycles").doc();
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Review cycle was not found.");
  if (current && text(current.data()?.status || "draft") !== "draft") throw new ApiError(409, "Only a draft cycle can be edited.");
  const code = text(current?.data()?.code) || await nextCode("performanceCycle", "CYC");
  await ref.set({
    ...input,
    code,
    status: "draft",
    assignedEmployeeIds: current?.data()?.assignedEmployeeIds ?? [],
    createdBy: text(current?.data()?.createdBy) || actor.uid,
    createdByName: text(current?.data()?.createdByName) || actor.displayName,
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, id ? "performance.cycle.update" : "performance.cycle.create", "performanceCycles", ref.id, `${id ? "Updated" : "Created"} review cycle ${input.name}.`);
  const saved = await ref.get();
  return cycleView(ref.id, saved.data() ?? {});
}

export async function setCycleStatus(actor: SessionUser, id: string, status: "active" | "paused" | "completed" | "archived") {
  const ref = adminDb().collection("performanceCycles").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Review cycle was not found.");
  const cycle = snap.data() ?? {};
  const current = text(cycle.status || "draft");
  if (status === "active" && current !== "draft" && current !== "paused") throw new ApiError(409, "Only a draft or paused cycle can be activated.");
  if (status === "paused" && current !== "active") throw new ApiError(409, "Only an active cycle can be paused.");
  if (status === "completed" && current !== "active" && current !== "paused") throw new ApiError(409, "Only an active or paused cycle can be closed.");
  if (status === "archived" && current === "active") throw new ApiError(409, "Close or pause the cycle before archiving it.");
  let assigned = Array.isArray(cycle.assignedEmployeeIds) ? cycle.assignedEmployeeIds.map(String) : [];
  if (status === "active" && current === "draft") {
    const [people, departments, designations] = await Promise.all([activeEmployees(), adminDb().collection("departments").get(), adminDb().collection("designations").get()]);
    const departmentNames = new Map(departments.docs.map((doc) => [doc.id, text(doc.data().name)]));
    const designationNames = new Map(designations.docs.map((doc) => [doc.id, text(doc.data().name)]));
    const eligible = chosenEmployees(people, Array.isArray(cycle.departmentIds) ? cycle.departmentIds.map(String) : [], Array.isArray(cycle.employeeIds) ? cycle.employeeIds.map(String) : []);
    if (eligible.length === 0) throw new ApiError(400, "No active employee matches the selected departments or people.");
    if (eligible.length > 400) throw new ApiError(400, "This cycle matches more than 400 people. Split it before activating.");
    const others = await adminDb().collection("performanceCycles").where("status", "==", "active").get();
    for (const other of others.docs) {
      const data = other.data();
      if (!periodsOverlap(text(cycle.periodStart), text(cycle.periodEnd), text(data.periodStart), text(data.periodEnd))) continue;
      const clash = eligible.find((doc) => (Array.isArray(data.assignedEmployeeIds) ? data.assignedEmployeeIds : []).includes(doc.id));
      if (clash) throw new ApiError(409, `${text(clash.data().fullName)} is already in active cycle ${text(data.name)} for an overlapping period.`);
    }
    const batch = adminDb().batch();
    for (const employee of eligible) {
      const data = employee.data();
      const managerId = text(data.reportingManagerId);
      const review = adminDb().collection("performanceReviews").doc(reviewId(id, employee.id));
      batch.set(review, {
        cycleId: id,
        cycleName: text(cycle.name),
        employeeId: employee.id,
        employeeName: text(data.fullName),
        departmentId: text(data.departmentId),
        departmentName: departmentNames.get(text(data.departmentId)) ?? "",
        designationId: text(data.designationId),
        designationName: designationNames.get(text(data.designationId)) ?? "",
        managerId,
        managerName: "",
        selfStatus: "draft",
        managerStatus: "not_started",
        hrStatus: "not_ready",
        achievements: "", goalSummary: "", strengths: "", improvementAreas: "", trainingNeeds: "", aspirations: "", employeeComments: "",
        communication: null, teamwork: null, technical: null, problemSolving: null,
        managerStrengths: "", managerImprovements: "", managerComments: "", developmentRecommendations: "", proposedRating: null,
        hrComments: "", hrReason: "",
        overallScore: null, finalRatingScore: null, finalRatingLabel: "", scoreNote: "",
        history: [], corrections: [],
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    assigned = eligible.map((doc) => doc.id);
    batch.update(ref, { status: "active", assignedEmployeeIds: assigned, activatedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    await batch.commit();
    await Promise.all(eligible.map(async (employee) => {
      const userId = await userIdFor(employee.id);
      await notifyUser(userId, { title: "Self-assessment is open", body: `${text(cycle.name)} is ready for your self-assessment.`, type: "performance", href: "/employee/performance", dedupeKey: `cycle:${id}:self:${employee.id}` });
    }));
    await record(actor, "performance.cycle.activate", "performanceCycles", id, `Activated ${text(cycle.name)} for ${assigned.length} employees.`);
    return cycleView(id, (await ref.get()).data() ?? {});
  }
  await ref.update({ status, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, `performance.cycle.${status}`, "performanceCycles", id, `Marked ${text(cycle.name)} as ${status}.`);
  return cycleView(id, (await ref.get()).data() ?? {});
}

function goalView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    code: text(data.code),
    employeeId: text(data.employeeId),
    employeeName: text(data.employeeName),
    cycleId: text(data.cycleId),
    title: text(data.title),
    description: text(data.description),
    category: text(data.category),
    measurementType: text(data.measurementType),
    targetValue: text(data.targetValue),
    currentValue: text(data.currentValue),
    weightage: Number(data.weightage ?? 0),
    startDate: text(data.startDate),
    dueDate: text(data.dueDate),
    progress: Number(data.progress ?? 0),
    status: text(data.status || "not_started"),
    createdBy: text(data.createdBy),
    updatedAt: iso(data.updatedAt),
    history: Array.isArray(data.history) ? data.history : [],
  };
}

async function assertGoalAccess(actor: SessionUser, employeeId: string, managerOnly = false) {
  if (isHr(actor)) return;
  if (!actor.employeeId) throw new ApiError(403, "This login is not linked to an employee.");
  if (!managerOnly && actor.employeeId === employeeId) return;
  const employee = await adminDb().collection("employees").doc(employeeId).get();
  if (text(employee.data()?.reportingManagerId) === actor.employeeId) return;
  const review = await adminDb().collection("performanceReviews").where("managerId", "==", actor.employeeId).get();
  if (review.docs.some((doc) => text(doc.data().employeeId) === employeeId)) return;
  throw new ApiError(403, "You can only manage goals for yourself or a person assigned to you.");
}

export async function listGoals(actor: SessionUser, filters: { employeeId?: string; cycleId?: string }) {
  const snap = await adminDb().collection("employeeGoals").get();
  let items = snap.docs.map((doc) => goalView(doc.id, doc.data()));
  if (!isHr(actor)) {
    const mine = actor.employeeId ?? "";
    const managed = new Set((await adminDb().collection("performanceReviews").where("managerId", "==", mine).get()).docs.map((doc) => text(doc.data().employeeId)));
    items = items.filter((item) => item.employeeId === mine || managed.has(item.employeeId));
  }
  if (filters.employeeId) items = items.filter((item) => item.employeeId === filters.employeeId);
  if (filters.cycleId) items = items.filter((item) => item.cycleId === filters.cycleId);
  return { items: items.sort((a, b) => a.employeeName.localeCompare(b.employeeName)) };
}

export async function saveGoal(actor: SessionUser, id: string | null, input: {
  employeeId: string; cycleId: string; title: string; description: string; category: string; measurementType: string;
  targetValue: string; currentValue: string; weightage: number; startDate: string; dueDate: string; progress: number; status: string;
}) {
  if (input.startDate > input.dueDate) throw new ApiError(400, "The goal due date is before the start date.");
  const progressProblem = goalProgressProblem(input.progress);
  if (progressProblem) throw new ApiError(400, progressProblem);
  if (input.weightage < 0 || input.weightage > 1000) throw new ApiError(400, "Enter a weightage of 0 or more.");
  await assertGoalAccess(actor, input.employeeId, true);
  const [employee, cycle, policy] = await Promise.all([
    adminDb().collection("employees").doc(input.employeeId).get(),
    adminDb().collection("performanceCycles").doc(input.cycleId).get(),
    getPolicy(),
  ]);
  if (!employee.exists || employee.data()?.status !== "active") throw new ApiError(400, "Choose an active employee.");
  if (!cycle.exists) throw new ApiError(400, "Choose a review cycle.");
  const ref = id ? adminDb().collection("employeeGoals").doc(id) : adminDb().collection("employeeGoals").doc();
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Goal was not found.");
  const siblings = await adminDb().collection("employeeGoals").where("employeeId", "==", input.employeeId).get();
  const weights = siblings.docs.filter((doc) => doc.id !== ref.id && text(doc.data().cycleId) === input.cycleId && text(doc.data().status) !== "cancelled").map((doc) => Number(doc.data().weightage ?? 0));
  if (input.status !== "cancelled") weights.push(input.weightage);
  if (policy.weightageTotal != null && weights.reduce((sum, value) => sum + value, 0) > policy.weightageTotal + 0.001) {
    throw new ApiError(400, weightageProblem(policy.weightageTotal, weights));
  }
  const history = Array.isArray(current?.data()?.history) ? current?.data()?.history : [];
  history.push({ at: new Date().toISOString(), by: actor.uid, byName: actor.displayName, status: input.status, progress: input.progress });
  await ref.set({
    ...input,
    code: text(current?.data()?.code) || await nextCode("employeeGoal", "GOL"),
    employeeName: text(employee.data()?.fullName),
    createdBy: text(current?.data()?.createdBy) || actor.uid,
    history: history.slice(-40),
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, id ? "performance.goal.update" : "performance.goal.create", "employeeGoals", ref.id, `${id ? "Updated" : "Assigned"} goal ${input.title}.`);
  return goalView(ref.id, (await ref.get()).data() ?? {});
}

export async function updateGoalProgress(actor: SessionUser, id: string, input: { progress: number; currentValue: string; status: string }) {
  const problem = goalProgressProblem(input.progress);
  if (problem) throw new ApiError(400, problem);
  const ref = adminDb().collection("employeeGoals").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Goal was not found.");
  await assertGoalAccess(actor, text(snap.data()?.employeeId));
  const reviewSnap = await adminDb().collection("performanceReviews").doc(reviewId(text(snap.data()?.cycleId), text(snap.data()?.employeeId))).get();
  if (reviewSnap.exists && text(reviewSnap.data()?.hrStatus) === "finalized") throw new ApiError(409, "Goals in a finalized appraisal are locked.");
  if (!isHr(actor) && actor.employeeId === text(snap.data()?.employeeId)) {
    const selfStatus = text(reviewSnap.data()?.selfStatus || "draft");
    if (selfStatus === "submitted" || selfStatus === "locked") throw new ApiError(409, "Submitted goal progress stays locked until the assessment is returned.");
  }
  const history = Array.isArray(snap.data()?.history) ? snap.data()?.history : [];
  history.push({ at: new Date().toISOString(), by: actor.uid, byName: actor.displayName, progress: input.progress, status: input.status });
  await ref.update({ ...input, history: history.slice(-40), updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "performance.goal.progress", "employeeGoals", id, `Updated progress for ${text(snap.data()?.title)}.`);
  return goalView(id, (await ref.get()).data() ?? {});
}

function reviewView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    cycleId: text(data.cycleId),
    cycleName: text(data.cycleName),
    employeeId: text(data.employeeId),
    employeeName: text(data.employeeName),
    departmentId: text(data.departmentId),
    departmentName: text(data.departmentName),
    designationId: text(data.designationId),
    designationName: text(data.designationName),
    managerId: text(data.managerId),
    managerName: text(data.managerName),
    selfStatus: text(data.selfStatus || "draft"),
    managerStatus: text(data.managerStatus || "not_started"),
    hrStatus: text(data.hrStatus || "not_ready"),
    achievements: text(data.achievements),
    goalSummary: text(data.goalSummary),
    strengths: text(data.strengths),
    improvementAreas: text(data.improvementAreas),
    trainingNeeds: text(data.trainingNeeds),
    aspirations: text(data.aspirations),
    employeeComments: text(data.employeeComments),
    selfSubmittedAt: iso(data.selfSubmittedAt),
    communication: num(data.communication),
    teamwork: num(data.teamwork),
    technical: num(data.technical),
    problemSolving: num(data.problemSolving),
    managerStrengths: text(data.managerStrengths),
    managerImprovements: text(data.managerImprovements),
    managerComments: text(data.managerComments),
    developmentRecommendations: text(data.developmentRecommendations),
    proposedRating: num(data.proposedRating),
    managerSubmittedAt: iso(data.managerSubmittedAt),
    hrComments: text(data.hrComments),
    hrReason: text(data.hrReason),
    approvedBy: text(data.approvedBy),
    approvedAt: iso(data.approvedAt),
    finalizedAt: iso(data.finalizedAt),
    overallScore: num(data.overallScore),
    finalRatingScore: num(data.finalRatingScore),
    finalRatingLabel: text(data.finalRatingLabel),
    scoreNote: text(data.scoreNote),
    history: Array.isArray(data.history) ? data.history : [],
    corrections: Array.isArray(data.corrections) ? data.corrections : [],
    updatedAt: iso(data.updatedAt),
  };
}

function viewerFor(actor: SessionUser, data: FirebaseFirestore.DocumentData) {
  if (isHr(actor)) return "hr" as const;
  if (actor.employeeId && actor.employeeId === text(data.employeeId)) return "employee" as const;
  if (actor.employeeId && actor.employeeId === text(data.managerId)) return "manager" as const;
  return null;
}

async function cycleOpen(cycleId: string) {
  const cycle = await adminDb().collection("performanceCycles").doc(cycleId).get();
  if (!cycle.exists) throw new ApiError(404, "Review cycle was not found.");
  if (text(cycle.data()?.status) !== "active") throw new ApiError(409, "This review cycle is not active.");
  return cycle;
}

export async function listReviews(actor: SessionUser, scope: string) {
  const snap = await adminDb().collection("performanceReviews").get();
  const items = snap.docs.flatMap((doc) => {
    const viewer = viewerFor(actor, doc.data());
    if (!viewer) return [];
    if (scope === "mine" && viewer !== "employee") return [];
    if (scope === "team" && viewer !== "manager") return [];
    if (scope === "all" && viewer !== "hr") return [];
    return [reviewForViewer(reviewView(doc.id, doc.data()), viewer, { shareHrComments: false })];
  });
  return { items };
}

export async function getReview(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("performanceReviews").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Appraisal was not found.");
  const viewer = viewerFor(actor, snap.data() ?? {});
  if (!viewer) throw new ApiError(403, "You cannot open this appraisal.");
  const policy = await getPolicy();
  const data = snap.data() ?? {};
  const [goals, documents, plans, training, proposal] = await Promise.all([
    adminDb().collection("employeeGoals").where("employeeId", "==", text(data.employeeId)).get(),
    adminDb().collection("performanceDocuments").where("reviewId", "==", id).get(),
    adminDb().collection("developmentPlans").where("employeeId", "==", text(data.employeeId)).get(),
    adminDb().collection("trainingRecommendations").where("employeeId", "==", text(data.employeeId)).get(),
    adminDb().collection("appraisalProposals").where("reviewId", "==", id).limit(1).get(),
  ]);
  const visiblePlans = plans.docs.filter((doc) => viewer === "hr" || viewer === "manager" || text(doc.data().planType) !== "pip" || policy.sharePipWithEmployee);
  const base = reviewForViewer(reviewView(id, data), viewer, policy);
  return {
    review: base,
    viewer,
    policy: viewer === "hr" ? policy : { configured: policy.configured, ratings: policy.ratings, scoringMethod: policy.scoringMethod, weightageTotal: policy.weightageTotal, shareHrComments: policy.shareHrComments },
    goals: goals.docs.filter((doc) => text(doc.data().cycleId) === text(data.cycleId)).map((doc) => goalView(doc.id, doc.data())),
    documents: documents.docs.map((doc) => ({ id: doc.id, name: text(doc.data().name), createdAt: iso(doc.data().createdAt) })),
    plans: visiblePlans.map((doc) => planView(doc.id, doc.data())),
    training: training.docs.filter((doc) => text(doc.data().cycleId) === text(data.cycleId)).map((doc) => trainingView(doc.id, doc.data())),
    proposal: viewer === "hr" && !proposal.empty ? proposalView(proposal.docs[0].id, proposal.docs[0].data()) : null,
    permissions: {
      self: viewer === "employee" && ["draft", "returned"].includes(text(data.selfStatus)),
      manager: (viewer === "manager" || (viewer === "hr" && !text(data.managerId))) && text(data.selfStatus) === "submitted" && ["draft", "not_started"].includes(text(data.managerStatus)),
      hr: viewer === "hr" && text(data.hrStatus) !== "finalized" && text(data.hrStatus) !== "rejected",
      correct: viewer === "hr" && text(data.hrStatus) === "finalized",
    },
  };
}

async function appendHistory(ref: FirebaseFirestore.DocumentReference, actor: SessionUser, action: string, patch: Record<string, unknown>) {
  await adminDb().runTransaction(async (tx) => {
    const current = await tx.get(ref);
    if (!current.exists) throw new ApiError(404, "Appraisal was not found.");
    const history = Array.isArray(current.data()?.history) ? [...current.data()!.history] : [];
    history.push({ at: new Date().toISOString(), by: actor.uid, byName: actor.displayName, action });
    tx.update(ref, { ...patch, history: history.slice(-50), updatedAt: FieldValue.serverTimestamp() });
  });
}

export async function saveSelf(actor: SessionUser, id: string, input: { achievements: string; goalSummary: string; strengths: string; improvementAreas: string; trainingNeeds: string; aspirations: string; employeeComments: string; submit: boolean }) {
  const ref = adminDb().collection("performanceReviews").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Appraisal was not found.");
  if (actor.employeeId !== text(snap.data()?.employeeId)) throw new ApiError(403, "You can submit only your own self-assessment.");
  await cycleOpen(text(snap.data()?.cycleId));
  const status = text(snap.data()?.selfStatus);
  if (status !== "draft" && status !== "returned") throw new ApiError(409, "This self-assessment is locked.");
  if (input.submit && (input.achievements.trim().length < 2 || input.goalSummary.trim().length < 2)) throw new ApiError(400, "Add your achievements and a goal summary before submitting.");
  const { submit, ...selfFields } = input;
  await appendHistory(ref, actor, submit ? "self_submitted" : "self_saved", {
    ...selfFields,
    selfStatus: submit ? "submitted" : status === "returned" ? "returned" : "draft",
    managerStatus: submit ? "draft" : text(snap.data()?.managerStatus),
    selfSubmittedAt: submit ? FieldValue.serverTimestamp() : snap.data()?.selfSubmittedAt ?? null,
  });
  if (submit) {
    const managerId = text(snap.data()?.managerId);
    const userId = await userIdFor(managerId);
    if (userId) await notifyUser(userId, { title: "Manager review is waiting", body: `${text(snap.data()?.employeeName)} submitted a self-assessment for ${text(snap.data()?.cycleName)}.`, type: "performance", href: `/employee/performance/${id}`, dedupeKey: `review:${id}:manager` });
    else await notifyRoles(HR_ROLES, { title: "Manager review has no manager", body: `${text(snap.data()?.employeeName)} has no reporting manager for ${text(snap.data()?.cycleName)}.`, type: "performance", href: `/admin/performance/reviews/${id}`, dedupeKey: `review:${id}:nomanager` });
  }
  await record(actor, input.submit ? "performance.self.submit" : "performance.self.save", "performanceReviews", id, `${input.submit ? "Submitted" : "Saved"} a self-assessment.`);
  return getReview(actor, id);
}

export async function saveManager(actor: SessionUser, id: string, input: {
  communication: number; teamwork: number; technical: number; problemSolving: number; goalScores: { goalId: string; score: number }[];
  managerStrengths: string; managerImprovements: string; managerComments: string; developmentRecommendations: string; proposedRating: number; submit: boolean;
}) {
  const ref = adminDb().collection("performanceReviews").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Appraisal was not found.");
  const data = snap.data() ?? {};
  const managerId = text(data.managerId);
  const hrCovering = isHr(actor) && !managerId;
  const isManager = Boolean(actor.employeeId && actor.employeeId === managerId);
  if (!hrCovering && !isManager) throw new ApiError(403, "Only the assigned reporting manager can submit this review.");
  if (actor.employeeId === text(data.employeeId)) {
    const policy = await getPolicy();
    if (!policy.allowSelfManagerReview) throw new ApiError(403, "The review policy does not allow someone to review their own appraisal.");
  }
  await cycleOpen(text(data.cycleId));
  if (text(data.selfStatus) !== "submitted" && text(data.selfStatus) !== "locked") throw new ApiError(409, "The self-assessment has to be submitted first.");
  if (text(data.managerStatus) === "submitted" || text(data.managerStatus) === "locked") throw new ApiError(409, "This manager review is locked.");
  const policy = await getPolicy();
  const goals = await adminDb().collection("employeeGoals").where("employeeId", "==", text(data.employeeId)).get();
  const cycleGoals = goals.docs.filter((doc) => text(doc.data().cycleId) === text(data.cycleId));
  const scoreByGoal = new Map(input.goalScores.map((item) => [item.goalId, item.score]));
  const scored = cycleGoals.map((doc) => ({ weight: Number(doc.data().weightage ?? 0), score: scoreByGoal.get(doc.id) ?? null, status: text(doc.data().status), progress: Number(doc.data().progress ?? 0) }));
  const result = input.submit ? scoreReview(policy, { communication: input.communication, teamwork: input.teamwork, technical: input.technical, problemSolving: input.problemSolving, goals: scored }) : null;
  if (input.submit && policy.scoringMethod !== "unconfigured" && result?.overall == null && policy.scoringMethod === "weighted_goals") throw new ApiError(400, result?.reason || "The weighted score could not be calculated.");
  if (input.submit && policy.scoringMethod === "competency_average" && result?.overall == null) throw new ApiError(400, result?.reason || "The competency score could not be calculated.");
  const allowed = new Set(policy.ratings.map((level) => level.score));
  if (policy.configured && input.submit && !allowed.has(input.proposedRating)) throw new ApiError(400, "Choose a proposed rating from the saved scale.");
  await appendHistory(ref, actor, input.submit ? "manager_submitted" : "manager_saved", {
    communication: input.communication, teamwork: input.teamwork, technical: input.technical, problemSolving: input.problemSolving,
    managerStrengths: input.managerStrengths, managerImprovements: input.managerImprovements, managerComments: input.managerComments,
    developmentRecommendations: input.developmentRecommendations, proposedRating: input.proposedRating,
    managerName: actor.displayName,
    managerStatus: input.submit ? "submitted" : "draft",
    selfStatus: input.submit ? "locked" : text(data.selfStatus),
    hrStatus: input.submit ? "pending" : text(data.hrStatus),
    managerSubmittedAt: input.submit ? FieldValue.serverTimestamp() : data.managerSubmittedAt ?? null,
    overallScore: result?.overall ?? data.overallScore ?? null,
    finalRatingScore: result?.ratingScore ?? null,
    finalRatingLabel: result?.ratingLabel ?? "",
    goalAchievement: result?.goalAchievement ?? null,
    scoreNote: result?.reason ?? "",
    scoringMethod: policy.scoringMethod,
  });
  if (input.submit) {
    const batch = adminDb().batch();
    cycleGoals.forEach((doc) => {
      const score = scoreByGoal.get(doc.id);
      if (score != null) batch.update(doc.ref, { managerScore: score, updatedAt: FieldValue.serverTimestamp() });
    });
    await batch.commit();
    await notifyRoles(HR_ROLES, { title: "Appraisal is ready for HR", body: `${text(data.employeeName)} has a manager review for ${text(data.cycleName)}.`, type: "performance", href: `/admin/performance/reviews/${id}`, dedupeKey: `review:${id}:hr` });
  }
  await record(actor, input.submit ? "performance.manager.submit" : "performance.manager.save", "performanceReviews", id, `${input.submit ? "Submitted" : "Saved"} a manager review.`);
  return getReview(actor, id);
}

export async function hrAction(actor: SessionUser, id: string, input: { action: "return_self" | "return_manager" | "approve" | "reject" | "finalize" | "correct"; comments: string; reason: string; ratingScore?: number | null }) {
  if (!isHr(actor)) throw new ApiError(403, "Only HR can take this approval action.");
  const ref = adminDb().collection("performanceReviews").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Appraisal was not found.");
  const data = snap.data() ?? {};
  const hrStatus = text(data.hrStatus);
  if (input.action === "correct") {
    if (hrStatus !== "finalized") throw new ApiError(409, "A correction applies to a finalized appraisal.");
    if (input.reason.trim().length < 10) throw new ApiError(400, "Describe the correction in at least 10 characters.");
    const corrections = Array.isArray(data.corrections) ? [...data.corrections] : [];
    corrections.push({ at: new Date().toISOString(), by: actor.uid, byName: actor.displayName, reason: input.reason.trim(), before: { hrComments: text(data.hrComments), finalRatingLabel: text(data.finalRatingLabel) } });
    const policy = await getPolicy();
    const rating = input.ratingScore == null ? null : policy.ratings.find((level) => level.score === input.ratingScore);
    if (input.ratingScore != null && !rating) throw new ApiError(400, "Choose a rating from the saved scale.");
    await appendHistory(ref, actor, "corrected", {
      hrComments: input.comments || text(data.hrComments),
      finalRatingScore: rating?.score ?? data.finalRatingScore ?? null,
      finalRatingLabel: rating?.label ?? text(data.finalRatingLabel),
      corrections,
    });
    await record(actor, "performance.correct", "performanceReviews", id, "Recorded an appraisal correction.");
    return getReview(actor, id);
  }
  if (hrStatus === "finalized" || hrStatus === "rejected") throw new ApiError(409, "This appraisal is closed.");
  if (input.action === "return_self") {
    await appendHistory(ref, actor, "returned_self", { selfStatus: "returned", hrStatus: "returned", hrComments: input.comments, hrReason: input.reason });
    await notifyUser(await userIdFor(text(data.employeeId)), { title: "Self-assessment returned", body: `${text(data.cycleName)} was returned for revision.`, type: "performance", href: `/employee/performance/${id}`, dedupeKey: `review:${id}:return-self:${(Array.isArray(data.history) ? data.history : []).length}` });
  } else if (input.action === "return_manager") {
    if (text(data.managerStatus) !== "submitted") throw new ApiError(409, "There is no submitted manager review to return.");
    await appendHistory(ref, actor, "returned_manager", { managerStatus: "draft", selfStatus: "locked", hrStatus: "returned", hrComments: input.comments, hrReason: input.reason });
    await notifyUser(await userIdFor(text(data.managerId)), { title: "Manager review returned", body: `${text(data.employeeName)} was returned for a revised manager review.`, type: "performance", href: `/employee/performance/${id}`, dedupeKey: `review:${id}:return-manager:${(Array.isArray(data.history) ? data.history : []).length}` });
  } else if (input.action === "approve") {
    if (text(data.managerStatus) !== "submitted") throw new ApiError(409, "Approve the appraisal after the manager review is submitted.");
    await appendHistory(ref, actor, "approved", { hrStatus: "approved", hrComments: input.comments, approvedBy: actor.displayName, approvedAt: FieldValue.serverTimestamp() });
  } else if (input.action === "reject") {
    if (input.reason.trim().length < 5) throw new ApiError(400, "A rejection needs a documented reason.");
    await appendHistory(ref, actor, "rejected", { hrStatus: "rejected", selfStatus: "locked", managerStatus: "locked", hrComments: input.comments, hrReason: input.reason });
  } else if (input.action === "finalize") {
    if (hrStatus !== "approved") throw new ApiError(409, "Approve the appraisal before finalizing it.");
    await appendHistory(ref, actor, "finalized", { hrStatus: "finalized", managerStatus: "locked", selfStatus: "locked", finalizedAt: FieldValue.serverTimestamp(), finalizedBy: actor.displayName });
    await adminDb().collection("appraisalRecords").doc(id).set({ reviewId: id, employeeId: text(data.employeeId), employeeName: text(data.employeeName), cycleId: text(data.cycleId), cycleName: text(data.cycleName), finalRatingLabel: text(data.finalRatingLabel), overallScore: data.overallScore ?? null, finalizedBy: actor.displayName, finalizedAt: FieldValue.serverTimestamp() }, { merge: true });
    await notifyUser(await userIdFor(text(data.employeeId)), { title: "Appraisal finalized", body: `Your appraisal for ${text(data.cycleName)} is finalized.`, type: "performance", href: `/employee/performance/${id}`, dedupeKey: `review:${id}:final` });
  }
  await record(actor, `performance.hr.${input.action}`, "performanceReviews", id, `HR ${input.action.replaceAll("_", " ")} for ${text(data.employeeName)}.`);
  return getReview(actor, id);
}

export async function assignReviewManager(actor: SessionUser, id: string, managerId: string) {
  if (!isHr(actor)) throw new ApiError(403, "Only HR can assign the reviewer.");
  const reviewRef = adminDb().collection("performanceReviews").doc(id);
  const [review, manager] = await Promise.all([reviewRef.get(), adminDb().collection("employees").doc(managerId).get()]);
  if (!review.exists) throw new ApiError(404, "Appraisal was not found.");
  if (text(review.data()?.hrStatus) === "finalized") throw new ApiError(409, "A finalized appraisal keeps its recorded reviewer.");
  if (!manager.exists || manager.data()?.status !== "active") throw new ApiError(400, "Choose an active employee as the reviewer.");
  if (managerId === text(review.data()?.employeeId)) {
    const policy = await getPolicy();
    if (!policy.allowSelfManagerReview) throw new ApiError(400, "The review policy does not allow a person to review themselves.");
  }
  await appendHistory(reviewRef, actor, "manager_assigned", { managerId, managerName: text(manager.data()?.fullName), managerStatus: text(review.data()?.selfStatus) === "submitted" ? "draft" : text(review.data()?.managerStatus) });
  await notifyUser(await userIdFor(managerId), { title: "You have a review to complete", body: `${text(review.data()?.employeeName)} is assigned to you for ${text(review.data()?.cycleName)}.`, type: "performance", href: `/employee/performance/${id}`, dedupeKey: `review:${id}:assign:${managerId}` });
  await record(actor, "performance.manager.assign", "performanceReviews", id, `Assigned ${text(manager.data()?.fullName)} as reviewer.`);
  return getReview(actor, id);
}

export async function addPerformanceDocument(actor: SessionUser, reviewIdValue: string, file: { buffer: Buffer; contentType: string; name: string }) {
  const review = await adminDb().collection("performanceReviews").doc(reviewIdValue).get();
  if (!review.exists) throw new ApiError(404, "Appraisal was not found.");
  const viewer = viewerFor(actor, review.data() ?? {});
  if (viewer !== "hr" && viewer !== "employee") throw new ApiError(403, "You cannot add a document to this appraisal.");
  const detected = assertDocument(file.buffer, file.contentType);
  const employeeId = text(review.data()?.employeeId);
  const path = `performance/${employeeId}/${randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 80) || "document"}`;
  await uploadPrivate(path, file.buffer, detected);
  const ref = adminDb().collection("performanceDocuments").doc();
  await ref.set({ reviewId: reviewIdValue, employeeId, path, name: file.name.slice(0, 160), contentType: detected, uploadedBy: actor.uid, createdAt: FieldValue.serverTimestamp() });
  await record(actor, "performance.document", "performanceDocuments", ref.id, "Uploaded an appraisal supporting document.");
  return { id: ref.id, name: file.name };
}

export async function openPerformanceDocument(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("performanceDocuments").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Document was not found.");
  const review = await adminDb().collection("performanceReviews").doc(text(snap.data()?.reviewId)).get();
  const viewer = review.exists ? viewerFor(actor, review.data() ?? {}) : null;
  if (!viewer) throw new ApiError(403, "You cannot open this document.");
  return { url: await signedReadUrl(text(snap.data()?.path)) };
}

function planView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id, code: text(data.code), employeeId: text(data.employeeId), employeeName: text(data.employeeName), cycleId: text(data.cycleId),
    planType: text(data.planType), objective: text(data.objective), improvementAreas: text(data.improvementAreas), actions: text(data.actions),
    successCriteria: text(data.successCriteria), startDate: text(data.startDate), endDate: text(data.endDate), managerId: text(data.managerId),
    progress: Number(data.progress ?? 0), notes: text(data.notes), status: text(data.status || "draft"), history: Array.isArray(data.history) ? data.history : [],
  };
}

export async function listPlans(actor: SessionUser) {
  const policy = await getPolicy();
  const snap = await adminDb().collection("developmentPlans").get();
  const items = snap.docs.flatMap((doc) => {
    const employeeId = text(doc.data().employeeId);
    const managerId = text(doc.data().managerId);
    const pip = text(doc.data().planType) === "pip";
    if (!isHr(actor) && actor.employeeId !== employeeId && actor.employeeId !== managerId) return [];
    if (!isHr(actor) && actor.employeeId === employeeId && pip && !policy.sharePipWithEmployee) return [];
    return [planView(doc.id, doc.data())];
  });
  return { items };
}

export async function savePlan(actor: SessionUser, id: string | null, input: {
  employeeId: string; cycleId: string; planType: string; objective: string; improvementAreas: string; actions: string; successCriteria: string;
  startDate: string; endDate: string; managerId: string; progress: number; notes: string; status: string;
}) {
  if (!isHr(actor)) {
    const employee = await adminDb().collection("employees").doc(input.employeeId).get();
    if (text(employee.data()?.reportingManagerId) !== actor.employeeId && input.managerId !== actor.employeeId) throw new ApiError(403, "You can create a plan only for someone who reports to you.");
  }
  if (input.startDate > input.endDate) throw new ApiError(400, "The plan end date is before the start date.");
  const progressProblem = goalProgressProblem(input.progress);
  if (progressProblem) throw new ApiError(400, progressProblem);
  const employee = await adminDb().collection("employees").doc(input.employeeId).get();
  if (!employee.exists) throw new ApiError(400, "Choose an employee.");
  const ref = id ? adminDb().collection("developmentPlans").doc(id) : adminDb().collection("developmentPlans").doc();
  const current = id ? await ref.get() : null;
  const history = Array.isArray(current?.data()?.history) ? current?.data()?.history : [];
  history.push({ at: new Date().toISOString(), byName: actor.displayName, status: input.status, progress: input.progress, notes: input.notes.slice(0, 300) });
  await ref.set({
    ...input, code: text(current?.data()?.code) || await nextCode("developmentPlan", "PLN"), employeeName: text(employee.data()?.fullName),
    history: history.slice(-40), createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  if (!id) {
    const pip = input.planType === "pip";
    if (!pip) await notifyUser(await userIdFor(input.employeeId), { title: "Development plan assigned", body: `A ${input.planType} plan was assigned to you.`, type: "performance", href: "/employee/performance", dedupeKey: `plan:${ref.id}` });
    if (input.managerId) await notifyUser(await userIdFor(input.managerId), { title: pip ? "PIP review date assigned" : "Development plan assigned", body: `${text(employee.data()?.fullName)} has a plan ending ${input.endDate}.`, type: "performance", href: "/admin/performance/plans", dedupeKey: `plan:${ref.id}:manager` });
  }
  await record(actor, id ? "performance.plan.update" : "performance.plan.create", "developmentPlans", ref.id, `${id ? "Updated" : "Created"} a development plan. A plan does not change employment status.`);
  return planView(ref.id, (await ref.get()).data() ?? {});
}

function trainingView(id: string, data: FirebaseFirestore.DocumentData) {
  return { id, employeeId: text(data.employeeId), employeeName: text(data.employeeName), cycleId: text(data.cycleId), planId: text(data.planId), skillGap: text(data.skillGap), recommendation: text(data.recommendation), source: text(data.source), status: text(data.status || "recommended"), createdAt: iso(data.createdAt) };
}

export async function listTraining(actor: SessionUser) {
  const snap = await adminDb().collection("trainingRecommendations").get();
  const items = snap.docs.flatMap((doc) => isHr(actor) || text(doc.data().employeeId) === actor.employeeId ? [trainingView(doc.id, doc.data())] : []);
  return { items };
}

export async function saveTraining(actor: SessionUser, input: { employeeId: string; cycleId: string; planId: string; skillGap: string; recommendation: string; source: string }) {
  if (!isHr(actor)) {
    const employee = await adminDb().collection("employees").doc(input.employeeId).get();
    if (text(employee.data()?.reportingManagerId) !== actor.employeeId) throw new ApiError(403, "You can recommend training only for someone who reports to you.");
  }
  const employee = await adminDb().collection("employees").doc(input.employeeId).get();
  if (!employee.exists) throw new ApiError(400, "Choose an employee.");
  const ref = adminDb().collection("trainingRecommendations").doc();
  await ref.set({ ...input, employeeName: text(employee.data()?.fullName), status: "recommended", createdBy: actor.uid, createdAt: FieldValue.serverTimestamp() });
  await record(actor, "performance.training", "trainingRecommendations", ref.id, `Recommended training for ${text(employee.data()?.fullName)}.`);
  return trainingView(ref.id, (await ref.get()).data() ?? {});
}

function proposalView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id, reviewId: text(data.reviewId), employeeId: text(data.employeeId), employeeName: text(data.employeeName),
    proposedPercent: num(data.proposedPercent), proposedStructureId: text(data.proposedStructureId), proposedStructureName: text(data.proposedStructureName),
    effectiveFrom: text(data.effectiveFrom), note: text(data.note), status: text(data.status || "draft"),
    currentStructureName: text(data.currentStructureName), currentGross: num(data.currentGross), currentNet: num(data.currentNet),
    proposedGross: num(data.proposedGross), proposedNet: num(data.proposedNet), history: Array.isArray(data.history) ? data.history : [],
  };
}

async function salaryReference(structureId: string) {
  if (!structureId) return { name: "", gross: null as number | null, net: null as number | null };
  const snap = await adminDb().collection("salaryStructures").doc(structureId).get();
  if (!snap.exists) return { name: "", gross: null, net: null };
  const priced = priceStructure((snap.data()?.components ?? []) as PricedComponent[]);
  return { name: text(snap.data()?.name), gross: priced.gross, net: priced.net };
}

export async function saveProposal(actor: SessionUser, input: { reviewId: string; proposedPercent: number | null; proposedStructureId: string; effectiveFrom: string; note: string; status: "draft" | "pending_approval" | "approved" | "rejected" }) {
  if (!isHr(actor)) throw new ApiError(403, "Only HR can record a salary proposal.");
  const review = await adminDb().collection("performanceReviews").doc(input.reviewId).get();
  if (!review.exists || text(review.data()?.hrStatus) !== "finalized") throw new ApiError(409, "Finalize the appraisal before proposing a salary revision.");
  const employeeId = text(review.data()?.employeeId);
  const profile = await adminDb().collection("employeeSalaryProfiles").doc(employeeId).get();
  const current = await salaryReference(text(profile.data()?.structureId));
  const proposed = await salaryReference(input.proposedStructureId);
  if (!input.proposedStructureId || !proposed.name) throw new ApiError(400, "Choose an existing salary structure. This proposal does not calculate a new salary.");
  const existing = await adminDb().collection("appraisalProposals").where("reviewId", "==", input.reviewId).limit(1).get();
  const ref = existing.empty ? adminDb().collection("appraisalProposals").doc() : existing.docs[0].ref;
  if (!existing.empty && text(existing.docs[0].data().status) === "applied") throw new ApiError(409, "This proposal was already applied through payroll.");
  const history = existing.empty ? [] : Array.isArray(existing.docs[0].data().history) ? [...existing.docs[0].data().history] : [];
  history.push({ at: new Date().toISOString(), byName: actor.displayName, status: input.status });
  await ref.set({
    reviewId: input.reviewId, employeeId, employeeName: text(review.data()?.employeeName), cycleId: text(review.data()?.cycleId),
    proposedPercent: input.proposedPercent, proposedStructureId: input.proposedStructureId, proposedStructureName: proposed.name,
    proposedGross: proposed.gross, proposedNet: proposed.net, effectiveFrom: input.effectiveFrom, note: input.note, status: input.status,
    currentStructureId: text(profile.data()?.structureId), currentStructureName: current.name, currentGross: current.gross, currentNet: current.net,
    history: history.slice(-20), updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, "performance.proposal", "appraisalProposals", ref.id, `Saved a salary proposal for ${text(review.data()?.employeeName)}. Salary records were not changed.`);
  return proposalView(ref.id, (await ref.get()).data() ?? {});
}

export async function applyProposal(actor: SessionUser, id: string) {
  if (!isHr(actor)) throw new ApiError(403, "Only HR can apply a salary proposal.");
  const ref = adminDb().collection("appraisalProposals").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Salary proposal was not found.");
  if (text(snap.data()?.status) !== "approved") throw new ApiError(409, "Approve the proposal before applying it.");
  const data = snap.data() ?? {};
  const profile = await adminDb().collection("employeeSalaryProfiles").doc(text(data.employeeId)).get();
  await assignSalary(actor, {
    employeeId: text(data.employeeId),
    structureId: text(data.proposedStructureId),
    effectiveFrom: text(data.effectiveFrom),
    separationDate: text(profile.data()?.separationDate),
    bankName: text(profile.data()?.bankName),
    bankLast4: text(profile.data()?.bankLast4),
    ifsc: text(profile.data()?.ifsc),
    reason: `Appraisal proposal ${id}: ${text(data.note) || "approved salary structure change"}`,
  });
  await ref.update({ status: "applied", appliedAt: FieldValue.serverTimestamp(), appliedBy: actor.displayName });
  await record(actor, "performance.proposal.apply", "appraisalProposals", id, "Applied an approved appraisal proposal through the existing salary revision.");
  return proposalView(id, (await ref.get()).data() ?? {});
}

export async function performanceSummary(actor: SessionUser) {
  if (!isHr(actor)) throw new ApiError(403, "Only HR can open the performance dashboard.");
  const [reviews, cycles, goals, activities, policy] = await Promise.all([
    adminDb().collection("performanceReviews").get(),
    adminDb().collection("performanceCycles").get(),
    adminDb().collection("employeeGoals").get(),
    adminDb().collection("performanceActivities").orderBy("createdAt", "desc").limit(12).get().catch(async () => adminDb().collection("performanceActivities").limit(12).get()),
    getPolicy(),
  ]);
  const settings = await getSettings();
  const today = companyToday(settings.timezone);
  const rows = reviews.docs.map((doc) => reviewView(doc.id, doc.data()));
  const scored = rows.filter((item) => item.overallScore != null);
  const openGoals = goals.docs.filter((doc) => text(doc.data().status) !== "cancelled");
  const completedGoals = openGoals.filter((doc) => text(doc.data().status) === "completed").length;
  const byDepartment = new Map<string, { name: string; total: number; count: number }>();
  for (const row of scored) {
    const current = byDepartment.get(row.departmentId) ?? { name: row.departmentName || "Unassigned", total: 0, count: 0 };
    current.total += Number(row.overallScore);
    current.count += 1;
    byDepartment.set(row.departmentId, current);
  }
  const distribution = new Map<string, number>();
  for (const row of rows) if (row.finalRatingLabel) distribution.set(row.finalRatingLabel, (distribution.get(row.finalRatingLabel) ?? 0) + 1);
  const cycleRows = cycles.docs.map((doc) => cycleView(doc.id, doc.data()));
  return {
    policyConfigured: policy.configured && policy.scoringMethod !== "unconfigured",
    scoringMethod: policy.scoringMethod,
    eligible: rows.length,
    pending: rows.filter((item) => item.selfStatus === "draft" || item.selfStatus === "returned").length,
    inProgress: rows.filter((item) => item.hrStatus !== "finalized" && item.hrStatus !== "rejected" && item.selfStatus !== "draft").length,
    completed: rows.filter((item) => item.hrStatus === "finalized").length,
    awaitingManager: rows.filter((item) => item.selfStatus === "submitted" && item.managerStatus !== "submitted" && item.managerStatus !== "locked").length,
    awaitingHr: rows.filter((item) => item.hrStatus === "pending").length,
    averageScore: scored.length ? Math.round((scored.reduce((sum, item) => sum + Number(item.overallScore), 0) / scored.length) * 100) / 100 : null,
    top: [...scored].sort((a, b) => Number(b.overallScore) - Number(a.overallScore)).slice(0, 5).map((item) => ({ id: item.id, name: item.employeeName, department: item.departmentName, score: item.overallScore, rating: item.finalRatingLabel })),
    departments: [...byDepartment.values()].map((item) => ({ name: item.name, score: Math.round((item.total / item.count) * 100) / 100, count: item.count })),
    deadlines: cycleRows.filter((item) => item.status === "active" && item.hrDeadline >= today).sort((a, b) => a.selfDeadline.localeCompare(b.selfDeadline)).slice(0, 6),
    distribution: [...distribution.entries()].map(([name, count]) => ({ name, count })),
    completion: [
      { name: "Self pending", count: rows.filter((item) => item.selfStatus === "draft" || item.selfStatus === "returned").length },
      { name: "Manager pending", count: rows.filter((item) => item.managerStatus === "draft").length },
      { name: "HR pending", count: rows.filter((item) => item.hrStatus === "pending").length },
      { name: "Finalized", count: rows.filter((item) => item.hrStatus === "finalized").length },
    ],
    goalCompletion: openGoals.length ? Math.round((completedGoals / openGoals.length) * 100) : null,
    goals: openGoals.length,
    activity: activities.docs.map((doc) => ({ id: doc.id, summary: text(doc.data().summary), at: iso(doc.data().createdAt), actor: text(doc.data().actorName) })),
  };
}

export async function performanceReport(actor: SessionUser, filters: { from?: string; to?: string; departmentId?: string; designationId?: string; cycleId?: string; managerId?: string; format?: string }) {
  if (!isHr(actor)) throw new ApiError(403, "Only HR can export performance reports.");
  const [reviews, goals, plans, training, cycles] = await Promise.all([
    adminDb().collection("performanceReviews").get(),
    adminDb().collection("employeeGoals").get(),
    adminDb().collection("developmentPlans").get(),
    adminDb().collection("trainingRecommendations").get(),
    adminDb().collection("performanceCycles").get(),
  ]);
  let rows = reviews.docs.map((doc) => reviewView(doc.id, doc.data()));
  if (filters.departmentId) rows = rows.filter((item) => item.departmentId === filters.departmentId);
  if (filters.designationId) rows = rows.filter((item) => item.designationId === filters.designationId);
  if (filters.cycleId) rows = rows.filter((item) => item.cycleId === filters.cycleId);
  if (filters.managerId) rows = rows.filter((item) => item.managerId === filters.managerId);
  if (filters.from) rows = rows.filter((item) => cycles.docs.find((doc) => doc.id === item.cycleId)?.data()?.periodEnd >= filters.from!);
  if (filters.to) rows = rows.filter((item) => cycles.docs.find((doc) => doc.id === item.cycleId)?.data()?.periodStart <= filters.to!);
  const ids = new Set(rows.map((item) => `${item.cycleId}:${item.employeeId}`));
  const goalRows = goals.docs.map((doc) => goalView(doc.id, doc.data())).filter((item) => ids.has(`${item.cycleId}:${item.employeeId}`));
  const body = {
    reviews: rows,
    goals: goalRows,
    plans: plans.docs.map((doc) => planView(doc.id, doc.data())).filter((item) => rows.some((review) => review.employeeId === item.employeeId)),
    training: training.docs.map((doc) => trainingView(doc.id, doc.data())).filter((item) => rows.some((review) => review.employeeId === item.employeeId)),
    pending: rows.filter((item) => item.hrStatus !== "finalized" && item.hrStatus !== "rejected"),
  };
  if (filters.format === "csv") {
    const header = ["Employee", "Department", "Cycle", "Self", "Manager", "HR", "Score", "Rating"].map(csvCell).join(",");
    const lines = rows.map((item) => [item.employeeName, item.departmentName, item.cycleName, item.selfStatus, item.managerStatus, item.hrStatus, item.overallScore ?? "", item.finalRatingLabel].map(csvCell).join(","));
    return { csv: `\uFEFF${[header, ...lines].join("\n")}`, ...body };
  }
  return body;
}
