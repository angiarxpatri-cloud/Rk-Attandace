/** Pull the device key out of a pasted line such as "Device key, shown once: kiosk_…". */
export function normalizeDeviceKey(value: string) {
  const match = value.trim().match(/kiosk_[A-Za-z0-9_-]{20,}/);
  return match?.[0] ?? value.trim();
}

export function facePresenceResult(input: { required: boolean; detectorAvailable: boolean; faceCount: number | null }) {
  if (!input.required) return { accept: true, message: "" };
  if (!input.detectorAvailable) {
    return {
      accept: false,
      message: "This browser cannot check that a face is in the frame, and company settings require that check. The selfie was not taken. Use Chrome on the gate device, or ask HR to change the setting.",
    };
  }
  if (input.faceCount == null) {
    return { accept: false, message: "The face-in-frame check failed. Capture again. This check does not identify the employee." };
  }
  if (input.faceCount < 1) {
    return { accept: false, message: "No face was found in this frame. Look at the camera and capture again. This check is not an identity match." };
  }
  return { accept: true, message: "" };
}

/** A lost response still counts as saved when the server moved past the action that was sent. */
export function punchAlreadyRecorded(expected: "check_in" | "check_out", nextAction: "check_in" | "check_out" | "completed") {
  if (expected === "check_in") return nextAction !== "check_in";
  return nextAction === "completed";
}
