import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { ApiError, withApi } from "@/lib/server/http";
import { setEmployeePhoto } from "@/lib/server/people";
import { readUploadedFile, uploadImage } from "@/lib/server/storage";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser([...HR_ROLES, "employee"]);
    const { id } = await context.params;
    if (actor.role === "employee" && actor.employeeId !== id) throw new ApiError(403, "You can only update your own photo.");
    const form = await request.formData();
    const file = await readUploadedFile(form.get("file"));
    const extension = file.contentType === "image/png" ? "png" : file.contentType === "image/webp" ? "webp" : "jpg";
    const saved = await uploadImage(`employee-photos/${id}/profile.${extension}`, file.buffer, file.contentType);
    return NextResponse.json(await setEmployeePhoto(actor, id, saved.url, saved.path));
  });
}
