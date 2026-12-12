// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ResumeRenderer } from "../ResumeRenderer";
import { buildLayoutFromTemplate } from "@/lib/applyResumeTemplate";
import { getExtendedTemplate } from "@/lib/templateConfigs";
import { TemplateLoader } from "@/lib/templateLoader";
import { cleanup, render } from "@/test-utils/render";
import type { Resume, ResumeTemplate } from "@/lib/api";

afterEach(cleanup);

const content = { personalInfo: { fullName: "Nisha Verma" }, skills: ["Go"], experience: [{ id: "e1", company: "Acme", position: "Lead" }] };

async function columns(templateId: string, patch: object) {
  const config = await TemplateLoader.loadCodeTemplate(templateId);
  const template = { ...config.template, id: templateId, previewOverrides: null } as unknown as ResumeTemplate;
  const extended = getExtendedTemplate(template);
  const layout = { ...buildLayoutFromTemplate(extended), ...patch };
  const resume = { resumeId: "r", userId: "u", title: "t", templateId, content, sectionOrder: extended.defaultSectionOrder } as unknown as Resume;
  const { container } = render(<ResumeRenderer resume={resume} template={template} sections={extended.defaultSectionOrder} layout={layout as never} />);
  const root = container.querySelector<HTMLElement>("[data-resume-two-column-root]")!;
  return {
    left: container.querySelector<HTMLElement>("[data-resume-left-column]")!.style.width,
    right: container.querySelector<HTMLElement>("[data-resume-right-column]")!.style.width,
    cssLeft: root.style.getPropertyValue("--own-left-width"),
    cssRight: root.style.getPropertyValue("--own-right-width"),
  };
}

describe.each([
  ["saffron-line", "36%", "64%"],
  ["confident-grid", "50%", "50%"],
])("%s column widths", (templateId, left, right) => {
  it("are the design's until the person picks their own, even if other widths were saved", async () => {
    expect(await columns(templateId, {})).toEqual({ left, right, cssLeft: "", cssRight: "" });
    cleanup();
    expect(await columns(templateId, { columnWidths: { left: 60, right: 40 } })).toEqual({ left, right, cssLeft: "", cssRight: "" });
  });

  it("are the person's own once set", async () => {
    expect(await columns(templateId, { columnWidths: { left: 30, right: 70 }, columnWidthsSet: true })).toEqual({
      left: "30%",
      right: "70%",
      cssLeft: "30%",
      cssRight: "70%",
    });
    const css = readFileSync(join(__dirname, `../../configs/resume-templates/${templateId}/style.css`), "utf8");
    expect(css).toContain(`width: var(--own-left-width, ${left}) !important`);
    expect(css).toContain(`width: var(--own-right-width, ${right}) !important`);
  });
});
