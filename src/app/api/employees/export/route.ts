import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { exportEmployees } from "@/lib/server/directory";
import { withApi } from "@/lib/server/http";
import { getSettings } from "@/lib/server/settings";

function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll("\"", "\"\"")}"`;
}

function csv(columns: string[], rows: (string | number)[][]) {
  const lines = [columns, ...rows].map((row) => row.map((cell) => csvCell(cell)).join(","));
  return `\uFEFF${lines.join("\n")}`;
}

export async function GET(request: Request) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    const [table, settings] = await Promise.all([exportEmployees(), getSettings()]);
    const format = new URL(request.url).searchParams.get("format") || "csv";
    if (format === "pdf") {
      const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      doc.setFontSize(11);
      doc.text(settings.companyName || "Company", 40, 28);
      doc.setFontSize(14);
      doc.text("Employee directory", 40, 48);
      autoTable(doc, {
        startY: 64,
        head: [table.columns],
        body: table.rows.map((row) => row.map(String)),
        styles: { fontSize: 8 },
        headStyles: { fillColor: [79, 70, 229] },
        didDrawPage: () => {
          const width = doc.internal.pageSize.getWidth();
          const height = doc.internal.pageSize.getHeight();
          doc.setFontSize(8);
          doc.text(`Page ${doc.getCurrentPageInfo().pageNumber}`, width - 70, height - 18);
        },
      });
      return new Response(new Uint8Array(doc.output("arraybuffer")), {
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
      return new Response(new Uint8Array(buffer), {
        headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": "attachment; filename=\"employees.xlsx\"" },
      });
    }
    return new Response(csv(table.columns, table.rows), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\"employees.csv\"" },
    });
  });
}
