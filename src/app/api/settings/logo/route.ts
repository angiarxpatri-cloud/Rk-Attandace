import { randomBytes } from "crypto";
import { requireRole } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { getSettings, saveLogo } from "@/lib/server/settings";
import { deleteStoredFile, readUploadedFile, uploadImage } from "@/lib/server/storage";

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireRole(["super_admin"]);
    const previous = await getSettings();
    const file = await readUploadedFile((await request.formData()).get("file"), 32);
    const extension = file.contentType === "image/png" ? "png" : file.contentType === "image/webp" ? "webp" : "jpg";
    const saved = await uploadImage(`company/logo-${randomBytes(6).toString("hex")}.${extension}`, file.buffer, file.contentType);
    try {
      const result = await saveLogo(actor, saved.url, saved.path);
      if (previous.logoPath && previous.logoPath !== saved.path && previous.logoPath.startsWith("company/logo")) {
        await deleteStoredFile(previous.logoPath).catch(() => undefined);
      }
      return Response.json(result);
    } catch (error) {
      await deleteStoredFile(saved.path).catch(() => undefined);
      throw error;
    }
  });
}
