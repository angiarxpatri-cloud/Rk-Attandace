import { describe, expect, it } from "vitest";
import { PASSWORD_CREATE_MIN, PASSWORD_LOGIN_MIN, contentSecurityPolicy } from "@/lib/content-security";
import { bootstrapSchema, loginSchema, ownPasswordSchema } from "@/lib/validators";
import { bootstrapClaim, faceProviderUrlAllowed, mutationAllowed } from "@/lib/request-guard";
import { internalPath } from "@/lib/utils";

describe("password policy", () => {
  it("lets an existing shorter password through login and requires 8 characters when creating one", () => {
    expect(PASSWORD_LOGIN_MIN).toBe(6);
    expect(PASSWORD_CREATE_MIN).toBe(8);
    expect(loginSchema.safeParse({ email: "a@rk.example", password: "secret" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "a@rk.example", password: "short" }).success).toBe(false);
    expect(ownPasswordSchema.safeParse({ currentPassword: "secret", newPassword: "short12" }).success).toBe(false);
    expect(bootstrapSchema.safeParse({ secret: "long-secret", fullName: "Admin", email: "a@rk.example", password: "short12", companyName: "RK" }).success).toBe(false);
  });
});

describe("request guard", () => {
  it("blocks a cross-site mutation and allows the same host", () => {
    expect(mutationAllowed({ method: "POST", pathname: "/api/auth/session", site: "cross-site", origin: "https://evil.example", host: "hrms.example" })).toBe(false);
    expect(mutationAllowed({ method: "POST", pathname: "/api/auth/session", site: "same-origin", origin: "https://hrms.example", host: "hrms.example" })).toBe(true);
    expect(mutationAllowed({ method: "POST", pathname: "/api/auth/session", site: null, origin: null, host: "hrms.example" })).toBe(true);
    expect(mutationAllowed({ method: "GET", pathname: "/api/auth/me", site: "cross-site", origin: "https://evil.example", host: "hrms.example" })).toBe(true);
  });

  it("lets one setup claim proceed and holds the lock", () => {
    expect(bootstrapClaim(null, 1_000)).toBe("claim");
    expect(bootstrapClaim({ pending: true, startedAtMs: 1_000 }, 2_000)).toBe("busy");
    expect(bootstrapClaim({ done: true }, 9_000)).toBe("done");
    expect(bootstrapClaim({ pending: true, startedAtMs: 1_000 }, 1_000 + 120_000)).toBe("claim");
  });

  it("rejects a face provider aimed at a local or metadata address", () => {
    expect(faceProviderUrlAllowed("https://verify.example/match")).toBe(true);
    expect(faceProviderUrlAllowed("http://verify.example/match")).toBe(false);
    expect(faceProviderUrlAllowed("https://169.254.169.254/")).toBe(false);
    expect(faceProviderUrlAllowed("https://localhost/match")).toBe(false);
  });
});

describe("content security policy", () => {
  it("is report-only material and does not allow object embeds or eval", () => {
    expect(contentSecurityPolicy).toContain("object-src 'none'");
    expect(contentSecurityPolicy).toContain("frame-ancestors 'self'");
    expect(contentSecurityPolicy).not.toContain("unsafe-eval");
    expect(contentSecurityPolicy).toContain("'unsafe-inline'");
  });
});

describe("internal paths", () => {
  it("rejects parent segments", () => {
    expect(internalPath("/employee/../admin")).toBe("");
    expect(internalPath("/employee/leaves")).toBe("/employee/leaves");
  });
});
