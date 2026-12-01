import { requireUser } from "@/lib/server/auth";
import { ApiError, withApi } from "@/lib/server/http";
import { payslipPdf } from "@/lib/server/payroll";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser();
    if (actor.role === "kiosk") throw new ApiError(403, "Kiosk accounts cannot download payslips.");
    const { id } = await context.params;
    const file = await payslipPdf(actor, id);
    return new Response(file.buffer, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${file.filename.replace(/[^A-Za-z0-9._-]+/g, "-")}"`,
      },
    });
  });
}
