// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, flush, render, text } from "@/test-utils/render";

// The real preview paginates/measures the DOM — stub it so we can assert it is the
// thing being rendered (the real designed resume), not a hand-built text summary.
vi.mock("@/components/ResumePreview", () => ({
  ResumePreview: ({ resume, template }: { resume: any; template: any }) => (
    <div data-testid="resume-preview">
      designed:{template.id}:{resume.content.personalInfo.fullName}
    </div>
  ),
}));

const getTemplates = vi.fn();
vi.mock("@/lib/api", () => ({
  resumeApi: { getTemplates: () => getTemplates() },
}));

const { AdminResumePreviewDialog } = await import("../AdminResumePreviewDialog");

function resumeDoc(over: Record<string, unknown> = {}) {
  return {
    resumeId: "r1",
    title: "Ada's CV",
    templateId: "mercury",
    layout: { type: "single" },
    sectionOrder: [{ id: "s1", type: "experience", title: "Experience", visible: true }],
    content: {
      personalInfo: { fullName: "Ada Lovelace", email: "ada@x.com" },
      experience: [{ id: "e1", position: "Engineer", company: "Analytical Co" }],
      education: [{ id: "d1", degree: "BSc", institution: "Cambridge" }],
    },
    ...over,
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AdminResumePreviewDialog", () => {
  it("renders the real designed resume (ResumePreview), not a text summary", async () => {
    getTemplates.mockResolvedValue([{ id: "mercury", name: "Mercury" }]);
    render(
      <AdminResumePreviewDialog open loading={false} resume={resumeDoc() as never} onOpenChange={() => {}} />,
    );
    await flush();

    // The designed renderer is used, with the real resume + template passed through.
    expect(document.querySelector('[data-testid="resume-preview"]')).toBeTruthy();
    expect(text()).toContain("designed:mercury:Ada Lovelace");
    expect(text()).toContain("Read-only preview");

    // The old hand-built text summary is gone: it listed "Position at Company" and
    // labelled the template id in the description.
    expect(text()).not.toContain("Engineer at Analytical Co");
    expect(text()).not.toContain("· Template");
  });

  it("shows a loader while loading", async () => {
    getTemplates.mockResolvedValue([{ id: "mercury", name: "Mercury" }]);
    render(
      <AdminResumePreviewDialog open loading resume={null} onOpenChange={() => {}} />,
    );
    await flush();
    expect(document.querySelector('[data-testid="resume-preview"]')).toBeNull();
  });

  it("falls back gracefully when the template design is unavailable", async () => {
    getTemplates.mockResolvedValue([]); // no matching template
    render(
      <AdminResumePreviewDialog open loading={false} resume={resumeDoc() as never} onOpenChange={() => {}} />,
    );
    await flush();
    expect(document.querySelector('[data-testid="resume-preview"]')).toBeNull();
    expect(text()).toContain("could not be loaded");
  });
});
