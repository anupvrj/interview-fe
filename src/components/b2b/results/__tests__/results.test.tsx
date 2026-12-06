// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { B2BApiError, type AssignmentResultsDto, type CoverageStatus, type InstitutionAssessment, type StudentAssessmentDto } from "@/lib/b2b/api";
import { instituteCaps } from "@/lib/b2b/caps";
import { missedMost } from "../display";

vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const caps = vi.hoisted(() => ({ manageSchedules: true, export: true }));
vi.mock("@/components/b2b/schedule/ScheduleAccess", () => ({
  useScheduleCaps: () => ({ caps: { ...instituteCaps(null), manageSchedules: caps.manageSchedules, export: caps.export }, ready: true }),
}));

const api = vi.hoisted(() => ({ results: vi.fn(), student: vi.fn(), regenerate: vi.fn(), exportResults: vi.fn(), exportCoverage: vi.fn(), options: vi.fn(), get: vi.fn() }));
vi.mock("@/lib/b2b/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/b2b/api")>();
  return {
    ...real,
    resultsApi: { results: api.results, student: api.student, regenerate: api.regenerate, exportResults: api.exportResults, exportCoverage: api.exportCoverage },
    scheduleApi: { ...real.scheduleApi, options: api.options, get: api.get },
  };
});

import { AssignmentResults } from "../AssignmentResults";
import { StudentResult } from "../StudentResult";

const counts = (c: Partial<Record<CoverageStatus, number>>): Record<CoverageStatus, number> => ({
  covered: 0, partial: 0, not_covered: 0, not_asked: 0, insufficient_evidence: 0, not_applicable: 0, ...c,
});

const results = (over: Partial<AssignmentResultsDto["summary"]> = {}, rubric = true): AssignmentResultsDto => ({
  assignment: {
    id: "a1",
    title: "Screening",
    interviewType: "technical_screening",
    interviewTypeLabel: "Technical screening",
    rubric: rubric ? { familyId: "f1", version: 2, name: "Core", criteria: [{ key: "clarity", label: "Clarity", description: "", weight: 3 }] } : null,
    passingScore: 60,
    topics: [{ name: "Arrays", weight: 3, depth: "basic" }],
    questions: [{ text: "Explain closures", required: true }],
  },
  summary: {
    recipients: 10,
    completed: 4,
    assessed: 3,
    averageOverall: 71.4,
    averageReportScore: 65,
    passRate: 66.7,
    criteria: [{ key: "clarity", label: "Clarity", weight: 3, average: 71.4, scored: 3 }],
    questions: [{ text: "Explain closures", required: true, counts: counts({ covered: 1, not_asked: 2 }) }],
    topics: [{ name: "Arrays", counts: counts({ not_covered: 3 }) }],
    ...over,
  },
  rows: [
    { clerkId: "u1", name: "Asha", email: "asha@x.in", batchName: "CSE A", displayStatus: "completed", interviewId: "i1", completedAt: "2026-11-20T10:00:00.000Z", reportScore: 70, overall: 72, passed: true, assessmentStatus: "complete", missedCount: 1 },
    { clerkId: "u2", name: "Ravi", email: "ravi@x.in", batchName: null, displayStatus: "available", interviewId: null, completedAt: null, reportScore: null, overall: null, passed: null, assessmentStatus: "none", missedCount: 0 },
  ],
});

const assessment = (over: Partial<InstitutionAssessment> = {}): InstitutionAssessment => ({
  version: 1,
  status: "complete",
  generatedAt: "2026-11-20T10:05:00.000Z",
  model: "gpt-4o",
  rubric: { familyId: "f1", version: 2, name: "Core" },
  overall: 72,
  passingScore: 60,
  passed: true,
  criteria: [{ key: "clarity", label: "Clarity", weight: 3, score: 72, status: "scored", reason: "Explained steps clearly.", evidence: [{ speaker: "candidate", quote: "First I sort the array", turnIndex: 3 }] }],
  topics: [{ name: "Arrays", weight: 3, depth: "basic", status: "not_covered", note: "Didn't answer.", evidence: [{ speaker: "interviewer", quote: "How would you rotate an array?", turnIndex: 5 }] }],
  questions: [{ text: "Explain closures", required: true, status: "not_asked", note: "", evidence: [] }],
  missed: { requiredNotAsked: 1, notCovered: 1, partial: 0 },
  ...over,
});

const student = (over: Partial<StudentAssessmentDto> = {}): StudentAssessmentDto => ({
  student: { clerkId: "u1", name: "Asha", email: "asha@x.in" },
  interviewId: "i1",
  reportId: "r1",
  reportScore: 70,
  completedAt: "2026-11-20T10:00:00.000Z",
  assessment: assessment(),
  ...over,
});

const hasButton = (label: string) => Array.from(document.querySelectorAll("button, a")).some((b) => b.textContent?.trim() === label);

beforeEach(() => {
  caps.manageSchedules = true;
  caps.export = true;
  api.results.mockResolvedValue(results());
  api.student.mockResolvedValue(student());
  api.options.mockResolvedValue({ types: [], timezone: "Asia/Kolkata", maxScheduledPerMonth: null, usedThisMonth: 0 });
  api.get.mockResolvedValue({ title: "Screening", rubric: { familyId: "f1", version: 2, name: "Core" }, snapshot: null, topics: [], questions: [] });
  api.exportResults.mockResolvedValue({ rows: 2, truncated: false });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("missedMost", () => {
  it("orders by not covered + not asked, required questions first on ties", () => {
    const order = missedMost({
      questions: [
        { text: "Q optional", required: false, counts: counts({ not_asked: 2 }) },
        { text: "Q required", required: true, counts: counts({ not_covered: 1, not_asked: 1 }) },
        { text: "Q fine", required: true, counts: counts({ covered: 5, partial: 4 }) },
      ],
      topics: [{ name: "T most", counts: counts({ not_covered: 3, insufficient_evidence: 9 }) }],
    }).map((i) => i.label);
    expect(order).toEqual(["T most", "Q required", "Q optional", "Q fine"]);
  });
});

describe("AssignmentResults", () => {
  it("shows the KPIs, criteria averages, the most-missed list and the student table", async () => {
    render(<AssignmentResults institutionId="i1" assignmentId="a1" title="Screening" />);
    await flush();
    const t = text();
    expect(t).toContain("4 / 10");
    expect(t).toContain("Average rubric score");
    expect(t).toContain("71");
    expect(t).toContain("66.7%");
    expect(t).toContain("Clarity");
    expect(t.indexOf("Arrays")).toBeLessThan(t.indexOf("Explain closures"));
    expect(t).toContain("Not asked by interviewer 2");
    expect(t).toContain("Required");
    const link = document.querySelector<HTMLAnchorElement>('a[href="/dashboard/institute/i1/schedules/a1/students/u1"]');
    expect(link?.textContent).toBe("Asha");
    expect(document.querySelector('a[href$="/students/u2"]')).toBeNull();
  });

  it("shows — for empty scores and explains report scores when there is no rubric", async () => {
    api.results.mockResolvedValue(results({ averageReportScore: null, passRate: null, criteria: [] }, false));
    render(<AssignmentResults institutionId="i1" assignmentId="a1" title="Screening" />);
    await flush();
    const t = text();
    expect(t).toContain("Average score");
    expect(t).not.toContain("Average rubric score");
    expect(t).not.toContain("Rubric score");
    expect(t).toContain("scores are the report score");
    const values = Array.from(document.querySelectorAll("dl dd span")).map((s) => s.textContent);
    expect(values.filter((v) => v === "—").length).toBeGreaterThanOrEqual(2);
  });

  it("says no one has finished yet", async () => {
    api.results.mockResolvedValue(results({ completed: 0, assessed: 0 }));
    render(<AssignmentResults institutionId="i1" assignmentId="a1" title="Screening" />);
    await flush();
    expect(text()).toContain("No one has finished this interview yet");
  });

  it("shows an error with retry", async () => {
    api.results.mockRejectedValueOnce(new B2BApiError("Results are down"));
    render(<AssignmentResults institutionId="i1" assignmentId="a1" title="Screening" />);
    await flush();
    expect(text()).toContain("Results are down");
    click(button("Try again"));
    await flush();
    expect(text()).toContain("4 / 10");
  });

  it("shows the export buttons only with the export cap", async () => {
    render(<AssignmentResults institutionId="i1" assignmentId="a1" title="Screening" />);
    await flush();
    expect(hasButton("Export results")).toBe(true);
    expect(hasButton("Export coverage")).toBe(true);
    click(button("Export results"));
    await flush();
    expect(api.exportResults).toHaveBeenCalledWith("i1", "a1");
    cleanup();

    caps.export = false;
    render(<AssignmentResults institutionId="i1" assignmentId="a1" title="Screening" />);
    await flush();
    expect(hasButton("Export results")).toBe(false);
    expect(hasButton("Export coverage")).toBe(false);
  });
});

describe("StudentResult", () => {
  const renderStudent = () => render(<StudentResult institutionId="i1" assignmentId="a1" clerkId="u1" />);

  it("shows scores, evidence with speaker labels and coverage labels", async () => {
    renderStudent();
    await flush();
    const t = text();
    expect(t).toContain("Asha");
    expect(t).toContain("Passed");
    expect(t).toContain("Completed Fri, 20 Nov, 2026, 15:30");
    expect(t).toContain("Explained steps clearly.");
    const quotes = Array.from(document.querySelectorAll("figure")).map((f) => f.textContent);
    expect(quotes).toContain("Student“First I sort the array”");
    expect(quotes).toContain("Interviewer“How would you rotate an array?”");
    expect(t).toContain("Not covered by student");
    expect(t).toContain("Not asked by interviewer");
    expect(t).toContain("What the statuses mean");
    expect(document.querySelector('nav[aria-label="Breadcrumb"] a[href="/dashboard/institute/i1/schedules/a1"]')?.textContent).toBe("Screening");
    expect(hasButton("Regenerate assessment")).toBe(false);
  });

  it("offers regenerate when the assessment failed, only with manageSchedules", async () => {
    api.student.mockResolvedValue(student({ assessment: assessment({ status: "failed", error: "The AI service timed out." }) }));
    renderStudent();
    await flush();
    expect(text()).toContain("The AI service timed out.");
    expect(hasButton("Regenerate assessment")).toBe(true);
    cleanup();

    caps.manageSchedules = false;
    renderStudent();
    await flush();
    expect(text()).toContain("The assessment failed");
    expect(hasButton("Regenerate assessment")).toBe(false);
  });

  it("shows pending with regenerate, and no regenerate without a report", async () => {
    api.student.mockResolvedValue(student({ assessment: null }));
    renderStudent();
    await flush();
    expect(text()).toContain("Assessment pending");
    expect(hasButton("Regenerate assessment")).toBe(true);
    cleanup();

    api.student.mockResolvedValue(student({ assessment: null, reportId: null, completedAt: null }));
    renderStudent();
    await flush();
    expect(text()).toContain("No report yet");
    expect(hasButton("Regenerate assessment")).toBe(false);
  });

  it("says there is no assessment, without regenerate, when the interview had no rubric, topics or questions", async () => {
    api.get.mockResolvedValue({ title: "Screening", rubric: null, topics: [{ name: "Old draft topic" }], questions: [], snapshot: { topics: [], questions: [] } });
    api.student.mockResolvedValue(student({ assessment: null }));
    renderStudent();
    await flush();
    expect(text()).toContain("This interview had no rubric, topics or questions");
    expect(text()).not.toContain("Assessment pending");
    expect(hasButton("Regenerate assessment")).toBe(false);
  });

  it("still shows the result when the institute settings fail to load", async () => {
    api.options.mockRejectedValue(new B2BApiError("Settings are down"));
    renderStudent();
    await flush();
    expect(text()).not.toContain("Settings are down");
    expect(text()).toContain("Explained steps clearly.");
    expect(text()).toMatch(/Completed \w{3}, 20 Nov, 2026/);
  });

  it("regenerates and reloads; explains rate limits and not-completed in plain words", async () => {
    api.student.mockResolvedValueOnce(student({ assessment: null })).mockResolvedValueOnce(student());
    api.regenerate.mockResolvedValueOnce({ status: "complete" });
    renderStudent();
    await flush();
    click(button("Regenerate assessment"));
    await flush();
    expect(api.regenerate).toHaveBeenCalledWith("i1", "a1", "u1");
    expect(text()).toContain("Explained steps clearly.");
    cleanup();

    api.student.mockResolvedValue(student({ assessment: null }));
    api.regenerate.mockRejectedValueOnce(new B2BApiError("Too many", "RATE_LIMITED", undefined, 429));
    renderStudent();
    await flush();
    click(button("Regenerate assessment"));
    await flush();
    expect(text()).toContain("Please wait ten minutes");

    api.regenerate.mockRejectedValueOnce(new B2BApiError("x", "NOT_COMPLETED", undefined, 409));
    click(button("Regenerate assessment"));
    await flush();
    expect(text()).toContain("hasn't finished the interview yet");

    api.regenerate.mockRejectedValueOnce(new B2BApiError("x", "NOT_ASSESSABLE", undefined, 409));
    click(button("Regenerate assessment"));
    await flush();
    expect(text()).toContain("This interview had no rubric, topics or questions");
  });

  it("says the result isn't available on 404, and shows other errors with retry", async () => {
    api.student.mockRejectedValueOnce(new B2BApiError("Not found", "NOT_FOUND", undefined, 404));
    renderStudent();
    await flush();
    expect(text()).toContain("This result isn't available");
    cleanup();

    api.student.mockRejectedValueOnce(new B2BApiError("Server is down"));
    renderStudent();
    await flush();
    expect(text()).toContain("Server is down");
    click(button("Try again"));
    await flush();
    expect(text()).toContain("Explained steps clearly.");
  });
});
