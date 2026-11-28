import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { saveLogo } from "@/lib/server/settings";
import { readUploadedFile, uploadImage } from "@/lib/server/storage";

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const file = await readUploadedFile((await request.formData()).get("file"));
    const extension = file.contentType === "image/png" ? "png" : "jpg";
    const saved = await uploadImage(`company/logo.${extension}`, file.buffer, file.contentType);
    return NextResponse.json(await saveLogo(actor, saved.url, saved.path));
  });
}
