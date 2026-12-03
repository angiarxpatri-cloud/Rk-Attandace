import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { expenseSummary } from "@/lib/server/expenses";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const url = new URL(request.url);
    return Response.json(await expenseSummary(actor, {
      from: url.searchParams.get("from") || "",
      to: url.searchParams.get("to") || "",
      departmentId: url.searchParams.get("departmentId") || "",
      employeeId: url.searchParams.get("employeeId") || "",
      categoryId: url.searchParams.get("categoryId") || "",
      status: url.searchParams.get("status") || "",
      paymentStatus: url.searchParams.get("paymentStatus") || "",
    }));
  });
}
