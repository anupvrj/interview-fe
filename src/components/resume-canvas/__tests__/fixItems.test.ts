import { describe, expect, it } from "vitest";
import { buildFixItems, findingsOnText, fixMarks, placeholderFindingsToIssues, sampleCapText, withoutSetAside, placeholderIssues, typoWord } from "../FixMistakesPanel";
import { isAdvisoryCheck, type ATSIgnoredIssue, type ATSReportV3 } from "@/types/atsReport";

describe("placeholderIssues", () => {
  it("lists {XX%} blanks and sample text from new entries", () => {
    const text = "Grew revenue by {XX%} in a year\nSample Project\nSample — describe what you built and its impact.\nSample Language";
    expect(placeholderIssues(text).map((i) => i.excerpt)).toEqual([
      "Grew revenue by {XX%}",
      "Sample Project",
      "Sample — describe what you built and its impact.",
      "Sample Language",
    ]);
  });

  it("lists the starter resume's sample lines", () => {
    const lines = [
      "Sample bullet 1 — describe a key achievement in this role, starting with an action verb.",
      "Sample summary — write 2–3 lines about your experience.",
    ];
    expect(placeholderIssues(lines.join("\n")).map((i) => i.excerpt)).toEqual(lines);
  });

  it("leaves real sentences that start with 'Sample' alone", () => {
    expect(placeholderIssues("Sample size of 500 users analysed\nSampled 2M events a day\nSample preparation — 200 tests a day")).toEqual([]);
  });
});

it("every check that counts in the score is shown as one", () => {
  expect(isAdvisoryCheck({})).toBe(false);
  // An older report's tip.
  expect(isAdvisoryCheck({ advisory: true })).toBe(true);
});

describe("buildFixItems", () => {
  it("shows sample text once, under Fill in, not as a short bullet too", () => {
    const short = { title: "Bullet too short", excerpt: "Sample — describe what you built and its impact.", kind: "negative" };
    const real = { title: "Bullet too short", excerpt: "Built a thing.", kind: "negative" };
    const report = {
      categories: {
        content: { checks: [{ id: "bulletsConsistency", status: "fail", score: 70, issues: [short, real] }] },
      },
    } as unknown as ATSReportV3;
    const groups = buildFixItems(report, "Sample — describe what you built and its impact.\nBuilt a thing.");
    const byTitle = Object.fromEntries(groups.map((g) => [g.title, g.items.map((i) => i.issue.excerpt)]));
    expect(byTitle["Fill in"]).toEqual(["Sample — describe what you built and its impact."]);
    expect(byTitle["Clarity"]).toEqual(["Built a thing."]);
  });
});

it("sample text: says where the score is really held", () => {
  expect(sampleCapText(25)).toBe("Held at 25 until sample text is replaced.");
  expect(sampleCapText(25, 25)).toBe("Held at 25 until sample text is replaced.");
  expect(sampleCapText(undefined)).not.toMatch(/\d/);
  // Found after the last check: the 90 on screen isn't held yet.
  expect(sampleCapText(55, 90)).toBe("Your next check will hold the score at 55 until sample text is replaced.");
});

describe("job-fit findings", () => {
  it("keep cards whose excerpt quotes the job ad, without marking resume text", () => {
    const report = {
      categories: {
        tailoring: {
          checks: [{ id: "hardSkillsMatch", status: "warn", score: 60, issues: [{ title: "Missing Key Technologies", excerpt: "Kafka, Docker, REST and gRPC APIs", kind: "skill_gap" }] }],
        },
      },
    } as unknown as ATSReportV3;
    const fit = buildFixItems(report, "Built APIs in Go").find((g) => g.title === "Fit for the job")!;
    expect(fit.items).toHaveLength(1);
    expect(fit.items[0].quote).toBe("");
  });
});

describe("skill evidence findings", () => {
  it("still mark the listed skill on the resume", () => {
    const report = {
      categories: { seniority: { checks: [{ id: "skillEvidence", status: "warn", score: 70, issues: [{ title: "No evidence", excerpt: "Rag", kind: "skill_gap" }] }] } },
    } as unknown as ATSReportV3;
    const items = buildFixItems(report, "Python, Rag").flatMap((g) => g.items);
    expect(items.map((i) => i.quote)).toEqual(["Rag"]);
  });
});

describe("typos quoted inside a phrase", () => {
  const issue = {
    title: "Typo",
    excerpt: "over 7 years of experiance",
    rewriteSuggestion: "over 7 years of experience",
    alternatives: ["experience"],
    kind: "spelling",
  };

  it("finds the one changed word", () => {
    expect(typoWord(issue as never)).toEqual({ word: "experiance", fix: "experience" });
    expect(typoWord({ excerpt: "led a team", rewriteSuggestion: "managed the group" } as never)).toBeNull();
  });

  it("are marked and fixed as that word, and drop once the phrase is fixed", () => {
    const report = {
      categories: { content: { checks: [{ id: "spellingGrammar", status: "warn", score: 80, issues: [issue] }] } },
    } as unknown as ATSReportV3;
    const [item] = buildFixItems(report, "with over 7 years of experiance in AI").flatMap((g) => g.items);
    expect(item).toMatchObject({ quote: "experiance", wordFix: true, chips: ["experience"] });
    expect(fixMarks([{ items: [item] }], new Set())).toMatchObject([{ text: "experiance", phrase: "over 7 years of experiance" }]);
    expect(buildFixItems(report, "with over 7 years of experience in AI").flatMap((g) => g.items)).toEqual([]);
  });
});

describe("quotes copied with a layout label", () => {
  it("match the list on the page", () => {
    const report = {
      categories: { seniority: { checks: [{ id: "skillEvidence", status: "warn", score: 80, issues: [{ title: "Orphan Skills", excerpt: "Skills: Python, Go, Rag", kind: "skill_gap" }] }] } },
    } as unknown as ATSReportV3;
    const items = buildFixItems(report, "Python, Go, Rag").flatMap((g) => g.items);
    expect(items.map((i) => i.quote)).toEqual(["Python, Go, Rag"]);
  });
});

describe("Fill in matches what the score counts", () => {
  it("adds the server's placeholder headings/contact details to the live blanks, once each", () => {
    const report = {
      categories: {
        content: {
          checks: [
            {
              id: "placeholderValues",
              status: "fail",
              score: 0,
              issues: [
                { title: "Replace the placeholder", excerpt: "anup@example.com" },
                { title: "Replace the sample text", excerpt: "Sample Project" },
              ],
            },
          ],
        },
      },
    } as unknown as ATSReportV3;
    const fill = buildFixItems(report, "anup@example.com\nSample Project").find((g) => g.title === "Fill in")!;
    expect(fill.items.map((i) => i.issue.excerpt)).toEqual(["Sample Project", "anup@example.com"]);
    // Fixed on the page: gone right away, before any re-score.
    expect(buildFixItems(report, "anup@gmail.com\nLedger app").find((g) => g.title === "Fill in")!.items).toEqual([]);
  });
});

describe("sample text the report doesn't know about yet", () => {
  it("live placeholder findings (e.g. a template company) are listed under Fill in", () => {
    const live = placeholderFindingsToIssues([
      { field: "awards.0.issuer", message: "Award 1: issuer is a placeholder “Tech Company Inc.”" },
      { field: "skills", message: "Skills still contain placeholders (“Skill 1”, “Skill 2”)" },
    ]);
    expect(live.map((i) => i.excerpt)).toEqual(["Tech Company Inc.", "Skill 1"]);
    const groups = buildFixItems(null, "Priya Raghavan\nTech Company Inc.\nSkill 1", live);
    const fillIn = groups.find((g) => g.title === "Fill in")!;
    expect(fillIn.items.map((i) => i.quote)).toEqual(["Tech Company Inc.", "Skill 1"]);
  });

  it("the same value from the report and the live check is listed once", () => {
    const live = placeholderFindingsToIssues([{ field: "awards.0.issuer", message: "Award 1: issuer is a placeholder “Tech Company Inc.”" }]);
    const report = {
      categories: {
        content: {
          checks: [{ id: "placeholderValues", status: "fail", issues: [{ title: "Replace the placeholder", excerpt: "Tech Company Inc.", severity: "fail" }] }],
        },
      },
    } as unknown as ATSReportV3;
    const fillIn = buildFixItems(report, "Tech Company Inc.", live).find((g) => g.title === "Fill in")!;
    expect(fillIn.items).toHaveLength(1);
  });
});

describe("findings that quote the AI's own reading", () => {
  const report = {
    categories: {
      hrRedFlags: {
        checks: [
          {
            id: "credibility",
            status: "warn",
            score: 64,
            issues: [
              // The AI quoted its plain-text reading, not what the page prints ("Databricks • 08/2024").
              { title: "Recent certification", excerpt: "Databricks Certified Data Engineer Professional from Databricks Issued: 2024-08", kind: "credibility_risk" },
              { title: "Vague claim", excerpt: "Cut pipeline costs by 38% at PhonePe", kind: "credibility_risk" },
            ],
          },
        ],
      },
    },
  } as unknown as ATSReportV3;
  const page = "Cut pipeline costs by 38% at PhonePe while moving 4 PB.\nDatabricks Certified Data Engineer Professional\nDatabricks • 08/2024";
  const titles = (live: string) =>
    buildFixItems(report, live, [], undefined, page)
      .flatMap((g) => g.items)
      .map((i) => i.issue.title);

  it("stay listed — they still count in the score", () => {
    expect(titles(page)).toEqual(["Recent certification", "Vague claim"]);
  });

  it("while a finding about page text the user changed drops off", () => {
    expect(titles(page.replace("Cut pipeline costs by 38% at PhonePe", "Lowered pipeline costs 38% at PhonePe"))).toEqual([
      "Recent certification",
    ]);
  });
});

describe("a one-word fix", () => {
  const report = {
    categories: {
      content: {
        checks: [
          {
            id: "spellingGrammar",
            status: "warn",
            score: 80,
            issues: [
              { title: "Typo", excerpt: "experiance", alternatives: ["experience"], kind: "spelling" },
              { title: "Typo", excerpt: "led", alternatives: ["ran"], kind: "spelling" },
            ],
          },
        ],
      },
    },
  } as unknown as ATSReportV3;
  const quotes = (live: string, then?: string) =>
    buildFixItems(report, live, [], undefined, then)
      .flatMap((g) => g.items)
      .map((i) => i.quote);

  it("drops as soon as its word is off the page", () => {
    expect(quotes("7 years of experiance; led a team")).toEqual(["experiance", "led"]);
    expect(quotes("7 years of experience; led a team")).toEqual(["led"]);
    // "led" inside another word is not that word.
    expect(quotes("7 years of experience; Handled a team")).toEqual([]);
  });

  it("also when the page never showed it as the report read it", () => {
    expect(quotes("7 years of experience", "7 years of experience")).toEqual([]);
  });
});

describe("card ids", () => {
  const make = (issues: Array<{ title: string; excerpt: string }>) =>
    ({ categories: { hrRedFlags: { checks: [{ id: "credibility", status: "warn", score: 60, issues }] } } }) as unknown as ATSReportV3;
  const ids = (report: ATSReportV3, live: string) => buildFixItems(report, live).flatMap((g) => g.items.map((i) => i.id));
  const line = "Led the migration of forty services to Kubernetes across three regions and cut the yearly bill a lot";

  it("two findings about one line have their own ids, and neither moves when the other goes", () => {
    const vague = { title: "Vague claim", excerpt: line };
    const scope = { title: "Unclear scope", excerpt: line };
    const [a, b] = ids(make([vague, scope]), line);
    expect(a).not.toBe(b);
    expect(ids(make([scope]), line)).toEqual([b]);
  });

  it("long quotes that start the same are still told apart", () => {
    const [a, b] = ids(make([{ title: "Vague claim", excerpt: line }, { title: "Vague claim", excerpt: `${line} in 2023` }]), `${line} in 2023`);
    expect(a.replace(/#\d+$/, "")).not.toBe(b.replace(/#\d+$/, ""));
  });

  it("only truly identical findings are numbered", () => {
    const same = { title: "Vague claim", excerpt: line };
    const [a, b] = ids(make([same, same]), line);
    expect(a.endsWith("#1")).toBe(true);
    expect(b.endsWith("#2")).toBe(true);
  });

  it("a repeated-word card keeps its id when the count changes", () => {
    const rep = (n: number) =>
      ({ categories: { content: { checks: [{ id: "repetition", status: "warn", score: 80, issues: [{ title: `${n} times: used`, excerpt: "used", alternatives: ["applied"] }] }] } } }) as unknown as ATSReportV3;
    expect(ids(rep(5), "used")).toEqual(ids(rep(4), "used"));
  });
});

describe("sample text set aside", () => {
  it("stays off the list (Done / Not relevant are saved with the resume)", () => {
    const live = placeholderFindingsToIssues([{ field: "awards.0.issuer", message: "Award 1: issuer is a placeholder “Tech Company Inc.”" }]);
    const page = "Tech Company Inc.\nSample Project";
    const listed = (ignored: ATSIgnoredIssue[]) =>
      buildFixItems(null, page, live, undefined, undefined, ignored).find((g) => g.title === "Fill in")!.items.map((i) => i.quote);
    expect(listed([])).toEqual(["Sample Project", "Tech Company Inc."]);
    expect(
      listed([{ checkId: "placeholderValues", issueKey: "Replace the placeholder|Tech Company Inc.", ignoredAt: "" }]),
    ).toEqual(["Sample Project"]);
    expect(withoutSetAside(live, [{ checkId: "placeholderValues", issueKey: "Replace the placeholder|Tech Company Inc.", ignoredAt: "" }])).toEqual([]);
    expect(withoutSetAside(live)).toEqual(live);
    // The same text found by another check of ours (different title) is the same thing.
    expect(
      listed([
        { checkId: "placeholderValues", issueKey: "Replace the placeholder|Sample Project", ignoredAt: "" },
        { checkId: "credibility", issueKey: "Vague|Tech Company Inc.", ignoredAt: "" },
      ]),
    ).toEqual(["Tech Company Inc."]);
  });
});

describe("findingsOnText", () => {
  const LINE = "Mentored 5 data engineers and led the platform guild's weekly design review.";
  const issue = (title: string, excerpt: string, more = {}) => ({ title, description: "", excerpt, kind: "negative", ...more });
  const report = (issues: object[], id = "interviewRisks") =>
    ({ categories: { hrRedFlags: { checks: [{ id, status: "warn", score: 60, issues }] } } }) as unknown as ATSReportV3;
  const titles = (r: ATSReportV3, text = LINE, resolved = new Set<string>(), active?: string) =>
    findingsOnText(buildFixItems(r, `${LINE}\nBuilt the ingestion service in Go for 3 teams`), resolved, [text], active).map((i) => i.issue.title);

  it("finds what is flagged on the line, by all or part of it", () => {
    const r = report([issue("Unclear impact", LINE), issue("Vague scope", "led the platform guild's weekly design review"), issue("Other line", "Built the ingestion service in Go")]);
    expect(titles(r)).toEqual(["Unclear impact", "Vague scope"]);
    expect(titles(r, "Built the ingestion service in Go for 3 teams")).toEqual(["Other line"]);
  });

  it("puts the picked card first and leaves out what is done", () => {
    const r = report([issue("Unclear impact", LINE), issue("Vague scope", LINE)]);
    const items = buildFixItems(r, LINE).flatMap((g) => g.items);
    expect(titles(r, LINE, new Set(), items[1].id)).toEqual(["Vague scope", "Unclear impact"]);
    expect(titles(r, LINE, new Set([items[0].id]))).toEqual(["Vague scope"]);
  });

  it("leaves out what a rewrite of the line can't fix: a typo's word, dates and sections", () => {
    expect(titles(report([issue("Typo", "Mentored", { alternatives: ["Coached"] })], "spellingGrammar"))).toEqual([]);
    expect(titles(report([issue("Dates differ", LINE)], "datesLinksConsistency"))).toEqual([]);
  });
});
