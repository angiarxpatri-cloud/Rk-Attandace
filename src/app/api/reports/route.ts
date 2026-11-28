import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { buildReport } from "@/lib/server/insights";
import type { ReportTable } from "@/types";

function csv(table: ReportTable) {
  const lines = [table.columns, ...table.rows].map((row) =>
    row.map((cell) => `"${String(cell).replaceAll("\"", "\"\"")}"`).join(","),
  );
  return `\uFEFF${lines.join("\n")}`;
}

async function xlsx(table: ReportTable) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Report");
  sheet.addRow([table.title]);
  sheet.addRow(table.columns);
  table.rows.forEach((row) => sheet.addRow(row));
  sheet.getRow(2).font = { bold: true };
  sheet.columns.forEach((column) => {
    column.width = 18;
  });
  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

function pdf(table: ReportTable) {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setFontSize(14);
  doc.text(table.title, 40, 36);
  autoTable(doc, {
    startY: 52,
    head: [table.columns],
    body: table.rows.map((row) => row.map(String)),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [37, 99, 235] },
  });
  return new Uint8Array(doc.output("arraybuffer"));
}

export async function GET(request: Request) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    const url = new URL(request.url);
    const table = await buildReport(url);
    const format = url.searchParams.get("format") || "json";
    const filename = `${table.filename}.${format === "xlsx" ? "xlsx" : format === "pdf" ? "pdf" : "csv"}`;
    if (format === "json") return NextResponse.json({ ...table, rows: table.rows.slice(0, 200), preview: true });
    if (format === "csv") {
      return new NextResponse(csv(table), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }
    if (format === "pdf") {
      return new NextResponse(pdf(table), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }
    return new NextResponse(await xlsx(table), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  });
}
