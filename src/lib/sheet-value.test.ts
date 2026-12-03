import { describe, expect, it } from "vitest";
import { sheetValue } from "@/lib/sheet-value";

describe("spreadsheet cell values", () => {
  it("keeps numbers numeric and prefixes formula text", () => {
    expect(sheetValue(12.5)).toBe(12.5);
    expect(sheetValue(-4)).toBe(-4);
    expect(sheetValue("=cmd")).toBe("'=cmd");
    expect(sheetValue("+1")).toBe("'+1");
    expect(sheetValue("-name")).toBe("'-name");
    expect(sheetValue("@sum")).toBe("'@sum");
    expect(sheetValue("EMP-0007")).toBe("EMP-0007");
    expect(sheetValue("Satya")).toBe("Satya");
  });
});
