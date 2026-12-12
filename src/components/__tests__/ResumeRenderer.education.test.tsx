// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { ResumeRenderer } from "../ResumeRenderer";
import { TemplateLoader } from "@/lib/templateLoader";
import { buildSectionOrderForExtractedContent } from "@/lib/resume-data-import";
import { getExtendedTemplate } from "@/lib/templateConfigs";
import { cleanup, render } from "@/test-utils/render";
import { CanvasEditProvider } from "@/components/resume-canvas/CanvasEditContext";
import type { Resume, ResumeTemplate } from "@/lib/api";

afterEach(cleanup);

/**
 * Everything typed into an education entry reaches the page the PDF is made from (rendered
 * here without the editor, as at download): field of study, CGPA, percentage, location, dates.
 */
const content = {
  personalInfo: { fullName: "Arjun Mehta", email: "a@x.co" },
  education: [
    {
      id: "e1",
      degree: "M.Tech in Computer Science",
      field: "Cloud Computing",
      institution: "IIIT Hyderabad",
      location: "Hyderabad, India",
      gpa: "8.9/10",
      startDate: "2013",
      endDate: "2015",
    },
    { id: "e2", degree: "B.E.", field: "Electronics", institution: "BITS Pilani", percentage: "82%", startDate: "2009", endDate: "2013" },
  ],
};

async function renderIn(templateId: string) {
  const config = await TemplateLoader.loadCodeTemplate(templateId);
  const template = { ...config.template, id: templateId, previewOverrides: null } as unknown as ResumeTemplate;
  const sectionOrder = buildSectionOrderForExtractedContent(getExtendedTemplate(template), content, "single");
  const resume = { resumeId: "r", userId: "u", title: "t", templateId, content, sectionOrder } as unknown as Resume;
  const view = render(<ResumeRenderer resume={resume} template={template} sections={sectionOrder} />);
  return (view.container.textContent ?? "").replace(/\s+/g, " ");
}

const ALL_TEMPLATES = ["amber-edge", "atlantic-blue", "classic", "clean-slate", "cobalt-stream", "condensed-rule", "confident-grid", "corporate", "ember-timeline", "executive", "harvard", "mercury", "meridian", "navy-frame", "royal-indigo", "saffron-line", "true-blue"];

describe.each(ALL_TEMPLATES)("education in %s", (templateId) => {
  it("shows every filled field", async () => {
    const text = await renderIn(templateId);
    for (const expected of ["M.Tech in Computer Science", "Cloud Computing", "IIIT Hyderabad", "Hyderabad, India", "8.9/10", "2013", "2015", "B.E.", "Electronics", "BITS Pilani", "82%", "2009"]) {
      expect(text).toContain(expected);
    }
    // Empty slots print nothing in the PDF.
    expect(text).not.toMatch(/Percentage:\s*\)/);
    expect(text).not.toMatch(/CGPA:\s*\)/);
  });
});

describe("cobalt-stream education line", () => {
  it("joins a second major with a comma and a bare degree with 'in'", async () => {
    const text = await renderIn("cobalt-stream");
    expect(text).toContain("M.Tech in Computer Science, Cloud Computing");
    expect(text).toContain("B.E. in Electronics");
    expect(text).toContain("Hyderabad, India");
  });
});

/** An entry with only a degree and school, selected on the editor page. */
const bare = {
  personalInfo: { fullName: "Arjun Mehta", email: "a@x.co" },
  education: [{ id: "e1", degree: "B.E.", institution: "BITS Pilani" }],
};

describe.each(ALL_TEMPLATES)("editing education on the page in %s", (templateId) => {
  it("offers a field to type into for each empty detail, and none of them open the date picker", async () => {
    const config = await TemplateLoader.loadCodeTemplate(templateId);
    const template = { ...config.template, id: templateId, previewOverrides: null } as unknown as ResumeTemplate;
    const sectionOrder = buildSectionOrderForExtractedContent(getExtendedTemplate(template), bare, "single");
    const resume = { resumeId: "r", userId: "u", title: "t", templateId, content: bare, sectionOrder } as unknown as Resume;
    const canvas = {
      commitField: () => {},
      commitSectionTitle: () => {},
      focus: { sectionId: "education", sectionType: "education", index: 0 },
    };
    const view = render(
      <CanvasEditProvider value={canvas}>
        <ResumeRenderer resume={resume} template={template} sections={sectionOrder} />
      </CanvasEditProvider>,
    );
    const editable = (path: string) =>
      view.container.querySelector(`[data-rx-path="${path}"][contenteditable]`) && !view.container.querySelector(`[data-rx-date] [data-rx-path="${path}"]`);
    for (const field of ["degree", "institution", "field", "location", "gpa", "percentage"]) {
      expect(editable(`education.0.${field}`), `${field} in ${templateId}`).toBeTruthy();
    }
    expect(view.container.querySelector('[data-rx-date="education.0"]'), `dates in ${templateId}`).toBeTruthy();
  });
});
