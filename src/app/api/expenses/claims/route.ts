import { HR_ROLES } from "@/types";
import { expenseClaimSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listClaims, saveClaim } from "@/lib/server/expenses";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const url = new URL(request.url);
    return Response.json(await listClaims(actor, {
      q: url.searchParams.get("q") || "",
      status: url.searchParams.get("status") || "",
      paymentStatus: url.searchParams.get("paymentStatus") || "",
      departmentId: url.searchParams.get("departmentId") || "",
      employeeId: url.searchParams.get("employeeId") || "",
      categoryId: url.searchParams.get("categoryId") || "",
      from: url.searchParams.get("from") || "",
      to: url.searchParams.get("to") || "",
      page: Number(url.searchParams.get("page") || 0),
    }));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    return Response.json(await saveClaim(actor, null, await readJson(request, expenseClaimSchema)));
  });
}
