// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { B2BApiError, type StudentProfileDto } from "@/lib/b2b/api";
import { dayKey, groupByDay, interviewLinks, practiceLine, resumeLine, trendDayLabel } from "../display";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ institutionId: "i1", clerkId: "u1" }),
  useRouter: () => ({ push: vi.fn(), replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => "/dashboard/institute/i1/candidates/u1",
}));
vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const role = vi.hoisted(() => ({ accessRole: "institution_admin" as string }));
vi.mock("@/components/roles/ActiveRoleProvider", () => ({ useActiveRole: () => ({ profile: { accessRole: role.accessRole }, ready: true }) }));

const api = vi.hoisted(() => ({ get: vi.fn(), exportActivity: vi.fn() }));
vi.mock("@/lib/b2b/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/b2b/api")>();
  return { ...real, studentProfileApi: { get: api.get, exportActivity: api.exportActivity } };
});

globalThis.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} } as never;

import StudentProfilePage from "@/app/dashboard/institute/[institutionId]/candidates/[clerkId]/page";

const TZ = "Asia/Kolkata";
const BASE = "/dashboard/institute/i1";

type Interview = StudentProfileDto["interviews"][number];
const interview = (over: Partial<Interview>): Interview => ({
  kind: "practice",
  interviewId: null,
  systemDesignSessionId: null,
  assignmentId: null,
  title: "Interview",
  interviewType: "technical_screening",
  interviewTypeLabel: "Technical screening",
  status: "completed",
  startedAt: null,
  completedAt: "2026-11-20T10:00:00.000Z",
  opensAt: null,
  closesAt: null,
  reportScore: null,
  rubricOverall: null,
  passed: null,
  ...over,
});

const profile = (over: Partial<StudentProfileDto> = {}): StudentProfileDto => ({
  student: { clerkId: "u1", name: "Asha Rao", email: "asha@x.in", status: "active", role: "student", linkedPersonalAccount: true, invitedAt: "2026-10-01T05:00:00.000Z", activatedAt: "2026-10-02T05:00:00.000Z" },
  batches: [
    { id: "b1", name: "CSE A", code: "CSEA", status: "active" },
    { id: "b2", name: "CSE 2025", code: null, status: "archived" },
  ],
  usage: {
    timezone: TZ,
    practice: [
      { key: "technical_screening", label: "Technical screening", enabled: true, allowed: true, window: "week", limit: 3, used: 1, remaining: 2, resetsAt: "2026-11-30T18:30:00.000Z", reason: null },
      { key: "managerial", label: "Managerial", enabled: true, allowed: false, window: "month", limit: 2, used: 2, remaining: 0, resetsAt: "2026-11-30T18:30:00.000Z", reason: "SELF_PRACTICE_LIMIT" },
      { key: "system_design", label: "System design", enabled: false, allowed: false, window: "unlimited", limit: null, used: 0, remaining: null, resetsAt: null, reason: "TYPE_DISABLED" },
    ],
    resumes: { enabled: true, limit: 3, used: 2, remaining: 1 },
  },
  summary: { scheduledAssigned: 4, scheduledCompleted: 3, scheduledMissed: 1, practiceCompleted: 7, averageScore: 68.4, resumes: 2 },
  interviews: [
    interview({ kind: "scheduled", assignmentId: "a1", interviewId: "i-s1", title: "Mid-term screening", reportScore: 72, rubricOverall: 70, passed: true }),
    interview({ kind: "scheduled", assignmentId: "a2", title: "Final round", status: "available", completedAt: null }),
    interview({ kind: "practice", interviewId: "i-p1", title: "Practice: React", reportScore: 61.6 }),
    interview({ kind: "practice", interviewId: "i-p2", title: "Practice: left early", status: "abandoned", completedAt: null }),
  ],
  resumes: [{ resumeId: "r1", title: "SDE resume", createdAt: "2026-11-01T05:00:00.000Z", updatedAt: "2026-11-10T05:00:00.000Z", atsScore: 81 }],
  trend: [
    { date: "2026-11-10", score: 55, kind: "practice", interviewId: "i-p0" },
    { date: "2026-11-20", score: 72, kind: "scheduled", interviewId: "i-s1" },
  ],
  timeline: [
    { at: "2026-11-20T10:00:00.000Z", type: "interview_completed", text: "Completed Mid-term screening", assignmentId: "a1", interviewId: "i-s1" },
    { at: "2026-11-20T06:00:00.000Z", type: "practice_completed", text: "Completed practice: React", interviewId: "i-p1" },
    { at: "2026-11-01T05:00:00.000Z", type: "resume_created", text: "Created resume SDE resume", resumeId: "r1" },
  ],
  ...over,
});

const links = (href: string) => Array.from(document.querySelectorAll<HTMLAnchorElement>("a")).filter((a) => a.getAttribute("href") === href);
const link = (href: string): HTMLAnchorElement | undefined => links(href)[0];
const hasControl = (label: string) => Array.from(document.querySelectorAll("button, a")).some((b) => b.textContent?.trim() === label);
const openTab = async (search: string) => {
  nav.search = search;
  render(<StudentProfilePage />);
  await flush();
};

beforeEach(() => {
  nav.search = "";
  role.accessRole = "institution_admin";
  api.get.mockResolvedValue(profile());
  api.exportActivity.mockResolvedValue({ rows: 12, truncated: false });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("display helpers", () => {
  it("groups the timeline by day in the institute timezone", () => {
    // 20:00 UTC on the 20th is already the 21st in India.
    expect(dayKey("2026-11-20T20:00:00.000Z", TZ)).toBe("2026-11-21");
    const groups = groupByDay(
      [
        { at: "2026-11-20T20:00:00.000Z", type: "joined", text: "a" },
        { at: "2026-11-20T10:00:00.000Z", type: "joined", text: "b" },
        { at: "2026-11-20T05:00:00.000Z", type: "joined", text: "c" },
      ],
      TZ,
    );
    expect(groups.map((g) => g.items.map((i) => i.text))).toEqual([["a"], ["b", "c"]]);
  });

  it("writes allowance lines in plain words", () => {
    const [tech, managerial, design] = profile().usage.practice;
    expect(practiceLine(tech, TZ)).toBe("1 of 3 used per week · 2 left · resets Tue 1 Dec");
    expect(practiceLine(managerial, TZ)).toBe("Limit reached · resets Tue 1 Dec");
    expect(practiceLine(design, TZ)).toBe("Not in the institute plan");
    expect(resumeLine({ enabled: true, limit: null, used: 4, remaining: null })).toBe("4 made · no limit");
    expect(resumeLine({ enabled: false, limit: 3, used: 1, remaining: 2 })).toBe("Resume builder is off for this institute");
  });

  it("adds the year to trend days when asked", () => {
    expect(trendDayLabel("2026-11-20")).toBe("20 Nov");
    expect(trendDayLabel("2026-11-20", true)).toBe("20 Nov 2026");
  });

  it("gives system design practice no report link", () => {
    expect(interviewLinks(interview({ interviewId: "x", interviewType: "system_design" }), BASE, "u1")).toEqual([]);
  });
});

describe("StudentProfile", () => {
  it("shows the header with batches, joined date and the linked-account note", async () => {
    await openTab("");
    const t = text();
    expect(api.get).toHaveBeenCalledWith("i1", "u1");
    expect(document.querySelector("h1")?.textContent).toBe("Asha Rao");
    expect(t).toContain("asha@x.in");
    expect(t).toContain("Active");
    expect(t).toContain("Joined 2 Oct 2026");
    expect(link(`${BASE}/batches/b1`)?.textContent).toBe("CSE A");
    expect(link(`${BASE}/batches/b2`)?.textContent).toBe("CSE 2025(archived)");
    expect(t).toContain("Only activity in the institute workspace is shown");
    expect(document.querySelector('nav[aria-label="Breadcrumb"] a')?.getAttribute("href")).toBe(`${BASE}/candidates`);
  });

  it("leaves out the linked-account note for an institute-only student", async () => {
    api.get.mockResolvedValue(profile({ student: { ...profile().student, linkedPersonalAccount: false, activatedAt: null } }));
    await openTab("");
    expect(text()).not.toContain("Only activity in the institute workspace is shown");
    expect(text()).toContain("Invited 1 Oct 2026 · hasn't joined yet");
  });

  it("shows the KPIs from the summary", async () => {
    await openTab("");
    const kpis = Object.fromEntries(Array.from(document.querySelectorAll("dl > div, dl > a")).map((k) => [k.querySelector("dt")?.textContent, k.querySelector("dd span")?.textContent]));
    expect(kpis["Scheduled done"]).toBe("3 / 4");
    expect(kpis["Practice done"]).toBe("7");
    expect(kpis["Average score"]).toBe("68.4");
    expect(kpis["Resumes"]).toBe("2");
    expect(text()).toContain("1 missed");
  });

  it("shows the allowance, the trend table and the latest activity on the overview", async () => {
    await openTab("");
    const t = text();
    expect(t).toContain("1 of 3 used per week · 2 left");
    expect(t).toContain("Limit reached");
    expect(t).toContain("2 of 3 used · 1 left");
    expect(document.querySelectorAll('[role="meter"]').length).toBe(3);
    click(button("View as table"));
    const cells = Array.from(document.querySelectorAll("table td")).map((c) => c.textContent);
    expect(cells).toEqual(["10 Nov 2026", "Practice", "55", "20 Nov 2026", "Scheduled", "72"]);
    expect(t).toContain("Completed Mid-term screening");
    expect(link(`${BASE}/schedules/a1/students/u1`)?.textContent).toBe("Completed Mid-term screening");
  });

  it("links scheduled rows to the result and the interview, and practice rows to the report", async () => {
    await openTab("tab=interviews");
    const result = `${BASE}/schedules/a1/students/u1`;
    expect(link(result)?.textContent).toBe("Mid-term screening");
    expect(links(result).map((a) => a.textContent)).toContain("View result");
    expect(link(`${BASE}/schedules/a1`)?.textContent).toBe("Open interview");
    // Not completed yet: only the interview, no result.
    expect(link(`${BASE}/schedules/a2`)?.textContent).toBe("Final round");
    expect(link(`${BASE}/schedules/a2/students/u1`)).toBeUndefined();
    const report = `${BASE}/candidates/u1/reports/i-p1?name=Asha+Rao&email=asha%40x.in`;
    expect(link(report)?.textContent).toBe("Practice: React");
    expect(document.querySelector('a[href*="/reports/i-p2"]')).toBeNull();
    const t = text();
    expect(t).toContain("Not started");
    expect(t).toContain("Not finished");
    expect(t).toContain("Passed");
    expect(t).toContain("62");
  });

  it("shows plain empty states on each tab", async () => {
    api.get.mockResolvedValue(profile({ interviews: [], resumes: [], trend: [], timeline: [], usage: { ...profile().usage, practice: [] } }));
    await openTab("");
    expect(text()).toContain("No self-practice rounds are in the institute plan.");
    expect(text()).toContain("No scored interviews yet.");
    expect(text()).toContain("No activity yet");
    cleanup();
    await openTab("tab=interviews");
    expect(text()).toContain("No interviews yet");
    cleanup();
    await openTab("tab=resumes");
    expect(text()).toContain("No resumes yet");
    expect(hasControl("Read resumes")).toBe(false);
    cleanup();
    await openTab("tab=timeline");
    expect(text()).toContain("No activity yet");
  });

  it("lists resumes with the ATS score and opens each in the existing staff preview", async () => {
    await openTab("tab=resumes");
    const t = text();
    expect(t).toContain("SDE resume");
    expect(t).toContain("81");
    expect(t).toContain("10 Nov 2026");
    const open = links(`${BASE}/candidates/u1/reports?name=Asha+Rao&email=asha%40x.in&resume=r1`);
    expect(open.map((a) => a.textContent)).toContain("Open");
    expect(open[0].getAttribute("aria-label")).toBe("Open SDE resume");
    expect(hasControl("Read resumes")).toBe(false);
  });

  it("shows Export activity only with the export cap", async () => {
    await openTab("");
    expect(hasControl("Export activity")).toBe(true);
    click(button("Export activity"));
    await flush();
    expect(api.exportActivity).toHaveBeenCalledWith("i1", "u1");
    cleanup();

    role.accessRole = "institution_moderator";
    await openTab("");
    expect(text()).toContain("Asha Rao");
    expect(hasControl("Export activity")).toBe(false);
  });

  it("says the student isn't in the institute on 404, and shows other errors with retry", async () => {
    api.get.mockRejectedValueOnce(new B2BApiError("Not found", "NOT_FOUND", undefined, 404));
    await openTab("");
    expect(text()).toContain("This student isn't in your institute");
    expect(button("Back to students").getAttribute("href")).toBe(`${BASE}/candidates`);
    cleanup();

    api.get.mockRejectedValueOnce(new B2BApiError("Server is down"));
    await openTab("");
    expect(text()).toContain("Server is down");
    click(button("Try again"));
    await flush();
    expect(document.querySelector("h1")?.textContent).toBe("Asha Rao");
  });

  it("shows a loading skeleton while the profile loads", async () => {
    api.get.mockReturnValue(new Promise(() => {}));
    await openTab("");
    expect(document.querySelector('[aria-label="Loading student"]')).not.toBeNull();
  });
});
