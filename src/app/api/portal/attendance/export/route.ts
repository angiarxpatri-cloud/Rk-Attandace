import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { listAttendance } from "@/lib/server/timekeeping";
import { formatCompanyTime } from "@/lib/time";
import { formatMinutes } from "@/lib/utils";

function csvCell(value: string) {
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll("\"", "\"\"")}"`;
}

function csv(columns: string[], rows: string[][]) {
  const lines = [columns, ...rows].map((row) => row.map((cell) => csvCell(cell)).join(","));
  return `\uFEFF${lines.join("\n")}`;
}

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    const url = new URL(request.url);
    const table = await listAttendance(actor, url);
    const columns = ["Date", "Check in", "Check out", "Hours", "Status", "Verification"];
    const rows = table.items.map((record) => [
      record.date,
      formatCompanyTime(record.checkInAt, table.timezone),
      formatCompanyTime(record.checkOutAt, table.timezone),
      formatMinutes(record.workMinutes),
      record.status,
      record.verification.identityMatched && record.verification.livenessPassed ? "Verified" : "Recorded",
    ]);
    const format = url.searchParams.get("format") || "csv";
    if (format === "pdf") {
      const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      doc.setFontSize(14);
      doc.text("My attendance", 40, 36);
      autoTable(doc, { startY: 52, head: [columns], body: rows, styles: { fontSize: 9 }, headStyles: { fillColor: [79, 70, 229] } });
      return new Response(new Uint8Array(doc.output("arraybuffer")), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": "attachment; filename=\"my-attendance.pdf\"" },
      });
    }
    return new Response(csv(columns, rows), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\"my-attendance.csv\"" },
    });
  });
}
