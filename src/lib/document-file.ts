const KINDS = [
  ["resume", "Resume"],
  ["aadhaar", "Aadhaar"],
  ["pan", "PAN"],
  ["education", "Education"],
  ["experience", "Experience"],
  ["other", "Other"],
] as const;

export const DOCUMENT_KINDS = KINDS;

export function documentKindLabel(kind: string) {
  return KINDS.find(([value]) => value === kind)?.[1] ?? "Other";
}

export function ownsDocumentPath(employeeId: string, storedPath: string) {
  if (!employeeId || /[\\/]|\.\./.test(employeeId)) return false;
  const prefix = `employee-documents/${employeeId}/`;
  return storedPath.startsWith(prefix) && !storedPath.slice(prefix.length).includes("..") && !storedPath.includes("\\") && !storedPath.includes("//");
}

export function detectedDocumentType(bytes: Uint8Array) {
  if (bytes.length >= 4 && String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === "%PDF") return "application/pdf";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === "RIFF" && String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === "WEBP") return "image/webp";
  return "";
}

export function documentFileProblem(file: { type: string; size: number }) {
  const allowed = ["application/pdf", "image/jpeg", "image/jpg", "image/png", "image/webp"];
  if (file.type && !allowed.includes(file.type)) return "Upload a PDF, JPG, PNG, or WebP file.";
  if (file.size < 32) return "The file looks empty.";
  if (file.size > 5_000_000) return "Document must be smaller than 5 MB.";
  return "";
}

export function documentSize(bytes: number) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
