import { describe, expect, it } from "vitest";
import type { ResumeAnalysisConfig } from "@/lib/api";
import { EMPTY_RESUME_ANALYSIS_CONFIG, applyAnalysisConfig } from "@/lib/resumeAnalysisConfig";
import type { ATSReportV3 } from "@/types/atsReport";

const check = (id: string, issueCount: number) => ({ id, status: issueCount ? "warn" : "pass", score: 80, issueCount, issues: [] });

const report = {
  version: 3,
  score: 74,
  issueCount: 6,
  categories: {
    content: { id: "content", label: "Content", score: 70, issueCount: 3, checks: [check("quantifyingImpact", 2), check("repetition", 1)] },
    hrRedFlags: { id: "hrRedFlags", label: "HR Red Flags", score: 80, issueCount: 1, checks: [check("credibility", 1)] },
    jobMatch: { id: "jobMatch", label: "Job Match", score: 60, issueCount: 2, checks: [check("mustHaveSkillsMatch", 1), check("educationMatch", 1)] },
  },
} as unknown as ATSReportV3;

function config(over: { offAts?: string[]; offJob?: string[]; betaAts?: string[] }): ResumeAnalysisConfig {
  return {
    off: { ...EMPTY_RESUME_ANALYSIS_CONFIG.off, atsChecks: over.offAts ?? [], jobMatchChecks: over.offJob ?? [] },
    beta: { ...EMPTY_RESUME_ANALYSIS_CONFIG.beta, atsChecks: over.betaAts ?? [] },
  };
}

describe("applyAnalysisConfig", () => {
  it("returns the same report when nothing applies", () => {
    expect(applyAnalysisConfig(report, EMPTY_RESUME_ANALYSIS_CONFIG)).toBe(report);
    expect(applyAnalysisConfig(report, config({ offAts: ["titleMatch"] }))).toBe(report);
  });

  it("drops checks this person doesn't get, with their issues", () => {
    const shown = applyAnalysisConfig(report, config({ offAts: ["quantifyingImpact"] }));
    expect(shown.categories.content.checks.map((c) => c.id)).toEqual(["repetition"]);
    expect(shown.categories.content.issueCount).toBe(1);
    expect(shown.issueCount).toBe(4);
    expect(shown.categories.hrRedFlags).toBe(report.categories.hrRedFlags);
  });

  it("drops Job match parts", () => {
    const shown = applyAnalysisConfig(report, config({ offJob: ["educationMatch"] }));
    expect(shown.categories.jobMatch.checks.map((c) => c.id)).toEqual(["mustHaveSkillsMatch"]);
    expect(shown.issueCount).toBe(5);
  });

  it("tags Beta checks and keeps their issues", () => {
    const shown = applyAnalysisConfig(report, config({ betaAts: ["credibility"] }));
    expect(shown.categories.hrRedFlags.checks[0].beta).toBe(true);
    expect(shown.issueCount).toBe(6);
    // The original report isn't changed.
    expect(report.categories.hrRedFlags.checks[0].beta).toBeUndefined();
  });
});
