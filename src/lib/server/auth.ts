import "server-only";
import { cookies } from "next/headers";
import type { DecodedIdToken } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import type { SessionUser, UserRole } from "@/types";

export const SESSION_COOKIE = "hrms_session";
const FIVE_DAYS = 60 * 60 * 24 * 5 * 1000;

export async function syncClaims(uid: string, role: UserRole, employeeId: string | null) {
  await adminAuth().setCustomUserClaims(uid, { role, employeeId });
}

export async function createSession(idToken: string) {
  const session = await adminAuth().createSessionCookie(idToken, { expiresIn: FIVE_DAYS });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: FIVE_DAYS / 1000,
  });
}

export async function clearSession() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export async function verifySession(): Promise<DecodedIdToken> {
  const jar = await cookies();
  const session = jar.get(SESSION_COOKIE)?.value;
  if (!session) throw new ApiError(401, "Sign in required.");
  try {
    return await adminAuth().verifySessionCookie(session, true);
  } catch {
    throw new ApiError(401, "Session expired. Sign in again.");
  }
}

function accountActive(data: Record<string, unknown>) {
  return data.active !== false && data.isActive !== false;
}

export async function requireUser(roles?: UserRole[]): Promise<SessionUser> {
  const decoded = await verifySession();
  const snap = await adminDb().collection("users").doc(decoded.uid).get();
  if (!snap.exists) throw new ApiError(401, "Account profile was not found.");
  const data = snap.data() ?? {};
  const displayName = String(data.fullName || data.displayName || data.email || "User");
  if (!accountActive(data)) {
    await audit({ uid: decoded.uid, displayName }, {
      action: "auth.blocked",
      entity: "users",
      entityId: decoded.uid,
      summary: "Blocked a disabled account.",
    });
    throw new ApiError(403, "This account is disabled.");
  }

  const user: SessionUser = {
    uid: decoded.uid,
    email: String(data.email ?? ""),
    displayName,
    role: data.role as UserRole,
    employeeId: data.employeeId ? String(data.employeeId) : null,
    photoURL: String(data.profilePhoto || data.photoURL || ""),
    active: true,
  };

  if (!user.role) throw new ApiError(403, "This account has no role.");
  if (roles && !roles.includes(user.role)) {
    await audit(user, {
      action: "auth.forbidden",
      entity: "users",
      entityId: user.uid,
      summary: `Blocked ${user.role} from an action reserved for ${roles.join(", ")}.`,
    });
    throw new ApiError(403, "You do not have access to this action.");
  }
  return user;
}

export function requireAuth() {
  return requireUser();
}

export function requireRole(roles: UserRole[]) {
  return requireUser(roles);
}

export function requireAdmin() {
  return requireUser(["super_admin", "hr_admin"]);
}

export function requireEmployee() {
  return requireUser(["employee"]);
}

export async function establishSession(idToken: string) {
  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth().verifyIdToken(idToken);
  } catch {
    await audit({ uid: "anonymous", displayName: "Unknown" }, {
      action: "auth.login_failed",
      entity: "users",
      entityId: "",
      summary: "Rejected an invalid sign-in token.",
    });
    throw new ApiError(401, "Sign in failed.");
  }

  const ref = adminDb().collection("users").doc(decoded.uid);
  const snap = await ref.get();
  const data = snap.data() ?? {};
  const displayName = String(data.fullName || data.displayName || decoded.email || "User");
  if (!snap.exists || !accountActive(data)) {
    await adminAuth().revokeRefreshTokens(decoded.uid).catch(() => undefined);
    await audit({ uid: decoded.uid, displayName }, {
      action: snap.exists ? "auth.blocked" : "auth.login_failed",
      entity: "users",
      entityId: decoded.uid,
      summary: snap.exists ? "Blocked a disabled account at sign-in." : "Rejected a sign-in with no workspace profile.",
    });
    throw new ApiError(403, snap.exists ? "This account is disabled." : "This account is not provisioned.");
  }

  const role = data.role as UserRole;
  const employeeId = data.employeeId ? String(data.employeeId) : null;
  if (decoded.role !== role || (decoded.employeeId ?? null) !== employeeId) {
    await syncClaims(decoded.uid, role, employeeId);
    return { ok: true as const, refresh: true as const };
  }

  await createSession(idToken);
  await ref.set({ lastLoginAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit({ uid: decoded.uid, displayName }, {
    action: "auth.login",
    entity: "users",
    entityId: decoded.uid,
    summary: `${displayName} signed in.`,
  });
  return { ok: true as const, refresh: false as const, role };
}
