import { describe, expect, it } from "vitest";
import type { InstitutionContract, InstitutionSettings } from "@/lib/b2b/api";
import { applyPreset, countChanges, matchingPreset, ownLimit, weeklyPerStudent } from "../limits";

const contract = {
  interviewTypes: {
    technical: { enabled: true, selfPractice: { window: "week", limit: 10 } },
    hr: { enabled: true, selfPractice: { window: "day", limit: 2 } },
    salary_negotiation: { enabled: true, selfPractice: { window: "month", limit: 4 } },
    coding_practice: { enabled: true, selfPractice: { window: "unlimited", limit: null } },
  },
} as unknown as InstitutionContract;
const settings = (limits: Record<string, number | null> = {}): InstitutionSettings => ({ timezone: "Asia/Kolkata", selfPracticeEnabled: true, interviewLimits: limits, hiddenProducts: [], resumeEnabled: true, resumeLimit: null });
const keys = ["technical", "hr", "salary_negotiation", "coding_practice"] as never[];
const limited = ["technical", "hr", "salary_negotiation"] as never[];

describe("configuration limits", () => {
  it("falls back to the plan ceiling and ignores unlimited types", () => {
    expect(ownLimit(settings(), contract, "technical" as never)).toBe(10);
    expect(ownLimit(settings({ technical: 3 }), contract, "technical" as never)).toBe(3);
    expect(ownLimit(settings(), contract, "coding_practice" as never)).toBeNull();
  });
  it("presets take a share of each plan ceiling, never below 1", () => {
    expect(applyPreset(contract, limited, 0.25)).toEqual({ technical: 3, hr: 1, salary_negotiation: 1 });
    expect(applyPreset(contract, limited, 1)).toEqual({ technical: 10, hr: 2, salary_negotiation: 4 });
  });
  it("recognises the preset the limits match", () => {
    expect(matchingPreset(contract, settings(), limited)).toBe("plan");
    expect(matchingPreset(contract, settings({ technical: 5, hr: 1, salary_negotiation: 2 }), limited)).toBe("balanced");
    expect(matchingPreset(contract, settings({ technical: 7 }), limited)).toBeNull();
  });
  it("works out weekly practice per student", () => {
    const r = weeklyPerStudent(contract, settings({ technical: 4, hr: 1, salary_negotiation: 3 }), keys);
    expect(r.hasUnlimited).toBe(true);
    expect(r.perWeek).toBeCloseTo(4 + 7 + 0.7, 1);
  });
  it("counts edited settings for the save bar", () => {
    expect(countChanges(settings(), settings())).toBe(0);
    expect(countChanges(settings(), { ...settings({ technical: 2 }), timezone: "UTC", hiddenProducts: ["job_tracker"] as never })).toBe(3);
  });
});
