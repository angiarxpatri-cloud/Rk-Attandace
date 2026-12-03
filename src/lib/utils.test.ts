import { describe, expect, it } from "vitest";
import { internalPath } from "@/lib/utils";

describe("internal paths", () => {
  it("keeps employee portal links and rejects outside addresses", () => {
    expect(internalPath("/employee/leaves")).toBe("/employee/leaves");
    expect(internalPath("  /employee/payslips  ")).toBe("/employee/payslips");
    expect(internalPath("https://example.com")).toBe("");
    expect(internalPath("//example.com")).toBe("");
    expect(internalPath("/\\example")).toBe("");
  });
});
