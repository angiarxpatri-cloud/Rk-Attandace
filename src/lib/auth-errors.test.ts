import { describe, expect, it } from "vitest";
import { authErrorMessage, passwordResetWasSent } from "@/lib/auth-errors";

describe("authErrorMessage", () => {
  it("hides whether an email exists", () => {
    expect(authErrorMessage({ code: "auth/user-not-found", message: "Firebase: Error (auth/user-not-found)." })).toBe("Email or password is incorrect.");
    expect(authErrorMessage({ code: "auth/invalid-credential" })).toBe("Email or password is incorrect.");
    expect(authErrorMessage({ code: "auth/user-disabled" })).toMatch(/disabled/i);
    expect(authErrorMessage({ code: "auth/too-many-requests" })).toMatch(/Too many attempts/);
  });

  it("keeps server messages that are already safe", () => {
    expect(authErrorMessage(new Error("This account is disabled."))).toBe("This account is disabled.");
  });
});

describe("passwordResetWasSent", () => {
  it("treats unknown emails as a sent reset so the form does not reveal accounts", () => {
    expect(passwordResetWasSent({ code: "auth/user-not-found" })).toBe(true);
    expect(passwordResetWasSent({ code: "auth/too-many-requests" })).toBe(false);
  });
});
