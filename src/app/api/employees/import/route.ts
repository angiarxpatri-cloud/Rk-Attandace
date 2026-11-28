import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { commitEmployeeImport, previewEmployeeImport } from "@/lib/server/directory";
import { ApiError, withApi } from "@/lib/server/http";

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Choose a CSV or Excel file.");
    const name = file.name.toLowerCase();
    if (!name.endsWith(".csv") && !name.endsWith(".xlsx")) throw new ApiError(400, "Upload a .csv or .xlsx file.");
    const buffer = Buffer.from(await file.arrayBuffer());
    if (form.get("mode") === "commit") return NextResponse.json(await commitEmployeeImport(actor, buffer, file.name));
    const preview = await previewEmployeeImport(buffer, file.name);
    return NextResponse.json({ total: preview.total, valid: preview.valid, invalid: preview.invalid, rows: preview.rows });
  });
}
