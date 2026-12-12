import { describe, expect, it } from "vitest";
import { keepSectionOrder } from "@/lib/keepSectionOrder";

const s = (id: string, visible = true) => ({ id, type: id.replace(/_\d+$/, ""), title: id, visible });
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe("keepSectionOrder", () => {
  it("keeps the person's order and what they hid, whatever order the rewrite has", () => {
    const own = [s("personalInfo"), s("experience"), s("skills"), s("education"), s("awards", false)];
    const rewritten = [s("personalInfo"), s("education"), s("awards"), s("experience"), s("skills")];
    expect(keepSectionOrder(own, rewritten)).toEqual(own);
  });

  it("puts a section the rewrite added where the rewrite put it", () => {
    const own = [s("personalInfo"), s("experience"), s("skills")];
    const rewritten = [s("personalInfo"), s("profileSummary"), s("skills"), s("experience")];
    expect(ids(keepSectionOrder(own, rewritten))).toEqual(["personalInfo", "profileSummary", "experience", "skills"]);
  });

  it("a resume with no saved order takes the rewrite's", () => {
    const rewritten = [s("personalInfo"), s("experience")];
    expect(keepSectionOrder([], rewritten)).toEqual(rewritten);
    expect(keepSectionOrder(rewritten, undefined)).toEqual(rewritten);
  });
});
