import { describe, expect, it } from "vitest";
import { addLine, addLineTo, bulletsOf, fillSlot, personalFieldsToClear, removeLine, whatsLeft } from "@/lib/aiBuildMetaApply";
import type { Resume } from "@/lib/api";

const content = (desc: string) =>
  ({
    personalInfo: { fullName: "Test User", email: "t@example.com", phone: "", linkedin: "" },
    experience: [{ title: "Engineer", company: "Acme", description: desc }],
    skills: ["Go"],
  }) as unknown as Resume["content"];

const desc = "<ul><li>Cut checkout latency by [X%] by caching product lookups in Redis.</li><li>Built the order API in Go &amp; Postgres.</li></ul>";

describe("aiBuildMetaApply", () => {
  it("fills a slot in place and keeps the other line's markup", () => {
    const next = fillSlot(content(desc), "experience.0.description.0", "Cut checkout latency by [X%] by caching product lookups in Redis.", "35%")!;
    const d = (next.experience as unknown as { description: string }[])[0].description;
    expect(d).toContain("<li>Cut checkout latency by 35% by caching");
    expect(d).toContain("Go &amp; Postgres");
  });

  it("a '$' in the number goes in as typed", () => {
    const line = "Saved [X] a year.";
    const c = content(`<ul><li>${line}</li></ul>`);
    const next = fillSlot(c, "experience.0.description.0", line, "$1.5M")!;
    expect((next.experience as unknown as { description: string }[])[0].description).toBe("<ul><li>Saved $1.5M a year.</li></ul>");
    const plain = fillSlot(content("Saved [X] a year."), "experience.0.description.0", line, "$& and $1")!;
    expect(bulletsOf((plain.experience as unknown as { description: string }[])[0].description)).toEqual(["Saved $& and $1 a year."]);
  });

  it("never fills or removes whatever other line sits in that place now", () => {
    const other = content("<ul><li>Grew signups by [X%].</li><li>Built the order API.</li></ul>");
    const text = "Cut checkout latency by [X%] by caching product lookups in Redis.";
    expect(fillSlot(other, "experience.0.description.0", text, "35%")).toBeNull();
    expect(removeLine(other, "experience.0.description.0", text)).toBeNull();
  });

  it("asks for the number of a line that has no blank on the resume, and puts it in", () => {
    const line = "Built live dashboards, reducing reporting effort.";
    const slot = { path: "experience.0.description.0", text: "Built live dashboards, reducing reporting effort by [X hrs].", line };
    const c = content(`<ul><li>${line}</li></ul>`);
    expect(whatsLeft(c, { slots: [slot] }).filter((i) => i.kind === "slot")).toMatchObject([{ text: slot.text, line }]);
    const next = fillSlot(c, slot.path, slot.text, "12 hours a week", line)!;
    expect(bulletsOf((next.experience as unknown as { description: string }[])[0].description)).toEqual(["Built live dashboards, reducing reporting effort by 12 hours a week."]);
    expect(whatsLeft(next, { slots: [slot] }).some((i) => i.kind === "slot")).toBe(false);
    // Reworded since: there is no such line to add a number to.
    const reworded = content("<ul><li>Made dashboards.</li></ul>");
    expect(whatsLeft(reworded, { slots: [slot] }).some((i) => i.kind === "slot")).toBe(false);
    expect(fillSlot(reworded, slot.path, slot.text, "12", line)).toBeNull();
  });

  it("a bare number gets the blank's own unit", () => {
    const filled = (text: string, value: string) => bulletsOf((fillSlot(content(`<ul><li>${text}</li></ul>`), "experience.0.description.0", text, value)!.experience as unknown as { description: string }[])[0].description)[0];
    expect(filled("Cut effort by [X hrs].", "12")).toBe("Cut effort by 12 hrs.");
    expect(filled("Cut effort by [X%].", "30")).toBe("Cut effort by 30%.");
    expect(filled("Cut effort by [X%].", "30%")).toBe("Cut effort by 30%.");
    expect(filled("Saved [$X] a year.", "1,500")).toBe("Saved $1,500 a year.");
    expect(filled("Led [N] people.", "6")).toBe("Led 6 people.");
  });

  it("offers the second blank of a line once the first is filled", () => {
    const text = "Cut costs by [X%] and saved [N] hours a week.";
    const c = content(`<ul><li>${text}</li></ul>`);
    const meta = { slots: [{ path: "experience.0.description.0", text }] };
    const once = fillSlot(c, meta.slots[0].path, text, "20%")!;
    const left = whatsLeft(once, meta).filter((i) => i.kind === "slot");
    expect(left).toMatchObject([{ text: "Cut costs by 20% and saved [N] hours a week." }]);
    const twice = fillSlot(once, meta.slots[0].path, text, "6")!;
    expect(bulletsOf((twice.experience as unknown as { description: string }[])[0].description)).toEqual(["Cut costs by 20% and saved 6 hours a week."]);
    expect(whatsLeft(twice, meta).some((i) => i.kind === "slot")).toBe(false);
  });

  it("asks about the job's skills only when there is a job", () => {
    const meta = { skillsToConfirm: ["Kubernetes"] };
    expect(whatsLeft(content(desc), meta).some((i) => i.kind === "skill")).toBe(true);
    expect(whatsLeft(content(desc), meta, { hasJob: false }).some((i) => i.kind === "skill")).toBe(false);
  });

  it("adds a line to the job it was written for, wherever that job is now", () => {
    const jobs = { personalInfo: {}, experience: [{ position: "Intern", company: "Beta", description: "" }, { position: "Engineer", company: "Acme", description: "" }] } as unknown as Resume["content"];
    const at = (c: Resume["content"] | null, i: number) => bulletsOf((c!.experience as unknown as { description: string }[])[i].description);
    // Written when Acme was first.
    expect(at(addLineTo(jobs, "experience", 0, "Engineer at Acme (2020 – Present)", "Wrote runbooks."), 1)).toEqual(["Wrote runbooks."]);
    expect(at(addLineTo(jobs, "experience", 0, "Intern at Beta", "Wrote runbooks."), 0)).toEqual(["Wrote runbooks."]);
    // That job is gone.
    expect(addLineTo(jobs, "experience", 0, "Manager at Gamma", "Wrote runbooks.")).toBeNull();
  });

  it("finds a moved line by its text", () => {
    const moved = "<ul><li>New first line written by the user.</li>" + desc.slice(4);
    const next = fillSlot(content(moved), "experience.0.description.0", "Cut checkout latency by [X%] by caching product lookups in Redis.", "20%")!;
    expect(bulletsOf((next.experience as unknown as { description: string }[])[0].description)[1]).toContain("by 20% by");
  });

  it("reads a description stored as a one-element array", () => {
    const c = content(desc);
    (c.experience as unknown as { description: unknown }[])[0].description = [desc];
    expect(bulletsOf([desc])).toHaveLength(2);
    const next = fillSlot(c, "experience.0.description.0", "Cut checkout latency by [X%] by caching product lookups in Redis.", "35%")!;
    expect(bulletsOf((next.experience as unknown as { description: unknown }[])[0].description)).toEqual([
      "Cut checkout latency by 35% by caching product lookups in Redis.",
      "Built the order API in Go & Postgres.",
    ]);
  });

  it("adds and removes lines", () => {
    const added = addLine(content(desc), "experience", 0, "Mentored two interns.");
    expect(bulletsOf((added.experience as unknown as { description: string }[])[0].description)).toHaveLength(3);
    const removed = removeLine(added, "experience.0.description.1", "Built the order API in Go & Postgres.")!;
    const lines = bulletsOf((removed.experience as unknown as { description: string }[])[0].description);
    expect(lines).toEqual(["Cut checkout latency by [X%] by caching product lookups in Redis.", "Mentored two interns."]);
  });

  it("lists open items and hides dismissed or stale ones", () => {
    const meta = {
      slots: [{ path: "experience.0.description.0", text: "Cut checkout latency by [X%] by caching product lookups in Redis." }],
      skillsToConfirm: ["Kubernetes"],
      suggestions: [{ roleIndex: 0, role: "Engineer (Acme)", text: "Wrote runbooks." }],
      dismissed: ["skill:kubernetes"],
    };
    const items = whatsLeft(content(desc), meta);
    expect(items.map((i) => i.kind)).toEqual(["contact", "contact", "slot", "suggestion"]);
    const filled = fillSlot(content(desc), meta.slots[0].path, meta.slots[0].text, "35%")!;
    expect(whatsLeft(filled, meta).some((i) => i.kind === "slot")).toBe(false);
    expect(whatsLeft(content(desc), undefined)).toEqual([]);
  });

  it("flags photo / date of birth / passport for US, UK and India, but not elsewhere", () => {
    const c = content(desc);
    (c.personalInfo as Record<string, string>).dateOfBirth = "01/01/1995";
    (c.personalInfo as Record<string, string>).passportNo = "Z1234567";
    const us = whatsLeft(c, { brief: { region: "us" } }).find((i) => i.kind === "personal");
    expect(us).toMatchObject({ label: "date of birth, passport details", region: "the US" });
    expect(whatsLeft(c, { brief: { region: "eu" } }).some((i) => i.kind === "personal")).toBe(false);
    expect(personalFieldsToClear(["passportNo"])).toContain("passportDateOfExpiry");
  });

  it("lists tools named before they existed, until checked", () => {
    const meta = { timelineFlags: [{ roleIndex: 0, role: "Engineer (Acme)", tool: "chatgpt", released: 2022, roleEnded: 2019 }], dismissed: [] as string[] };
    expect(whatsLeft(content(desc), meta).find((i) => i.kind === "timeline")).toMatchObject({ key: "timeline:0:chatgpt" });
    meta.dismissed.push("timeline:0:chatgpt");
    expect(whatsLeft(content(desc), meta).some((i) => i.kind === "timeline")).toBe(false);
  });

  it("drops suggestions for a job that's no longer on the resume", () => {
    const meta = {
      suggestions: [{ roleIndex: 0, role: "Engineer at Acme", text: "Wrote runbooks." }, { roleIndex: 1, role: "Cashier at Corner Shop", text: "Closed the till daily." }],
      skillPlacements: [{ skill: "Tally", section: "experience" as const, index: 1, entryTitle: "Cashier at Corner Shop", text: "Kept the books in Tally." }],
    };
    const open = (c: Resume["content"]) => whatsLeft(c, meta).filter((i) => i.kind === "suggestion" || i.kind === "skill-place").map((i) => i.key);
    expect(open(content(desc))).toEqual(["suggestion:0:0"]);
    const both = content(desc);
    (both.experience as unknown[]).unshift({ position: "Cashier", company: "Corner Shop", description: "" });
    expect(open(both)).toHaveLength(3);
  });

  it("suggests moving achievements under jobs for a functional resume", () => {
    expect(whatsLeft(content(desc), { functionalLayout: true }).some((i) => i.kind === "functional")).toBe(true);
    expect(whatsLeft(content(desc), { functionalLayout: true, dismissed: ["functional:layout"] }).some((i) => i.kind === "functional")).toBe(false);
  });

  it("asks 'did you use X here?' for likely skill placements, until the work shows the skill", () => {
    const meta = { skillPlacements: [{ skill: "QuickBooks", section: "experience" as const, index: 0, entryTitle: "Engineer at Acme", text: "Reconciled accounts in QuickBooks each month." }] };
    expect(whatsLeft(content(desc), meta).find((i) => i.kind === "skill-place")).toMatchObject({ skill: "QuickBooks", key: "skillplace:quickbooks" });
    const withIt = addLine(content(desc), "experience", 0, "Reconciled accounts in QuickBooks each month.");
    expect(whatsLeft(withIt, meta).some((i) => i.kind === "skill-place")).toBe(false);
  });
});
