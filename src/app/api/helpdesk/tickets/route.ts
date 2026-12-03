import { HR_ROLES } from "@/types";
import { ticketSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { createTicket, listTickets } from "@/lib/server/helpdesk";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const url = new URL(request.url);
    return Response.json(await listTickets(actor, {
      q: url.searchParams.get("q") || "",
      status: url.searchParams.get("status") || "",
      priority: url.searchParams.get("priority") || "",
      categoryId: url.searchParams.get("categoryId") || "",
      departmentId: url.searchParams.get("departmentId") || "",
      requesterId: url.searchParams.get("requesterId") || "",
      assigneeId: url.searchParams.get("assigneeId") || "",
      from: url.searchParams.get("from") || "",
      to: url.searchParams.get("to") || "",
      mine: url.searchParams.get("mine") === "1",
      page: Number(url.searchParams.get("page") || 0),
      sort: url.searchParams.get("sort") || "",
    }));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser([...HR_ROLES, "employee"]);
    return Response.json(await createTicket(actor, await readJson(request, ticketSchema)));
  });
}
