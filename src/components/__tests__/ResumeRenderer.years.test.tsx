// @vitest-environment jsdom
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { ResumeRenderer } from "../ResumeRenderer";
import { buildLayoutFromTemplate } from "@/lib/applyResumeTemplate";
import { getExtendedTemplate } from "@/lib/templateConfigs";
import { TemplateLoader } from "@/lib/templateLoader";
import { cleanup, render } from "@/test-utils/render";
import type { Resume, ResumeTemplate } from "@/lib/api";

const TEMPLATES = readdirSync(join(__dirname, "../../configs/resume-templates"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== "__tests__")
  .map((d) => d.name)
  .sort();

afterEach(cleanup);

it.each(TEMPLATES)("%s: a bare number of years gets its unit", async (id) => {
  const config = await TemplateLoader.loadCodeTemplate(id);
  const template = { ...config.template, id, previewOverrides: null } as unknown as ResumeTemplate;
  const layout = buildLayoutFromTemplate(getExtendedTemplate(template));
  const sections = [{ id: "personalInfo", type: "personalInfo", title: "Personal", visible: true }];
  const content = { personalInfo: { fullName: "Nisha Verma", email: "n@x.co", portfolio: "Accountant", yearsOfExperience: "9" } };
  const resume = { resumeId: "r", userId: "u", title: "t", templateId: id, content, sectionOrder: sections } as unknown as Resume;
  const { container } = render(<ResumeRenderer resume={resume} template={template} sections={sections as never} layout={layout as never} />);
  const shown = container.textContent ?? "";
  if (shown.includes("Experience: 9")) expect(shown).toContain("Experience: 9 years");
});
