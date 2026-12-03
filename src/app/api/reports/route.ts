import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { ApiError, withApi } from "@/lib/server/http";
import { sheetValue } from "@/lib/sheet-value";
import { audit } from "@/lib/server/audit";
import { buildReport } from "@/lib/server/insights";
import { getSettings } from "@/lib/server/settings";
import { formatCompanyDateTime } from "@/lib/time";
import type { ReportTable } from "@/types";

function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll("\"", "\"\"")}"`;
}

function csv(table: ReportTable, generatedAt: string) {
  const lines = [[`Generated ${generatedAt}`], table.columns, ...table.rows].map((row) => row.map((cell) => csvCell(cell)).join(","));
  return `\uFEFF${lines.join("\n")}`;
}

async function xlsx(table: ReportTable, generatedAt: string) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet((table.filename || "Report").replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Report");
  sheet.addRow([table.title]);
  sheet.addRow([`Generated ${generatedAt}`]);
  sheet.addRow(table.columns);
  table.rows.forEach((row) => sheet.addRow(row.map((cell) => sheetValue(cell))));
  sheet.getRow(3).font = { bold: true };
  table.columns.forEach((column, index) => {
    const width = Math.min(42, Math.max(12, column.length + 4));
    const sheetColumn = sheet.getColumn(index + 1);
    sheetColumn.width = width;
  });
  sheet.views = [{ state: "frozen", ySplit: 3 }];
  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

function pdf(table: ReportTable, companyName: string, generatedAt: string) {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setFontSize(11);
  doc.text(companyName || "Company", 40, 28);
  doc.setFontSize(14);
  doc.text(table.title, 40, 48);
  doc.setFontSize(9);
  doc.text(`Generated ${generatedAt}`, 40, 64);
  autoTable(doc, {
    startY: 76,
    head: [table.columns],
    body: table.rows.map((row) => row.map(String)),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [79, 70, 229] },
    didDrawPage: () => {
      const width = doc.internal.pageSize.getWidth();
      const height = doc.internal.pageSize.getHeight();
      doc.setFontSize(8);
      doc.text(`Page ${doc.getCurrentPageInfo().pageNumber}`, width - 70, height - 18);
    },
  });
  return new Uint8Array(doc.output("arraybuffer"));
}

function present(table: ReportTable, url: URL, generatedAt: string) {
  let columns = table.columns;
  let rows = table.rows.map((row) => [...row]);
  const selected = (url.searchParams.get("columns") || "").split(",").map((item) => item.trim()).filter(Boolean);
  if (selected.length) {
    const indexes = columns.map((column, index) => selected.includes(column) ? index : -1).filter((index) => index >= 0);
    columns = indexes.map((index) => columns[index]);
    rows = rows.map((row) => indexes.map((index) => row[index] ?? ""));
  }
  const [sortColumn, direction] = (url.searchParams.get("sort") || "").split(":");
  const sortIndex = columns.indexOf(sortColumn);
  if (sortIndex >= 0) {
    rows.sort((left, right) => {
      const compared = typeof left[sortIndex] === "number" && typeof right[sortIndex] === "number"
        ? Number(left[sortIndex]) - Number(right[sortIndex])
        : String(left[sortIndex] ?? "").localeCompare(String(right[sortIndex] ?? ""));
      return direction === "desc" ? -compared : compared;
    });
  }
  const total = rows.length;
  const format = url.searchParams.get("format") || "json";
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") || 50)));
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const visible = format === "json" ? rows.slice((page - 1) * pageSize, page * pageSize) : rows;
  return { ...table, columns, rows: visible, total, page, pageSize, generatedAt };
}

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const url = new URL(request.url);
    const settings = await getSettings();
    const table = present(await buildReport(actor, url), url, formatCompanyDateTime(new Date().toISOString(), settings.timezone));
    const format = url.searchParams.get("format") || "json";
    if (!["json", "csv", "pdf", "xlsx"].includes(format)) throw new ApiError(400, "Choose CSV, Excel, or PDF.");
    const filename = `${table.filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80) || "report"}.${format === "json" ? "csv" : format}`;
    if (format === "json") return Response.json({ ...table, preview: true });
    await audit(actor, {
      action: "report.export",
      module: "reports",
      entity: "reports",
      entityId: url.searchParams.get("type") || "daily",
      summary: `Exported ${table.total} ${format} rows for ${table.title}.`,
    });
    if (format === "csv") {
      return new Response(csv(table, table.generatedAt), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }
    if (format === "pdf") {
      return new Response(pdf(table, settings.companyName, table.generatedAt), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }
    return new Response(await xlsx(table, table.generatedAt), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  });
}
