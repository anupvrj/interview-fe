import { describe, expect, it } from "vitest";
import {
  addEntry,
  blankEntry,
  deleteEntry,
  duplicateEntry,
  entryNames,
  getAtPath,
  moveEntry,
  plainFieldText,
  setAtPath,
  withEntryNames,
} from "../canvasOps";

const content = {
  personalInfo: { fullName: "Priya Raghavan", email: "priya@gmail.com" },
  experience: [
    { id: "a", company: "Acme", position: "Engineer" },
    { id: "b", company: "Beta", position: "Intern" },
  ],
  skills: ["Go"],
};

describe("path helpers", () => {
  it("reads nested values and array indexes", () => {
    expect(getAtPath(content, "personalInfo.fullName")).toBe("Priya Raghavan");
    expect(getAtPath(content, "experience.1.company")).toBe("Beta");
    expect(getAtPath(content, "experience.9.company")).toBeUndefined();
  });

  it("sets immutably, copying only the touched branch", () => {
    const next = setAtPath(content, "experience.0.company", "Acme Corp");
    expect(next.experience[0].company).toBe("Acme Corp");
    expect(content.experience[0].company).toBe("Acme");
    expect(next.experience[1]).toBe(content.experience[1]);
    expect(next.personalInfo).toBe(content.personalInfo);
    expect(Array.isArray(next.experience)).toBe(true);
  });

  it("creates missing containers", () => {
    const next = setAtPath({} as Record<string, unknown>, "personalInfo.linkedin", "in/priya");
    expect(next).toEqual({ personalInfo: { linkedin: "in/priya" } });
  });
});

describe("entry operations", () => {
  it("adds a Sample entry after the focused one", () => {
    const { content: next, index } = addEntry(content, "experience", 0);
    expect(index).toBe(1);
    expect(next.experience.map((e) => (e as { company: string }).company)).toEqual(["Acme", "Sample Company", "Beta"]);
  });

  it("adds at the end and to sections that do not exist yet", () => {
    expect(addEntry(content, "experience").index).toBe(2);
    const { content: next } = addEntry(content, "projects");
    expect((next as unknown as { projects: unknown[] }).projects).toHaveLength(1);
  });

  it("moves within bounds only", () => {
    expect(moveEntry(content, "experience", 0, 1).experience.map((e) => e.id)).toEqual(["b", "a"]);
    expect(moveEntry(content, "experience", 0, -1)).toBe(content);
    expect(moveEntry(content, "experience", 1, 1)).toBe(content);
  });

  it("deletes and duplicates", () => {
    expect(deleteEntry(content, "experience", 0).experience.map((e) => e.id)).toEqual(["b"]);
    const dup = duplicateEntry(content, "experience", 0).experience;
    expect(dup).toHaveLength(3);
    expect(dup[1].company).toBe("Acme");
    expect(dup[1].id).not.toBe("a");
  });

  it("seeds new entries with Sample labels the placeholder check recognises", () => {
    expect(blankEntry("experience")).toMatchObject({ position: "Sample Job", company: "Sample Company", current: true });
    expect(blankEntry("education")).toMatchObject({ degree: "Sample Degree" });
    expect(blankEntry("projects")).toMatchObject({ name: "Sample Project" });
  });
});

describe("plainFieldText", () => {
  it("collapses whitespace and non-breaking spaces", () => {
    expect(plainFieldText("  Senior  Engineer \n")).toBe("Senior Engineer");
  });
});

describe("changedTextLines", () => {
  it("lists only new or reworded lines, bullet by bullet", async () => {
    const { changedTextLines } = await import("../canvasOps");
    const before = {
      personalInfo: { portfolio: "Backend Engineer" },
      experience: [{ id: "a", company: "Acme", description: "<ul><li>Built APIs</li><li>Ran on-call</li></ul>" }],
    };
    const after = {
      personalInfo: { portfolio: "Backend Engineer | Payments" },
      experience: [{ id: "a", company: "Acme", description: "<ul><li>Built payment APIs used by 3 teams</li><li>Ran on-call</li></ul>" }],
    };
    expect(changedTextLines(before, after)).toEqual(["Backend Engineer | Payments", "Built payment APIs used by 3 teams"]);
  });

  it("decodes entities and ignores ids", async () => {
    const { changedTextLines } = await import("../canvasOps");
    expect(changedTextLines({ a: "R&amp;D" }, { a: "<p>R&amp;D</p>", id: "x9" })).toEqual([]);
  });
});

describe("a list of entries edited as tags", () => {
  const listed = {
    certificates: [{ id: "c1", title: "AWS", issuer: "Amazon" }, { id: "c2", title: "", issuer: "No name yet" }, { id: "c3", title: "GCP" }],
    languages: [{ name: "Hindi", level: 4 }],
  };

  it("shows their names", () => {
    expect(entryNames(listed, "certificates")).toEqual(["AWS", "GCP"]);
    expect(entryNames(listed, "languages")).toEqual(["Hindi"]);
    expect(entryNames({}, "awards")).toEqual([]);
  });

  it("adds, removes and reorders without touching the rest of an entry", () => {
    expect(withEntryNames(listed, "certificates", ["GCP", "AWS", "Azure"]).certificates).toEqual([
      { id: "c3", title: "GCP" },
      { id: "c1", title: "AWS", issuer: "Amazon" },
      { id: expect.any(String), title: "Azure" },
      { id: "c2", title: "", issuer: "No name yet" }, // can't be seen as a tag, so never removed by one
    ]);
    expect(withEntryNames(listed, "languages", ["Tamil", "Hindi"]).languages).toEqual([
      { id: expect.any(String), name: "Tamil" },
      { name: "Hindi", level: 4 },
    ]);
  });
});
