import "server-only";
import { connection } from "next/server";
import { NextResponse } from "next/server";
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
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  const code = typeof error === "object" && error && "code" in error ? String((error as { code: string }).code) : "";
  if (code.includes("email-already-exists")) {
    return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
  }
  if (code.includes("invalid-password") || code.includes("weak-password")) {
    return NextResponse.json({ error: "Password must be at least 6 characters." }, { status: 400 });
  }
  console.error(error);
  const message = error instanceof Error ? error.message : "Unexpected server error.";
  const status = message.includes("Firebase Admin credentials") ? 503 : 500;
  return NextResponse.json({ error: message }, { status });
}

export async function withApi(handler: () => Promise<NextResponse>) {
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
