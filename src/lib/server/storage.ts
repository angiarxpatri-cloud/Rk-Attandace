import "server-only";
import { randomUUID } from "crypto";
import { adminBucket } from "@/lib/firebase/admin";
import { ApiError } from "@/lib/server/http";

const MAX_BYTES = 1_500_000;

export function decodeDataUrl(dataUrl: string) {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([a-z0-9+/=\s]+)$/i);
  if (!match) throw new ApiError(400, "Upload a JPG, PNG, or WebP image.");
  const contentType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  assertImage(buffer, contentType);
  return { buffer, contentType };
}

export function assertImage(buffer: Buffer, contentType: string) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
    throw new ApiError(400, "Upload a JPG, PNG, or WebP image.");
  }
  if (buffer.length < 800) throw new ApiError(400, "The image looks empty. Capture it again.");
  if (buffer.length > MAX_BYTES) throw new ApiError(400, "Image must be smaller than 1.5 MB.");
}

export async function uploadImage(path: string, buffer: Buffer, contentType: string) {
  const bucket = adminBucket();
  const token = randomUUID();
  await bucket.file(path).save(buffer, {
    resumable: false,
    metadata: {
      contentType,
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });
  const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
  return { path, url };
}

export async function readUploadedFile(file: FormDataEntryValue | null) {
  if (!(file instanceof File)) throw new ApiError(400, "Choose an image to upload.");
  const buffer = Buffer.from(await file.arrayBuffer());
  const contentType = file.type === "image/jpg" ? "image/jpeg" : file.type;
  assertImage(buffer, contentType);
  return { buffer, contentType };
}
