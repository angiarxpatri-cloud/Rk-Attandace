export function sheetValue(value: unknown): string | number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = String(value ?? "");
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}
