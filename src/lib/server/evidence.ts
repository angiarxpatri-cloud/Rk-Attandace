import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { addDays, companyToday } from "@/lib/time";
import type { SessionUser } from "@/types";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { mapAttendance } from "@/lib/server/mappers";
import { getSettings } from "@/lib/server/settings";
import { deleteStoredFile, signedReadUrl } from "@/lib/server/storage";

const HR: SessionUser["role"][] = ["super_admin", "hr_admin"];

function assertHr(actor: SessionUser) {
  if (!HR.includes(actor.role)) throw new ApiError(403, "Only HR can review attendance evidence.");
}

async function loadRecord(id: string) {
  const snap = await adminDb().collection("attendance").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Attendance record was not found.");
  return { ref: snap.ref, data: snap.data() ?? {} };
}

function evidencePath(data: Record<string, unknown>, kind: "check_in" | "check_out") {
  const employeeId = String(data.employeeId ?? "");
  const date = String(data.date ?? "");
  const folder = kind === "check_in" ? "check-in" : "check-out";
  const path = String(kind === "check_in" ? data.checkInPhotoPath ?? "" : data.checkOutPhotoPath ?? "");
  const url = String(kind === "check_in" ? data.checkInPhotoURL ?? "" : data.checkOutPhotoURL ?? "");
  if (path) {
    const allowed = [
      `attendance-evidence/${employeeId}/${date}/${folder}/`,
      `attendance/${employeeId}/${date}/`,
    ];
    if (!employeeId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || path.includes("..") || !allowed.some((prefix) => path.startsWith(prefix))) {
      throw new ApiError(400, "This evidence file is not stored on an attendance path for that employee.");
    }
    return { path, url: "" };
  }
  if (url.startsWith("https://firebasestorage.googleapis.com/")) return { path: "", url };
  return { path: "", url: "" };
}

export async function openAttendanceEvidence(actor: SessionUser, id: string, kind: "check_in" | "check_out") {
  assertHr(actor);
  const { data } = await loadRecord(id);
  const file = evidencePath(data, kind);
  if (!file.path && !file.url) throw new ApiError(404, "No selfie is stored for that punch.");
  const url = file.path ? await signedReadUrl(file.path) : file.url;
  await audit(actor, {
    action: "attendance.evidence_view",
    entity: "attendance",
    entityId: id,
    summary: `Opened the ${kind === "check_in" ? "check-in" : "check-out"} selfie for ${String(data.employeeCode ?? id)}.`,
  });
  return { url };
}

export async function confirmAttendanceEvidence(actor: SessionUser, id: string, kind: "check_in" | "check_out") {
  assertHr(actor);
  const settings = await getSettings();
  if (!settings.attendanceDevice.manualVerificationFallback) {
    throw new ApiError(403, "Manual identity confirmation is turned off in company settings.");
  }
  const { ref, data } = await loadRecord(id);
  const record = mapAttendance(id, data);
  const status = kind === "check_in" ? record.checkInVerificationStatus : record.checkOutVerificationStatus;
  const hasFile = kind === "check_in" ? record.checkInEvidence : record.checkOutEvidence;
  if (!hasFile) throw new ApiError(400, "There is no selfie to confirm.");
  if (status === "face_verified") throw new ApiError(409, "This punch was already confirmed by the face provider.");
  if (status === "hr_verified") throw new ApiError(409, "HR has already confirmed this selfie.");
  const field = kind === "check_in" ? "checkInVerificationStatus" : "checkOutVerificationStatus";
  await ref.set({
    [field]: "hr_verified",
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await audit(actor, {
    action: "attendance.manual_verify",
    entity: "attendance",
    entityId: id,
    summary: `${actor.displayName} confirmed the ${kind === "check_in" ? "check-in" : "check-out"} selfie for ${record.employeeCode}. This is an HR review, not face verification.`,
  });
  return { ok: true };
}

export async function deleteAttendanceEvidence(actor: SessionUser, id: string, kind: "check_in" | "check_out") {
  assertHr(actor);
  const { ref, data } = await loadRecord(id);
  const file = evidencePath(data, kind);
  if (!file.path && !file.url) throw new ApiError(404, "No selfie is stored for that punch.");
  if (file.path) await deleteStoredFile(file.path);
  const prefix = kind === "check_in" ? "checkIn" : "checkOut";
  await ref.set({
    [`${prefix}PhotoPath`]: "",
    [`${prefix}PhotoURL`]: "",
    [`${prefix}VerificationStatus`]: "none",
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await audit(actor, {
    action: "attendance.evidence_delete",
    entity: "attendance",
    entityId: id,
    summary: `Deleted the ${kind === "check_in" ? "check-in" : "check-out"} selfie for ${String(data.employeeCode ?? id)}. The punch times were kept.`,
  });
  return { ok: true };
}

export async function purgeExpiredEvidence(actor: SessionUser) {
  if (actor.role !== "super_admin") throw new ApiError(403, "Only a super administrator can delete expired selfie evidence.");
  const settings = await getSettings();
  const days = settings.attendanceDevice.evidenceRetentionDays;
  if (days < 1) throw new ApiError(400, "Set evidence retention to at least 1 day before deleting old selfies.");
  const cutoff = addDays(companyToday(settings.timezone), -days);
  const snap = await adminDb().collection("attendance").where("date", "<", cutoff).get();
  let removed = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    const checkIn = evidencePath(data, "check_in");
    const checkOut = evidencePath(data, "check_out");
    if (!checkIn.path && !checkOut.path && !checkIn.url && !checkOut.url) continue;
    if (checkIn.path) await deleteStoredFile(checkIn.path);
    if (checkOut.path) await deleteStoredFile(checkOut.path);
    await doc.ref.set({
      checkInPhotoPath: "",
      checkInPhotoURL: "",
      checkOutPhotoPath: "",
      checkOutPhotoURL: "",
      checkInVerificationStatus: "none",
      checkOutVerificationStatus: "none",
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    removed += 1;
  }
  await audit(actor, {
    action: "attendance.evidence_purge",
    entity: "attendance",
    entityId: "retention",
    summary: `Deleted selfie evidence older than ${days} days from ${removed} attendance records. Punch times were kept.`,
  });
  return { removed, cutoff };
}
