import { audit, auditCsv, listAudit } from "@/lib/server/audit";
import { requireUser } from "@/lib/server/auth";
import { ApiError, withApi } from "@/lib/server/http";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin"]);
    const url = new URL(request.url);
    const listed = await listAudit(actor, url, url.searchParams.get("format") === "csv" ? { pageSize: 1000, scanCap: 2000 } : undefined);
    if (url.searchParams.get("format") === "csv") {
      await audit(actor, {
        action: "audit.export",
        module: "auditLogs",
        entity: "auditLogs",
        entityId: "export",
        summary: `Exported ${listed.items.length} audit rows.`,
      });
      return new Response(auditCsv(listed.items), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": "attachment; filename=\"audit-logs.csv\"",
          "X-Audit-Truncated": listed.nextCursor ? "1" : "0",
        },
      });
    }
    return Response.json(listed);
  });
}

export async function POST() {
  return withApi(async () => {
    throw new ApiError(405, "Audit logs are written by the server and cannot be added from the client.");
  });
}

export async function PATCH() {
  return withApi(async () => {
    throw new ApiError(405, "Audit logs cannot be edited or deleted.");
  });
}

export async function DELETE() {
  return withApi(async () => {
    throw new ApiError(405, "Audit logs cannot be edited or deleted.");
  });
}
