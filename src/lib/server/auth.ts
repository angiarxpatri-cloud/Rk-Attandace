import "server-only";
import { cookies } from "next/headers";
import type { DecodedIdToken } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { sessionLifetimeMs } from "@/lib/time";
import type { SessionUser, UserRole } from "@/types";

export const SESSION_COOKIE = "hrms_session";

export async function syncClaims(uid: string, role: UserRole, employeeId: string | null) {
  await adminAuth().setCustomUserClaims(uid, { role, employeeId });
}

export async function createSession(idToken: string, remember = false) {
  let lifetime = sessionLifetimeMs(120);
  try {
    const { getSettings } = await import("@/lib/server/settings");
    const settings = await getSettings();
    lifetime = sessionLifetimeMs(settings.sessionTimeoutHours);
  } catch {
    lifetime = sessionLifetimeMs(120);
  }
  const session = await adminAuth().createSessionCookie(idToken, { expiresIn: lifetime });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(remember ? { maxAge: lifetime / 1000 } : {}),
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
    await audit({ uid: decoded.uid, displayName, role: String(data.role ?? "") }, {
      action: "auth.blocked",
      entity: "users",
      entityId: decoded.uid,
      summary: "Blocked a disabled account.",
      result: "failure",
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

export async function establishSession(idToken: string, remember = false) {
  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth().verifyIdToken(idToken);
  } catch {
    rateLimit("session:invalid", 40, 15 * 60_000);
    await audit({ uid: "anonymous", displayName: "Unknown", role: "" }, {
      action: "auth.login_failed",
      entity: "users",
      entityId: "",
      summary: "Rejected an invalid sign-in token.",
      result: "failure",
    });
    throw new ApiError(401, "Sign in failed.");
  }

  const ref = adminDb().collection("users").doc(decoded.uid);
  const snap = await ref.get();
  const data = snap.data() ?? {};
  const displayName = String(data.fullName || data.displayName || decoded.email || "User");
  if (!snap.exists || !accountActive(data)) {
    await adminAuth().revokeRefreshTokens(decoded.uid).catch(() => undefined);
    await audit({ uid: decoded.uid, displayName, role: String(data.role ?? "") }, {
      action: snap.exists ? "auth.blocked" : "auth.login_failed",
      entity: "users",
      entityId: decoded.uid,
      summary: snap.exists ? "Blocked a disabled account at sign-in." : "Rejected a sign-in with no workspace profile.",
      result: "failure",
    });
    throw new ApiError(403, snap.exists ? "This account is disabled." : "This account is not provisioned.");
  }

  const role = data.role as UserRole;
  const employeeId = data.employeeId ? String(data.employeeId) : null;
  const claimsDrift = decoded.role !== role || (decoded.employeeId ?? null) !== employeeId;
  if (claimsDrift) await syncClaims(decoded.uid, role, employeeId);

  await createSession(idToken, remember);
  await ref.set({ lastLoginAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit({ uid: decoded.uid, displayName, role }, {
    action: "auth.login",
    entity: "users",
    entityId: decoded.uid,
    summary: `${displayName} signed in.`,
  });
  return { ok: true as const, refresh: claimsDrift, role };
}

export async function changeOwnPassword(currentPassword: string, newPassword: string) {
  const user = await requireUser();
  if (!user.email) throw new ApiError(400, "This account has no email address.");
  rateLimit(`password:${user.uid}`, 5, 15 * 60_000);
  const { getSettings } = await import("@/lib/server/settings");
  const settings = await getSettings();
  if (newPassword.length < settings.passwordMinLength) {
    throw new ApiError(400, `Passwords must be at least ${settings.passwordMinLength} characters.`);
  }
  if (currentPassword === newPassword) throw new ApiError(400, "New password must be different from the current password.");
  await verifyCurrentPassword(user.email, currentPassword);
  await adminAuth().updateUser(user.uid, { password: newPassword });
  await adminAuth().revokeRefreshTokens(user.uid);
  await clearSession();
  await audit(user, {
    action: "auth.password_changed",
    entity: "users",
    entityId: user.uid,
    summary: "Changed their own password.",
  });
}

async function verifyCurrentPassword(email: string, password: string) {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) throw new ApiError(503, "The server is not configured for Firebase Auth.");
  let response: Response;
  try {
    response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: false }),
    });
  } catch {
    throw new ApiError(503, "Could not reach Firebase Auth. Try again.");
  }
  if (response.ok) return;
  const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
  const message = body?.error?.message ?? "";
  if (message.includes("INVALID_PASSWORD") || message.includes("INVALID_LOGIN_CREDENTIALS") || message.includes("EMAIL_NOT_FOUND")) {
    throw new ApiError(400, "Current password is incorrect.");
  }
  if (message.includes("TOO_MANY_ATTEMPTS")) throw new ApiError(429, "Too many attempts. Wait a moment and try again.");
  if (message.includes("USER_DISABLED")) throw new ApiError(403, "This account is disabled.");
  throw new ApiError(400, "Could not verify the current password.");
}
