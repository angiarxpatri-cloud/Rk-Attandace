import { applicationTextSchema } from "@/lib/validators";
import { ApiError, withApi } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { submitApplication } from "@/lib/server/recruitment";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    rateLimit("careers:apply", 40, 15 * 60_000);
    const { id } = await context.params;
    const form = await request.formData();
    const text = Object.fromEntries([...form.entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
    const parsed = applicationTextSchema.safeParse(text);
    if (!parsed.success) throw new ApiError(400, parsed.error.issues.map((issue) => issue.message).join(" "));
    rateLimit(`careers:${parsed.data.email.toLowerCase()}`, 3, 60 * 60_000);
    const file = form.get("resume");
    if (!(file instanceof File)) throw new ApiError(400, "Attach a resume.");
    return Response.json(await submitApplication(id, parsed.data, { buffer: Buffer.from(await file.arrayBuffer()), contentType: file.type || "application/octet-stream", name: file.name || "resume" }));
  });
}
