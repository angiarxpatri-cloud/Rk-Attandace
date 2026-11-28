import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { confirmAttendanceEvidence, deleteAttendanceEvidence, openAttendanceEvidence, purgeExpiredEvidence } from "@/lib/server/evidence";
import { ApiError, readJson, withApi } from "@/lib/server/http";

const kindSchema = z.enum(["check_in", "check_out"]);

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin"]);
    const url = new URL(request.url);
    const id = url.searchParams.get("id") || "";
    const parsed = kindSchema.safeParse(url.searchParams.get("kind"));
    if (!id || !parsed.success) throw new ApiError(400, "Choose the punch selfie to open.");
    return NextResponse.json(await openAttendanceEvidence(actor, id, parsed.data));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin"]);
    const input = await readJson(request, z.object({
      action: z.enum(["confirm", "delete", "purge"]),
      id: z.string().min(1).optional(),
      kind: kindSchema.optional(),
    }));
    if (input.action === "purge") return NextResponse.json(await purgeExpiredEvidence(actor));
    if (!input.id || !input.kind) throw new ApiError(400, "Choose the punch selfie to update.");
    if (input.action === "confirm") return NextResponse.json(await confirmAttendanceEvidence(actor, input.id, input.kind));
    return NextResponse.json(await deleteAttendanceEvidence(actor, input.id, input.kind));
  });
}
