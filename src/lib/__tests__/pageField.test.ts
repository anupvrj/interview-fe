// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { Resume } from "@/lib/api";
import { typedField, withFieldValue, withSummary } from "../pageField";

const field = (html: string, original: string | null, rich = false) => {
  const el = document.createElement(rich ? "div" : "span");
  el.setAttribute("data-rx-path", rich ? "experience.0.description" : "experience.0.company");
  if (rich) el.setAttribute("data-rx-rich", "");
  el.innerHTML = html;
  if (original !== null) el.setAttribute("data-rx-original", original);
  return el;
};

describe("typedField", () => {
  it("reads what is being typed", () => {
    expect(typedField(field("Acme  Corp ", "Acme"))).toEqual({ path: "experience.0.company", value: "Acme Corp" });
    expect(typedField(field("<ul><li>Built <b>it</b></li></ul>", "<ul><li>Built</li></ul>", true))).toEqual({
      path: "experience.0.description",
      value: "<ul><li>Built <b>it</b></li></ul>",
    });
  });

  it("is null when nothing was typed, or the field was left", () => {
    expect(typedField(null)).toBeNull();
    expect(typedField(field("Acme", "Acme"))).toBeNull();
    expect(typedField(field("Acme Corp", null))).toBeNull();
    // The "•" an empty bullet field gets when the caret enters it isn't typing.
    expect(typedField(field("<ul><li><br></li></ul>", "", true))).toBeNull();
  });

  it("a cleared field is empty, not a leftover empty list", () => {
    expect(typedField(field("<ul><li><br></li></ul>", "<ul><li>Built</li></ul>", true))?.value).toBe("");
  });
});

describe("withFieldValue", () => {
  const resume = {
    resumeId: "r1",
    profileSummary: "old",
    content: {
      personalInfo: { fullName: "Priya" },
      profileSummary: "old",
      experience: [{ id: "e1", company: "Acme" }, { id: "e2", company: "Beta" }],
      customSections: [{ id: "c1", title: "Talks", content: "one" }, { id: "c2", title: "Press", content: "two" }],
    },
  } as unknown as Resume;
  const sections = [{ id: "s1", title: "Experience" }, { id: "c1", title: "Talks" }];
  const set = (path: string, value: string) => withFieldValue(resume, sections, path, value);

  it("sets one field and leaves the rest alone", () => {
    const next = set("experience.1.company", "Gamma");
    expect(next.resume.content.experience.map((e) => e.company)).toEqual(["Acme", "Gamma"]);
    expect(next.sections).toBe(sections);
    expect(resume.content.experience[1].company).toBe("Beta");
  });

  it("sets both copies of the summary", () => {
    const next = set("@profileSummary", "new").resume;
    expect(next.profileSummary).toBe("new");
    expect((next.content as unknown as { profileSummary: string }).profileSummary).toBe("new");
    // No copy in the content: none is added.
    const bare = withSummary({ ...resume, content: { personalInfo: {} } } as unknown as Resume, "new");
    expect(bare.content).toEqual({ personalInfo: {} });
  });

  it("sets a custom section and a heading", () => {
    expect(set("@custom:c1", "three").resume.content.customSections?.map((c) => c.content)).toEqual(["three", "two"]);
    expect(set("@custom:gone", "three").resume).toBe(resume);
    // On the page but with no saved text: started.
    expect(withFieldValue(resume, [...sections, { id: "c3", title: "Books" }], "@custom:c3", "<p>x</p>").resume.content.customSections?.[2]).toEqual({
      id: "c3",
      title: "Books",
      content: "<p>x</p>",
    });
    expect(set("@section:s1", " Work ").sections.map((s) => s.title)).toEqual(["Work", "Talks"]);
    expect(set("@section:s1", "  ").sections).toBe(sections);
  });
});
