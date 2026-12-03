import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

function adminEnv(name: string) {
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
}

export function adminConfigured() {
  return Boolean(adminEnv("FIREBASE_ADMIN_PROJECT_ID") && adminEnv("FIREBASE_ADMIN_CLIENT_EMAIL") && adminEnv("FIREBASE_ADMIN_PRIVATE_KEY"));
}

function app(): App {
  if (getApps().length) return getApps()[0]!;
  const projectId = adminEnv("FIREBASE_ADMIN_PROJECT_ID");
  const clientEmail = adminEnv("FIREBASE_ADMIN_CLIENT_EMAIL");
  const privateKey = adminEnv("FIREBASE_ADMIN_PRIVATE_KEY").replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Firebase Admin credentials are missing. Set FIREBASE_ADMIN_PROJECT_ID, FIREBASE_ADMIN_CLIENT_EMAIL, and FIREBASE_ADMIN_PRIVATE_KEY.",
    );
  }
  return initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  });
}

export function adminAuth() {
  return getAuth(app());
}

export function adminDb() {
  return getFirestore(app());
}

export function adminBucket() {
  return getStorage(app()).bucket();
}
