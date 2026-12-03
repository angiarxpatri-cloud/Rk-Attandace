export const ASSET_STATUSES = ["available", "allocated", "under_maintenance", "damaged", "lost", "retired", "disposed"] as const;
export const ALLOCATION_STATUSES = ["pending", "allocated", "returned", "overdue", "lost", "damaged"] as const;
export const RETURN_CONDITIONS = ["excellent", "good", "fair", "damaged", "non_functional", "incomplete"] as const;
export const MAINTENANCE_TYPES = ["preventive", "corrective", "emergency", "inspection"] as const;
export const MAINTENANCE_STATUSES = ["open", "assigned", "in_progress", "waiting_for_parts", "completed", "cancelled"] as const;
export const STOCK_MOVES = ["inward", "outward", "adjustment", "transfer", "issue", "return"] as const;

export const STANDARD_CATEGORIES = [
  ["Desktop", "Computing Devices"],
  ["Laptop", "Computing Devices"],
  ["Workstation", "Computing Devices"],
  ["Server", "Computing Devices"],
  ["Thin Client", "Computing Devices"],
  ["Router", "Networking Equipment"],
  ["Switch", "Networking Equipment"],
  ["Firewall", "Networking Equipment"],
  ["Access Point", "Networking Equipment"],
  ["Modem", "Networking Equipment"],
  ["Network Rack", "Networking Equipment"],
  ["Printer", "Printing and Scanning"],
  ["Scanner", "Printing and Scanning"],
  ["Multifunction Printer", "Printing and Scanning"],
  ["CCTV Camera", "Security and Surveillance"],
  ["NVR", "Security and Surveillance"],
  ["DVR", "Security and Surveillance"],
  ["Biometric Device", "Security and Surveillance"],
  ["Access Control Device", "Security and Surveillance"],
  ["UPS", "Power and Accessories"],
  ["Inverter", "Power and Accessories"],
  ["Battery", "Power and Accessories"],
  ["Monitor", "Power and Accessories"],
  ["Keyboard", "Power and Accessories"],
  ["Mouse", "Power and Accessories"],
  ["Headset", "Power and Accessories"],
  ["Webcam", "Power and Accessories"],
  ["Other Accessories", "Power and Accessories"],
] as const;

const OPEN_ALLOCATION = new Set(["pending", "allocated"]);

export function allocationIsOpen(status: string) {
  return OPEN_ALLOCATION.has(status);
}

export function displayAllocationStatus(status: string, expectedReturn: string, today: string) {
  if (allocationIsOpen(status) && expectedReturn && expectedReturn < today) return "overdue";
  return status;
}

export function conditionToAssetStatus(condition: string) {
  if (condition === "damaged" || condition === "non_functional") return "damaged";
  if (condition === "incomplete") return "under_maintenance";
  if (condition === "excellent" || condition === "good" || condition === "fair") return "available";
  return "";
}

export function nextStock(current: number, move: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 0) return { quantity: current, error: "Enter a whole quantity of zero or more." };
  if (move === "transfer") return { quantity: current, error: "" };
  const delta = move === "outward" || move === "issue" ? -quantity : move === "adjustment" ? quantity - current : quantity;
  const next = current + (move === "adjustment" ? 0 : delta);
  const resolved = move === "adjustment" ? quantity : next;
  if (resolved < 0) return { quantity: current, error: "That movement would make the stock negative." };
  return { quantity: resolved, error: "" };
}

export function maskSecret(value: string) {
  const clean = value.trim();
  if (!clean) return "";
  if (clean.length <= 4) return "••••";
  return `${"•".repeat(Math.min(clean.length - 4, 12))}${clean.slice(-4)}`;
}

export function warrantyBucket(expiry: string, today: string) {
  if (!expiry) return "not_recorded";
  if (expiry < today) return "expired";
  const end = Date.parse(`${expiry}T00:00:00Z`);
  const start = Date.parse(`${today}T00:00:00Z`);
  const days = Math.round((end - start) / 86_400_000);
  if (days <= 30) return "within_30";
  if (days <= 60) return "within_60";
  return "active";
}

export function csvCell(value: unknown) {
  const text = String(value ?? "");
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${guarded.replaceAll("\"", "\"\"")}"`;
}
