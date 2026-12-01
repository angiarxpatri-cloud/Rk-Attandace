import { HR_ROLES } from "@/types";
import { notificationPatchSchema, notificationSendSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { ApiError, readJson, withApi } from "@/lib/server/http";
import { deleteOwnNotification, listAdminNotifications, listNotifications, markNotifications, sendManagedNotification } from "@/lib/server/notify";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser();
    if (actor.role === "kiosk") throw new ApiError(403, "Kiosk accounts do not have a notification center.");
    const url = new URL(request.url);
    if (url.searchParams.get("scope") === "admin") {
      if (!HR_ROLES.includes(actor.role)) throw new ApiError(403, "Only HR can review notification history.");
      return Response.json(await listAdminNotifications({
        type: url.searchParams.get("type") || "",
        employeeId: url.searchParams.get("employeeId") || "",
        q: url.searchParams.get("q") || "",
      }));
    }
    const page = Number(url.searchParams.get("page") || "0");
    return Response.json(await listNotifications(actor.uid, {
      type: url.searchParams.get("type") || "",
      read: url.searchParams.get("read") || "",
      q: url.searchParams.get("q") || "",
      from: url.searchParams.get("from") || "",
      to: url.searchParams.get("to") || "",
      page: Number.isFinite(page) ? page : 0,
    }));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const input = await readJson(request, notificationSendSchema);
    const result = await sendManagedNotification(input);
    await audit(actor, { action: "notification.send", entity: "notifications", entityId: actor.uid, summary: `Sent “${input.title}” to ${result.count} employee account(s).` });
    return Response.json(result);
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const actor = await requireUser();
    if (actor.role === "kiosk") throw new ApiError(403, "Kiosk accounts do not have a notification center.");
    return Response.json(await markNotifications(actor.uid, await readJson(request, notificationPatchSchema)));
  });
}

export async function DELETE(request: Request) {
  return withApi(async () => {
    const actor = await requireUser();
    if (actor.role === "kiosk") throw new ApiError(403, "Kiosk accounts do not have a notification center.");
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!id) throw new ApiError(400, "Choose a notification.");
    await deleteOwnNotification(actor.uid, id);
    return Response.json({ ok: true });
  });
}
