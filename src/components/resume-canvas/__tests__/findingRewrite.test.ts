import { describe, expect, it } from "vitest";
import { findingMinWords, findingNeedsDetails, stillMissing } from "../findingRewrite";

describe("stillMissing", () => {
  const option = "Mentored 5 data engineers, with [N] promoted to senior.";

  it("a real figure in place of the blank: nothing", () => {
    expect(stillMissing(option, "Mentored 5 data engineers, with 2 promoted to senior.")).toBeNull();
    expect(stillMissing(option, "Mentored 5 data engineers, with two promoted to senior.")).toBeNull();
  });

  it("the blank taken out without a figure: the number", () => {
    expect(stillMissing(option, "Mentored 5 data engineers.")).toBe("number");
  });

  it("a vague line put in as suggested: the details", () => {
    const vague = "Authored the launch playbook now used by sales.";
    expect(stillMissing(vague, vague, true)).toBe("details");
    expect(stillMissing(vague, "Authored the launch playbook now used by sales, with pricing scripts and demo checklists.", true)).toBeNull();
    expect(stillMissing(vague, "Authored the launch playbook now used by 40 sales reps.", true)).toBeNull();
    expect(stillMissing(vague, vague)).toBeNull();
  });
});

it("findingMinWords: only for a bullet that is too short", () => {
  expect(findingMinWords({ title: "Bullet too short", description: "This bullet has only 6 words (recommended: 10–35)." })).toBe(10);
  expect(findingMinWords({ title: "Unclear impact", description: "" })).toBeUndefined();
});

it("findingNeedsDetails: what only the person can add, however the check words it", () => {
  const needs = (fixBody: string) => findingNeedsDetails({ title: "Unclear Impact of Campaigns", description: "", fixBody });
  expect(needs("Provide more details on the strategies used and how success was measured.")).toBe(true);
  expect(needs("Consider elaborating on your contributions.")).toBe(true);
  expect(needs("Include specific challenges and how you overcame them.")).toBe(true);
  expect(needs("Start with a strong action verb.")).toBe(false);
  // A figure: the option leaves a blank for it instead.
  expect(needs("Add measurable outcomes from your mentoring experience.")).toBe(false);
});
