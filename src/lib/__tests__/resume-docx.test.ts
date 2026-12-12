// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { buildResumeDocx, htmlToLines, resumeDocLines } from "../resume-docx";

const resume = {
  templateId: "condensed-rule",
  sectionOrder: [
    { id: "s1", type: "profileSummary", visible: true, title: "Summary" },
    { id: "s2", type: "experience", visible: true, title: "Work Experience" },
    { id: "s3", type: "skills", visible: true, title: "Skills" },
    { id: "s4", type: "projects", visible: false, title: "Projects" },
    { id: "c1", type: "custom", visible: true, title: "Talks" },
  ],
  content: {
    personalInfo: { fullName: "Meera Kapoor", email: "meera@example.org", phone: "+91 90000 11111", location: "Bengaluru" },
    profileSummary: "<p>Marketing manager with <strong>6 years</strong> of growth work.</p>",
    experience: [{ id: "e1", company: "Northwind", position: "Marketing Manager", startDate: "2023-04", current: true, description: ["<ul><li>Cut CAC 22% in 12 months</li><li>Grew organic sessions 68%</li></ul>"] }],
    education: [],
    skills: "SEO, Google Ads, Meta Ads",
    projects: [{ id: "p1", name: "Hidden project", description: "should not appear", technologies: "" }],
    customSections: [{ id: "c1", title: "Talks", content: "<p>Spoke at a growth meetup</p>" }],
  },
} as never;

describe("resume → Word", () => {
  it("keeps paragraphs, bullets and bold from the editor's HTML", () => {
    const lines = htmlToLines("<p>Led <strong>3</strong> launches</p><ul><li>One</li><li>Two</li></ul>");
    expect(lines.map((l) => l.kind)).toEqual(["para", "bullet", "bullet"]);
    expect(lines[0]).toEqual({ kind: "para", runs: [{ text: "Led ", bold: false, italics: false }, { text: "3", bold: true, italics: false }, { text: " launches", bold: false, italics: false }] });
  });

  it("follows the section order and titles, and leaves switched-off sections out", () => {
    const lines = resumeDocLines(resume);
    const headings = lines.filter((l) => l.kind === "heading").map((l) => (l as { text: string }).text);
    expect(headings).toEqual(["Summary", "Work Experience", "Skills", "Talks"]);
    expect(JSON.stringify(lines)).not.toContain("Hidden project");
    expect(lines).toContainEqual({ kind: "entry", left: "Marketing Manager — Northwind", right: "04/2023 - Present" });
  });

  it("prints no heading for a section with nothing in it", () => {
    const types = ["profileSummary", "experience", "education", "projects", "certificates", "awards", "skills", "interests", "declaration"];
    const blank = {
      profileSummary: "<p><br></p>", interests: "<p><br></p>", declaration: "<p></p>", skills: [""],
      experience: [{ id: "e1", company: "", position: "", startDate: "", endDate: "", description: "<ul><li></li></ul>" }],
      education: [{ id: "d1", institution: "", degree: "" }],
      projects: [{ id: "p1", name: "", description: "" }],
      certificates: [{ id: "c1", title: "" }],
      awards: [{ id: "a1", title: "" }],
    };
    const sectionOrder = types.map((type) => ({ id: type, type, visible: true, title: type }));
    expect(resumeDocLines({ templateId: "condensed-rule", sectionOrder, content: { personalInfo: {}, ...blank } } as never)).toEqual([]);
  });

  const linesOf = (content: object, rest: object = {}) =>
    resumeDocLines({
      templateId: "classic",
      sectionOrder: Object.keys(content).map((type) => ({ id: type, type, visible: true, title: type })),
      content,
      ...rest,
    } as never);

  it("says what the page says: the saved summary, job title, website and coursework", () => {
    const lines = linesOf(
      {
        personalInfo: { fullName: "Meera Kapoor", portfolio: "Marketing Manager", email: "m@example.org", website: "meera.example.org" },
        profileSummary: "<p>Old summary</p>",
        education: [{ degree: "BBA", institution: "DU", startDate: "2017", endDate: "", description: "<p>Coursework: Statistics</p>" }],
      },
      { profileSummary: "<p>New summary</p>" },
    );
    const text = JSON.stringify(lines);
    expect(text).toContain("New summary");
    expect(text).not.toContain("Old summary");
    expect(text).toContain("Coursework: Statistics");
    expect(lines.slice(0, 3)).toEqual([
      { kind: "name", text: "Meera Kapoor" },
      { kind: "contact", text: "Marketing Manager" },
      { kind: "contact", text: "m@example.org  ·  meera.example.org" },
    ]);
    expect(lines).toContainEqual({ kind: "entry", left: "BBA — DU", right: "2017" });
  });

  it("keeps every detail of references, volunteering, publications, certificates, languages and awards", () => {
    const lines = linesOf({
      references: [{ name: "R. Shah", position: "Director", company: "Northwind", email: "r@example.org", phone: "+91 90000 22222" }],
      organisations: [{ name: "Red Cross", role: "Volunteer", startDate: "2019-02", endDate: "2020-03", description: "<p>Ran camps</p>" }],
      publications: [{ title: "On Growth", publisher: "Journal", date: "2020-05", link: "https://doi.org/x" }],
      certificates: [{ title: "Ads", issuer: "Google", issueDate: "2021-03", expiryDate: "2024-03", certificateId: "G-1", link: "https://g.co/1" }],
      languages: [{ name: "Hindi", level: 5 }, { name: "Tamil", proficiency: "Fluent" }, "French"],
      awards: [{ title: "Winner", issuer: "Ad Fest 2021", date: "2021" }],
      achievements: ["<p>Raised R&amp;D</p>"],
      projects: [{ name: "Site", description: ["Built it", "Shipped it"], github: "https://github.com/me/site" }],
    });
    for (const line of [
      { kind: "entry", left: "R. Shah", right: "" },
      { kind: "sub", text: "Director, Northwind" },
      { kind: "sub", text: "r@example.org, +91 90000 22222" },
      { kind: "entry", left: "Volunteer — Red Cross", right: "02/2019 - 03/2020" },
      { kind: "entry", left: "On Growth — Journal", right: "05/2020" },
      { kind: "sub", text: "https://doi.org/x" },
      { kind: "entry", left: "Ads — Google", right: "03/2021 - 03/2024" },
      { kind: "sub", text: "G-1, https://g.co/1" },
      { kind: "entry", left: "Hindi", right: "Native" },
      { kind: "entry", left: "Tamil", right: "Fluent" },
      { kind: "entry", left: "French", right: "" },
      { kind: "entry", left: "Winner — Ad Fest 2021", right: "" },
      { kind: "entry", left: "Raised R&D", right: "" },
      { kind: "para", runs: [{ text: "Built it" }] },
      { kind: "para", runs: [{ text: "Shipped it" }] },
      { kind: "sub", text: "https://github.com/me/site" },
    ]) expect(lines).toContainEqual(line);
  });

  it("writes dates in the style picked for the resume", () => {
    const content = { experience: [{ company: "C", position: "P", startDate: "2021-03", endDate: "2022-01" }] };
    expect(linesOf(content, { layout: { dateFormat: "Mon YYYY" } })).toContainEqual({ kind: "entry", left: "P — C", right: "Mar 2021 - Jan 2022" });
  });

  it("produces a real .docx containing the resume text", async () => {
    const blob = await buildResumeDocx(resume);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("Meera Kapoor");
    expect(xml).toContain("Cut CAC 22% in 12 months");
    expect(xml).not.toContain("should not appear");
  });
});
