export function authErrorMessage(error: unknown, fallback = "Something went wrong. Try again.") {
  const code = firebaseCode(error);
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found" || code === "auth/invalid-email" || code === "auth/invalid-login-credentials") {
    return "Email or password is incorrect.";
  }
  if (code === "auth/user-disabled") return "This account is disabled. Ask a super administrator to enable it.";
  if (code === "auth/too-many-requests") return "Too many attempts. Wait a few minutes and try again.";
  if (code === "auth/network-request-failed") return "Network problem. Check the connection and try again.";
  if (code === "auth/weak-password") return "Choose a stronger password.";
  if (code === "auth/expired-action-code" || code === "auth/invalid-action-code") {
    return "This reset link is invalid or has expired. Request a new one.";
  }
  if (code.startsWith("auth/")) return fallback;
  if (error instanceof Error && error.message && !error.message.includes("Firebase")) return error.message;
  return fallback;
}

export function passwordResetWasSent(error: unknown) {
  const code = firebaseCode(error);
  return code === "auth/user-not-found" || code === "auth/invalid-email";
}

function firebaseCode(error: unknown) {
  if (typeof error === "object" && error && "code" in error) return String(error.code);
  if (error instanceof Error) {
    const match = error.message.match(/auth\/[a-z0-9-]+/i);
    return match?.[0] ?? "";
  }
  return "";
}
