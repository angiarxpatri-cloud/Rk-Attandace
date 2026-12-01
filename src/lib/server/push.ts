import "server-only";
import { createHash } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { adminDb } from "@/lib/firebase/admin";

function genericPush(input: { type: string; href: string }) {
  const href = input.href.startsWith("/") ? input.href : "/login";
  if (input.type.includes("payroll") || href.includes("payslip")) {
    return { title: "Payroll update", body: "A payroll update is ready. Sign in to view the details.", href };
  }
  if (input.type === "leave" || href.includes("leave")) {
    return { title: "Leave update", body: "Your leave request changed. Sign in to see the status.", href };
  }
  if (input.type === "shift" || href.includes("shift")) {
    return { title: "Shift update", body: "Your shift assignment changed. Sign in to view it.", href };
  }
  if (input.type === "announcement") {
    return { title: "New announcement", body: "HR published an announcement. Sign in to read it.", href };
  }
  if (input.type === "attendance" || input.type === "late") {
    return { title: "Attendance update", body: "Your attendance record changed. Sign in to view it.", href };
  }
  return { title: "RK Life Care", body: "You have a new update. Sign in to view it.", href };
}

export async function savePushToken(userId: string, token: string) {
  const id = createHash("sha256").update(token).digest("hex").slice(0, 40);
  await adminDb().collection("pushTokens").doc(id).set({
    userId,
    token,
    enabled: true,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return { id };
}

export async function removePushToken(userId: string, token: string) {
  const id = createHash("sha256").update(token).digest("hex").slice(0, 40);
  const ref = adminDb().collection("pushTokens").doc(id);
  const snap = await ref.get();
  if (snap.exists && snap.data()?.userId === userId) await ref.delete();
}

export async function setPushEnabled(userId: string, enabled: boolean) {
  await adminDb().collection("users").doc(userId).set({ pushEnabled: enabled }, { merge: true });
}

export async function sendPush(userId: string, input: { type: string; href: string }) {
  try {
    const user = await adminDb().collection("users").doc(userId).get();
    if (user.data()?.pushEnabled === false) return;
    const snap = await adminDb().collection("pushTokens").where("userId", "==", userId).limit(20).get();
    const tokens = snap.docs.filter((doc) => doc.data().enabled !== false).map((doc) => String(doc.data().token || "")).filter((token) => token.length > 20);
    if (tokens.length === 0) return;
    const copy = genericPush(input);
    const result = await getMessaging().sendEachForMulticast({
      tokens,
      data: { title: copy.title, body: copy.body, href: copy.href },
    });
    await Promise.all(result.responses.map(async (response, index) => {
      const code = response.error?.code || "";
      if (code.includes("registration-token-not-registered") || code.includes("invalid-argument")) {
        await removePushToken(userId, tokens[index]);
      }
    }));
  } catch {
    // Push stays optional. The in-app notification is already stored.
  }
}
