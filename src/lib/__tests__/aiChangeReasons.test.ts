import { describe, expect, it } from "vitest";
import { explainChanges, reasonFor, reviewTitle } from "@/lib/aiChangeReasons";

describe("aiChangeReasons", () => {
  it("says which job words a line now uses and that numbers were kept", () => {
    const r = reasonFor("Ran 12 campaigns for the brand team", "Ran 12 paid acquisition campaigns on Google Ads for the brand team", "Own paid acquisition across Google Ads and Meta");
    expect(r).toMatch(/job's words: .*paid/);
    expect(r).toMatch(/keeps your numbers/);
  });

  it("pairs a rewritten bullet with the one it replaced", () => {
    const before = { content: { experience: [{ description: "<ul><li>Responsible for weekly sales reports for store managers</li><li>Wrote SQL</li></ul>" }] } };
    const after = { content: { experience: [{ description: "<ul><li>Built weekly sales reports in Power BI for 40 store managers</li><li>Wrote SQL</li></ul>" }] } };
    const changes = explainChanges(before, after, "Power BI dashboards");
    expect(changes).toHaveLength(1);
    expect(changes[0].before).toContain("Responsible for");
    expect(changes[0].reason).toMatch(/opens with "Built"/);
  });

  it("shows what was taken out", () => {
    const before = { content: { experience: [{ description: "<ul><li>Wrote SQL</li><li>Trained 25 new joiners on site</li></ul>" }], skills: ["SAP", "Excel"] } };
    const after = { content: { experience: [{ description: "<ul><li>Wrote SQL</li></ul>" }], skills: ["Excel", "Word"] } };
    expect(explainChanges(before, after).map((c) => [c.before, c.after])).toEqual([["Trained 25 new joiners on site", ""], ["SAP", ""]]);
    expect(explainChanges(before, { content: { ...after.content, skills: "<p>Tools: Excel, SAP</p>" } })).toHaveLength(1);
  });

  it("marks a brand-new line as new", () => {
    const changes = explainChanges({ content: { experience: [{ description: "<ul><li>Wrote SQL</li></ul>" }] } }, { content: { experience: [{ description: "<ul><li>Wrote SQL</li><li>Presented forecasts monthly to the leadership group</li></ul>" }] } });
    expect(changes[0].before).toBeUndefined();
    expect(changes[0].reason).toMatch(/New line/);
  });

  it('says "for this job" only when it was rewritten for one', () => {
    const took = { path: "skills", before: "SAP", after: "", reason: "" };
    expect(reviewTitle({ lines: ["a", "b"] })).toBe("AI rewrote 2 lines");
    expect(reviewTitle({ lines: ["a"], changes: [took], forJob: true })).toBe("AI rewrote 1 line for this job and took out 1");
  });
});
