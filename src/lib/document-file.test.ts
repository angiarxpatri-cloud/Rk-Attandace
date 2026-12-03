import { describe, expect, it } from "vitest";
import { detectedDocumentType, documentFileProblem, ownsDocumentPath } from "@/lib/document-file";

describe("document files", () => {
  it("recognises the existing allowed file signatures", () => {
    expect(detectedDocumentType(Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBe("application/pdf");
    expect(detectedDocumentType(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]))).toBe("image/jpeg");
    expect(detectedDocumentType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    const webp = new Uint8Array(12);
    webp.set([0x52, 0x49, 0x46, 0x46], 0);
    webp.set([0x57, 0x45, 0x42, 0x50], 8);
    expect(detectedDocumentType(webp)).toBe("image/webp");
    expect(detectedDocumentType(Uint8Array.from([0x4d, 0x5a]))).toBe("");
  });

  it("rejects an oversized or unknown file before upload", () => {
    expect(documentFileProblem({ type: "application/pdf", size: 5_000_001 })).toMatch(/5 MB/);
    expect(documentFileProblem({ type: "text/plain", size: 100 })).toMatch(/PDF/);
    expect(documentFileProblem({ type: "application/pdf", size: 100 })).toBe("");
  });

  it("only accepts a file stored under that employee", () => {
    expect(ownsDocumentPath("emp1", "employee-documents/emp1/file.pdf")).toBe(true);
    expect(ownsDocumentPath("emp1", "employee-documents/emp2/file.pdf")).toBe(false);
    expect(ownsDocumentPath("emp1", "employee-documents/emp1/../emp2/file.pdf")).toBe(false);
    expect(ownsDocumentPath("../emp2", "employee-documents/emp2/file.pdf")).toBe(false);
  });
});