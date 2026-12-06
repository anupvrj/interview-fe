import { describe, expect, it } from "vitest";
import { sameLine } from "../SkillPlacementBox";

describe("sameLine", () => {
  it("treats a suggestion that only differs in spacing, case or end punctuation as unchanged", () => {
    expect(sameLine("Wrote SQL queries in BigQuery to replace 12 manual spreadsheets.", "wrote SQL queries in  BigQuery to replace 12 manual spreadsheets")).toBe(true);
    expect(sameLine("<li>- Wrote SQL queries</li>", "Wrote SQL queries")).toBe(true);
    expect(sameLine("Wrote SQL queries", "Wrote SQL queries in BigQuery")).toBe(false);
  });
});
