import "server-only";
import type { VerificationInfo, VerificationResult } from "@/types";
import { faceProviderUrlAllowed } from "@/lib/request-guard";
import { ApiError } from "@/lib/server/http";

export function verificationInfo(): VerificationInfo {
  const provider = (process.env.FACE_VERIFICATION_PROVIDER || "none").toLowerCase();
  if (provider === "http" && process.env.FACE_VERIFICATION_URL) {
    return {
      provider: "http",
      configured: true,
      detail: "An external face-match provider is configured. Attendance is recorded only when that provider reports both an identity match and a passed liveness check.",
    };
  }
  return {
    provider: "none",
    configured: false,
    detail: "Biometric verification is not configured. Kiosk selfies are stored as attendance audit images and are not an identity match.",
  };
}

export async function verifyAttendanceSelfie(input: {
  selfie: Buffer;
  contentType: string;
  referenceUrl: string;
}): Promise<VerificationResult> {
  const info = verificationInfo();
  const providerUrl = process.env.FACE_VERIFICATION_URL ?? "";
  if (info.configured && !faceProviderUrlAllowed(providerUrl)) {
    throw new ApiError(503, "The face verification address is not an allowed HTTPS destination.");
  }
  if (!info.configured) {
    return {
      provider: "none",
      identityMatched: null,
      livenessPassed: null,
      score: null,
      detail: info.detail,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(providerUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.FACE_VERIFICATION_API_KEY
          ? { Authorization: `Bearer ${process.env.FACE_VERIFICATION_API_KEY}` }
          : {}),
      },
      body: JSON.stringify({
        selfieBase64: input.selfie.toString("base64"),
        contentType: input.contentType,
        referenceImageUrl: input.referenceUrl || null,
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new ApiError(502, "The face verification provider rejected the request.");
    const data = (await response.json()) as { matched?: boolean; liveness?: boolean; score?: number; detail?: string };
    if (typeof data.matched !== "boolean" || typeof data.liveness !== "boolean") {
      throw new ApiError(502, "The face verification provider response must include matched and liveness booleans.");
    }
    return {
      provider: "http",
      identityMatched: data.matched,
      livenessPassed: data.liveness,
      score: typeof data.score === "number" ? data.score : null,
      detail: data.detail || (data.matched && data.liveness
        ? "Identity match and liveness check passed."
        : "Identity match or liveness check did not pass."),
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(502, "The face verification provider could not be reached.");
  } finally {
    clearTimeout(timer);
  }
}
