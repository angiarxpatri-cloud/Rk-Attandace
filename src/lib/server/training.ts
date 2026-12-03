import "server-only";
import { randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { jsPDF } from "jspdf";
import { HR_ROLES, type SessionUser } from "@/types";
import { csvCell } from "@/lib/assets";
import {
  STANDARD_TRAINING_CATEGORIES, attemptAllowed, audienceAllows, canSelfEnroll, certificateReady, completionPercent, gradeObjective, isOverdue, meetsPassingScore, orderQuestions, prerequisitesMet, publishedLessonIds, scorePercent, type TrainingQuestion,
} from "@/lib/training";
import { companyToday } from "@/lib/time";
import { adminDb } from "@/lib/firebase/admin";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso } from "@/lib/server/mappers";
import { notifyUser } from "@/lib/server/notify";
import { rateLimit } from "@/lib/server/rate-limit";
import { getSettings } from "@/lib/server/settings";
import { assertDocument, assertImage, signedReadUrl, uploadPrivate } from "@/lib/server/storage";

const HR = new Set(HR_ROLES);
const ACTIVE = new Set(["enrolled", "in_progress", "completed"]);

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function isHr(actor: SessionUser) {
  return HR.has(actor.role);
}

function requireHr(actor: SessionUser) {
  if (!isHr(actor)) throw new ApiError(403, "Only HR can manage training.");
}

async function record(actor: SessionUser, action: string, entity: string, entityId: string, summary: string, before?: Record<string, unknown> | null, after?: Record<string, unknown> | null) {
  await adminDb().collection("trainingActivities").add({ summary, action, entity, entityId, actorUid: actor.uid, actorName: actor.displayName, createdAt: FieldValue.serverTimestamp() }).catch(() => undefined);
  await audit(actor, { action, entity, entityId, summary, module: "training", before, after }).catch(() => undefined);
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

async function today() {
  const settings = await getSettings();
  return companyToday(settings.timezone || "Asia/Kolkata");
}

async function userIdFor(employeeId: string) {
  if (!employeeId) return "";
  const snap = await adminDb().collection("users").where("employeeId", "==", employeeId).limit(1).get();
  return snap.docs[0]?.id ?? "";
}

function nullableNumber(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function strings(value: unknown) {
  return Array.isArray(value) ? value.map((item) => text(item)).filter(Boolean) : [];
}

export async function trainingSettings() {
  const snap = await adminDb().collection("trainingSettings").doc("current").get();
  return { reminderDays: Number.isInteger(snap.data()?.reminderDays) ? Number(snap.data()?.reminderDays) : null };
}

export async function saveTrainingSettings(actor: SessionUser, input: { reminderDays: number | null }) {
  requireHr(actor);
  await adminDb().collection("trainingSettings").doc("current").set({ reminderDays: input.reminderDays, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await record(actor, "training.settings", "trainingSettings", "current", "Updated training reminder settings.");
  return trainingSettings();
}

export async function listCategories(activeOnly = false) {
  const snap = await adminDb().collection("trainingCategories").get();
  let items = snap.docs.map((doc) => ({ id: doc.id, name: text(doc.data().name), status: text(doc.data().status || "active") }));
  if (activeOnly) items = items.filter((item) => item.status === "active");
  return { items: items.sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function saveCategory(actor: SessionUser, id: string | null, input: { name: string; status: string }) {
  requireHr(actor);
  const nameLower = input.name.trim().toLowerCase();
  const dup = await adminDb().collection("trainingCategories").where("nameLower", "==", nameLower).get();
  if (dup.docs.some((doc) => doc.id !== id)) throw new ApiError(409, "A training category with this name already exists.");
  const ref = id ? adminDb().collection("trainingCategories").doc(id) : adminDb().collection("trainingCategories").doc();
  if (id && !(await ref.get()).exists) throw new ApiError(404, "Category was not found.");
  await ref.set({ name: input.name.trim(), nameLower, status: input.status, updatedAt: FieldValue.serverTimestamp(), createdAt: FieldValue.serverTimestamp() }, { merge: true });
  await record(actor, "training.category", "trainingCategories", ref.id, `${id ? "Updated" : "Added"} training category ${input.name}.`);
  return { id: ref.id, name: input.name.trim(), status: input.status };
}

export async function addStandardCategories(actor: SessionUser) {
  requireHr(actor);
  const existing = await adminDb().collection("trainingCategories").get();
  const names = new Set(existing.docs.map((doc) => text(doc.data().nameLower)));
  let added = 0;
  for (const name of STANDARD_TRAINING_CATEGORIES) {
    if (names.has(name.toLowerCase())) continue;
    await adminDb().collection("trainingCategories").add({ name, nameLower: name.toLowerCase(), status: "active", createdAt: FieldValue.serverTimestamp() });
    added += 1;
  }
  await record(actor, "training.category.defaults", "trainingCategories", "defaults", `Added ${added} standard training categories.`);
  return listCategories();
}

type Lesson = { id: string; title: string; kind: string; body: string; externalUrl: string; fileId: string; durationSeconds: number | null; published: boolean };
type Module = { id: string; title: string; summary: string; published: boolean; lessons: Lesson[] };

function lessonsOf(value: unknown): Lesson[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => ({
    id: text(item.id), title: text(item.title), kind: text(item.kind || "text"), body: text(item.body), externalUrl: text(item.externalUrl),
    fileId: text(item.fileId), durationSeconds: nullableNumber(item.durationSeconds), published: item.published !== false,
  }));
}

function modulesOf(data: FirebaseFirestore.DocumentData): Module[] {
  const rows = Array.isArray(data.modules) ? data.modules : [];
  return rows.map((item) => ({ id: text(item.id), title: text(item.title), summary: text(item.summary), published: item.published !== false, lessons: lessonsOf(item.lessons) }));
}

function courseCore(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id, code: text(data.code), title: text(data.title), description: text(data.description), categoryId: text(data.categoryId), categoryName: text(data.categoryName),
    objectives: text(data.objectives), instructorEmployeeId: text(data.instructorEmployeeId), instructorName: text(data.instructorName),
    durationMinutes: nullableNumber(data.durationMinutes), difficulty: text(data.difficulty), language: text(data.language),
    departmentIds: strings(data.departmentIds), designationIds: strings(data.designationIds), prerequisiteIds: strings(data.prerequisiteIds),
    startDate: text(data.startDate), endDate: text(data.endDate), enrollmentDeadline: text(data.enrollmentDeadline),
    selfEnrollment: data.selfEnrollment === true, certificateEligible: data.certificateEligible === true, showScoreOnCertificate: data.showScoreOnCertificate === true,
    signatory: text(data.signatory), status: text(data.status || "draft"), createdOn: text(data.createdOn), createdAt: iso(data.createdAt),
  };
}

function visibleModules(modules: Module[], includeUnpublished: boolean) {
  return modules.flatMap((item) => {
    if (!includeUnpublished && !item.published) return [];
    const lessons = item.lessons.filter((lesson) => includeUnpublished || lesson.published);
    return [{ ...item, lessons }];
  });
}

async function loadCourse(id: string) {
  const snap = await adminDb().collection("trainingCourses").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Course was not found.");
  return snap;
}

async function employeeProfile(employeeId: string) {
  const snap = await adminDb().collection("employees").doc(employeeId).get();
  if (!snap.exists) throw new ApiError(404, "Employee was not found.");
  return snap;
}

export async function listCourses(actor: SessionUser) {
  const snap = await adminDb().collection("trainingCourses").get();
  const items = snap.docs.map((doc) => courseCore(doc.id, doc.data()));
  if (isHr(actor)) return { items: items.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")) };
  if (!actor.employeeId) throw new ApiError(403, "You cannot browse courses.");
  const employee = await employeeProfile(actor.employeeId);
  const profile = { departmentId: text(employee.data()?.departmentId), designationId: text(employee.data()?.designationId), status: text(employee.data()?.status) };
  return { items: items.filter((item) => item.status === "published" && audienceAllows(item, profile)) };
}

export async function getCourse(actor: SessionUser, id: string) {
  const snap = await loadCourse(id);
  const data = snap.data() ?? {};
  const modules = modulesOf(data);
  if (!isHr(actor)) {
    if (text(data.status) !== "published") throw new ApiError(403, "This course is not published.");
    if (!actor.employeeId) throw new ApiError(403, "You cannot open this course.");
    const employee = await employeeProfile(actor.employeeId);
    const profile = { departmentId: text(employee.data()?.departmentId), designationId: text(employee.data()?.designationId) };
    const enrolled = await adminDb().collection("trainingEnrollments").where("employeeId", "==", actor.employeeId).get();
    const owns = enrolled.docs.some((doc) => text(doc.data().courseId) === id && text(doc.data().status) !== "withdrawn");
    if (!owns && !audienceAllows(courseCore(id, data), profile)) throw new ApiError(403, "This course is not available to you.");
  }
  const assessments = await adminDb().collection("trainingAssessments").where("courseId", "==", id).get();
  return {
    course: { ...courseCore(id, data), modules: visibleModules(modules, isHr(actor)), lessonCount: publishedLessonIds(modules).length },
    assessments: assessments.docs.map((doc) => ({
      id: doc.id, title: text(doc.data().title), status: text(doc.data().status || "draft"), passingScore: nullableNumber(doc.data().passingScore),
      attemptLimit: nullableNumber(doc.data().attemptLimit), timeLimitMinutes: nullableNumber(doc.data().timeLimitMinutes), questionCount: Array.isArray(doc.data().questions) ? doc.data().questions.length : 0,
      ...(isHr(actor) ? { questions: questionsOf(doc.data().questions), revealAnswers: doc.data().revealAnswers === true, randomize: doc.data().randomize === true } : {}),
    })),
  };
}

type CourseInput = {
  title: string; description: string; categoryId: string; objectives: string; instructorEmployeeId: string; instructorName: string;
  durationMinutes: number | null; difficulty: string; language: string; departmentIds: string[]; designationIds: string[]; prerequisiteIds: string[];
  startDate: string; endDate: string; enrollmentDeadline: string; selfEnrollment: boolean; certificateEligible: boolean; showScoreOnCertificate: boolean;
  signatory: string; clientRequestId: string;
};

export async function saveCourse(actor: SessionUser, id: string | null, input: CourseInput) {
  requireHr(actor);
  rateLimit(`training:${actor.uid}`, 20, 10 * 60_000);
  if (!id && input.clientRequestId) {
    const existing = await adminDb().collection("trainingCourses").where("clientRequestId", "==", input.clientRequestId).limit(1).get();
    if (!existing.empty) return courseCore(existing.docs[0].id, existing.docs[0].data() ?? {});
  }
  let categoryName = "";
  if (input.categoryId) {
    const category = await adminDb().collection("trainingCategories").doc(input.categoryId).get();
    if (!category.exists || text(category.data()?.status) !== "active") throw new ApiError(400, "Choose an active training category.");
    categoryName = text(category.data()?.name);
  }
  if (input.prerequisiteIds.includes(id || "")) throw new ApiError(400, "A course cannot be its own prerequisite.");
  const ref = id ? adminDb().collection("trainingCourses").doc(id) : adminDb().collection("trainingCourses").doc();
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Course was not found.");
  const payload: Record<string, unknown> = {
    ...input, title: input.title.trim(), categoryName, status: text(current?.data()?.status) || "draft",
    modules: current?.data()?.modules ?? [], code: text(current?.data()?.code) || await nextCode("trainingCourse", "CRS"),
    createdOn: text(current?.data()?.createdOn) || await today(), updatedAt: FieldValue.serverTimestamp(),
  };
  if (!current?.exists) payload.createdAt = FieldValue.serverTimestamp();
  await ref.set(payload, { merge: true });
  await record(actor, id ? "training.course.update" : "training.course.create", "trainingCourses", ref.id, `${id ? "Updated" : "Created"} course ${input.title}.`);
  return courseCore(ref.id, (await ref.get()).data() ?? {});
}

export async function setCourseStatus(actor: SessionUser, id: string, status: string) {
  requireHr(actor);
  const snap = await loadCourse(id);
  if (status === "published" && publishedLessonIds(modulesOf(snap.data() ?? {})).length === 0) throw new ApiError(400, "Add at least one published lesson before publishing the course.");
  await snap.ref.update({ status, updatedAt: FieldValue.serverTimestamp() });
  if (status === "published") {
    const course = courseCore(id, snap.data() ?? {});
    const employees = await adminDb().collection("employees").where("status", "==", "active").get();
    const matches = employees.docs.filter((doc) => audienceAllows(course, { departmentId: text(doc.data().departmentId), designationId: text(doc.data().designationId) }));
    if (course.departmentIds.length || course.designationIds.length) {
      for (const employee of matches) {
        await notifyUser(await userIdFor(employee.id), { title: "Training course published", body: `${course.title} is now published.`, type: "training", href: "/employee/training", dedupeKey: `training:${id}:published:${employee.id}` });
      }
    }
  }
  await record(actor, "training.course.status", "trainingCourses", id, `Set ${text(snap.data()?.code)} to ${status}.`, { status: text(snap.data()?.status) }, { status });
  return { id, status };
}

export async function duplicateCourse(actor: SessionUser, id: string) {
  requireHr(actor);
  const snap = await loadCourse(id);
  const data = snap.data() ?? {};
  const modules = modulesOf(data).map((item) => ({ ...item, id: randomUUID(), lessons: item.lessons.map((lesson) => ({ ...lesson, id: randomUUID(), fileId: "" })) }));
  const ref = adminDb().collection("trainingCourses").doc();
  await ref.set({
    ...data, modules, status: "draft", thumbnailPath: "", code: await nextCode("trainingCourse", "CRS"),
    title: `${text(data.title)} copy`, clientRequestId: randomUUID(), createdOn: await today(), createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  });
  await record(actor, "training.course.duplicate", "trainingCourses", ref.id, `Duplicated ${text(data.code)} as a draft. Files were not copied.`);
  return courseCore(ref.id, (await ref.get()).data() ?? {});
}

function assertHttps(url: string) {
  if (!url) return "";
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new ApiError(400, "Enter a valid https link."); }
  if (parsed.protocol !== "https:") throw new ApiError(400, "External learning links must use https.");
  return parsed.toString();
}

export async function saveModule(actor: SessionUser, courseId: string, input: { id: string; title: string; summary: string; published: boolean }) {
  requireHr(actor);
  const snap = await loadCourse(courseId);
  const modules = modulesOf(snap.data() ?? {});
  const id = input.id || randomUUID();
  const index = modules.findIndex((item) => item.id === id);
  const next = { id, title: input.title.trim(), summary: input.summary, published: input.published, lessons: index >= 0 ? modules[index].lessons : [] };
  if (index >= 0) modules[index] = next;
  else modules.push(next);
  await snap.ref.update({ modules, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "training.module", "trainingCourses", courseId, `${input.id ? "Updated" : "Added"} module ${input.title}.`);
  return { id };
}

export async function deleteModule(actor: SessionUser, courseId: string, moduleId: string) {
  requireHr(actor);
  const snap = await loadCourse(courseId);
  if (text(snap.data()?.status) !== "draft") throw new ApiError(409, "Unpublish the course before deleting a module.");
  const modules = modulesOf(snap.data() ?? {}).filter((item) => item.id !== moduleId);
  await snap.ref.update({ modules, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "training.module.delete", "trainingCourses", courseId, "Deleted a module from a draft course.");
  return { id: moduleId };
}

export async function saveLesson(actor: SessionUser, courseId: string, input: { id: string; moduleId: string; title: string; kind: string; body: string; externalUrl: string; durationSeconds: number | null; published: boolean }) {
  requireHr(actor);
  const snap = await loadCourse(courseId);
  const modules = modulesOf(snap.data() ?? {});
  const section = modules.find((item) => item.id === input.moduleId);
  if (!section) throw new ApiError(404, "Module was not found.");
  const externalUrl = input.kind === "link" || (input.kind === "video" && input.externalUrl) ? assertHttps(input.externalUrl) : "";
  const id = input.id || randomUUID();
  const index = section.lessons.findIndex((item) => item.id === id);
  const current = index >= 0 ? section.lessons[index] : null;
  const lesson: Lesson = { id, title: input.title.trim(), kind: input.kind, body: input.body, externalUrl, fileId: current?.fileId ?? "", durationSeconds: input.durationSeconds, published: input.published };
  if (index >= 0) section.lessons[index] = lesson;
  else section.lessons.push(lesson);
  await snap.ref.update({ modules, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "training.lesson", "trainingCourses", courseId, `${input.id ? "Updated" : "Added"} lesson ${input.title}.`);
  return { id };
}

export async function deleteLesson(actor: SessionUser, courseId: string, lessonId: string) {
  requireHr(actor);
  const snap = await loadCourse(courseId);
  if (text(snap.data()?.status) !== "draft") throw new ApiError(409, "Unpublish the course before deleting a lesson.");
  const modules = modulesOf(snap.data() ?? {}).map((item) => ({ ...item, lessons: item.lessons.filter((lesson) => lesson.id !== lessonId) }));
  await snap.ref.update({ modules, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "training.lesson.delete", "trainingCourses", courseId, "Deleted a lesson from a draft course.");
  return { id: lessonId };
}

function assertVideo(buffer: Buffer) {
  if (buffer.length < 32) throw new ApiError(400, "The video looks empty.");
  if (buffer.length > 20_000_000) throw new ApiError(400, "Video must be smaller than 20 MB.");
  const mp4 = buffer.subarray(4, 8).toString() === "ftyp";
  const webm = buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  if (!mp4 && !webm) throw new ApiError(400, "Upload an MP4 or WebM video.");
  return mp4 ? "video/mp4" : "video/webm";
}

export async function uploadLessonFile(actor: SessionUser, courseId: string, lessonId: string, file: { buffer: Buffer; contentType: string; name: string }) {
  requireHr(actor);
  const snap = await loadCourse(courseId);
  const modules = modulesOf(snap.data() ?? {});
  const lesson = modules.flatMap((item) => item.lessons).find((item) => item.id === lessonId);
  if (!lesson) throw new ApiError(404, "Lesson was not found.");
  const contentType = lesson.kind === "video" ? assertVideo(file.buffer) : lesson.kind === "image" ? (assertImage(file.buffer, file.contentType), file.contentType === "image/jpg" ? "image/jpeg" : file.contentType) : assertDocument(file.buffer, file.contentType);
  const path = `training/${courseId}/${randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 80) || "file"}`;
  await uploadPrivate(path, file.buffer, contentType);
  const ref = adminDb().collection("trainingFiles").doc();
  await ref.set({ courseId, lessonId, path, name: file.name.slice(0, 160), contentType, uploadedBy: actor.uid, createdAt: FieldValue.serverTimestamp() });
  const next = modules.map((item) => ({ ...item, lessons: item.lessons.map((row) => row.id === lessonId ? { ...row, fileId: ref.id } : row) }));
  await snap.ref.update({ modules: next, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "training.file", "trainingFiles", ref.id, `Uploaded material for ${lesson.title}.`);
  return { id: ref.id };
}

export async function uploadThumbnail(actor: SessionUser, courseId: string, file: { buffer: Buffer; contentType: string; name: string }) {
  requireHr(actor);
  const snap = await loadCourse(courseId);
  assertImage(file.buffer, file.contentType);
  const contentType = file.contentType === "image/jpg" ? "image/jpeg" : file.contentType;
  const path = `training/${courseId}/thumbnail-${randomUUID()}`;
  await uploadPrivate(path, file.buffer, contentType);
  await snap.ref.update({ thumbnailPath: path, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "training.thumbnail", "trainingCourses", courseId, "Updated the course thumbnail.");
  return { id: courseId };
}

export async function openTrainingFile(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("trainingFiles").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Learning material was not found.");
  const course = await loadCourse(text(snap.data()?.courseId));
  if (!isHr(actor)) {
    if (text(course.data()?.status) !== "published") throw new ApiError(403, "This material is not published.");
    if (!actor.employeeId) throw new ApiError(403, "You cannot open this material.");
    const enrolled = await adminDb().collection("trainingEnrollments").where("employeeId", "==", actor.employeeId).get();
    const owns = enrolled.docs.some((doc) => text(doc.data().courseId) === course.id && text(doc.data().status) !== "withdrawn");
    if (!owns) throw new ApiError(403, "Enroll in the course before opening this material.");
  }
  return { url: await signedReadUrl(text(snap.data()?.path)), name: text(snap.data()?.name), contentType: text(snap.data()?.contentType) };
}

function enrollmentView(id: string, data: FirebaseFirestore.DocumentData, lessonIds: string[], todayValue: string) {
  const completed = strings(data.completedLessonIds);
  const percent = completionPercent(completed, lessonIds);
  const status = text(data.status || "enrolled");
  return {
    id, code: text(data.code), courseId: text(data.courseId), courseTitle: text(data.courseTitle), employeeId: text(data.employeeId), employeeName: text(data.employeeName),
    departmentId: text(data.departmentId), departmentName: text(data.departmentName), mandatory: data.mandatory === true, dueDate: text(data.dueDate),
    status, percent, completedLessonIds: completed, positions: data.positions && typeof data.positions === "object" ? data.positions : {},
    overdue: isOverdue(text(data.dueDate), status, todayValue), completedAt: text(data.completedAt), createdOn: text(data.createdOn), createdAt: iso(data.createdAt),
  };
}

async function lessonIdsFor(courseId: string) {
  const course = await loadCourse(courseId);
  return { course, ids: publishedLessonIds(modulesOf(course.data() ?? {})) };
}

export async function enrollEmployees(actor: SessionUser, input: { courseId: string; employeeIds: string[]; departmentId: string; designationId: string; dueDate: string; mandatory: boolean; clientRequestId: string }) {
  requireHr(actor);
  const { course, ids } = await lessonIdsFor(input.courseId);
  if (text(course.data()?.status) === "archived") throw new ApiError(409, "Archived courses cannot take new enrollments.");
  const existing = await adminDb().collection("trainingEnrollments").where("courseId", "==", input.courseId).get();
  const prior = existing.docs.find((doc) => text(doc.data().clientRequestId) === input.clientRequestId);
  if (prior) return { enrolled: 0, skippedDuplicate: 0, skippedPrerequisite: 0, alreadyApplied: true };
  let targets = input.employeeIds;
  if (input.departmentId || input.designationId) {
    const employees = await adminDb().collection("employees").where("status", "==", "active").get();
    targets = employees.docs.filter((doc) => (!input.departmentId || text(doc.data().departmentId) === input.departmentId) && (!input.designationId || text(doc.data().designationId) === input.designationId)).map((doc) => doc.id);
  }
  const active = new Set(existing.docs.filter((doc) => ACTIVE.has(text(doc.data().status))).map((doc) => text(doc.data().employeeId)));
  const completedCourses = await adminDb().collection("trainingEnrollments").where("status", "==", "completed").get();
  let enrolled = 0;
  let skippedDuplicate = 0;
  let skippedPrerequisite = 0;
  const prerequisites = strings(course.data()?.prerequisiteIds);
  for (const employeeId of [...new Set(targets)].slice(0, 200)) {
    if (active.has(employeeId)) { skippedDuplicate += 1; continue; }
    const done = completedCourses.docs.filter((doc) => text(doc.data().employeeId) === employeeId).map((doc) => text(doc.data().courseId));
    if (!prerequisitesMet(prerequisites, done)) { skippedPrerequisite += 1; continue; }
    const employee = await adminDb().collection("employees").doc(employeeId).get();
    if (!employee.exists || text(employee.data()?.status) !== "active") continue;
    const departmentId = text(employee.data()?.departmentId);
    const department = departmentId ? await adminDb().collection("departments").doc(departmentId).get() : null;
    const ref = adminDb().collection("trainingEnrollments").doc();
    await ref.set({
      code: await nextCode("trainingEnrollment", "ENR"), courseId: input.courseId, courseTitle: text(course.data()?.title), employeeId, employeeName: text(employee.data()?.fullName),
      employeeCode: text(employee.data()?.employeeCode), departmentId, departmentName: text(department?.data()?.name), designationId: text(employee.data()?.designationId),
      assignedBy: actor.uid, source: "hr", mandatory: input.mandatory, dueDate: input.dueDate, status: "enrolled", completedLessonIds: [], positions: {},
      percent: completionPercent([], ids), clientRequestId: enrolled === 0 ? input.clientRequestId : "", createdOn: await today(), createdAt: FieldValue.serverTimestamp(),
    });
    active.add(employeeId);
    enrolled += 1;
    await notifyUser(await userIdFor(employeeId), { title: input.mandatory ? "Mandatory training assigned" : "Training enrollment", body: `${text(course.data()?.title)} is on your learning list.`, type: "training", href: `/employee/training/${ref.id}`, dedupeKey: `training:${input.courseId}:enroll:${employeeId}` });
  }
  await record(actor, "training.enroll", "trainingEnrollments", input.courseId, `Enrolled ${enrolled} employees in ${text(course.data()?.code)}.`);
  return { enrolled, skippedDuplicate, skippedPrerequisite, alreadyApplied: false };
}

export async function selfEnroll(actor: SessionUser, courseId: string, clientRequestId: string) {
  if (!actor.employeeId) throw new ApiError(400, "This login is not linked to an employee.");
  const employee = await employeeProfile(actor.employeeId);
  const course = await loadCourse(courseId);
  const profile = { departmentId: text(employee.data()?.departmentId), designationId: text(employee.data()?.designationId), status: text(employee.data()?.status) };
  if (!canSelfEnroll({ ...courseCore(courseId, course.data() ?? {}), status: text(course.data()?.status) }, profile)) throw new ApiError(403, "Self-enrollment is not open for this course.");
  const deadline = text(course.data()?.enrollmentDeadline);
  if (deadline && deadline < await today()) throw new ApiError(409, "The enrollment deadline has passed.");
  const existing = await adminDb().collection("trainingEnrollments").where("employeeId", "==", actor.employeeId).get();
  const same = existing.docs.find((doc) => text(doc.data().courseId) === courseId && ACTIVE.has(text(doc.data().status)));
  if (same) return enrollmentView(same.id, same.data() ?? {}, publishedLessonIds(modulesOf(course.data() ?? {})), await today());
  const done = existing.docs.filter((doc) => text(doc.data().status) === "completed").map((doc) => text(doc.data().courseId));
  if (!prerequisitesMet(strings(course.data()?.prerequisiteIds), done)) throw new ApiError(409, "Complete the prerequisite courses before enrolling.");
  const department = profile.departmentId ? await adminDb().collection("departments").doc(profile.departmentId).get() : null;
  const ref = adminDb().collection("trainingEnrollments").doc();
  await ref.set({
    code: await nextCode("trainingEnrollment", "ENR"), courseId, courseTitle: text(course.data()?.title), employeeId: actor.employeeId, employeeName: text(employee.data()?.fullName),
    employeeCode: text(employee.data()?.employeeCode), departmentId: profile.departmentId, departmentName: text(department?.data()?.name), designationId: profile.designationId,
    assignedBy: actor.uid, source: "self", mandatory: false, dueDate: "", status: "enrolled", completedLessonIds: [], positions: {}, percent: 0,
    clientRequestId, createdOn: await today(), createdAt: FieldValue.serverTimestamp(),
  });
  await record(actor, "training.enroll.self", "trainingEnrollments", ref.id, `Self-enrolled in ${text(course.data()?.code)}.`);
  return enrollmentView(ref.id, (await ref.get()).data() ?? {}, publishedLessonIds(modulesOf(course.data() ?? {})), await today());
}

export async function myLearning(actor: SessionUser) {
  if (!actor.employeeId) throw new ApiError(404, "No employee profile is linked to this login.");
  const [enrollments, courses, certificates, todayValue] = await Promise.all([
    adminDb().collection("trainingEnrollments").where("employeeId", "==", actor.employeeId).get(),
    adminDb().collection("trainingCourses").get(),
    adminDb().collection("trainingCertificates").where("employeeId", "==", actor.employeeId).get(),
    today(),
  ]);
  const byCourse = new Map(courses.docs.map((doc) => [doc.id, doc]));
  const items = enrollments.docs.map((doc) => {
    const course = byCourse.get(text(doc.data().courseId));
    return enrollmentView(doc.id, doc.data() ?? {}, course ? publishedLessonIds(modulesOf(course.data() ?? {})) : [], todayValue);
  });
  const enrolledIds = new Set(items.filter((item) => item.status !== "withdrawn").map((item) => item.courseId));
  const employee = await employeeProfile(actor.employeeId);
  const profile = { departmentId: text(employee.data()?.departmentId), designationId: text(employee.data()?.designationId), status: text(employee.data()?.status) };
  const available = courses.docs.flatMap((doc) => {
    const course = courseCore(doc.id, doc.data() ?? {});
    if (enrolledIds.has(doc.id) || !canSelfEnroll({ ...course, status: text(doc.data()?.status) }, profile)) return [];
    return [{ ...course, lessonCount: publishedLessonIds(modulesOf(doc.data() ?? {})).length }];
  });
  return {
    items, available,
    certificates: certificates.docs.map((doc) => ({ id: doc.id, code: text(doc.data().code), courseTitle: text(doc.data().courseTitle), issuedOn: text(doc.data().issuedOn) })),
  };
}

export async function getEnrollment(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("trainingEnrollments").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Enrollment was not found.");
  if (!isHr(actor) && actor.employeeId !== text(snap.data()?.employeeId)) throw new ApiError(403, "You cannot open this learning record.");
  const course = await loadCourse(text(snap.data()?.courseId));
  const view = enrollmentView(id, snap.data() ?? {}, publishedLessonIds(modulesOf(course.data() ?? {})), await today());
  const assessments = await adminDb().collection("trainingAssessments").where("courseId", "==", course.id).get();
  return {
    enrollment: view,
    course: { ...courseCore(course.id, course.data() ?? {}), modules: visibleModules(modulesOf(course.data() ?? {}), false) },
    assessments: assessments.docs.filter((doc) => isHr(actor) || text(doc.data().status) === "published").map((doc) => ({
      id: doc.id, title: text(doc.data().title), status: text(doc.data().status || "draft"), passingScore: nullableNumber(doc.data().passingScore),
      attemptLimit: nullableNumber(doc.data().attemptLimit), timeLimitMinutes: nullableNumber(doc.data().timeLimitMinutes),
      questionCount: Array.isArray(doc.data().questions) ? doc.data().questions.length : 0,
    })),
  };
}

export async function completeLesson(actor: SessionUser, enrollmentId: string, lessonId: string) {
  if (!actor.employeeId) throw new ApiError(403, "You cannot update this learning record.");
  const ref = adminDb().collection("trainingEnrollments").doc(enrollmentId);
  const result = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ApiError(404, "Enrollment was not found.");
    if (text(snap.data()?.employeeId) !== actor.employeeId) throw new ApiError(403, "You can update only your own learning record.");
    if (text(snap.data()?.status) === "withdrawn") throw new ApiError(409, "This enrollment is closed.");
    const course = await tx.get(adminDb().collection("trainingCourses").doc(text(snap.data()?.courseId)));
    const ids = publishedLessonIds(modulesOf(course.data() ?? {}));
    if (!ids.includes(lessonId)) throw new ApiError(404, "That lesson is not part of the published course.");
    const completed = strings(snap.data()?.completedLessonIds);
    if (completed.includes(lessonId)) return { percent: completionPercent(completed, ids), already: true, status: text(snap.data()?.status), courseTitle: text(course.data()?.title) };
    completed.push(lessonId);
    const percent = completionPercent(completed, ids);
    const status = percent === 100 ? "completed" : "in_progress";
    const now = new Date().toISOString();
    tx.update(ref, {
      completedLessonIds: completed, percent, status, lastAccessAt: now, firstAccessAt: text(snap.data()?.firstAccessAt) || now,
      completedAt: status === "completed" ? now : "", updatedAt: FieldValue.serverTimestamp(),
    });
    return { percent, already: false, status, courseTitle: text(course.data()?.title) };
  });
  if (!result.already && result.status === "completed") {
    await notifyUser(actor.uid, { title: "Course completed", body: `${result.courseTitle} is complete. A certificate is issued only when the course allows it and the requirements are met.`, type: "training", href: `/employee/training/${enrollmentId}`, dedupeKey: `training:${enrollmentId}:complete` });
  }
  await record(actor, "training.progress", "trainingEnrollments", enrollmentId, result.already ? "Lesson was already complete." : "Marked a lesson complete.");
  return result;
}

export async function savePosition(actor: SessionUser, enrollmentId: string, lessonId: string, seconds: number) {
  if (!actor.employeeId) throw new ApiError(403, "You cannot update this learning record.");
  const snap = await adminDb().collection("trainingEnrollments").doc(enrollmentId).get();
  if (!snap.exists || text(snap.data()?.employeeId) !== actor.employeeId) throw new ApiError(403, "You can update only your own learning record.");
  const positions = { ...(snap.data()?.positions ?? {}), [lessonId]: seconds };
  await snap.ref.update({ positions, lastAccessAt: new Date().toISOString(), updatedAt: FieldValue.serverTimestamp() });
  return { lessonId, seconds };
}

function questionsOf(value: unknown): TrainingQuestion[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => ({
    id: text(item.id), kind: text(item.kind) as TrainingQuestion["kind"], prompt: text(item.prompt),
    options: Array.isArray(item.options) ? (item.options as unknown[]).map((option) => ({ id: text((option as { id?: unknown }).id), text: text((option as { text?: unknown }).text) })) : [],
    correctOptionIds: strings(item.correctOptionIds), marks: Number(item.marks ?? 0),
  }));
}

function publicQuestion(question: TrainingQuestion) {
  return { id: question.id, kind: question.kind, prompt: question.prompt, options: question.options.map((option) => ({ id: option.id, text: option.text })), marks: question.marks };
}

export async function saveAssessment(actor: SessionUser, courseId: string, id: string | null, input: { title: string; passingScore: number | null; attemptLimit: number | null; timeLimitMinutes: number | null; randomize: boolean; revealAnswers: boolean; status: string; questions: TrainingQuestion[] }) {
  requireHr(actor);
  await loadCourse(courseId);
  if (input.status === "published" && input.questions.length === 0) throw new ApiError(400, "Add a question before publishing the assessment.");
  for (const question of input.questions) {
    if (question.kind !== "short" && question.correctOptionIds.length === 0) throw new ApiError(400, "Objective questions need a correct answer.");
    if (question.kind === "single" || question.kind === "true_false") {
      if (question.correctOptionIds.length !== 1) throw new ApiError(400, "Single-choice questions need one correct answer.");
    }
  }
  const questions = input.questions.map((question) => ({ ...question, id: question.id || randomUUID(), options: question.options.map((option) => ({ ...option, id: option.id || randomUUID() })) }));
  const normalized = questions.map((question) => ({ ...question, correctOptionIds: question.correctOptionIds.filter((optionId) => question.options.some((option) => option.id === optionId) || question.kind === "short") }));
  const ref = id ? adminDb().collection("trainingAssessments").doc(id) : adminDb().collection("trainingAssessments").doc();
  if (id && !(await ref.get()).exists) throw new ApiError(404, "Assessment was not found.");
  await ref.set({ courseId, title: input.title.trim(), passingScore: input.passingScore, attemptLimit: input.attemptLimit, timeLimitMinutes: input.timeLimitMinutes, randomize: input.randomize, revealAnswers: input.revealAnswers, status: input.status, questions: normalized, updatedAt: FieldValue.serverTimestamp(), createdAt: FieldValue.serverTimestamp() }, { merge: true });
  await record(actor, "training.assessment", "trainingAssessments", ref.id, `${id ? "Updated" : "Created"} assessment ${input.title}.`);
  return { id: ref.id, status: input.status };
}

export async function startAttempt(actor: SessionUser, assessmentId: string) {
  if (!actor.employeeId) throw new ApiError(403, "You cannot take this assessment.");
  const assessment = await adminDb().collection("trainingAssessments").doc(assessmentId).get();
  if (!assessment.exists || text(assessment.data()?.status) !== "published") throw new ApiError(404, "Assessment was not found.");
  const enrollment = await adminDb().collection("trainingEnrollments").where("employeeId", "==", actor.employeeId).get();
  const mine = enrollment.docs.find((doc) => text(doc.data().courseId) === text(assessment.data()?.courseId) && text(doc.data().status) !== "withdrawn");
  if (!mine) throw new ApiError(403, "Enroll in the course before taking the assessment.");
  const attempts = await adminDb().collection("trainingAttempts").where("enrollmentId", "==", mine.id).get();
  const open = attempts.docs.find((doc) => text(doc.data().assessmentId) === assessmentId && text(doc.data().status) === "in_progress");
  if (open) return attemptView(open.id, open.data() ?? {}, false);
  const used = attempts.docs.filter((doc) => text(doc.data().assessmentId) === assessmentId && text(doc.data().status) !== "in_progress").length;
  if (!attemptAllowed(nullableNumber(assessment.data()?.attemptLimit), used)) throw new ApiError(409, "The attempt limit for this assessment has been reached.");
  const questions = questionsOf(assessment.data()?.questions);
  const ref = adminDb().collection("trainingAttempts").doc();
  const order = orderQuestions(questions.map((question) => question.id), ref.id, assessment.data()?.randomize === true);
  await ref.set({
    assessmentId, enrollmentId: mine.id, employeeId: actor.employeeId, courseId: text(assessment.data()?.courseId), status: "in_progress",
    questionOrder: order, answers: {}, shortAnswers: {}, startedAt: new Date().toISOString(), createdAt: FieldValue.serverTimestamp(),
  });
  await record(actor, "training.attempt.start", "trainingAttempts", ref.id, "Started an assessment attempt.");
  return attemptView(ref.id, (await ref.get()).data() ?? {}, false);
}

function attemptView(id: string, data: FirebaseFirestore.DocumentData, reveal: boolean) {
  return {
    id, assessmentId: text(data.assessmentId), enrollmentId: text(data.enrollmentId), status: text(data.status), questionOrder: strings(data.questionOrder),
    answers: data.answers && typeof data.answers === "object" ? data.answers : {}, shortAnswers: data.shortAnswers && typeof data.shortAnswers === "object" ? data.shortAnswers : {},
    startedAt: text(data.startedAt), submittedAt: text(data.submittedAt), percent: nullableNumber(data.percent), pendingShort: data.pendingShort === true,
    reveal,
  };
}

export async function getAttempt(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("trainingAttempts").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Attempt was not found.");
  if (!isHr(actor) && actor.employeeId !== text(snap.data()?.employeeId)) throw new ApiError(403, "You cannot open this attempt.");
  const assessment = await adminDb().collection("trainingAssessments").doc(text(snap.data()?.assessmentId)).get();
  const reveal = isHr(actor) || (assessment.data()?.revealAnswers === true && text(snap.data()?.status) === "graded");
  const questions = questionsOf(assessment.data()?.questions);
  const order = strings(snap.data()?.questionOrder);
  const ordered = order.map((questionId) => questions.find((question) => question.id === questionId)).filter((question): question is TrainingQuestion => Boolean(question));
  return {
    attempt: attemptView(id, snap.data() ?? {}, reveal),
    timeLimitMinutes: nullableNumber(assessment.data()?.timeLimitMinutes),
    questions: ordered.map((question) => reveal ? question : publicQuestion(question)),
  };
}

export async function saveAttempt(actor: SessionUser, id: string, input: { answers: Record<string, string[]>; shortAnswers: Record<string, string> }) {
  const snap = await adminDb().collection("trainingAttempts").doc(id).get();
  if (!snap.exists || actor.employeeId !== text(snap.data()?.employeeId)) throw new ApiError(403, "You can save only your own attempt.");
  if (text(snap.data()?.status) !== "in_progress") throw new ApiError(409, "This attempt is already submitted.");
  await snap.ref.update({ answers: input.answers, shortAnswers: input.shortAnswers, updatedAt: FieldValue.serverTimestamp() });
  return { id };
}

export async function submitAttempt(actor: SessionUser, id: string) {
  if (!actor.employeeId) throw new ApiError(403, "You cannot submit this attempt.");
  const ref = adminDb().collection("trainingAttempts").doc(id);
  const result = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || text(snap.data()?.employeeId) !== actor.employeeId) throw new ApiError(403, "You can submit only your own attempt.");
    if (text(snap.data()?.status) !== "in_progress") throw new ApiError(409, "This attempt is already submitted.");
    const assessment = await tx.get(adminDb().collection("trainingAssessments").doc(text(snap.data()?.assessmentId)));
    const questions = questionsOf(assessment.data()?.questions);
    const limit = nullableNumber(assessment.data()?.timeLimitMinutes);
    const started = Date.parse(text(snap.data()?.startedAt));
    const expired = limit !== null && Number.isFinite(started) && Date.now() > started + limit * 60_000;
    const answers = (snap.data()?.answers ?? {}) as Record<string, string[]>;
    const graded = expired ? { earned: 0, possible: questions.reduce((sum, question) => sum + question.marks, 0), pendingShort: false } : gradeObjective(questions, answers);
    const status = expired ? "expired" : graded.pendingShort ? "pending_review" : "graded";
    const percent = status === "graded" ? scorePercent(graded.earned, graded.possible) : null;
    tx.update(ref, { status, earned: graded.earned, possible: graded.possible, percent, pendingShort: status === "pending_review", submittedAt: new Date().toISOString(), updatedAt: FieldValue.serverTimestamp() });
    return { status, percent, passingScore: nullableNumber(assessment.data()?.passingScore), title: text(assessment.data()?.title) };
  });
  if (result.percent !== null && result.passingScore !== null) {
    const passed = meetsPassingScore(result.percent, result.passingScore);
    await notifyUser(actor.uid, { title: passed ? "Assessment passed" : "Assessment failed", body: `${result.title} scored ${result.percent}%.`, type: "training", href: "/employee/training", dedupeKey: `training:${id}:${passed ? "pass" : "fail"}` });
  }
  await record(actor, "training.attempt.submit", "trainingAttempts", id, `Submitted an attempt as ${result.status}.`);
  return result;
}

export async function gradeShortAnswers(actor: SessionUser, id: string, awards: { questionId: string; marks: number }[]) {
  requireHr(actor);
  const snap = await adminDb().collection("trainingAttempts").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Attempt was not found.");
  if (text(snap.data()?.status) !== "pending_review") throw new ApiError(409, "This attempt is not waiting for review.");
  const assessment = await adminDb().collection("trainingAssessments").doc(text(snap.data()?.assessmentId)).get();
  const questions = questionsOf(assessment.data()?.questions).filter((question) => question.kind === "short");
  let extra = 0;
  for (const question of questions) {
    const award = awards.find((item) => item.questionId === question.id);
    if (!award) throw new ApiError(400, "Score every short answer.");
    if (award.marks > question.marks) throw new ApiError(400, "A short-answer score cannot exceed its marks.");
    extra += award.marks;
  }
  const earned = Number(snap.data()?.earned ?? 0) + extra;
  const possible = Number(snap.data()?.possible ?? 0);
  const percent = scorePercent(earned, possible);
  await snap.ref.update({ status: "graded", earned, percent, pendingShort: false, gradedBy: actor.uid, updatedAt: FieldValue.serverTimestamp() });
  const passingScore = nullableNumber(assessment.data()?.passingScore);
  if (percent !== null && passingScore !== null) {
    const passed = meetsPassingScore(percent, passingScore);
    await notifyUser(await userIdFor(text(snap.data()?.employeeId)), { title: passed ? "Assessment passed" : "Assessment failed", body: `${text(assessment.data()?.title)} scored ${percent}% after review.`, type: "training", href: "/employee/training", dedupeKey: `training:${id}:graded` });
  }
  await record(actor, "training.attempt.grade", "trainingAttempts", id, "Graded short answers.");
  return { id, percent };
}

async function assessmentsMet(courseId: string, enrollmentId: string) {
  const assessments = await adminDb().collection("trainingAssessments").where("courseId", "==", courseId).get();
  const attempts = await adminDb().collection("trainingAttempts").where("enrollmentId", "==", enrollmentId).get();
  for (const assessment of assessments.docs) {
    if (text(assessment.data().status) !== "published") continue;
    const passing = nullableNumber(assessment.data().passingScore);
    if (passing === null) continue;
    const graded = attempts.docs.filter((doc) => text(doc.data().assessmentId) === assessment.id && text(doc.data().status) === "graded");
    if (!graded.some((doc) => meetsPassingScore(nullableNumber(doc.data().percent), passing))) return false;
  }
  return true;
}

export async function issueCertificate(actor: SessionUser, enrollmentId: string) {
  const enrollment = await adminDb().collection("trainingEnrollments").doc(enrollmentId).get();
  if (!enrollment.exists) throw new ApiError(404, "Enrollment was not found.");
  if (!isHr(actor) && actor.employeeId !== text(enrollment.data()?.employeeId)) throw new ApiError(403, "You cannot issue this certificate.");
  const existing = await adminDb().collection("trainingCertificates").doc(enrollmentId).get();
  if (existing.exists) return { id: existing.id, code: text(existing.data()?.code), already: true };
  const course = await loadCourse(text(enrollment.data()?.courseId));
  const ids = publishedLessonIds(modulesOf(course.data() ?? {}));
  const percent = completionPercent(strings(enrollment.data()?.completedLessonIds), ids);
  const completed = await adminDb().collection("trainingEnrollments").where("employeeId", "==", text(enrollment.data()?.employeeId)).get();
  const done = completed.docs.filter((doc) => text(doc.data().status) === "completed").map((doc) => text(doc.data().courseId));
  const ready = certificateReady({
    enabled: course.data()?.certificateEligible === true, lessonPercent: percent, publishedLessons: ids.length,
    prerequisitesMet: prerequisitesMet(strings(course.data()?.prerequisiteIds), done), assessmentsMet: await assessmentsMet(course.id, enrollmentId),
  });
  if (!ready) throw new ApiError(409, "The course requirements for a certificate are not met.");
  const settings = await getSettings();
  const latest = await adminDb().collection("trainingAttempts").where("enrollmentId", "==", enrollmentId).get();
  const percents = latest.docs.map((doc) => nullableNumber(doc.data().percent)).filter((item): item is number => item !== null);
  const score = percents.length ? Math.max(...percents) : null;
  const payload = {
    code: await nextCode("trainingCertificate", "CRT"), enrollmentId, courseId: course.id, courseTitle: text(course.data()?.title),
    employeeId: text(enrollment.data()?.employeeId), employeeName: text(enrollment.data()?.employeeName), employeeCode: text(enrollment.data()?.employeeCode),
    companyName: settings.companyName, signatory: text(course.data()?.signatory), showScore: course.data()?.showScoreOnCertificate === true, score: course.data()?.showScoreOnCertificate === true ? score : null,
    issuedOn: await today(), createdAt: FieldValue.serverTimestamp(),
  };
  try {
    await adminDb().collection("trainingCertificates").doc(enrollmentId).create(payload);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code === "6" || code === "already-exists") return { id: enrollmentId, code: payload.code, already: true };
    throw error;
  }
  await notifyUser(await userIdFor(text(enrollment.data()?.employeeId)), { title: "Certificate issued", body: `${payload.courseTitle} certificate ${payload.code} is ready.`, type: "training", href: `/employee/training/${enrollmentId}`, dedupeKey: `training:${enrollmentId}:certificate` });
  await record(actor, "training.certificate", "trainingCertificates", enrollmentId, `Issued ${payload.code}.`);
  return { id: enrollmentId, code: payload.code, already: false };
}

export async function certificatePdf(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("trainingCertificates").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Certificate was not found.");
  if (!isHr(actor) && actor.employeeId !== text(snap.data()?.employeeId)) throw new ApiError(403, "You cannot download this certificate.");
  const data = snap.data() ?? {};
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setFontSize(18);
  doc.text(text(data.companyName) || "Company", 40, 64);
  doc.setFontSize(14);
  doc.text("Training completion record", 40, 96);
  doc.setFontSize(11);
  const lines = [
    `Certificate: ${text(data.code)}`,
    `Employee: ${text(data.employeeName)}`,
    `Employee ID: ${text(data.employeeCode) || "—"}`,
    `Course: ${text(data.courseTitle)}`,
    `Issued: ${text(data.issuedOn)}`,
    data.showScore === true ? `Assessment result: ${data.score ?? "—"}%` : "Assessment result: not included",
    `Signatory: ${text(data.signatory) || "Not recorded"}`,
    "",
    "This record was generated from the certificate stored at issue time.",
  ];
  lines.forEach((line, index) => doc.text(line, 40, 140 + index * 20));
  return { filename: `${text(data.code) || "certificate"}.pdf`, buffer: Buffer.from(doc.output("arraybuffer")) };
}

export async function saveSession(actor: SessionUser, id: string | null, input: { title: string; courseId: string; instructorName: string; date: string; startTime: string; endTime: string; location: string; meetingLink: string; capacity: number | null }) {
  requireHr(actor);
  if (input.endTime <= input.startTime) throw new ApiError(400, "The session end time must be after the start time.");
  if (input.meetingLink) assertHttps(input.meetingLink);
  if (input.courseId) await loadCourse(input.courseId);
  const ref = id ? adminDb().collection("trainingSessions").doc(id) : adminDb().collection("trainingSessions").doc();
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Session was not found.");
  await ref.set({
    ...input, meetingLink: input.meetingLink ? assertHttps(input.meetingLink) : "", status: text(current?.data()?.status) || "scheduled",
    participantIds: strings(current?.data()?.participantIds), attendance: Array.isArray(current?.data()?.attendance) ? current.data()?.attendance : [],
    code: text(current?.data()?.code) || await nextCode("trainingSession", "SES"), updatedAt: FieldValue.serverTimestamp(), createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, "training.session", "trainingSessions", ref.id, `${id ? "Updated" : "Scheduled"} session ${input.title}.`);
  return { id: ref.id };
}

function sessionView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id, code: text(data.code), title: text(data.title), courseId: text(data.courseId), instructorName: text(data.instructorName), date: text(data.date),
    startTime: text(data.startTime), endTime: text(data.endTime), location: text(data.location), meetingLink: text(data.meetingLink),
    capacity: nullableNumber(data.capacity), status: text(data.status || "scheduled"), participantIds: strings(data.participantIds),
    attendance: Array.isArray(data.attendance) ? data.attendance.map((item) => ({ employeeId: text(item.employeeId), status: text(item.status), recordedBy: text(item.recordedBy), recordedAt: text(item.recordedAt) })) : [],
  };
}

export async function listSessions(actor: SessionUser) {
  const snap = await adminDb().collection("trainingSessions").get();
  const items = snap.docs.map((doc) => sessionView(doc.id, doc.data()));
  if (isHr(actor)) return { items };
  return { items: items.filter((item) => item.status !== "cancelled" && actor.employeeId && item.participantIds.includes(actor.employeeId)) };
}

export async function cancelSession(actor: SessionUser, id: string) {
  requireHr(actor);
  const snap = await adminDb().collection("trainingSessions").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Session was not found.");
  await snap.ref.update({ status: "cancelled", updatedAt: FieldValue.serverTimestamp() });
  for (const employeeId of strings(snap.data()?.participantIds)) {
    await notifyUser(await userIdFor(employeeId), { title: "Training session cancelled", body: `${text(snap.data()?.title)} was cancelled.`, type: "training", href: "/employee/training", dedupeKey: `training:session:${id}:cancelled:${employeeId}` });
  }
  await record(actor, "training.session.cancel", "trainingSessions", id, `Cancelled ${text(snap.data()?.code)}.`);
  return { id, status: "cancelled" };
}

export async function registerSession(actor: SessionUser, id: string) {
  if (!actor.employeeId) throw new ApiError(403, "You cannot register for this session.");
  const snap = await adminDb().collection("trainingSessions").doc(id).get();
  if (!snap.exists || text(snap.data()?.status) !== "scheduled") throw new ApiError(409, "This session is not open.");
  const courseId = text(snap.data()?.courseId);
  if (courseId) {
    const enrolled = await adminDb().collection("trainingEnrollments").where("employeeId", "==", actor.employeeId).get();
    if (!enrolled.docs.some((doc) => text(doc.data().courseId) === courseId && text(doc.data().status) !== "withdrawn")) throw new ApiError(403, "Enroll in the related course before registering.");
  }
  const participants = strings(snap.data()?.participantIds);
  if (participants.includes(actor.employeeId)) return { id, registered: true };
  const capacity = nullableNumber(snap.data()?.capacity);
  if (capacity !== null && participants.length >= capacity) throw new ApiError(409, "This session is full.");
  participants.push(actor.employeeId);
  await snap.ref.update({ participantIds: participants, updatedAt: FieldValue.serverTimestamp() });
  await notifyUser(actor.uid, { title: "Session registration", body: `${text(snap.data()?.title)} is on your schedule.`, type: "training", href: "/employee/training", dedupeKey: `training:session:${id}:register:${actor.employeeId}` });
  await record(actor, "training.session.register", "trainingSessions", id, "Registered for a training session.");
  return { id, registered: true };
}

export async function recordAttendance(actor: SessionUser, id: string, input: { employeeId: string; status: string }) {
  requireHr(actor);
  const snap = await adminDb().collection("trainingSessions").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Session was not found.");
  if (!strings(snap.data()?.participantIds).includes(input.employeeId)) throw new ApiError(409, "Register the employee before recording attendance.");
  const attendance = (Array.isArray(snap.data()?.attendance) ? snap.data()?.attendance as { employeeId?: unknown; status?: unknown; recordedBy?: unknown; recordedByName?: unknown; recordedAt?: unknown }[] : []).filter((item) => text(item.employeeId) !== input.employeeId);
  attendance.push({ employeeId: input.employeeId, status: input.status, recordedBy: actor.uid, recordedByName: actor.displayName, recordedAt: new Date().toISOString() });
  await snap.ref.update({ attendance, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "training.session.attendance", "trainingSessions", id, `Recorded ${input.status} for one participant.`);
  return { id };
}

export async function trainingSummary(actor: SessionUser, filters: { from?: string; to?: string; departmentId?: string; employeeId?: string; courseId?: string; status?: string } = {}) {
  requireHr(actor);
  const [courses, enrollments, attempts, certificates, todayValue] = await Promise.all([
    adminDb().collection("trainingCourses").get(),
    adminDb().collection("trainingEnrollments").get(),
    adminDb().collection("trainingAttempts").get(),
    adminDb().collection("trainingCertificates").get(),
    today(),
  ]);
  const courseLessons = new Map(courses.docs.map((doc) => [doc.id, publishedLessonIds(modulesOf(doc.data() ?? {}))]));
  let rows = enrollments.docs.map((doc) => enrollmentView(doc.id, doc.data() ?? {}, courseLessons.get(text(doc.data().courseId)) ?? [], todayValue));
  if (filters.from) rows = rows.filter((item) => item.createdOn >= filters.from!);
  if (filters.to) rows = rows.filter((item) => item.createdOn <= filters.to!);
  if (filters.departmentId) rows = rows.filter((item) => item.departmentId === filters.departmentId);
  if (filters.employeeId) rows = rows.filter((item) => item.employeeId === filters.employeeId);
  if (filters.courseId) rows = rows.filter((item) => item.courseId === filters.courseId);
  if (filters.status) rows = rows.filter((item) => item.status === filters.status);
  const active = rows.filter((item) => item.status !== "withdrawn");
  const average = active.length ? Math.round(active.reduce((sum, item) => sum + item.percent, 0) / active.length) : null;
  const scores = attempts.docs.map((doc) => nullableNumber(doc.data().percent)).filter((item): item is number => item !== null);
  const months = new Map<string, { enrolled: number; completed: number }>();
  for (const row of active) {
    const month = (row.createdOn || "").slice(0, 7) || "Unknown";
    const current = months.get(month) ?? { enrolled: 0, completed: 0 };
    current.enrolled += 1;
    if (row.status === "completed" && row.completedAt.startsWith(month)) current.completed += 1;
    months.set(month, current);
  }
  const departments = new Map<string, { done: number; total: number }>();
  for (const row of active) {
    const name = row.departmentName || "No department";
    const current = departments.get(name) ?? { done: 0, total: 0 };
    current.total += 1;
    if (row.status === "completed") current.done += 1;
    departments.set(name, current);
  }
  const byCourse = new Map<string, number>();
  for (const row of active) byCourse.set(row.courseTitle || "Course", (byCourse.get(row.courseTitle || "Course") ?? 0) + 1);
  return {
    courses: courses.size,
    activeCourses: courses.docs.filter((doc) => text(doc.data().status) === "published").length,
    draftCourses: courses.docs.filter((doc) => text(doc.data().status) === "draft").length,
    publishedCourses: courses.docs.filter((doc) => text(doc.data().status) === "published").length,
    enrolled: active.length,
    learning: active.filter((item) => item.status === "in_progress").length,
    completed: active.filter((item) => item.status === "completed").length,
    pending: active.filter((item) => item.status !== "completed" && !item.overdue).length,
    overdue: active.filter((item) => item.overdue).length,
    averageCompletion: average,
    averageScore: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null,
    certificates: certificates.size,
    months: [...months.entries()].map(([name, value]) => ({ name, ...value })),
    departments: [...departments.entries()].map(([name, value]) => ({ name, percent: value.total ? Math.round((value.done / value.total) * 100) : 0 })),
    courseEnrollment: [...byCourse.entries()].map(([name, count]) => ({ name, count })),
    statuses: ["enrolled", "in_progress", "completed"].map((name) => ({ name, count: active.filter((item) => item.status === name).length })),
  };
}

export async function trainingReport(actor: SessionUser, format: string, filters: { from?: string; to?: string; departmentId?: string; employeeId?: string; courseId?: string; status?: string } = {}) {
  requireHr(actor);
  const summary = await trainingSummary(actor, filters);
  const [enrollments, courses, todayValue] = await Promise.all([
    adminDb().collection("trainingEnrollments").get(),
    adminDb().collection("trainingCourses").get(),
    today(),
  ]);
  const lessons = new Map(courses.docs.map((doc) => [doc.id, publishedLessonIds(modulesOf(doc.data() ?? {}))]));
  let rows = enrollments.docs.map((doc) => enrollmentView(doc.id, doc.data() ?? {}, lessons.get(text(doc.data().courseId)) ?? [], todayValue));
  if (filters.from) rows = rows.filter((item) => item.createdOn >= filters.from!);
  if (filters.to) rows = rows.filter((item) => item.createdOn <= filters.to!);
  if (filters.departmentId) rows = rows.filter((item) => item.departmentId === filters.departmentId);
  if (filters.employeeId) rows = rows.filter((item) => item.employeeId === filters.employeeId);
  if (filters.courseId) rows = rows.filter((item) => item.courseId === filters.courseId);
  if (filters.status) rows = rows.filter((item) => item.status === filters.status);
  if (format === "csv") {
    const header = ["Code", "Employee", "Department", "Course", "Status", "Percent", "Due", "Overdue", "Mandatory"].map(csvCell).join(",");
    const lines = rows.map((item) => [item.code, item.employeeName, item.departmentName, item.courseTitle, item.status, item.percent, item.dueDate, item.overdue ? "yes" : "no", item.mandatory ? "yes" : "no"].map(csvCell).join(","));
    return { csv: `\uFEFF${[header, ...lines].join("\n")}` };
  }
  return { ...summary, rows };
}

export async function sendTrainingReminders(actor: SessionUser) {
  requireHr(actor);
  const settings = await trainingSettings();
  if (settings.reminderDays === null) throw new ApiError(400, "Save a reminder window before sending training reminders.");
  const todayValue = await today();
  const enrollments = await adminDb().collection("trainingEnrollments").get();
  const courses = await adminDb().collection("trainingCourses").get();
  const lessons = new Map(courses.docs.map((doc) => [doc.id, publishedLessonIds(modulesOf(doc.data() ?? {}))]));
  let sent = 0;
  for (const doc of enrollments.docs) {
    const view = enrollmentView(doc.id, doc.data() ?? {}, lessons.get(text(doc.data().courseId)) ?? [], todayValue);
    if (!view.dueDate || view.status === "completed" || view.status === "withdrawn") continue;
    const due = new Date(`${view.dueDate}T00:00:00Z`).getTime();
    const now = new Date(`${todayValue}T00:00:00Z`).getTime();
    const days = Math.round((due - now) / 86_400_000);
    if (view.overdue || (days >= 0 && days <= settings.reminderDays)) {
      await notifyUser(await userIdFor(view.employeeId), { title: view.overdue ? "Training overdue" : "Training deadline approaching", body: `${view.courseTitle} is due ${view.dueDate}.`, type: "training", href: `/employee/training/${doc.id}`, dedupeKey: `training:${doc.id}:due:${view.dueDate}:${view.overdue ? "overdue" : "soon"}` });
      sent += 1;
    }
  }
  await record(actor, "training.reminders", "trainingEnrollments", "reminders", `Checked training reminders for ${sent} enrollments.`);
  return { sent };
}

export async function listEnrollments(actor: SessionUser) {
  requireHr(actor);
  const [enrollments, courses, todayValue] = await Promise.all([
    adminDb().collection("trainingEnrollments").get(),
    adminDb().collection("trainingCourses").get(),
    today(),
  ]);
  const lessons = new Map(courses.docs.map((doc) => [doc.id, publishedLessonIds(modulesOf(doc.data() ?? {}))]));
  return { items: enrollments.docs.map((doc) => enrollmentView(doc.id, doc.data() ?? {}, lessons.get(text(doc.data().courseId)) ?? [], todayValue)) };
}
