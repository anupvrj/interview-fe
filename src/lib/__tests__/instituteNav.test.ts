import { describe, expect, it } from "vitest";
import { getDashboardNavItems } from "@/lib/dashboard-nav";
import { deriveAvailableRoles } from "@/lib/roles";

const titles = (role: Parameters<typeof getDashboardNavItems>[0]) =>
  getDashboardNavItems(role, "inst_1", "institution_admin").map((i) => i.title);

describe("institute menu per staff role", () => {
  it("placement head sees every institute page", () => {
    expect(titles("institution_admin")).toEqual(["Overview", "Students", "Batches", "Schedules", "Analytics", "Settings", "Plan & usage", "Your Profile"]);
  });

  it("coordinator gets batches and schedules but not settings or billing", () => {
    expect(titles("institution_interview_manager")).toEqual(["Overview", "Students", "Batches", "Schedules", "Analytics", "Your Profile"]);
  });

  it("faculty/viewer gets read pages only", () => {
    expect(titles("institution_moderator")).toEqual(["Overview", "Students", "Analytics", "Your Profile"]);
  });

  it("every staff role gets the institute workspace (it used to be only the placement head)", () => {
    for (const accessRole of ["institution_admin", "institution_interview_manager", "institution_moderator"] as const) {
      expect(deriveAvailableRoles({ accessRole, institutionId: "inst_1" } as never)).toContain("institution_admin");
    }
    expect(deriveAvailableRoles({ accessRole: "user" } as never)).not.toContain("institution_admin");
  });

  it("links point inside the institute", () => {
    const items = getDashboardNavItems("institution_admin", "inst_1", "institution_admin");
    expect(items[0].href).toBe("/dashboard/institute/inst_1");
    expect(items[1].href).toBe("/dashboard/institute/inst_1/candidates");
  });
});
