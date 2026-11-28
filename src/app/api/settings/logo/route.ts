import { NextResponse } from "next/server";
import { requireRole } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { saveLogo } from "@/lib/server/settings";
import { readUploadedFile, uploadImage } from "@/lib/server/storage";

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireRole(["super_admin"]);
    const file = await readUploadedFile((await request.formData()).get("file"));
    const extension = file.contentType === "image/png" ? "png" : "jpg";
    const saved = await uploadImage(`company/logo.${extension}`, file.buffer, file.contentType);
    return NextResponse.json(await saveLogo(actor, saved.url, saved.path));
  });
}
