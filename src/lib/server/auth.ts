import "server-only";
import { cookies } from "next/headers";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { ApiError } from "@/lib/server/http";
import type { SessionUser, UserRole } from "@/types";

export const SESSION_COOKIE = "hrms_session";
const FIVE_DAYS = 60 * 60 * 24 * 5 * 1000;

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

export async function requireUser(roles?: UserRole[]): Promise<SessionUser> {
  const jar = await cookies();
  const session = jar.get(SESSION_COOKIE)?.value;
  if (!session) throw new ApiError(401, "Sign in required.");

  let uid = "";
  try {
    const decoded = await adminAuth().verifySessionCookie(session, true);
    uid = decoded.uid;
  } catch {
    throw new ApiError(401, "Session expired. Sign in again.");
  }

  const snap = await adminDb().collection("users").doc(uid).get();
  if (!snap.exists) throw new ApiError(401, "Account profile was not found.");
  const data = snap.data() ?? {};
  if (data.active === false) throw new ApiError(403, "This account is disabled.");

  const user: SessionUser = {
    uid,
    email: String(data.email ?? ""),
    displayName: String(data.displayName ?? ""),
    role: data.role as UserRole,
    employeeId: data.employeeId ? String(data.employeeId) : null,
    photoURL: String(data.photoURL ?? ""),
    active: data.active !== false,
  };

  if (!user.role) throw new ApiError(403, "This account has no role.");
  if (roles && !roles.includes(user.role)) throw new ApiError(403, "You do not have access to this action.");
  return user;
}
