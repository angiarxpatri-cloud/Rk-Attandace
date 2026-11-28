import "server-only";
import { ApiError } from "@/lib/server/http";
import { verificationInfo, verifyAttendanceSelfie } from "@/lib/server/face";

export const FaceVerificationService = {
  status() {
    return verificationInfo();
  },

  async registerFace() {
    const status = verificationInfo();
    if (!status.configured) {
      throw new ApiError(503, "No face provider is configured, so a face template cannot be registered.");
    }
    return {
      registered: false,
      detail: "Reference photos stay with the external provider. This application does not store a biometric template.",
    };
  },

  verifyFace: verifyAttendanceSelfie,

  async performLivenessCheck() {
    const status = verificationInfo();
    if (!status.configured) {
      return { passed: null as boolean | null, detail: "Liveness detection is not configured. A selfie is audit evidence only." };
    }
    return { passed: null as boolean | null, detail: "Liveness is decided by the external provider when the selfie is verified." };
  },

  async deleteFaceTemplate() {
    throw new ApiError(503, "This application does not store face templates. Remove the template in the verification provider.");
  },
};
