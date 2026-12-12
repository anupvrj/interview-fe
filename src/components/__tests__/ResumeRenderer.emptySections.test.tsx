// @vitest-environment jsdom
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ResumeRenderer } from "../ResumeRenderer";
import { CanvasEditProvider } from "@/components/resume-canvas/CanvasEditContext";
import { buildLayoutFromTemplate } from "@/lib/applyResumeTemplate";
import { getExtendedTemplate } from "@/lib/templateConfigs";
import { TemplateLoader } from "@/lib/templateLoader";
import { cleanup, render } from "@/test-utils/render";
import type { Resume, ResumeTemplate } from "@/lib/api";

const TEMPLATES = readdirSync(join(__dirname, "../../configs/resume-templates"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== "__tests__")
  .map((d) => d.name)
  .sort();

const LISTS = {
  experience: { company: "", position: "", location: "", startDate: "", endDate: "", description: "" },
  education: { institution: "", degree: "", field: "", location: "", startDate: "", endDate: "", gpa: "" },
  projects: { name: "", description: "", technologies: "", link: "" },
  achievements: { title: "", description: "" },
  certificates: { title: "", issuer: "", issueDate: "" },
  awards: { title: "", issuer: "", date: "" },
  references: { name: "", position: "", company: "" },
  publications: { title: "", publisher: "", date: "" },
  courses: { name: "", institution: "", date: "" },
  organisations: { name: "", role: "", description: "" },
  languages: { name: "", level: 0 },
};
const TEXTS = ["profileSummary", "interests", "declaration"];
const TYPES = [...Object.keys(LISTS), ...TEXTS, "skills"];
const title = (type: string) => `zqtitle ${type}`;
const SECTIONS = [
  { id: "personalInfo", type: "personalInfo", title: "Personal", visible: true },
  ...TYPES.map((type) => ({ id: type, type, title: title(type), visible: true })),
  { id: "custom_1", type: "custom", title: title("custom_1"), visible: true },
];
const personalInfo = { fullName: "Nisha Verma", email: "n@x.co" };
const each = <T,>(value: (type: string) => T) => Object.fromEntries(TYPES.map((t) => [t, value(t)]));
const EMPTY: Record<string, Record<string, unknown>> = {
  "nothing saved": {},
  "empty lists and texts": { ...each((t) => (TEXTS.includes(t) ? "" : [])), customSections: [{ id: "custom_1", title: title("custom_1"), content: "" }] },
  "blank entries and blank formatting": {
    ...each((t) => (TEXTS.includes(t) ? "<p><br></p>" : t === "skills" ? [""] : [{ id: `${t}1`, ...LISTS[t as keyof typeof LISTS] }])),
    customSections: [{ id: "custom_1", title: title("custom_1"), content: "<p></p>" }],
  },
};

afterEach(cleanup);

/** The titles of the empty sections that show. */
async function titlesShown(id: string, kind: string, canvas: object | null): Promise<string[]> {
  const config = await TemplateLoader.loadCodeTemplate(id);
  const template = { ...config.template, id, previewOverrides: null } as unknown as ResumeTemplate;
  const layout = buildLayoutFromTemplate(getExtendedTemplate(template));
  const content = { personalInfo, ...EMPTY[kind] };
  const resume = { resumeId: "r", userId: "u", title: "t", templateId: id, content, sectionOrder: SECTIONS } as unknown as Resume;
  const { container } = render(
    <CanvasEditProvider value={canvas as never}>
      <ResumeRenderer resume={resume} template={template} sections={SECTIONS as never} layout={layout as never} />
    </CanvasEditProvider>,
  );
  const shown = (container.textContent ?? "").toLowerCase();
  expect(shown).toContain("nisha");
  return [...TYPES, "custom_1"].filter((type) => shown.includes(title(type).toLowerCase()));
}

describe.each(TEMPLATES)("%s: an empty section", (id) => {
  it.each(Object.keys(EMPTY))("prints nothing (%s)", async (kind) => {
    expect(await titlesShown(id, kind, null)).toEqual([]);
  });

  it.each(["nothing saved", "empty lists and texts"])("keeps its heading in the editor (%s)", async (kind) => {
    expect(await titlesShown(id, kind, { focus: null, commitField: () => {} })).toEqual([...TYPES, "custom_1"]);
  });
});
