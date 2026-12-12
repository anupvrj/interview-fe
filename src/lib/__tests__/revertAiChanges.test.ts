import { describe, expect, it } from "vitest";
import { revertAiChanges, type ResumeWords } from "../revertAiChanges";

const words = (content: Record<string, unknown>, profileSummary = "") => ({ content, profileSummary }) as unknown as ResumeWords;
const job = (id: string, description: string, company = "Acme") => ({ id, company, position: "Engineer", description });

describe("revertAiChanges (Undo all after an AI rewrite)", () => {
  it("puts everything back when nothing was edited since", () => {
    const before = words({ experience: [job("a", "old A"), job("b", "old B")], skills: ["Go"], profileSummary: "old" }, "old");
    const after = words({ experience: [job("a", "new A"), job("b", "new B")], skills: ["Go", "Rust"], profileSummary: "new" }, "new");
    expect(revertAiChanges(before, after, structuredClone(after))).toEqual({ ...before, kept: 0 });
  });

  it("keeps the user's own edits in places the AI didn't touch", () => {
    const before = words({ personalInfo: { fullName: "A" }, experience: [job("a", "old A"), job("b", "B")] });
    const after = words({ personalInfo: { fullName: "A" }, experience: [job("a", "new A"), job("b", "B")] });
    const now = words({ personalInfo: { fullName: "A B" }, experience: [job("a", "new A", "Acme Ltd"), job("b", "B, edited"), job("c", "C")] });
    const { content, kept } = revertAiChanges(before, after, now);
    expect(content).toEqual({ personalInfo: { fullName: "A B" }, experience: [job("a", "old A", "Acme Ltd"), job("b", "B, edited"), job("c", "C")] });
    expect(kept).toBe(0);
  });

  it("leaves what was edited after the AI changed it, and counts it", () => {
    const before = words({ experience: [job("a", "old A"), job("b", "old B")], profileSummary: "old" }, "old");
    const after = words({ experience: [job("a", "new A"), job("b", "new B")], profileSummary: "new" }, "new");
    const now = words({ experience: [job("a", "new A, mine"), job("b", "new B")], profileSummary: "new, mine" }, "new, mine");
    const { content, profileSummary, kept } = revertAiChanges(before, after, now);
    expect(content).toEqual({ experience: [job("a", "new A, mine"), job("b", "old B")], profileSummary: "new, mine" });
    expect(profileSummary).toBe("new, mine");
    expect(kept).toBe(2);
  });

  it("entries: the AI's own go, the ones it took out return, the user's deletions hold", () => {
    const before = words({ projects: [job("a", "A"), job("b", "B"), job("c", "C")] });
    const after = words({ projects: [job("a", "A"), job("c", "new C"), job("ai", "AI")] });
    expect(revertAiChanges(before, after, structuredClone(after)).content).toEqual(before.content);
    const now = words({ projects: [job("a", "A"), job("ai", "AI")] }); // the user deleted C
    expect(revertAiChanges(before, after, now).content).toEqual({ projects: [job("a", "A"), job("b", "B")] });
  });

  it("without ids, works by position; a list that changed length since stays", () => {
    const list = (...names: string[]) => names.map((name) => ({ name }));
    expect(revertAiChanges(words({ projects: list("a", "b") }), words({ projects: list("a", "B") }), words({ projects: list("A", "B") })).content).toEqual({
      projects: list("A", "b"),
    });
    const projects = revertAiChanges(words({ projects: list("a") }), words({ projects: list("A") }), words({ projects: list("A", "mine") }));
    expect(projects).toMatchObject({ content: { projects: list("A", "mine") }, kept: 1 });
  });

  describe("inside one job", () => {
    const ul = (...lines: string[]) => `<ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul>`;
    const undo = (before: unknown, after: unknown, now: unknown) => {
      const one = (description: unknown) => words({ experience: [{ id: "a", description }] });
      const { content, kept } = revertAiChanges(one(before), one(after), one(now));
      return { description: (content as unknown as { experience: Array<{ description: unknown }> }).experience[0].description, kept };
    };
    const before = ul("Did stock counts", "Worked with drivers", "Made weekly reports");
    const after = ul("Ran daily stock counts across 3 sites", "Coordinated drivers for same-day delivery", "Built weekly reports for managers");
    const ai = (n: number) => [...after.matchAll(/<li>(.*?)<\/li>/g)][n][1];

    it('"Add if true": only the added line stays', () => {
      expect(undo(before, after, after.replace("</ul>", "<li>Trained 25 joiners</li></ul>"))).toEqual({
        description: ul("Did stock counts", "Worked with drivers", "Made weekly reports", "Trained 25 joiners"),
        kept: 0,
      });
      // In the middle, it stays in the middle.
      expect(undo(before, after, ul(ai(0), "Trained 25 joiners", ai(1), ai(2))).description).toBe(
        ul("Did stock counts", "Trained 25 joiners", "Worked with drivers", "Made weekly reports"),
      );
    });

    it("a line the user reworded stays, without the old one next to it; the others go back", () => {
      expect(undo(before, after, ul(ai(0), "Coordinated 12 drivers for same-day delivery", ai(2)))).toEqual({
        description: ul("Did stock counts", "Coordinated 12 drivers for same-day delivery", "Made weekly reports"),
        kept: 1,
      });
    });

    it("the AI dropped, added and left lines alone", () => {
      const was = ul("Kept line", "Worked with drivers", "Made weekly reports");
      const made = ul("Kept line", "Coordinated drivers and weekly reports", "Led a team of 12");
      expect(undo(was, made, ul("Kept line, edited", "Coordinated drivers and weekly reports", "Led a team of 12", "Mine"))).toEqual({
        description: ul("Kept line, edited", "Worked with drivers", "Made weekly reports", "Mine"),
        kept: 0,
      });
      // A line the AI left alone and the user deleted stays deleted.
      expect(undo(was, made, ul("Coordinated drivers and weekly reports", "Led a team of 12")).description).toBe(ul("Worked with drivers", "Made weekly reports"));
      // One the AI took out comes back after the line it followed.
      expect(undo(ul("One", "Two", "Three"), ul("One", "Two"), ul("One", "Two", "Mine")).description).toBe(ul("One", "Two", "Three", "Mine"));
    });

    it("a line the user deleted: the user's own version of it comes back", () => {
      expect(undo(before, after, ul(ai(0), ai(2))).description).toBe(ul("Did stock counts", "Worked with drivers", "Made weekly reports"));
    });

    it("everything retyped: all the user's", () => {
      const now = ul("My own line", "Another of mine");
      expect(undo(before, after, now)).toEqual({ description: now, kept: 1 });
    });

    it("keeps the shape the user had (numbers, paragraphs, a list of texts)", () => {
      const ol = "<ol><li>One thing</li><li>Two things</li></ol>";
      expect(undo(ol, ul("Did one thing", "Did two things"), ul("Did one thing", "Did two things", "Mine")).description).toBe("<ol><li>One thing</li><li>Two things</li><li>Mine</li></ol>");
      expect(undo("<p>Old text</p>", "<p>New text</p>", "<p>New text</p><p>Mine</p>").description).toBe("<p>Old text</p><p>Mine</p>");
      expect(undo(["R&D work", "Reports"], ul("Led R&amp;D", "Built reports"), ul("Led R&amp;D", "Built reports", "Mine")).description).toBe(ul("R&amp;D work", "Reports", "Mine"));
    });

    it("the same line with other tags around it is not an edit; bold added by the user is", () => {
      const now = ul("<p>Ran daily stock counts across 3 sites</p>", "Coordinated <strong>drivers</strong> for same-day delivery", ai(2), "Mine");
      expect(undo(before, after, now).description).toBe(ul("Did stock counts", "Coordinated <strong>drivers</strong> for same-day delivery", "Made weekly reports", "Mine"));
    });

    it("can't be told apart (a list inside a list): the user's text stays", () => {
      const now = "<ul><li>New<ul><li>Sub</li></ul></li><li>Mine</li></ul>";
      expect(undo(before, after, now)).toEqual({ description: now, kept: 1 });
    });
  });

  it("skills: the AI's go, the user's stay", () => {
    expect(revertAiChanges(words({ skills: ["Go"] }), words({ skills: ["Go", "Rust"] }), words({ skills: ["Go", "Rust", "C"] }))).toMatchObject({ content: { skills: ["Go", "C"] }, kept: 0 });
    expect(revertAiChanges(words({ skills: ["Go", "PHP"] }), words({ skills: ["Go"] }), words({ skills: ["Go", "C"] })).content).toEqual({ skills: ["Go", "PHP", "C"] });
  });
});
