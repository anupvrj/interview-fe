// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@/test-utils/render";
import { StudioSidebar, StudioTabBar, type StudioProps } from "../CanvasChrome";
import { buildChecklist } from "../guide/guideChecklist";
import { resumeFeatureOff } from "@/components/b2b/student/ResumePolicyGuard";
import { RESUME_FEATURE_LABELS, type ResumePolicyDto } from "@/lib/b2b/api";

afterEach(() => cleanup());

const props = (hiddenPanels: StudioProps["hiddenPanels"]): StudioProps => ({
  activePanel: null,
  onPanel: () => undefined,
  onReorder: () => undefined,
  reorderDisabled: false,
  onAddSection: () => undefined,
  atsScore: 80,
  checkingAts: false,
  jobMatchScore: null,
  tailoring: false,
  hiddenPanels,
});

const labels = (root: HTMLElement) => Array.from(root.querySelectorAll("button")).map((b) => b.textContent?.trim() ?? "");

describe("resume editor tab switches", () => {
  it("leaves switched-off tabs out of the rail and the phone tab bar, keeps the basics", () => {
    const { container } = render(<StudioSidebar {...props(["fix"])} />);
    const rail = labels(container).join("|");
    expect(rail).not.toMatch(/ATS score|AI Coach/);
    for (const keep of ["Outline", "Job match", "Templates", "Designs", "Reorder"]) expect(rail).toContain(keep);
    cleanup();
    // AI Coach is on-page only — never a studio rail tab.
    expect(labels(render(<StudioSidebar {...props([])} />).container).join("|")).not.toContain("AI Coach");
    cleanup();
    const bar = labels(render(<StudioTabBar {...props(["tailor"])} />).container).join("|");
    expect(bar).not.toContain("Job match");
    expect(bar).not.toContain("AI Coach");
    expect(bar).toContain("Section");
  });

  it("drops the ATS checklist items when the ATS tab is off", () => {
    const base = { hackathon: false, hasContact: false, hasContent: false, atsChecked: false, hasSample: false, hadSample: false, atsTarget: null, explored: [], milestones: [] };
    expect(buildChecklist({ ...base, atsAvailable: false }).map((i) => i.id)).toEqual(["contact", "content", "export"]);
  });

  it("institutes: Job match is one of the contract's resume features", () => {
    expect(RESUME_FEATURE_LABELS.jobMatch).toMatch(/Job match/);
    const policy = (features: Partial<ResumePolicyDto["features"]>): ResumePolicyDto => ({
      context: "institute",
      institute: { id: "i1", name: "Inst" },
      enabled: true,
      limit: null,
      used: 0,
      remaining: null,
      features: { aiWriter: true, atsCheck: true, coverLetter: true, ...features },
    } as ResumePolicyDto);
    expect(resumeFeatureOff(policy({ jobMatch: false }), "jobMatch")).toBe(true);
    expect(resumeFeatureOff(policy({ jobMatch: true }), "jobMatch")).toBe(false);
    // An older server that doesn't send it: Job match stays on.
    expect(resumeFeatureOff(policy({}), "jobMatch")).toBe(false);
  });
});
