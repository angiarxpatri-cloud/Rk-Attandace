import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { exportEmployees } from "@/lib/server/directory";
import { withApi } from "@/lib/server/http";

function csv(columns: string[], rows: (string | number)[][]) {
  const lines = [columns, ...rows].map((row) => row.map((cell) => `"${String(cell).replaceAll("\"", "\"\"")}"`).join(","));
  return `\uFEFF${lines.join("\n")}`;
}

export async function GET(request: Request) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    const table = await exportEmployees();
    const format = new URL(request.url).searchParams.get("format") || "csv";
    if (format === "pdf") {
      const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      doc.setFontSize(14);
      doc.text("RK Life Care employee directory", 40, 36);
      autoTable(doc, { startY: 52, head: [table.columns], body: table.rows.map((row) => row.map(String)), styles: { fontSize: 8 }, headStyles: { fillColor: [79, 70, 229] } });
      return new NextResponse(new Uint8Array(doc.output("arraybuffer")), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": "attachment; filename=\"employees.pdf\"" },
      });
    }
    if (format === "xlsx") {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Employees");
      sheet.addRow(table.columns);
      table.rows.forEach((row) => sheet.addRow(row));
      sheet.getRow(1).font = { bold: true };
      const buffer = await workbook.xlsx.writeBuffer();
      return new NextResponse(new Uint8Array(buffer), {
        headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": "attachment; filename=\"employees.xlsx\"" },
      });
    }
    return new NextResponse(csv(table.columns, table.rows), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\"employees.csv\"" },
    });
  });
}
