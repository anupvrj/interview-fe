// @vitest-environment jsdom
/**
 * Super Admin statuses for editor tools and checks: tools someone doesn't get have their
 * callbacks left out (the button hides); Beta tools and checks carry a "Beta" tag.
 */
import type React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, render, text } from "@/test-utils/render";
import type { ATSReportV3 } from "@/types/atsReport";

vi.mock("sonner", () => ({ toast: vi.fn() }));

const { FixMistakesPanel } = await import("@/components/resume-canvas/FixMistakesPanel");
const { TailorPanel } = await import("@/components/resume-canvas/TailorPanel");
const { ATSCheckListItem } = await import("@/components/ats-checker/ATSCheckListItem");

afterEach(cleanup);

describe("ATS score panel", () => {
  const report = {
    categories: {
      content: { checks: [{ id: "bulletsConsistency", status: "fail", score: 60, issues: [{ title: "Weak bullet", excerpt: "Built a tool", kind: "negative" }] }] },
    },
    issueCount: 1,
  } as unknown as ATSReportV3;

  const panel = (extra: Partial<React.ComponentProps<typeof FixMistakesPanel>>) => (
    <FixMistakesPanel
      report={report}
      score={60}
      checking={false}
      edited={false}
      resolved={new Set()}
      activeId={null}
      onLocate={vi.fn()}
      onApply={() => true}
      onIgnore={vi.fn()}
      onRecheck={vi.fn()}
      liveText="Built a tool"
      reportText="Built a tool"
      {...extra}
    />
  );

  it("shows Fix all and Read it like an ATS while they're on", () => {
    render(panel({ onFixAll: vi.fn(), onCheckAtsParse: vi.fn() }));
    expect(button("Fix all with AI")).toBeTruthy();
    expect(text()).toContain("How an ATS reads your resume");
  });

  it("hides them when this person doesn't get them", () => {
    render(panel({}));
    expect(() => button("Fix all with AI")).toThrow();
    expect(text()).not.toContain("How an ATS reads your resume");
  });

  it("tags Beta tools and Beta checks", () => {
    const betaReport = {
      ...report,
      categories: { content: { checks: [{ ...report.categories.content.checks[0], beta: true }] } },
    } as unknown as ATSReportV3;
    render(panel({ report: betaReport, onFixAll: vi.fn(), onCheckAtsParse: vi.fn(), betaTools: new Set(["fixAllWithAi", "atsParsePreview"] as const) }));
    expect(document.querySelector('[data-testid="fix-all"]')?.textContent).toContain("Beta");
    expect(text().match(/Beta/g)?.length).toBe(3);
  });

  it("shows no Beta tag when nothing is Beta", () => {
    render(panel({ onFixAll: vi.fn(), onCheckAtsParse: vi.fn() }));
    expect(text()).not.toContain("Beta");
  });
});

describe("Job match panel", () => {
  const match: React.ComponentProps<typeof TailorPanel>["match"] = {
    matchScore: 72,
    verdict: "moderate",
    tailorRecommended: true,
    headline: "Good fit",
    summary: "Most skills match.",
    matchedSkills: ["Excel"],
    missingSkills: [],
    strengths: [],
    gaps: [],
  };

  const panel = (extra: Partial<React.ComponentProps<typeof TailorPanel>>) => (
    <TailorPanel
      resumeText="excel"
      jobDescription="Financial Analyst. Needs Excel."
      match={match}
      score={72}
      running={false}
      tailoring={false}
      excluded={new Set()}
      onToggleExclude={vi.fn()}
      onCheck={vi.fn()}
      onAddSkill={vi.fn()}
      {...extra}
    />
  );

  it("shows Rewrite for this job while it's on", () => {
    render(panel({ onTailor: vi.fn() }));
    expect(button("Rewrite for this job")).toBeTruthy();
  });

  it("tags Rewrite for this job when it's Beta", () => {
    render(panel({ onTailor: vi.fn(), betaTools: new Set(["rewriteForJob"] as const) }));
    expect(button("Rewrite for this job").textContent).toContain("Beta");
  });

  it("hides Rewrite for this job when this person doesn't get it", () => {
    render(panel({}));
    expect(() => button("Rewrite for this job")).toThrow();
    expect(text()).toContain("Good fit");
  });
});

describe("ATS checker check list", () => {
  const check = { id: "credibility", label: "Credibility", description: "", status: "pass", score: 90, issueCount: 0, issues: [] } as never;

  it("tags a Beta check", () => {
    render(<ATSCheckListItem check={{ ...(check as object), beta: true } as never} selected={false} onSelect={vi.fn()} />);
    expect(text()).toContain("Credibility");
    expect(text()).toContain("Beta");
  });

  it("shows no tag otherwise", () => {
    render(<ATSCheckListItem check={check} selected={false} onSelect={vi.fn()} />);
    expect(text()).not.toContain("Beta");
  });
});
