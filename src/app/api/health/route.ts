import { NextResponse } from "next/server";

/** Liveness only. It does not check Firebase, and it returns no configuration. */
export function GET() {
  return NextResponse.json(
    { status: "ok", service: "auren-hrms" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
