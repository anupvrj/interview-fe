// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { applySuggestion, lineContaining, looseText, textAtLocation } from "../suggestionApply";

const ul = (...items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;
const ELEARN = "Directed the development of an impactful eLearning platform, enhancing user engagement through innovative features.";
const TEAM = "Collaborated with a talented team to deliver cutting-edge solutions in a fast-paced environment.";
const AWS = "Utilized AWS services to improve application scalability and performance.";

function resume(jobs = 3) {
  return {
    resumeId: "r1",
    profileSummary: "<p>Backend engineer building payment APIs.</p>",
    content: {
      personalInfo: { fullName: "Anup" },
      experience: Array.from({ length: jobs }, (_, i) => ({ id: `e${i}`, company: "OneOrigin", position: "Lead", startDate: "2024", description: ul(ELEARN, TEAM, AWS) })),
      skills: ["Go", "AWS"],
    },
  } as never;
}
const bullets = (r: any, job: number) => {
  const doc = new DOMParser().parseFromString(r.content.experience[job].description, "text/html");
  return Array.from(doc.querySelectorAll("li")).map((li) => li.textContent);
};

describe("applySuggestion", () => {
  it("a loosely quoted bullet (period vs comma) is found, and the rewrite replaces the whole bullet", () => {
    const out = applySuggestion(resume(1), {
      original: "Directed the development of an impactful eLearning platform.",
      improved: "Spearheaded a high-impact eLearning platform that lifted engagement by 30%.",
    })!;
    expect(out).not.toBeNull();
    expect(bullets(out.resume, 0)).toEqual(["Spearheaded a high-impact eLearning platform that lifted engagement by 30%.", TEAM, AWS]);
    expect(out.at).toEqual({ path: "experience.0.description", index: 0 });
  });

  it("with a known spot, only that job's copy of a repeated sentence changes", () => {
    const out = applySuggestion(resume(3), {
      original: TEAM,
      improved: "Partnered with a 6-person team to ship features weekly.",
      at: { path: "experience.1.description", index: 1 },
    })!;
    expect(bullets(out.resume, 0)[1]).toBe(TEAM);
    expect(bullets(out.resume, 1)[1]).toBe("Partnered with a 6-person team to ship features weekly.");
    expect(bullets(out.resume, 2)[1]).toBe(TEAM);
  });

  it("applying a second option replaces the first one in the same spot — never the whole job", () => {
    const first = applySuggestion(resume(3), { original: TEAM, improved: "Option one sentence for the team bullet here.", at: { path: "experience.1.description", index: 1 } })!;
    const second = applySuggestion(first.resume, {
      original: "Option one sentence for the team bullet here.",
      improved: "Option two, a different sentence for the same bullet.",
      at: first.at,
    })!;
    expect(bullets(second.resume, 1)).toEqual([ELEARN, "Option two, a different sentence for the same bullet.", AWS]);
    expect(second.at).toEqual({ path: "experience.1.description", index: 1 });
  });

  it("the line it was made for is gone: nothing changes, whatever sits in its place now", () => {
    const r = resume(3) as any;
    // Its bullet was deleted: another one moved up into its place.
    r.content.experience[1].description = ul(ELEARN, AWS);
    const improved = "Drove teamwork to deliver advanced solutions at pace.";
    expect(applySuggestion(r, { original: TEAM, improved, at: { path: "experience.1.description", index: 1 } })).toBeNull();
    // (The same words in another job are that job's own line.)
    expect(applySuggestion(r, { original: "", improved, at: { path: "experience.1.description", index: 1 } })).toBeNull();
  });

  it("its line has moved inside the job: found by its words", () => {
    const r = resume(3) as any;
    r.content.experience[1].description = ul(TEAM, ELEARN, AWS);
    const improved = "Drove teamwork to deliver advanced solutions at pace.";
    const out = applySuggestion(r, { original: TEAM, improved, at: { path: "experience.1.description", index: 1 } })!;
    expect(bullets(out.resume, 1)).toEqual([improved, ELEARN, AWS]);
    expect(out.at).toEqual({ path: "experience.1.description", index: 0 });
  });

  it("a short phrase swaps just the phrase", () => {
    const out = applySuggestion(resume(1), { original: "talented team", improved: "6-person team" })!;
    expect(bullets(out.resume, 0)[1]).toBe("Collaborated with a 6-person team to deliver cutting-edge solutions in a fast-paced environment.");
  });

  it("the summary is checked first and keeps its paragraph", () => {
    const out = applySuggestion(resume(1), { original: "Backend engineer building payment APIs", improved: "Backend engineer who built payment APIs for 4,000 merchants." })!;
    expect((out.resume as any).profileSummary).toBe("<p>Backend engineer who built payment APIs for 4,000 merchants.</p>");
    expect(out.at).toEqual({ path: "@profileSummary", index: null });
  });

  it("text that isn't on the resume: nothing changes", () => {
    expect(applySuggestion(resume(1), { original: "Built a rocket to the moon in a weekend", improved: "Something entirely new and long enough." })).toBeNull();
    // A spot that doesn't exist falls back to searching, and still refuses to guess.
    expect(applySuggestion(resume(1), { original: "nope nope nope nope nope", improved: "x y z a b c.", at: { path: "experience.9.description", index: 4 } })).toBeNull();
  });

  it("plain-text descriptions (one bullet per line)", () => {
    const r = resume(1) as any;
    r.content.experience[0].description = `${ELEARN}\n${TEAM}`;
    const out = applySuggestion(r, { original: TEAM, improved: "Partnered with design and product to ship weekly releases." })! as any;
    expect(out.resume.content.experience[0].description).toBe(`${ELEARN}\nPartnered with design and product to ship weekly releases.`);
    expect(out.at.index).toBe(1);
  });

  it("descriptions stored as an array (['<ul>…</ul>']) are edited at the known job, not the first match", () => {
    const r = resume(3) as any;
    r.content.experience.forEach((job: any) => (job.description = [job.description]));
    const out = applySuggestion(r, {
      original: TEAM,
      improved: "Partnered with a 6-person team to ship features weekly.",
      at: { path: "experience.2.description", index: 1 },
    })!;
    expect(out.at).toEqual({ path: "experience.2.description", index: 1 });
    expect(bullets(out.resume, 2)).toEqual([ELEARN, "Partnered with a 6-person team to ship features weekly.", AWS]);
    // The other jobs are untouched (still arrays).
    expect((out.resume as any).content.experience[0].description).toEqual(r.content.experience[0].description);
    expect((out.resume as any).content.experience[1].description).toEqual(r.content.experience[1].description);
  });

  it("array descriptions found by text become one field path (never '….description.0')", () => {
    const r = resume(1) as any;
    r.content.experience[0].description = [ELEARN, TEAM];
    const out = applySuggestion(r, { original: TEAM, improved: "Partnered with a 6-person team to ship features weekly." })!;
    expect(out.at).toEqual({ path: "experience.0.description", index: 1 });
    expect((out.resume as any).content.experience[0].description).toBe(`<p>${ELEARN}</p><p>Partnered with a 6-person team to ship features weekly.</p>`);
  });

  it("found by text, a repeated sentence: the 2nd card changes the 2nd copy", () => {
    const out = applySuggestion(resume(3), { original: TEAM, improved: "Partnered with a 6-person team to ship features weekly.", occurrence: 2 })!;
    expect(out.at).toEqual({ path: "experience.1.description", index: 1 });
    expect(bullets(out.resume, 0)).toEqual([ELEARN, TEAM, AWS]);
    expect(bullets(out.resume, 1)[1]).toBe("Partnered with a 6-person team to ship features weekly.");
    // Fewer copies left than asked for: the last one.
    expect(applySuggestion(resume(1), { original: TEAM, improved: "Partnered with a 6-person team to ship features weekly.", occurrence: 3 })!.at.path).toBe(
      "experience.0.description",
    );
  });

  it("textAtLocation reads one bullet (array or string field) or the whole summary", () => {
    const r = resume(2) as any;
    r.content.experience[1].description = [r.content.experience[1].description];
    expect(textAtLocation(r, { path: "experience.0.description", index: 2 })).toBe(AWS);
    expect(textAtLocation(r, { path: "experience.1.description", index: 1 })).toBe(TEAM);
    expect(textAtLocation(r, { path: "@profileSummary", index: null })).toBe("Backend engineer building payment APIs.");
    expect(textAtLocation(r, { path: "experience.0.description", index: 9 })).toBeNull();
    expect(textAtLocation(r, { path: "experience.5.description", index: 0 })).toBeNull();
  });

  it("looseText ignores punctuation, quotes and spacing", () => {
    expect(looseText("“Led  a team,” of 5.")).toBe("led a team of 5");
  });
});

// A real summary from the editor: one block of sentences with bold and a link (no <p>).
const SUMMARY =
  'Backend engineer with 8 years in Node.js and Go. Led a team of 6 that cut checkout latency by <b>42%</b> at 12M requests per day. See my work on <a href="https://github.com/me">GitHub</a>.';
function withSummary(profileSummary = SUMMARY) {
  return { resumeId: "r1", profileSummary, content: { personalInfo: { fullName: "A" }, experience: [] } } as never;
}

describe("a single word", () => {
  it("is never found inside a longer one", () => {
    const base = resume(1) as any;
    base.content.experience[0].description = ul("Handled 40 calls a day", "Led the Pune team");
    const out = applySuggestion(base, { original: "led", improved: "Ran" })!;
    expect(bullets(out.resume, 0)).toEqual(["Handled 40 calls a day", "Ran the Pune team"]);
    base.content.experience[0].description = ul("Handled 40 calls a day");
    expect(applySuggestion(base, { original: "led", improved: "ran" })).toBeNull();
  });
});

describe("applySuggestion in a one-block field (the summary)", () => {
  it("a rewrite of one sentence replaces that sentence only — the rest, its bold and its link stay", () => {
    const out = applySuggestion(withSummary(), {
      original: "Cut checkout latency by 42% at 12M requests per day.",
      improved: "Managed a team of 6 to achieve a 42% reduction in checkout latency at 12M daily requests.",
    })!;
    expect((out.resume as any).profileSummary).toBe(
      'Backend engineer with 8 years in Node.js and Go. Managed a team of 6 to achieve a 42% reduction in checkout latency at 12M daily requests. See my work on <a href="https://github.com/me">GitHub</a>.',
    );
    expect(out.at).toEqual({ path: "@profileSummary", index: null });
  });

  it("a second option replaces the first one, not the paragraph", () => {
    const first = applySuggestion(withSummary(), { original: "Led a team of 6 that cut checkout latency", improved: "First option sentence about the latency work." })!;
    const second = applySuggestion(first.resume, { original: "First option sentence about the latency work.", improved: "Second option, also about the latency work.", at: first.at })!;
    expect((second.resume as any).profileSummary).toBe(
      'Backend engineer with 8 years in Node.js and Go. Second option, also about the latency work. See my work on <a href="https://github.com/me">GitHub</a>.',
    );
  });

  it("a short phrase swap keeps the formatting around it", () => {
    const out = applySuggestion(withSummary(), { original: "8 years", improved: "eight years" })!;
    expect((out.resume as any).profileSummary).toBe(SUMMARY.replace("8 years", "eight years"));
  });

  it("refuses rather than wiping the summary when the sentence is gone", () => {
    expect(applySuggestion(withSummary(), { original: "", improved: "Anything long enough to be a sentence.", at: { path: "@profileSummary", index: null } })).toBeNull();
  });

  it("plain-text summaries change one sentence too", () => {
    const out = applySuggestion(withSummary("Built APIs. Shipped a payments app used by 2M people. Like hiking."), {
      original: "Shipped a payments app used by 2M people.",
      improved: "Shipped a UPI payments app now used by 2M people monthly.",
    })!;
    expect((out.resume as any).profileSummary).toBe("Built APIs. Shipped a UPI payments app now used by 2M people monthly. Like hiking.");
  });
});

describe("lineContaining", () => {
  it("gives the whole bullet a fragment comes from, so AI Coach rewrites all of it", () => {
    expect(lineContaining(resume(1), "talented team to deliver cutting-edge solutions")).toBe(TEAM);
  });

  it("gives the summary sentence, not the whole summary", () => {
    expect(lineContaining(withSummary(), "cut checkout latency by 42% at 12M requests per day")).toBe(
      "Led a team of 6 that cut checkout latency by 42% at 12M requests per day.",
    );
  });

  it("null when the quote isn't on the resume", () => {
    expect(lineContaining(resume(1), "Built a rocket to the moon in a weekend")).toBeNull();
  });
});

describe("a quote that runs across two lines", () => {
  const A = "Reached 30+ companies and earned 900 GitHub stars with an open-source monitor for Kafka lag and throughput";
  const B = "Reached 30+ companies with an open-source Kafka monitor that tracked lag and throughput and earned 900 GitHub stars.";
  const FIXED = "Reached 30+ companies with an open-source Kafka monitor that tracked lag and throughput, earning 900 GitHub stars.";
  const withProject = (description: string) =>
    ({
      resumeId: "r1",
      content: { personalInfo: { fullName: "A" }, projects: [{ id: "p1", name: "StreamLens", description }], skills: ["Go"] },
    }) as never;
  const lines = (r: any, sel: string) =>
    Array.from(new DOMParser().parseFromString(r.content.projects[0].description, "text/html").querySelectorAll(sel)).map((el) => el.textContent);

  it("replaces both lines with the one rewrite (paragraph lines)", () => {
    const out = applySuggestion(withProject(`<p>${A}</p><p>${B}</p>`), { original: `${A} ${B}`, improved: FIXED });
    expect(out).not.toBeNull();
    expect(lines(out!.resume, "p")).toEqual([FIXED]);
    expect(out!.at).toEqual({ path: "projects.0.description", index: 0 });
  });

  it("replaces both bullets and keeps the ones around them", () => {
    const out = applySuggestion(withProject(ul("Built the ingest service in Go", A, B, "Wrote the docs")), {
      original: `“${A} ${B.slice(0, 40)}…`,
      improved: FIXED,
    });
    expect(lines(out!.resume, "li")).toEqual(["Built the ingest service in Go", FIXED, "Wrote the docs"]);
  });

  it("still finds nothing when the quote isn't on the resume", () => {
    expect(applySuggestion(withProject(`<p>${A}</p><p>${B}</p>`), { original: "Shipped a mobile app used by 2 million people every day", improved: FIXED })).toBeNull();
  });
});

describe("lines of one field", () => {
  const L1 = "Senior accountant with twelve years in manufacturing and retail groups";
  const L2 = "Closes the books for four entities every month without an adjustment";
  const L3 = "Open to relocating";
  const NEW = "Senior accountant who closes four entities monthly and is open to relocating.";
  const summaryOf = (out: any) => out.resume.profileSummary;

  it("a three-line summary rewritten as one: no line is left behind", () => {
    const out = applySuggestion(withSummary(`<p>${L1}</p><p>${L2}</p><p>${L3}</p>`), {
      original: `${L1} ${L2} ${L3}`,
      improved: NEW,
      at: { path: "@profileSummary", index: null },
    })!;
    expect(summaryOf(out)).toBe(`<p>${NEW}</p>`);
  });

  it("only looks inside the field it was made for", () => {
    const r = { resumeId: "r1", profileSummary: `<p>${L1}</p><p>${L2}</p>`, content: { personalInfo: {}, experience: [{ description: "<p>Other</p>" }] } } as never;
    expect(applySuggestion(r, { original: `${L1} ${L2}`, improved: NEW, at: { path: "experience.0.description", index: null } })).toBeNull();
  });

  it("lines broken with Shift+Enter: rewriting one leaves the others", () => {
    const improved = "Closes the books for four entities in five working days.";
    const bare = applySuggestion(withSummary(`${L1}<br>${L2}<br>${L3}`), { original: L2, improved })!;
    expect(summaryOf(bare)).toBe(`${L1}<br>${improved}<br>${L3}`);
    const para = applySuggestion(withSummary(`<p>${L1}<br><b>${L2}</b></p><p>${L3}</p>`), { original: L2, improved })!;
    expect(summaryOf(para)).toBe(`<p>${L1}<br><b>${improved}</b></p><p>${L3}</p>`);
    const bullet = applySuggestion(withSummary(`<ul><li>${L1}<br>${L2}</li><li>${L3}</li></ul>`), { original: L1, improved: NEW })!;
    expect(summaryOf(bullet)).toBe(`<ul><li>${NEW}<br>${L2}</li><li>${L3}</li></ul>`);
    // All of it quoted: all of it replaced.
    const whole = applySuggestion(withSummary(`<p>${L1}<br>${L2}</p>`), { original: `${L1} ${L2}`, improved: NEW })!;
    expect(summaryOf(whole)).toBe(`<p>${NEW}</p>`);
  });

  it("lineContaining gives just that line", () => {
    expect(lineContaining(withSummary(`${L1}<br>${L2}`), "four entities every month")).toBe(L2);
  });

  it("textAtLocation keeps lines apart", () => {
    expect(textAtLocation(withSummary(`${L1}<br>${L2}`), { path: "@profileSummary", index: null })).toBe(`${L1} ${L2}`);
  });
});

describe("the StreamLens lines as the editor saved them (first line outside any paragraph)", () => {
  const A = "Reached 30+ companies and earned 900 GitHub stars with an open-source monitor for Kafka lag and throughput";
  const B = "Reached 30+ companies with an open-source Kafka monitor that tracked lag and throughput and earned 900 GitHub stars.";
  const FIXED = "Reached 30+ companies with an open-source Kafka monitor that tracked lag and throughput, earning 900 GitHub stars.";
  const saved = `<span>${A}</span><p><span>${B}</span></p>`;
  const r = () =>
    ({ resumeId: "r1", content: { personalInfo: { fullName: "A" }, projects: [{ id: "p1", name: "StreamLens", description: saved }] } }) as never;
  const paras = (out: any) =>
    Array.from(new DOMParser().parseFromString(out.content.projects[0].description, "text/html").querySelectorAll("p")).map((p) => p.textContent);

  it("the finding's quote across both lines: replaced by the one rewrite", () => {
    const out = applySuggestion(r(), { original: `${A} ${B}`, improved: FIXED });
    expect(out).not.toBeNull();
    expect(paras(out!.resume)).toEqual([FIXED]);
  });

  it("a rewrite of just the loose first line replaces only it", () => {
    const out = applySuggestion(r(), { original: A, improved: "Reached 30+ companies with a Kafka lag monitor that earned 900 GitHub stars." });
    expect(paras(out!.resume)).toEqual(["Reached 30+ companies with a Kafka lag monitor that earned 900 GitHub stars.", B]);
  });
});
