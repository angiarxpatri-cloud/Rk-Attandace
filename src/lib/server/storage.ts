import "server-only";
import { randomUUID } from "crypto";
import { detectedDocumentType } from "@/lib/document-file";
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

function matchesImage(buffer: Buffer, contentType: string) {
  if (contentType === "image/png") return buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  if (contentType === "image/jpeg") return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (contentType === "image/webp") {
    return buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  }
  return false;
}

export function assertImage(buffer: Buffer, contentType: string, minBytes = 800) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(contentType) || !matchesImage(buffer, contentType)) {
    throw new ApiError(400, "Upload a JPG, PNG, or WebP image.");
  }
  if (buffer.length < minBytes) throw new ApiError(400, "The image looks empty. Capture it again.");
  if (buffer.length > MAX_BYTES) throw new ApiError(400, "Image must be smaller than 1.5 MB.");
}

export function assertDocument(buffer: Buffer, contentType: string) {
  if (buffer.length < 32) throw new ApiError(400, "The file looks empty.");
  if (buffer.length > 5_000_000) throw new ApiError(400, "Document must be smaller than 5 MB.");
  const detected = detectedDocumentType(buffer);
  if (!detected) throw new ApiError(400, "Upload a PDF, JPG, PNG, or WebP file.");
  const claimed = contentType === "image/jpg" ? "image/jpeg" : contentType;
  if (claimed && claimed !== "application/octet-stream" && claimed !== detected) {
    throw new ApiError(400, "The file contents do not match its type.");
  }
  return detected;
}

function raiseStorageError(error: unknown): never {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("bucket does not exist") || message.includes("billing account")) {
    throw new ApiError(503, "File storage is not ready. Enable Firebase Storage and billing for this project, then try the upload again.");
  }
  throw error;
}

async function saveObject(path: string, buffer: Buffer, metadata: { contentType: string; metadata?: Record<string, string> }) {
  try {
    await adminBucket().file(path).save(buffer, { resumable: false, metadata });
  } catch (error) {
    raiseStorageError(error);
  }
}

export async function uploadPrivate(path: string, buffer: Buffer, contentType: string) {
  await saveObject(path, buffer, { contentType });
  return { path };
}

export async function signedReadUrl(path: string) {
  try {
    const [url] = await adminBucket().file(path).getSignedUrl({
      action: "read",
      expires: Date.now() + 10 * 60 * 1000,
    });
    return url;
  } catch (error) {
    raiseStorageError(error);
  }
}

export async function deleteStoredFile(path: string) {
  if (!path) return;
  try {
    await adminBucket().file(path).delete({ ignoreNotFound: true });
  } catch (error) {
    raiseStorageError(error);
  }
}

export async function uploadImage(path: string, buffer: Buffer, contentType: string) {
  const bucket = adminBucket();
  const token = randomUUID();
  await saveObject(path, buffer, {
    contentType,
    metadata: { firebaseStorageDownloadTokens: token },
  });
  const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
  return { path, url };
}

export async function readUploadedFile(file: FormDataEntryValue | null, minBytes = 800) {
  if (!(file instanceof File)) throw new ApiError(400, "Choose an image to upload.");
  const buffer = Buffer.from(await file.arrayBuffer());
  const contentType = file.type === "image/jpg" ? "image/jpeg" : file.type;
  assertImage(buffer, contentType, minBytes);
  return { buffer, contentType };
}
