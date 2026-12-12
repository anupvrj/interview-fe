// @vitest-environment jsdom
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ResumeRenderer } from "../ResumeRenderer";
import { CanvasEditProvider } from "@/components/resume-canvas/CanvasEditContext";
import { buildLayoutFromTemplate } from "@/lib/applyResumeTemplate";
import { LIST_DESIGNS } from "@/lib/resume-section-designs";
import { getExtendedTemplate } from "@/lib/templateConfigs";
import { TemplateLoader } from "@/lib/templateLoader";
import { cleanup, render } from "@/test-utils/render";
import type { Resume, ResumeTemplate } from "@/lib/api";

/**
 * The page is the only place a resume is edited (there is no form beside it), so everything a
 * design draws must be editable there, and every field must have a place to type it. What isn't
 * is listed here, design by design, with where it's edited instead.
 */

const TEMPLATES = readdirSync(join(__dirname, "../../configs/resume-templates"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== "__tests__")
  .map((d) => d.name)
  .sort();

// Every section and field the types allow. Each text is a word of its own ("zq…", or a year), so
// a word found on the page tells which field it came from.
const personalInfo = {
  fullName: "zqname", portfolio: "zqrole", email: "zqmail@x.co", phone: "zqphone", location: "zqcity",
  linkedin: "https://linkedin.com/in/zqlinkedin", github: "https://github.com/zqgithub", website: "https://zqwebsite.com",
  medium: "zqmedium", orcid: "zqorcid", x: "zqx1", bluesky: "zqbluesky", threads: "zqthreads", skype: "zqskype",
  yearsOfExperience: "zqyears", dateOfBirth: "1991-02-03", nationality: "zqnation", maritalStatus: "zqmarital", gender: "zqgender", visa: "zqvisa",
  militaryService: "zqmilitary", drivingLicense: "zqlicense", disability: "zqdisability", passportNo: "zqpassportno", passportPlaceOfIssue: "zqplace",
  passportDateOfIssue: "1992-02-03", passportDateOfExpiry: "1993-02-03", profilePicture: "data:image/png;base64,AAAA",
};
const modern = {
  personalInfo,
  profileSummary: "<p>zqsummary</p>",
  experience: [{ id: "e1", company: "zqcompany", position: "zqposition", location: "zqexploc", startDate: "2001-02", endDate: "2002-02", current: false, description: "<ul><li>zqdesc</li></ul>" }],
  education: [{ id: "d1", institution: "zqschool", degree: "zqdegree", field: "zqfield", location: "zqeduloc", startDate: "2003-02", endDate: "2004-02", gpa: "zqgpa", percentage: "zqpct", description: "<p>zqedudesc</p>" }],
  projects: [{ id: "p1", name: "zqproject", description: "<ul><li>zqprojdesc</li></ul>", technologies: "zqtech", link: "https://zqprojlink.com", startDate: "2005-02", endDate: "2006-02" }],
  achievements: [{ id: "h1", title: "zqachtitle", description: "zqachdesc" }],
  certificates: [{ id: "c1", title: "zqcert", issuer: "zqcertissuer", issueDate: "2008-02", expiryDate: "2009-02", certificateId: "zqcertid", link: "https://zqcertlink.com" }],
  awards: [{ id: "a1", title: "zqaward", issuer: "zqawardissuer", date: "2010-02", description: "<p>zqawarddesc</p>" }],
  references: [{ id: "r1", name: "zqrefname", position: "zqrefpos", company: "zqrefco", email: "zqrefmail@x.co", phone: "zqrefphone" }],
  publications: [{ id: "u1", title: "zqpub", publisher: "zqpublisher", date: "2011-02", link: "https://zqpublink.com" }],
  courses: [{ id: "o1", name: "zqcourse", institution: "zqcourseinst", date: "2012-02", description: "zqcoursedesc" }],
  organisations: [{ id: "g1", name: "zqorg", role: "zqorgrole", startDate: "2013-02", endDate: "2014-02", description: "zqorgdesc" }],
  languages: [{ name: "zqlanguage", level: 4 }],
  skills: ["zqskill", "zqskilltwo"],
  interests: "<p>zqinterest</p>",
  declaration: "<p>zqdeclaration</p>",
  customSections: [{ id: "custom_1", title: "zqcustomtitle", content: "<p>zqcustombody</p>" }],
};
const RESUMES: Record<string, Record<string, unknown>> = {
  modern,
  // How older resumes and imports stored the same things.
  older: {
    ...modern,
    personalInfo: { ...personalInfo, passportNo: "", passportPlaceOfIssue: "", passportDateOfIssue: "", passportDateOfExpiry: "", passport: "zqpassport", dateOfBirth: "03/02/1991" },
    profileSummary: "zqsummary",
    experience: [{ ...modern.experience[0], description: ["zqdesc", "zqdesctwo"] }],
    education: [{ ...modern.education[0], description: ["zqedudesc"], field: "" }],
    projects: [{ ...modern.projects[0], description: "zqprojdesc", technologies: ["zqtech", "zqtechtwo"] }],
    awards: [{ ...modern.awards[0], description: "zqawarddesc" }],
    achievements: ["zqachtitle", "zqachdesc"],
    languages: "<p>zqlanguage</p>",
    skills: { technical: ["zqskill"], soft: ["zqskilltwo"] },
    interests: "zqinterest, zqinteresttwo",
    declaration: "zqdeclaration",
  },
  asText: { ...modern, languages: "zqlanguage, zqlanguagetwo", skills: "<ul><li>zqskill</li></ul>", achievements: "<ul><li>zqachtitle</li></ul>" },
};
const SECTION_IDS = [
  "personalInfo", "profileSummary", "experience", "education", "skills", "projects", "languages", "awards", "certificates",
  "achievements", "interests", "courses", "publications", "references", "organisations", "declaration",
];
const SECTIONS = [
  ...SECTION_IDS.map((t) => ({ id: t, type: t, title: `zqheading${t.toLowerCase()}`, visible: true })),
  { id: "custom_1", type: "custom", title: "zqheadingcustom", visible: true },
];

/** In "Contact & personal details" (the header's "All fields…"). */
const PERSONAL_DETAILS_DIALOG = [
  "personalInfo.passport", "personalInfo.passportNo", "personalInfo.passportPlaceOfIssue", "personalInfo.passportDateOfIssue", "personalInfo.passportDateOfExpiry",
];
/** Drawn, but not typed into on the page. */
const NOT_ON_THE_PAGE: Record<string, string[]> = {
  "*": PERSONAL_DETAILS_DIALOG,
  // These print the date of birth their own way; the dialog has it.
  "confident-grid": ["personalInfo.dateOfBirth"],
  mercury: ["personalInfo.dateOfBirth"],
  "navy-frame": ["personalInfo.dateOfBirth"],
  "saffron-line": ["personalInfo.dateOfBirth"],
};

/** Shown and editable once they have a value; filled in first in "Contact & personal details". */
const PERSONAL = [
  "yearsOfExperience", "dateOfBirth", "nationality", "maritalStatus", "gender", "visa", "militaryService", "drivingLicense", "disability",
  "passportNo", "passportPlaceOfIssue", "passportDateOfIssue", "passportDateOfExpiry",
  "medium", "orcid", "x", "bluesky", "threads", "skype",
].map((k) => `personalInfo.${k}`);
/** Coursework / honours come from an import only (Royal Indigo has a slot for them). */
const IMPORT_ONLY = ["education.0.description"];
/** Saved, but this design doesn't print it (another design does): nothing on the page to edit. */
const PHOTO = "personalInfo.profilePicture";
const LEVEL = "languages.0.level";
/** Fields with nowhere on the page to type them. */
const NO_EMPTY_SLOT: Record<string, string[]> = {
  "amber-edge": [LEVEL],
  "atlantic-blue": [LEVEL],
  classic: [LEVEL],
  "clean-slate": [LEVEL],
  "cobalt-stream": [LEVEL],
  "condensed-rule": [PHOTO],
  "confident-grid": [LEVEL],
  corporate: [LEVEL],
  "ember-timeline": [LEVEL],
  executive: [LEVEL, PHOTO],
  harvard: [LEVEL],
  meridian: [LEVEL, PHOTO],
  "navy-frame": [LEVEL],
  "true-blue": [LEVEL],
  "royal-indigo": [
    PHOTO,
    "awards.0.date",
    "certificates.0.certificateId",
    "certificates.0.expiryDate",
    "certificates.0.issueDate",
    "certificates.0.issuer",
    "certificates.0.link",
    // Printed on one line with the award's name: editable once there, typed after the name until then.
    "awards.0.description",
    "awards.0.issuer",
  ],
};

const words = (value: unknown, path = ""): { word: string; path: string }[] => {
  if (typeof value === "string") return [...value.matchAll(/zq[a-z0-9]+|\b(?:19|20)\d\d\b/g)].map((m) => ({ word: m[0], path }));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => words(v, path ? `${path}.${k}` : k));
  return [];
};

async function draw(id: string, content: Record<string, unknown>, focus: { sectionId: string; sectionType: string; index: null } | null, design?: string) {
  const config = await TemplateLoader.loadCodeTemplate(id);
  // `previewOverrides: null` renders the template's own code config (no network).
  const template = { ...config.template, id, previewOverrides: null } as unknown as ResumeTemplate;
  const layout = buildLayoutFromTemplate(getExtendedTemplate(template));
  const sectionDesigns = design ? Object.fromEntries(SECTION_IDS.map((s) => [s, design])) : undefined;
  const resume = { resumeId: "r", userId: "u", title: "t", templateId: id, content, profileSummary: content.profileSummary } as unknown as Resume;
  return render(
    <CanvasEditProvider value={{ commitField: () => {}, commitSectionTitle: () => {}, focus }}>
      <ResumeRenderer resume={resume} template={template} sections={SECTIONS as never} layout={{ ...layout, sectionDesigns } as never} />
    </CanvasEditProvider>,
  ).container;
}

/** The fields whose text is drawn where it can't be edited. */
function lockedFields(page: HTMLElement, content: Record<string, unknown>): string[] {
  const all = [...words(content), ...SECTIONS.map((s) => ({ word: s.title, path: `heading: ${s.id}` }))];
  const locked = new Set<string>();
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const el = node.parentElement!;
    if (el.closest("style, [data-rx-path], [data-rx-link], [data-rx-date], [data-rx-level], [data-rx-photo]")) continue;
    // A click on these lists opens them as tags: the names there can be added and removed.
    const listed = el.closest<HTMLElement>("[data-rx-tags]")?.dataset.rxTags ?? el.closest("[data-section]")?.getAttribute("data-section") ?? "";
    const inTags = ["skills", "interests"].includes(listed)
      ? new RegExp(`^${listed}\\b`)
      : el.closest("[data-rx-tags]")
        ? new RegExp(`^${listed}\\.\\d+(\\.(name|title))?$`)
        : null;
    for (const { word, path } of all) {
      if (new RegExp(`\\b${word}\\b`, "i").test(node.textContent ?? "") && !inTags?.test(path)) locked.add(path);
    }
  }
  return [...locked].sort();
}

/** What the old form could edit. */
const FIELDS: Record<string, string[]> = {
  personalInfo: Object.keys(personalInfo).map((k) => `personalInfo.${k}`),
  profileSummary: ["@profileSummary"],
  experience: ["company", "position", "location", "startDate", "description"],
  education: ["degree", "field", "gpa", "percentage", "institution", "location", "startDate", "description"],
  projects: ["name", "link", "startDate", "description", "technologies"],
  certificates: ["title", "issuer", "issueDate", "expiryDate", "certificateId", "link"],
  awards: ["title", "issuer", "date", "description"],
  references: ["name", "position", "company", "email", "phone"],
  courses: ["name", "institution", "date", "description"],
  organisations: ["name", "role", "startDate", "description"],
  publications: ["title", "publisher", "date", "link"],
  languages: ["name", "level"],
  achievements: ["title", "description"],
  declaration: ["declaration"],
  custom: ["@custom:custom_1"],
};
const pathOf = (type: string, field: string) => (/^(@|personalInfo\.|declaration)/.test(field) ? field : `${type}.0.${field}`);

/** The same resume with only its names left. */
const emptied = (): Record<string, unknown> => ({
  ...Object.fromEntries(
    Object.entries(modern).map(([key, value]) => [
      key,
      Array.isArray(value)
        ? value.map((v) => (typeof v === "string" ? v : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ["id", "name", "title", "company", "institution"].includes(k) ? x : ""]))))
        : "",
    ]),
  ),
  personalInfo: { fullName: "zqname" },
  skills: ["zqskill"],
});

/** The fields with nowhere on the page to type them. */
async function missingSlots(id: string): Promise<string[]> {
  const missing: string[] = [];
  for (const [type, fields] of Object.entries(FIELDS)) {
    const page = await draw(id, emptied(), { sectionId: type === "custom" ? "custom_1" : type, sectionType: type, index: null });
    const has = (path: string) => {
      const [section, index, field] = path.split(".");
      const entry = `${section}.${index}`;
      if (field === "startDate") return !!page.querySelector(`[data-rx-date="${entry}"]`);
      if (field === "level") return !!page.querySelector(`[data-rx-level="${entry}"]`);
      if (path === "personalInfo.profilePicture") return !!page.querySelector("[data-rx-photo], [data-rx-photo-slot]");
      return [...page.querySelectorAll(`[data-rx-path="${path}"], [data-rx-link="${path}"], [data-rx-date="${path}"]`)].some(
        (el) => el.textContent?.trim() || el.getAttribute("data-placeholder"),
      );
    };
    missing.push(...fields.map((f) => pathOf(type, f)).filter((path) => !has(path)));
    cleanup();
  }
  return missing.sort();
}

afterEach(cleanup);

describe.each(TEMPLATES)("editing on the page: %s", (id) => {
  it.each(Object.keys(RESUMES))("everything drawn can be edited (%s)", async (variant) => {
    const content = RESUMES[variant];
    const known = [...NOT_ON_THE_PAGE["*"], ...(NOT_ON_THE_PAGE[id] ?? [])];
    expect(lockedFields(await draw(id, content, null), content).filter((path) => !known.includes(path))).toEqual([]);
  });

  it.each(LIST_DESIGNS.map((d) => d.id))("everything drawn can be edited (%s lists)", async (design) => {
    const known = [...NOT_ON_THE_PAGE["*"], ...(NOT_ON_THE_PAGE[id] ?? [])];
    expect(lockedFields(await draw(id, modern, null, design), modern).filter((path) => !known.includes(path))).toEqual([]);
  });

  it("a project's code link is on the page, beside its own link or alone", async () => {
    const links = async (project: Record<string, string>) => {
      const page = await draw(id, { personalInfo: { fullName: "zqname" }, projects: [{ id: "p1", name: "zqproject", description: "<p>zqdesc</p>", ...project }] }, null);
      const found = [...page.querySelectorAll<HTMLElement>("[data-rx-link^='projects.0']")].map((a) => [a.dataset.rxLink, a.getAttribute("href"), a.textContent]).filter(([, href]) => href);
      cleanup();
      return found;
    };
    const code = ["projects.0.github", "https://github.com/zq/app", "GitHub"];
    expect(await links({ github: "https://github.com/zq/app" })).toEqual([code]);
    expect(await links({ link: "https://zqapp.com", github: "https://github.com/zq/app" })).toEqual([["projects.0.link", "https://zqapp.com", "Link"], code]);
    expect(await links({ link: "https://github.com/zq/app", github: "https://github.com/zq/app" })).toHaveLength(1);
  });

  it("an empty field has somewhere to type it", async () => {
    expect(await missingSlots(id)).toEqual([...PERSONAL, ...(id === "royal-indigo" ? [] : IMPORT_ONLY), ...(NO_EMPTY_SLOT[id] ?? [])].sort());
  });
});
