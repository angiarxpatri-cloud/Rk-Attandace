import "server-only";
import { cookies } from "next/headers";
import { ApiError } from "@/lib/server/http";
import { requireDevice } from "@/lib/server/settings";
import { normalizeDeviceKey } from "@/lib/kiosk-flow";

export const DEVICE_COOKIE = "hrms_kiosk";
export const DEVICE_MAX_AGE = 60 * 60 * 24 * 30;

export async function readDeviceKey() {
  const key = (await cookies()).get(DEVICE_COOKIE)?.value;
  if (!key) throw new ApiError(401, "Pair this terminal with the key from HR before taking attendance.");
  return key;
}

export async function pairedDevice() {
  const key = (await cookies()).get(DEVICE_COOKIE)?.value;
  if (!key) return null;
  try {
    return await requireDevice(key);
  } catch {
    (await cookies()).delete(DEVICE_COOKIE);
    return null;
  }
}

export async function pairDevice(deviceKey: string) {
  const key = normalizeDeviceKey(deviceKey);
  const device = await requireDevice(key);
  (await cookies()).set(DEVICE_COOKIE, key, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: DEVICE_MAX_AGE,
  });
  return { paired: true, name: device.name, location: device.location };
}

export async function clearDevice() {
  (await cookies()).delete(DEVICE_COOKIE);
}
