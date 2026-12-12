// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { Resume, ResumeTemplate } from "@/lib/api";
import { TemplateLoader } from "@/lib/templateLoader";
import { resumeInDesign } from "../applyResumeTemplate";

const section = (id: string, title = id, visible = true) => ({ id, type: id.startsWith("custom") ? "custom" : id, title, visible });
const content = {
  personalInfo: { fullName: "Meera Nair" },
  profileSummary: "<p>Operations manager</p>",
  experience: [{ company: "C", position: "P" }],
  skills: ["SAP"],
  languages: [{ name: "Hindi", level: 4 }],
  customSections: [{ id: "custom_1", title: "Talks", content: "<p>One</p>" }],
} as unknown as Resume["content"];
const sections = [
  section("personalInfo"),
  section("profileSummary", "About me"),
  section("skills", "Tools"),
  section("languages", "Languages", false),
  section("experience", "Jobs"),
  section("custom_1", "Talks"),
];
const layout = { type: "single", columnWidths: { left: 60, right: 40 }, padding: { top: 8, bottom: 8, left: 8, right: 8 }, dateFormat: "YYYY" } as Resume["layout"];

const template = async (id: string) => ({ ...(await TemplateLoader.loadCodeTemplate(id)).template, id }) as ResumeTemplate;
const plain = (list: object[]) => list.map((s) => ({ ...s, column: undefined }));
const ids = ["classic", "royal-indigo", "meridian", "amber-edge", "corporate", "atlantic-blue", "saffron-line", "true-blue"];

describe("a resume in another design", () => {
  it.each(ids)("%s: the sections, their order and titles stay; nothing is added", async (id) => {
    const next = await resumeInDesign(await template(id), { content, sections, layout });
    expect(plain(next.sections)).toEqual(plain(sections));
    expect(next.layout?.dateFormat).toBe("YYYY");
  });

  it("the empty section Meridian and Amber Edge bring goes when they go", async () => {
    const worn = [...sections, section("interests", "Additional Information")];
    const next = await resumeInDesign(await template("corporate"), { content, sections: worn, layout });
    expect(plain(next.sections)).toEqual(plain(sections));
    const filled = { ...content, interests: "Chess" } as Resume["content"];
    expect((await resumeInDesign(await template("corporate"), { content: filled, sections: worn, layout })).sections).toHaveLength(worn.length);
  });

  it("words with no section of their own get one", async () => {
    const next = await resumeInDesign(await template("classic"), { content, sections: sections.filter((s) => s.id !== "languages"), layout });
    expect(next.sections.at(-1)).toMatchObject({ type: "languages", visible: true });
  });

  it("switching back brings the font, size, margins and columns back", async () => {
    const worn = {
      layout: { ...layout, fontFamily: "Georgia", padding: { top: 20, bottom: 20, left: 20, right: 20 }, dateFormat: "MM/YYYY" } as Resume["layout"],
      sections: sections.map((s) => (s.id === "skills" ? { ...s, column: "right" as const } : s)),
    };
    const back = await resumeInDesign(await template("classic"), { content, sections, layout }, worn);
    expect(back.layout).toEqual({ ...worn.layout, dateFormat: "YYYY", sectionDesigns: undefined });
    const two = { ...worn, layout: { ...worn.layout, type: "double" } as Resume["layout"] };
    expect((await resumeInDesign(await template("atlantic-blue"), { content, sections, layout }, two)).sections.find((s) => s.id === "skills")).toMatchObject({ column: "right" });
  });
});
