import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { assetQr } from "@/lib/server/assets";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    const origin = new URL(request.url).origin;
    const result = await assetQr(actor, id, origin);
    return new Response(result.svg, { headers: { "Content-Type": "image/svg+xml", "Content-Disposition": `inline; filename="${result.code}.svg"` } });
  });
}
