import { describe, expect, it } from "vitest";
import { parseEmailList } from "../AddStudents";
import { currentAcademicYear } from "../BatchForm";
import { instituteCaps } from "@/lib/b2b/caps";

describe("invite email list", () => {
  it("accepts lines, commas and semicolons; lowercases; drops duplicates", () => {
    expect(parseEmailList("Asha@College.edu\nravi@college.edu, asha@college.edu; meera@college.edu")).toEqual({
      valid: ["asha@college.edu", "ravi@college.edu", "meera@college.edu"],
      invalid: [],
    });
  });
  it("reports what isn't an email", () => {
    expect(parseEmailList("ok@x.in nope @bad.com").invalid).toEqual(["nope", "@bad.com"]);
  });
});

describe("academic year suggestion", () => {
  it("runs June to May", () => {
    expect(currentAcademicYear(new Date("2026-11-29"))).toBe("2026-27");
    expect(currentAcademicYear(new Date("2027-03-01"))).toBe("2026-27");
    expect(currentAcademicYear(new Date("2027-06-01"))).toBe("2027-28");
  });
});

describe("what each staff role can do", () => {
  it("matches the server's permission table", () => {
    expect(instituteCaps({ accessRole: "institution_admin" })).toEqual({ manageSettings: true, manageBatches: true, manageStudents: true, manageSchedules: true, manageRubrics: true, export: true });
    expect(instituteCaps({ accessRole: "institution_interview_manager" })).toMatchObject({ manageSettings: false, manageBatches: true, export: true });
    expect(instituteCaps({ accessRole: "institution_moderator" })).toEqual({ manageSettings: false, manageBatches: false, manageStudents: false, manageSchedules: false, manageRubrics: false, export: false });
  });
});
