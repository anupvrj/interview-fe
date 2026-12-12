import { describe, expect, it } from "vitest";
import type { ATSReportV3 } from "@/types/atsReport";
import { buildFixItems } from "../FixMistakesPanel";
import { reportPage, reportPageText } from "../reportPage";

const FIXED = "Responsible for many things in the team";
const OWN_READING = "Acme, Issued: 2024-08";
const report = (analyzedText: string) =>
  ({
    analyzedText,
    categories: {
      content: {
        checks: [
          {
            id: "credibility",
            label: "",
            description: "",
            status: "warn",
            score: 50,
            issueCount: 2,
            issues: [
              { title: "Vague", description: "", excerpt: FIXED },
              { title: "Odd date", description: "", excerpt: OWN_READING },
            ],
          },
        ],
      },
    },
  }) as unknown as ATSReportV3;
const titles = (r: ATSReportV3, live: string, reportText: string) =>
  buildFixItems(r, live, [], undefined, reportText).flatMap((g) => g.items.map((i) => i.issue.title));

describe("cards about lines fixed before a refresh", () => {
  const checked = `${FIXED}\nAcme`;
  const now = "Led a team of five\nAcme";

  it("opened after edits: a fixed line's card doesn't come back", () => {
    const page = reportPage(null, report(checked), now);
    expect(titles(report(checked), now, reportPageText(page, false))).not.toContain("Vague");
    // Without the text of the check, it looked like the AI's own reading.
    expect(titles(report(checked), now, reportPageText(page, true))).toContain("Vague");
  });

  it("the AI's own reading stays listed", () => {
    const page = reportPage(null, report(checked), now);
    expect(titles(report(checked), now, reportPageText(page, true))).toContain("Odd date");
    expect(titles(report(checked), now, reportPageText(page, false))).toContain("Odd date");
  });

  it("a line fixed while refreshed findings were on their way stays gone", () => {
    const first = reportPage(null, report(checked), checked);
    const refreshed = report(checked); // still lists it
    const page = reportPage(first, refreshed, now);
    expect(titles(refreshed, now, reportPageText(page, true))).toEqual(["Odd date"]);
  });

  it("a new check starts over; edits alone don't", () => {
    const r = report(checked);
    const first = reportPage(null, r, checked);
    expect(reportPage(first, r, now)).toBe(first);
    expect(reportPage(first, report(now), now)).toMatchObject({ first: now, latest: now });
  });
});
