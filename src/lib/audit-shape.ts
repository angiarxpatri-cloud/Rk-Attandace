const SECRET = /password|token|secret|credential|devicekey|keyhash|otp|aadhaar|ifsc|accountnumber|bank/i;
const FAILURE = /failed|forbidden|blocked|rejected/i;

export type AuditChange = {
  field: string;
  before: string | number | boolean | null;
  after: string | number | boolean | null;
};

export function auditResult(action: string, explicit?: string): "success" | "failure" {
  if (explicit === "failure" || explicit === "success") return explicit;
  return FAILURE.test(action) ? "failure" : "success";
}

function plain(value: unknown): string | number | boolean | null {
  if (value == null) return null;
  if (typeof value === "string") return value.slice(0, 120);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    const text = value.filter((item) => typeof item === "string" || typeof item === "number").join(", ");
    return text.slice(0, 120);
  }
  return null;
}

export function auditChanges(before?: Record<string, unknown> | null, after?: Record<string, unknown> | null): AuditChange[] {
  const left = before ?? {};
  const right = after ?? {};
  const rows: AuditChange[] = [];
  for (const field of new Set([...Object.keys(left), ...Object.keys(right)])) {
    if (SECRET.test(field)) continue;
    const previous = plain(left[field]);
    const next = plain(right[field]);
    if (previous === next) continue;
    rows.push({ field, before: previous, after: next });
    if (rows.length === 12) break;
  }
  return rows;
}

export function scrubAudit(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const clean: Record<string, unknown> = {};
  Object.entries(value as Record<string, unknown>).forEach(([key, item]) => {
    if (SECRET.test(key)) return;
    const stored = plain(item);
    if (stored !== null) clean[key] = stored;
  });
  return clean;
}

export function csvCell(value: unknown) {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll("\"", "\"\"")}"`;
}
