import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { DEFAULT_DEPARTMENTS, DEFAULT_DESIGNATIONS, DEFAULT_SHIFTS, defaultSettings } from "@/lib/defaults";
import { isCalendarMonthDay, isValidTimeZone } from "@/lib/time";
import type { SettingsInput } from "@/lib/validators";
import type { CompanySettings, KioskDevice, SessionUser } from "@/types";
import { syncClaims } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso } from "@/lib/server/mappers";
import { verificationInfo } from "@/lib/server/face";
import { bootstrapClaim } from "@/lib/request-guard";
import { normalizeDeviceKey } from "@/lib/kiosk-flow";

const DOC = "main";

function finite(value: unknown, fallback: number) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function weekdays(value: unknown, fallback: number[]) {
  if (!Array.isArray(value)) return fallback;
  const days = [...new Set(value.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))];
  return days.length ? days : fallback;
}

export function hashKey(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function getSettings(): Promise<CompanySettings> {
  const snap = await adminDb().collection("companySettings").doc(DOC).get();
  const defaults = defaultSettings("RK Life Care Inc", process.env["COMPANY_TIMEZONE"] || "Asia/Kolkata");
  if (!snap.exists) return defaults;
  const data = snap.data() ?? {};
  const device = (data.attendanceDevice ?? {}) as Record<string, unknown>;
  const policy = (data.leavePolicy ?? {}) as Record<string, unknown>;
  return {
    ...defaults,
    companyName: String(data.companyName ?? defaults.companyName),
    legalName: String(data.legalName ?? defaults.legalName),
    address: String(data.address ?? ""),
    phone: String(data.phone ?? ""),
    email: String(data.email ?? ""),
    website: String(data.website ?? ""),
    country: String(data.country ?? defaults.country),
    state: String(data.state ?? ""),
    city: String(data.city ?? ""),
    registrationNumber: String(data.registrationNumber ?? ""),
    logoURL: String(data.logoURL || defaults.logoURL),
    logoPath: String(data.logoPath ?? ""),
    timezone: String(data.timezone ?? defaults.timezone),
    dayBoundary: /^\d{2}:\d{2}$/.test(String(data.dayBoundary ?? "")) ? String(data.dayBoundary) : defaults.dayBoundary,
    leaveYearStart: isCalendarMonthDay(String(data.leaveYearStart ?? "")) ? String(data.leaveYearStart) : defaults.leaveYearStart,
    employeeCanCancelApproved: data.employeeCanCancelApproved !== false,
    carryForwardDefault: finite(data.carryForwardDefault, defaults.carryForwardDefault),
    overtimeAfterMinutes: finite(data.overtimeAfterMinutes, defaults.overtimeAfterMinutes),
    sessionTimeoutHours: finite(data.sessionTimeoutHours, defaults.sessionTimeoutHours),
    passwordMinLength: finite(data.passwordMinLength, defaults.passwordMinLength),
    workingDays: weekdays(data.workingDays, defaults.workingDays),
    officeStart: /^\d{2}:\d{2}$/.test(String(data.officeStart ?? "")) ? String(data.officeStart) : defaults.officeStart,
    officeEnd: /^\d{2}:\d{2}$/.test(String(data.officeEnd ?? "")) ? String(data.officeEnd) : defaults.officeEnd,
    graceMinutes: finite(data.graceMinutes, defaults.graceMinutes),
    halfDayMinMinutes: finite(data.halfDayMinMinutes, defaults.halfDayMinMinutes),
    fullDayMinMinutes: finite(data.fullDayMinMinutes, defaults.fullDayMinMinutes),
    employeeIdPrefix: /^[A-Z][A-Z0-9]{1,7}$/.test(String(data.employeeIdPrefix ?? "").toUpperCase()) ? String(data.employeeIdPrefix).toUpperCase() : defaults.employeeIdPrefix,
    leavePolicy: {
      casual: finite(policy.casual, defaults.leavePolicy.casual),
      sick: finite(policy.sick, defaults.leavePolicy.sick),
      earned: finite(policy.earned, defaults.leavePolicy.earned),
      unpaid: finite(policy.unpaid, defaults.leavePolicy.unpaid),
    },
    attendanceDevice: {
      allowKiosk: device.allowKiosk !== false,
      requireSelfie: device.requireSelfie !== false,
      requireFacePresence: device.requireFacePresence === true,
      manualVerificationFallback: device.manualVerificationFallback !== false,
      evidenceRetentionDays: finite(device.evidenceRetentionDays, defaults.attendanceDevice.evidenceRetentionDays),
      kioskIdleSeconds: Math.min(180, Math.max(15, finite(device.kioskIdleSeconds, defaults.attendanceDevice.kioskIdleSeconds))),
    },
    updatedAt: iso(data.updatedAt),
  };
}

export function settingsForActor(role: string, settings: CompanySettings) {
  const profile = {
    companyName: settings.companyName,
    legalName: settings.legalName,
    address: settings.address,
    phone: settings.phone,
    email: settings.email,
    website: settings.website,
    country: settings.country,
    state: settings.state,
    city: settings.city,
    logoURL: settings.logoURL,
    timezone: settings.timezone,
  };
  if (role === "kiosk") {
    return {
      companyName: settings.companyName,
      logoURL: settings.logoURL,
      timezone: settings.timezone,
      attendanceDevice: { kioskIdleSeconds: settings.attendanceDevice.kioskIdleSeconds },
    };
  }
  if (role === "super_admin") return settings;
  if (role === "hr_admin") return { ...profile, registrationNumber: settings.registrationNumber };
  return { ...profile, employeeCanCancelApproved: settings.employeeCanCancelApproved };
}

export function settingsPayload(settings: CompanySettings, role = "super_admin") {
  return { settings: settingsForActor(role, settings), verification: role === "super_admin" ? verificationInfo() : { provider: "", configured: false, detail: "" } };
}

function settingsSnapshot(settings: CompanySettings) {
  return {
    companyName: settings.companyName,
    legalName: settings.legalName,
    timezone: settings.timezone,
    dayBoundary: settings.dayBoundary,
    leaveYearStart: settings.leaveYearStart,
    employeeCanCancelApproved: settings.employeeCanCancelApproved,
    carryForwardDefault: settings.carryForwardDefault,
    overtimeAfterMinutes: settings.overtimeAfterMinutes,
    sessionTimeoutHours: settings.sessionTimeoutHours,
    passwordMinLength: settings.passwordMinLength,
    workingDays: settings.workingDays,
    officeStart: settings.officeStart,
    officeEnd: settings.officeEnd,
    graceMinutes: settings.graceMinutes,
    halfDayMinMinutes: settings.halfDayMinMinutes,
    fullDayMinMinutes: settings.fullDayMinMinutes,
    employeeIdPrefix: settings.employeeIdPrefix,
    leavePolicy: settings.leavePolicy,
    allowKiosk: settings.attendanceDevice.allowKiosk,
    requireSelfie: settings.attendanceDevice.requireSelfie,
    kioskIdleSeconds: settings.attendanceDevice.kioskIdleSeconds,
  };
}

export async function updateSettings(actor: SessionUser, input: SettingsInput) {
  if (actor.role !== "super_admin") throw new ApiError(403, "Only a super administrator can change company settings.");
  if (!isValidTimeZone(input.timezone)) throw new ApiError(400, "That timezone is not recognized.");
  const current = await getSettings();
  if (input.expectedUpdatedAt && current.updatedAt && input.expectedUpdatedAt !== current.updatedAt) {
    throw new ApiError(409, "These settings changed after you opened them. Reload the page before saving.");
  }
  const next = { ...input };
  delete next.expectedUpdatedAt;
  await adminDb().collection("companySettings").doc(DOC).set({
    ...next,
    logoURL: current.logoURL,
    logoPath: current.logoPath,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: actor.uid,
  }, { merge: true });
  const saved = await getSettings();
  const before = settingsSnapshot(current);
  const after = settingsSnapshot(saved);
  const changed = Object.keys(after).filter((key) => JSON.stringify(before[key as keyof typeof before]) !== JSON.stringify(after[key as keyof typeof after]));
  await audit(actor, {
    action: "settings.update",
    entity: "companySettings",
    entityId: DOC,
    summary: changed.length ? `Updated company settings: ${changed.join(", ")}.` : "Saved company settings without a field change.",
    before: Object.fromEntries(changed.map((key) => [key, before[key as keyof typeof before]])),
    after: Object.fromEntries(changed.map((key) => [key, after[key as keyof typeof after]])),
  });
  return settingsPayload(saved, actor.role);
}

export async function saveLogo(actor: SessionUser, logoURL: string, logoPath: string) {
  if (actor.role !== "super_admin") throw new ApiError(403, "Only a super administrator can change the company logo.");
  await adminDb().collection("companySettings").doc(DOC).set({
    logoURL,
    logoPath,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: actor.uid,
  }, { merge: true });
  await audit(actor, { action: "settings.logo", entity: "companySettings", entityId: DOC, summary: "Updated the company logo." });
  return settingsPayload(await getSettings(), actor.role);
}

function secretsMatch(input: string, expected: string) {
  const left = Buffer.from(input);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function setupStatus() {
  const existing = await adminDb().collection("users").limit(1).get();
  return { needsSetup: existing.empty, verification: verificationInfo() };
}

export async function bootstrapWorkspace(input: {
  secret: string;
  fullName: string;
  email: string;
  password: string;
  companyName: string;
}) {
  const expected = process.env["SETUP_SECRET"];
  if (!expected) throw new ApiError(503, "Set SETUP_SECRET before creating the first administrator.");
  if (!secretsMatch(input.secret, expected)) throw new ApiError(403, "The setup secret does not match.");

  const lockRef = adminDb().collection("counters").doc("bootstrap");
  await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(lockRef);
    const data = snap.data() ?? {};
    const verdict = bootstrapClaim(snap.exists ? { pending: data.pending === true, done: data.done === true, startedAtMs: Number(data.startedAtMs ?? 0) } : null, Date.now());
    if (verdict !== "claim") throw new ApiError(409, "This workspace already has an administrator.");
    tx.set(lockRef, { pending: true, done: false, startedAtMs: Date.now(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });

  let createdUid = "";
  let committed = false;
  try {
  const existing = await adminDb().collection("users").limit(1).get();
  if (!existing.empty) {
    await lockRef.set({ pending: false, done: true, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    throw new ApiError(409, "This workspace already has an administrator.");
  }

  const timezone = process.env["COMPANY_TIMEZONE"] || "Asia/Kolkata";
  const created = await adminAuth().createUser({
    email: input.email,
    password: input.password,
    displayName: input.fullName,
  });
  createdUid = created.uid;

  const db = adminDb();
  const batch = db.batch();
  batch.set(db.collection("users").doc(created.uid), {
    uid: created.uid,
    email: input.email,
    fullName: input.fullName,
    displayName: input.fullName,
    role: "super_admin",
    employeeId: null,
    departmentId: "",
    profilePhoto: "",
    photoURL: "",
    isActive: true,
    active: true,
    lastLoginAt: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection("companySettings").doc(DOC), {
    ...defaultSettings(input.companyName, timezone),
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: created.uid,
  });
  DEFAULT_DEPARTMENTS.forEach(([name, code, description]) => {
    batch.set(db.collection("departments").doc(), {
      name, code, description, active: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  DEFAULT_DESIGNATIONS.forEach(([name, level]) => {
    batch.set(db.collection("designations").doc(), {
      name, level, active: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  DEFAULT_SHIFTS.forEach((shift) => {
    batch.set(db.collection("shifts").doc(), {
      ...shift,
      active: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  batch.set(db.collection("auditLogs").doc(), {
    actorUid: created.uid,
    actorName: input.fullName,
    action: "workspace.bootstrap",
    entity: "users",
    entityId: created.uid,
    summary: "Created the first super administrator and company defaults.",
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
  committed = true;
  await lockRef.set({ pending: false, done: true, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await syncClaims(created.uid, "super_admin", null);
  return { uid: created.uid };
  } catch (error) {
    if (createdUid && !committed) {
      try {
        await adminAuth().deleteUser(createdUid);
      } catch {
        throw new ApiError(500, "Setup did not finish, and the new administrator login could not be removed. Disable that login before trying again.");
      }
    }
    if (!committed) await lockRef.set({ pending: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true }).catch(() => undefined);
    throw error;
  }
}

export async function listDevices(): Promise<KioskDevice[]> {
  const snap = await adminDb().collection("kioskDevices").get();
  return snap.docs
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        name: String(data.name ?? ""),
        location: String(data.location ?? ""),
        active: data.active !== false,
        lastSeenAt: iso(data.lastSeenAt),
        lastEvent: String(data.lastEvent ?? ""),
        activity: Array.isArray(data.activity)
          ? data.activity.slice(0, 20).flatMap((item) => {
              if (!item || typeof item !== "object") return [];
              const row = item as Record<string, unknown>;
              const at = String(row.at ?? "");
              const employeeCode = String(row.employeeCode ?? "");
              const action = String(row.action ?? "");
              return at && employeeCode ? [{ at, employeeCode, action }] : [];
            })
          : [],
        createdAt: iso(data.createdAt),
      };
    })
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

export async function createDevice(actor: SessionUser, input: { name: string; location: string }) {
  const plainKey = `kiosk_${randomBytes(24).toString("base64url")}`;
  const ref = adminDb().collection("kioskDevices").doc();
  await ref.set({
    name: input.name,
    location: input.location,
    active: true,
    keyHash: hashKey(plainKey),
    lastSeenAt: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await audit(actor, { action: "kiosk.create", entity: "kioskDevices", entityId: ref.id, summary: `Registered kiosk ${input.name}.` });
  return { id: ref.id, deviceKey: plainKey };
}

export async function setDeviceActive(actor: SessionUser, id: string, active: boolean) {
  const ref = adminDb().collection("kioskDevices").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Kiosk device was not found.");
  await ref.set({ active, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(actor, {
    action: active ? "kiosk.enable" : "kiosk.disable",
    entity: "kioskDevices",
    entityId: id,
    summary: `${active ? "Enabled" : "Disabled"} kiosk ${snap.data()?.name ?? id}.`,
  });
}

export async function requireDevice(deviceKey: string) {
  const key = normalizeDeviceKey(deviceKey);
  const snap = await adminDb().collection("kioskDevices").where("keyHash", "==", hashKey(key)).limit(1).get();
  if (snap.empty) throw new ApiError(401, "This terminal is not registered. Ask HR for a kiosk key.");
  const doc = snap.docs[0];
  if (doc.data().active === false) throw new ApiError(403, "This terminal has been disabled by HR.");
  await doc.ref.set({ lastSeenAt: FieldValue.serverTimestamp() }, { merge: true });
  return { id: doc.id, name: String(doc.data().name ?? "Gate kiosk"), location: String(doc.data().location ?? "") };
}
