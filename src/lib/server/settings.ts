import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { DEFAULT_DEPARTMENTS, DEFAULT_DESIGNATIONS, DEFAULT_SHIFTS, defaultSettings } from "@/lib/defaults";
import { isValidTimeZone } from "@/lib/time";
import type { SettingsInput } from "@/lib/validators";
import type { CompanySettings, KioskDevice, SessionUser } from "@/types";
import { syncClaims } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso } from "@/lib/server/mappers";
import { verificationInfo } from "@/lib/server/face";

const DOC = "main";

export function hashKey(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function getSettings(): Promise<CompanySettings> {
  const snap = await adminDb().collection("companySettings").doc(DOC).get();
  const defaults = defaultSettings("RK Life Care Inc", process.env.COMPANY_TIMEZONE || "Asia/Kolkata");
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
    dayBoundary: String(data.dayBoundary ?? defaults.dayBoundary),
    leaveYearStart: String(data.leaveYearStart ?? defaults.leaveYearStart),
    employeeCanCancelApproved: data.employeeCanCancelApproved !== false,
    carryForwardDefault: Number(data.carryForwardDefault ?? defaults.carryForwardDefault),
    overtimeAfterMinutes: Number(data.overtimeAfterMinutes ?? defaults.overtimeAfterMinutes),
    sessionTimeoutHours: Number(data.sessionTimeoutHours ?? defaults.sessionTimeoutHours),
    passwordMinLength: Number(data.passwordMinLength ?? defaults.passwordMinLength),
    workingDays: Array.isArray(data.workingDays) ? data.workingDays.map(Number) : defaults.workingDays,
    officeStart: String(data.officeStart ?? defaults.officeStart),
    officeEnd: String(data.officeEnd ?? defaults.officeEnd),
    graceMinutes: Number(data.graceMinutes ?? defaults.graceMinutes),
    halfDayMinMinutes: Number(data.halfDayMinMinutes ?? defaults.halfDayMinMinutes),
    fullDayMinMinutes: Number(data.fullDayMinMinutes ?? defaults.fullDayMinMinutes),
    employeeIdPrefix: String(data.employeeIdPrefix ?? defaults.employeeIdPrefix).toUpperCase(),
    leavePolicy: {
      casual: Number(policy.casual ?? defaults.leavePolicy.casual),
      sick: Number(policy.sick ?? defaults.leavePolicy.sick),
      earned: Number(policy.earned ?? defaults.leavePolicy.earned),
      unpaid: Number(policy.unpaid ?? defaults.leavePolicy.unpaid),
    },
    attendanceDevice: {
      allowKiosk: device.allowKiosk !== false,
      requireSelfie: device.requireSelfie !== false,
      requireFacePresence: device.requireFacePresence === true,
      manualVerificationFallback: device.manualVerificationFallback !== false,
      evidenceRetentionDays: Number(device.evidenceRetentionDays ?? defaults.attendanceDevice.evidenceRetentionDays),
      kioskIdleSeconds: Math.min(180, Math.max(15, Number(device.kioskIdleSeconds ?? defaults.attendanceDevice.kioskIdleSeconds))),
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

export async function updateSettings(actor: SessionUser, input: SettingsInput) {
  if (actor.role !== "super_admin") throw new ApiError(403, "Only a super administrator can change company settings.");
  if (!isValidTimeZone(input.timezone)) throw new ApiError(400, "That timezone is not recognized.");
  const current = await getSettings();
  await adminDb().collection("companySettings").doc(DOC).set({
    ...input,
    logoURL: current.logoURL,
    logoPath: current.logoPath,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: actor.uid,
  }, { merge: true });
  await audit(actor, {
    action: "settings.update",
    entity: "companySettings",
    entityId: DOC,
    summary: "Updated company settings.",
    before: { companyName: current.companyName, timezone: current.timezone, graceMinutes: current.graceMinutes, workingDays: current.workingDays },
    after: { companyName: input.companyName, timezone: input.timezone, graceMinutes: input.graceMinutes, workingDays: input.workingDays },
  });
  return settingsPayload(await getSettings(), actor.role);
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
  const expected = process.env.SETUP_SECRET;
  if (!expected) throw new ApiError(503, "Set SETUP_SECRET before creating the first administrator.");
  if (!secretsMatch(input.secret, expected)) throw new ApiError(403, "The setup secret does not match.");

  const existing = await adminDb().collection("users").limit(1).get();
  if (!existing.empty) throw new ApiError(409, "This workspace already has an administrator.");

  const timezone = process.env.COMPANY_TIMEZONE || "Asia/Kolkata";
  const created = await adminAuth().createUser({
    email: input.email,
    password: input.password,
    displayName: input.fullName,
  });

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
  await syncClaims(created.uid, "super_admin", null);
  return { uid: created.uid };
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
  const snap = await adminDb().collection("kioskDevices").where("keyHash", "==", hashKey(deviceKey)).limit(1).get();
  if (snap.empty) throw new ApiError(401, "This terminal is not registered. Ask HR for a kiosk key.");
  const doc = snap.docs[0];
  if (doc.data().active === false) throw new ApiError(403, "This terminal has been disabled by HR.");
  await doc.ref.set({ lastSeenAt: FieldValue.serverTimestamp() }, { merge: true });
  return { id: doc.id, name: String(doc.data().name ?? "Gate kiosk"), location: String(doc.data().location ?? "") };
}
