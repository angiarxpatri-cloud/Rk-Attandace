import ExcelJS from "exceljs";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { adminDb } from "@/lib/firebase/admin";
import { payrollPreview } from "@/lib/server/payroll";
import { getSettings } from "@/lib/server/settings";
import { companyToday } from "@/lib/time";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const url = new URL(request.url);
    const settings = await getSettings();
    const period = url.searchParams.get("period") || companyToday(settings.timezone).slice(0, 7);
    const kind = url.searchParams.get("kind") || "register";
    const departmentId = url.searchParams.get("departmentId") || "";
    const employeeId = url.searchParams.get("employeeId") || "";
    if (kind === "revisions") {
      const [profiles, people] = await Promise.all([
        adminDb().collection("employeeSalaryProfiles").get(),
        adminDb().collection("employees").get(),
      ]);
      const names = new Map(people.docs.map((doc) => [doc.id, doc.data()]));
      const columns = ["Employee", "Code", "Effective date", "Gross", "Net", "Reason", "Changed by"];
      const rows = profiles.docs.flatMap((doc) => {
        const employee = names.get(doc.id) ?? {};
        if (departmentId && employee.departmentId !== departmentId) return [];
        if (employeeId && doc.id !== employeeId) return [];
        const revisions = Array.isArray(doc.data().revisions) ? doc.data().revisions as { effectiveFrom?: string; gross?: number; net?: number; reason?: string; byName?: string }[] : [];
        return revisions.map((item) => [employee.fullName, employee.employeeCode, item.effectiveFrom, item.gross, item.net, item.reason, item.byName]);
      });
      return respond(columns, rows, url.searchParams.get("format") || "json");
    }
    const preview = await payrollPreview(actor, period);
    let records = preview.records as Record<string, unknown>[];
    if (departmentId) records = records.filter((item) => item.departmentId === departmentId);
    if (employeeId) records = records.filter((item) => item.employeeId === employeeId);
    const columns = kind === "deductions"
      ? ["Employee", "Code", "Department", "Deductions", "Net"]
      : kind === "payment"
        ? ["Employee", "Code", "Net", "Status", "Payment date", "Reference"]
        : kind === "earnings"
          ? ["Employee", "Code", "Department", "Gross", "Net"]
          : kind === "overtime"
            ? ["Employee", "Code", "Overtime minutes", "Net"]
            : kind === "unpaid"
              ? ["Employee", "Code", "Unpaid leave days", "Paid days", "Net"]
              : ["Employee", "Code", "Department", "Paid days", "Unpaid leave", "Gross", "Deductions", "Net", "Status"];
    const rows = records.map((item) => {
      const payment = item.payment && typeof item.payment === "object" ? item.payment as { date?: string; reference?: string } : {};
      if (kind === "deductions") return [item.employeeName, item.employeeCode, item.departmentName, item.totalDeductions, item.net];
      if (kind === "payment") {
        const paid = item.status === "PAID";
        return [item.employeeName, item.employeeCode, item.net, item.status, paid ? payment.date ?? "" : "", paid ? payment.reference ?? "" : ""];
      }
      if (kind === "earnings") return [item.employeeName, item.employeeCode, item.departmentName, item.gross, item.net];
      if (kind === "overtime") return [item.employeeName, item.employeeCode, item.overtimeMinutes, item.net];
      if (kind === "unpaid") return [item.employeeName, item.employeeCode, item.unpaidLeaveDays, item.paidDays, item.net];
      return [item.employeeName, item.employeeCode, item.departmentName, item.paidDays, item.unpaidLeaveDays, item.gross, item.totalDeductions, item.net, item.status];
    });
    return respond(columns, rows, url.searchParams.get("format") || "json");
  });
}

async function respond(columns: string[], rows: unknown[][], format: string) {
  if (format === "csv") {
    const lines = [columns, ...rows].map((row) => row.map((cell) => {
      let text = String(cell ?? "");
      if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
      return `"${text.replaceAll("\"", "\"\"")}"`;
    }).join(","));
    return new Response(`\uFEFF${lines.join("\n")}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": "attachment; filename=\"payroll-report.csv\"",
      },
    });
  }
  if (format === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Payroll");
    sheet.addRow(columns);
    rows.forEach((row) => sheet.addRow(row.map((cell) => {
      if (typeof cell === "number") return cell;
      const text = String(cell ?? "");
      return /^[=+@\t\r]/.test(text) ? `'${text}` : cell;
    })));
    sheet.getRow(1).font = { bold: true };
    columns.forEach((column, index) => {
      sheet.getColumn(index + 1).width = Math.min(36, Math.max(12, column.length + 4));
    });
    const buffer = await workbook.xlsx.writeBuffer();
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": "attachment; filename=\"payroll-report.xlsx\"",
      },
    });
  }
  return Response.json({ columns, rows });
}
