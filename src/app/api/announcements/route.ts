import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { announcementSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { adminDb } from "@/lib/firebase/admin";
import { createAnnouncement, listAnnouncements } from "@/lib/server/people";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser();
    const activeOnly = actor.role === "employee" || actor.role === "kiosk";
    let items = await listAnnouncements(activeOnly);
    if (actor.role === "employee") {
      const departmentId = actor.employeeId ? String((await adminDb().collection("employees").doc(actor.employeeId).get()).data()?.departmentId ?? "") : "";
      items = items.filter((item) => item.audience === "all" || item.departmentId === departmentId);
    }
    return NextResponse.json({ items });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return NextResponse.json(await createAnnouncement(actor, await readJson(request, announcementSchema)));
  });
}
