import "server-only";
import { connection } from "next/server";
import type { ZodType } from "zod";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function jsonError(error: unknown) {
  if (error instanceof ApiError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  const code = typeof error === "object" && error && "code" in error ? String((error as { code: string }).code) : "";
  if (code.includes("email-already-exists")) {
    return Response.json({ error: "An account with this email already exists." }, { status: 409 });
  }
  if (code.includes("invalid-password") || code.includes("weak-password")) {
    return Response.json({ error: "Choose a stronger password." }, { status: 400 });
  }
  const raw = error instanceof Error ? error.message : "";
  const safe = raw.replace(/-----BEGIN[\s\S]*?-----END[^-]*-----/g, "[redacted]").slice(0, 500);
  console.error(error instanceof Error ? error.name : "Error", safe);
  if (raw.includes("Firebase Admin credentials")) {
    return Response.json({ error: "The server is not configured for Firebase Admin." }, { status: 503 });
  }
  return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
}

export async function withApi(handler: () => Promise<Response>) {
  await connection();
  try {
    return await handler();
  } catch (error) {
    return jsonError(error);
  }
}

export async function readJson<T>(request: Request, schema: ZodType<T>) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "Request body must be JSON.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues.map((issue) => issue.message).join(" "));
  }
  return parsed.data;
}
