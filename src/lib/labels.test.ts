import { describe, expect, it } from "vitest";
import { destinationForRole, homeForRole, safeInternalPath } from "@/lib/labels";

describe("safeInternalPath", () => {
  it("keeps in-app paths and drops off-site targets", () => {
    expect(safeInternalPath("/employee/leaves?month=1")).toBe("/employee/leaves?month=1");
    expect(safeInternalPath("//evil.example")).toBeNull();
    expect(safeInternalPath("/\\evil.example")).toBeNull();
    expect(safeInternalPath("https://evil.example")).toBeNull();
    expect(safeInternalPath("/employee/../../admin")).toBeNull();
    expect(safeInternalPath(null)).toBeNull();
  });
});

describe("destinationForRole", () => {
  it("sends each role to its own workspace", () => {
    expect(homeForRole("employee")).toBe("/employee/dashboard");
    expect(homeForRole("kiosk")).toBe("/kiosk");
    expect(homeForRole("hr_admin")).toBe("/admin/dashboard");
    expect(destinationForRole("employee", "/admin/users")).toBe("/employee/dashboard");
    expect(destinationForRole("employee", "/employee/attendance")).toBe("/employee/attendance");
    expect(destinationForRole("kiosk", "/admin/dashboard")).toBe("/kiosk");
    expect(destinationForRole("kiosk", "/kiosk")).toBe("/kiosk");
    expect(destinationForRole("hr_admin", "/admin/users")).toBe("/admin/dashboard");
    expect(destinationForRole("hr_admin", "/admin/settings")).toBe("/admin/dashboard");
    expect(destinationForRole("hr_admin", "/admin/employees")).toBe("/admin/employees");
    expect(destinationForRole("super_admin", "/admin/users")).toBe("/admin/users");
    expect(destinationForRole("super_admin", "//evil.example/admin")).toBe("/admin/dashboard");
  });
});
