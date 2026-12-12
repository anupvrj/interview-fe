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

/** What each design prints (the page the PDF, the thumbnail and the plain text are made from). */

const TEMPLATES = readdirSync(join(__dirname, "../../configs/resume-templates"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== "__tests__")
  .map((d) => d.name)
  .sort();

afterEach(cleanup);

type Options = { hidden?: string[]; layout?: Record<string, unknown>; editor?: boolean; createdAt?: string };

async function draw(id: string, content: Record<string, unknown>, { hidden = [], layout, editor, createdAt }: Options = {}): Promise<HTMLElement> {
  const config = await TemplateLoader.loadCodeTemplate(id);
  const template = { ...config.template, id, previewOverrides: null } as unknown as ResumeTemplate;
  const types = Object.keys(content).filter((k) => k !== "customSections");
  // Royal Indigo, Meridian and Amber Edge draw some lists inside another section.
  const sections = [...new Set(["personalInfo", "skills", "interests", ...types])].map((t) => ({ id: t, type: t, title: t, visible: !hidden.includes(t) }));
  const full = { ...buildLayoutFromTemplate(getExtendedTemplate(template)), ...layout };
  const resume = { resumeId: "r", userId: "u", title: "t", createdAt, templateId: id, content: { personalInfo: { fullName: "Asha Rao" }, ...content }, layout: full } as unknown as Resume;
  const page = <ResumeRenderer resume={resume} template={template} sections={sections as never} layout={full as never} />;
  return render(
    editor ? <CanvasEditProvider value={{ commitField: () => {}, commitSectionTitle: () => {}, focus: null } as never}>{page}</CanvasEditProvider> : page,
  ).container;
}

async function printed(id: string, content: Record<string, unknown>, options?: Options): Promise<string> {
  const page = await draw(id, content, options);
  page.querySelectorAll("style").forEach((s) => s.remove());
  return (page.textContent ?? "").replace(/\s+/g, " ");
}

describe.each(TEMPLATES)("dates in %s", (id) => {
  it("a degree with one date shows just that date", async () => {
    const page = await draw(id, { education: [{ id: "a", degree: "B.A.", institution: "Uone", startDate: "", endDate: "2024" }, { id: "b", degree: "M.A.", institution: "Utwo", startDate: "2017", endDate: "" }] });
    const dates = [...page.querySelectorAll(`[class$="-education-date"], [class$="-education-meta-line"]`)].map((el) => el.textContent?.trim());
    expect(dates).toEqual(["2024", "2017"]);
  });

  it("an award and a certificate show their dates", async () => {
    const text = await printed(id, {
      awards: [{ id: "a", title: "Star", issuer: "Acme", date: "2021" }, { id: "b", title: "Hero", date: "2023" }, { id: "c", title: "Winner", issuer: "SupplyChain Hack 2019", date: "2019" }],
      certificates: [{ id: "c", title: "Cert", issuer: "Iss", issueDate: "2018-03" }, { id: "d", title: "Other", issueDate: "2022" }],
    });
    expect(text).toMatch(/Star.*2021.*Hero.*2023/);
    expect(text).toMatch(/Cert.*2018.*Other.*2022/);
    // The year isn't said twice.
    expect(text.match(/2019/g)).toHaveLength(1);
  });

  it("other entries with one date print no stray dash", async () => {
    const text = await printed(id, {
      certificates: [{ id: "c", title: "Cert", issuer: "Iss", expiryDate: "2024-03" }, { id: "c2", title: "Certtwo", expiryDate: "2025-01" }],
      projects: [{ id: "p", name: "Proj", startDate: "", endDate: "2019-09", description: "x" }],
      organisations: [{ id: "o", name: "Org", role: "Role", startDate: "2015-02", endDate: "" }],
      publications: [{ id: "u", title: "Pub", date: "2020-05" }],
    });
    expect(text).not.toMatch(/[-–•] *(\d\d\/|\w{3} )20(24|25|20)/);
    expect(text).not.toMatch(/20(19|15) *[-–]/);
  });
});

describe("one date style per resume", () => {
  const dated = { experience: [{ id: "e", company: "C", position: "P", startDate: "2020-03", endDate: "2022-01" }], certificates: [{ id: "c", title: "Cert", issuer: "Iss", issueDate: "2021-05" }], courses: [{ id: "k", name: "Cou", date: "2019-07" }] };

  it("Royal Indigo writes every month as a name", async () => {
    const text = await printed("royal-indigo", dated);
    for (const date of ["Mar 2020 - Jan 2022", "Jul 2019"]) expect(text).toContain(date);
    expect(text).not.toMatch(/\d\d\/\d{4}/);
  });

  it("a month that was typed as a name follows the others", async () => {
    const certificates = [{ id: "c", title: "Cert", issuer: "Iss", issueDate: "Mar 2021" }];
    expect(await printed("classic", { ...dated, certificates })).toContain("03/2021");
    // Every date typed that way: left as typed.
    const named = { experience: [{ id: "e", company: "C", position: "P", startDate: "Mar 2020", endDate: "June 2022" }], certificates };
    expect(await printed("classic", named)).toMatch(/Mar 2020 - June 2022.*Mar 2021/);
    // A style picked in Style covers them too.
    expect(await printed("classic", named, { layout: { dateFormat: "YYYY" } })).toMatch(/2020 - 2022.*[^ ]* 2021/);
    expect(await printed("classic", named, { layout: { dateFormat: "Month YYYY" } })).toContain("March 2020 - June 2022");
  });
});

describe.each(TEMPLATES)("hidden sections in %s", (id) => {
  const lists = {
    skills: ["Excel"],
    languages: [{ id: "l", name: "Marathi", level: 4 }],
    certificates: [{ id: "c", title: "Firstaid" }],
    awards: [{ id: "a", title: "Topseller" }],
    achievements: [{ id: "h", title: "Marathoner" }],
    interests: "Chess",
  };
  const words: Record<string, string> = { skills: "Excel", languages: "Marathi", certificates: "Firstaid", awards: "Topseller", achievements: "Marathoner", interests: "Chess" };

  it.each(Object.keys(lists))("%s hidden: it is gone and every other one still prints", async (hidden) => {
    const text = await printed(id, lists, { hidden: [hidden] });
    const shown = Object.keys(words).filter((type) => text.includes(words[type]));
    expect(shown).toEqual(Object.keys(words).filter((type) => type !== hidden));
  });
});

it("an older Royal Indigo resume keeps the lists its design started with hidden", async () => {
  const content = { skills: ["Excel"], languages: [{ id: "l", name: "Marathi" }], certificates: [{ id: "c", title: "Firstaid" }], awards: [{ id: "a", title: "Topseller" }] };
  const hidden = ["languages", "certificates", "awards"];
  expect(await printed("royal-indigo", content, { hidden, createdAt: "2026-11-01T00:00:00Z" })).toMatch(/Marathi.*Firstaid.*Topseller/);
  expect(await printed("royal-indigo", content, { hidden, createdAt: "2027-01-01T00:00:00Z" })).not.toMatch(/Marathi|Firstaid|Topseller/);
});

describe.each(TEMPLATES)("code in the words in %s", (id) => {
  const lists = {
    experience: [{ id: "e", company: "Johnson &amp; Johnson", position: "Lead", description: "<ul><li>Built R&amp;D</li></ul>" }],
    languages: [{ id: "l", name: "English" }, { id: "m", language: "Hindi" }, "Tamil"],
    achievements: ["<p>Raised R&amp;D</p>", { id: "h", title: "<p>Won &amp; kept</p>", description: "<p>Twice</p>" }, { id: "i", title: "", description: "<p>Spoke</p>" }],
    awards: [{ id: "a", title: "Best", issuer: "A &amp; B", description: "<p>For R&amp;D</p>" }],
    certificates: [{ id: "c", title: "C &amp; D" }],
    interests: "<p>Chess &amp; Go</p>",
  };

  it.each([
    ["HTML", "<p>Java &amp; Kotlin</p><p>SQL, R&amp;D</p>", /Java & Kotlin.*SQL.*R&D/],
    ["text", "Java &amp; Kotlin, SQL", /Java & Kotlin.*SQL/],
    ["a list of words", ["Java &amp; Kotlin", "<b>SQL</b>"], /Java & Kotlin.*SQL/],
    ["a list of names", [{ name: "Java" }, { name: "SQL" }], /Java.*SQL/],
  ])("prints as words (skills saved as %s)", async (_name, skills, words) => {
    for (const editor of [false, true]) {
      const text = await printed(id, { ...lists, skills }, { editor });
      expect(text).not.toMatch(/<\w|<\/|&amp;|object Object/);
      expect(text).toMatch(words);
      expect(text).toMatch(/Hindi/);
    }
  });
});

it("Royal Indigo prints the level that was picked", async () => {
  const levels = [5, 4, 3, 2, 1].map((level) => ({ id: `l${level}`, name: `Lang${level}`, level }));
  const text = await printed("royal-indigo", { skills: ["Excel"], languages: levels });
  expect(text).toContain("Lang5 (Native), Lang4 (Fluent), Lang3 (Intermediate), Lang2 (Elementary), Lang1 (Beginner)");
});

it("Mercury's links work however they were typed", async () => {
  const hrefs = async (info: Record<string, string>) =>
    [...(await draw("mercury", { personalInfo: { fullName: "Asha Rao", ...info } })).querySelectorAll("a")].map((a) => a.getAttribute("href"));
  expect(await hrefs({ linkedin: "linkedin.com/in/asha", website: "asha.dev" })).toEqual(["https://linkedin.com/in/asha", "https://asha.dev"]);
  expect(await hrefs({ linkedin: "asha" })).toEqual(["https://www.linkedin.com/in/asha"]);
});

it.each(["<p>Chess</p>", ["Chess"]])("interests are readable on Atlantic Blue's navy column", async (interests) => {
  const page = await draw("atlantic-blue", { interests });
  const words = [...page.querySelectorAll<HTMLElement>("[data-section='interests'] div")].find((el) => el.style.color && el.textContent?.trim() === "Chess");
  expect(words?.style.color).toBe("rgb(255, 255, 255)");
});

it.each(TEMPLATES)("bold or a link inside a bullet stays in its line in %s", async (id) => {
  const description = '<ul><li>Ran a <strong>big</strong> plan with <a href="https://x.co">a link</a></li></ul>';
  const page = await draw(id, { experience: [{ id: "e", company: "C", position: "P", description }], projects: [{ id: "p", name: "N", description }], education: [{ id: "d", degree: "B.A.", description }] });
  const bullets = [...page.querySelectorAll("li")].filter((li) => li.textContent?.startsWith("Ran a"));
  expect(bullets.length).toBeGreaterThanOrEqual(3);
  for (const li of bullets) expect(getComputedStyle(li).display).not.toBe("flex");
});

describe.each(TEMPLATES)("the Style panel in %s", (id) => {
  const content = { personalInfo: { fullName: "Asha Rao", portfolio: "Manager" }, profileSummary: "<p>Hi</p>" };

  it("a picked font goes over the design's own; the design's own font changes nothing", async () => {
    const picked = await draw(id, content, { layout: { fontFamily: "'PT Sans', sans-serif" } });
    expect(picked.querySelector<HTMLElement>(".resume-own-font")?.style.fontFamily).toContain("PT Sans");
    expect(picked.querySelector("style")?.textContent).toContain(".resume-own-font * { font-family: inherit !important; }");
    cleanup();
    const usual = await draw(id, content);
    expect(usual.querySelector(".resume-own-font")).toBeNull();
    expect(usual.querySelector("style")?.textContent).not.toContain("resume-own-font");
  });

  it("no text has a size of its own", async () => {
    expect((await draw(id, content)).querySelector("style")?.textContent).not.toMatch(/font-size:\s*\d/);
  });
});

it("Ember Timeline: a degree's description lines up with its school name", async () => {
  const page = await draw("ember-timeline", { education: [{ id: "e", degree: "B.A.", institution: "Uone", startDate: "2017", endDate: "2020", description: "<p>GPA: 8.4/10</p>" }] });
  // The stylesheet insets the school name by 16px from the timeline.
  expect(page.querySelector<HTMLElement>(".ember-timeline-description")?.style.paddingLeft).toBe("16px");
});
