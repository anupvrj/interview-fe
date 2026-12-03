// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { B2BApiError, type AnalyticsOverviewDto, type AnalyticsRecordsDto, type ToppersDto } from "@/lib/b2b/api";
import { changeText, parseFilters, periodBounds, previousRange, rangeLabel, resolveRange, toApiFilters, toSearchParams } from "../filters";
import { recordsHref } from "../display";

const nav = vi.hoisted(() => ({ search: "", pathname: "/dashboard/institute/i1/analytics", params: { institutionId: "i1" } as Record<string, string>, push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useParams: () => nav.params,
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => nav.pathname,
}));
vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
// The overview's hub cards read the dashboard theme (provided by the dashboard layout in the app).
vi.mock("@/components/dashboard-theme", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/dashboard-theme")>()),
  useDashboardTheme: () => ({ theme: "light", resolvedTheme: "light", isDark: false, setTheme: () => undefined, toggleTheme: () => undefined }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const role = vi.hoisted(() => ({ accessRole: "institution_admin" as string }));
vi.mock("@/components/roles/ActiveRoleProvider", () => ({ useActiveRole: () => ({ profile: { accessRole: role.accessRole }, ready: true }) }));

const api = vi.hoisted(() => ({ overview: vi.fn(), toppers: vi.fn(), records: vi.fn(), filterOptions: vi.fn(), exportDataset: vi.fn(), batch: vi.fn(), policy: vi.fn() }));
vi.mock("@/lib/b2b/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/b2b/api")>();
  return {
    ...real,
    analyticsApi: { overview: api.overview, toppers: api.toppers, records: api.records, filterOptions: api.filterOptions, exportDataset: api.exportDataset },
    rosterApi: { ...real.rosterApi, batch: api.batch },
    instituteApi: { ...real.instituteApi, policy: api.policy },
  };
});

globalThis.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} } as never;

import AnalyticsPage from "@/app/dashboard/institute/[institutionId]/analytics/page";
import RecordsPage from "@/app/dashboard/institute/[institutionId]/analytics/records/page";
import BatchAnalyticsPage from "@/app/dashboard/institute/[institutionId]/batches/[batchId]/report/page";
import OverviewPage from "@/app/dashboard/institute/[institutionId]/page";

const BASE = "/dashboard/institute/i1";
const num = (value: number | null, metric?: string) => ({ value, ...(metric && { drill: { metric } }) }) as AnalyticsOverviewDto["interviews"]["completed"];

const overview = (over: Partial<AnalyticsOverviewDto> = {}): AnalyticsOverviewDto => ({
  generatedAt: "2026-11-29T05:00:00.000Z",
  timezone: "Asia/Kolkata",
  filters: { from: "2026-11-23", to: "2026-11-29" },
  granularity: "day",
  adoption: {
    students: 120,
    invited: num(4),
    activated: num(3, "activated_students"),
    active: num(40, "active_students"),
    activationRate: 75,
    seats: { total: 200, used: 120, reserved: 4, available: 76 },
    activeBatches: { count: 3, limit: 5 },
  },
  interviews: {
    scheduled: num(30, "scheduled"),
    started: num(50, "started"),
    completed: num(42, "completed"),
    missed: num(6, "missed"),
    selfPractice: num(20, "self_practice"),
    participating: num(35, "participating_students"),
    completionRate: 80,
    averageScore: 67.4,
    medianScore: 70,
    improvement: 5,
  },
  resumes: { created: num(12, "resumes_created"), atsChecked: 4, averageAts: 61 },
  trend: [
    { period: "2026-11-28", started: 10, completed: 8, averageScore: 66 },
    { period: "2026-11-29", started: 12, completed: 9, averageScore: null },
  ],
  byType: [{ interviewType: "technical_screening", label: "Technical screening", started: 30, completed: 25, averageScore: 70 }],
  distribution: [
    { bucket: "0-39", count: 3 },
    { bucket: "40-59", count: 9 },
    { bucket: "60-74", count: 15 },
    { bucket: "75-89", count: 10 },
    { bucket: "90-100", count: 5 },
  ],
  batches: [{ batchId: "b1", name: "CSE A", status: "active", students: 60, participating: 20, completed: 25, completionRate: 82, averageScore: 69 }],
  departments: [{ department: "CSE", students: 90, participating: 30, completed: 38, averageScore: 68 }],
  ...over,
});

const toppers = (over: Partial<ToppersDto> = {}): ToppersDto => ({
  generatedAt: "2026-11-29T05:00:00.000Z",
  timezone: "Asia/Kolkata",
  filters: { from: "2026-11-23", to: "2026-11-29" },
  period: "week",
  start: "2026-11-23",
  end: "2026-11-29",
  ranked: [{ rank: 1, clerkId: "u1", name: "Asha Rao", email: "asha@x.in", batchName: "CSE A", completed: 3, average: 88, best: 94, lastCompletedAt: "2026-11-28T10:00:00.000Z" }],
  notEnough: [{ clerkId: "u2", name: "Ravi Kumar", email: "ravi@x.in", completed: 1 }],
  ...over,
});

const options = {
  batches: [
    { id: "b1", name: "CSE A", status: "active" as const },
    { id: "b2", name: "ECE B", status: "archived" as const },
  ],
  departments: ["CSE", "ECE"],
  programmes: ["B.Tech"],
  graduationYears: [2026, 2027],
  studyYears: [3, 4],
  semesters: [5, 6],
  interviewTypes: [{ key: "technical_screening" as const, label: "Technical screening" }],
};

const records = (over: Partial<AnalyticsRecordsDto> = {}): AnalyticsRecordsDto => ({
  generatedAt: "2026-11-29T05:00:00.000Z",
  timezone: "Asia/Kolkata",
  filters: { from: "2026-11-23", to: "2026-11-29" },
  metric: "completed",
  total: 2,
  page: 1,
  pageSize: 50,
  kind: "interviews",
  rows: [
    { clerkId: "u1", name: "Asha Rao", email: "asha@x.in", batchName: "CSE A", interviewId: "iv1", assignmentId: "a1", title: "Mock round", interviewType: "technical_screening", source: "scheduled", status: "completed", at: "2026-11-28T10:00:00.000Z", score: 81 },
    { clerkId: "u2", name: "Ravi Kumar", email: "ravi@x.in", batchName: null, interviewId: "iv2", assignmentId: null, title: null, interviewType: "technical_screening", source: "practice", status: "completed", at: "2026-11-27T10:00:00.000Z", score: 55 },
  ],
  ...over,
});

const links = (needle: string) => Array.from(document.querySelectorAll<HTMLAnchorElement>("a")).filter((a) => a.textContent?.includes(needle));
const hrefOf = (needle: string) => links(needle)[0]?.getAttribute("href") ?? "";
/** Exact-text button (the shared `button` helper matches substrings, and "Batch" appears in many). */
const exact = (label: string) => {
  const el = Array.from(document.querySelectorAll<HTMLElement>("button")).find((b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label);
  if (!el) throw new Error(`No button "${label}". Body: ${text().slice(0, 300)}`);
  return el;
};
/** Pick one chip in the Filters panel and show results. */
const filterBy = async (chip: string) => {
  click(button(/^Filters\d*$/));
  await flush();
  click(exact(chip));
  click(button("Show results"));
};
const openDates = () => click(document.querySelector<HTMLElement>('button[aria-haspopup="dialog"]')!);

// Only Date is faked (timers stay real for flush): "today" is 29 Nov 2026 in IST, 28 Nov in New York.
const NOW = new Date("2026-11-29T02:00:00.000Z");
/** Pushes update the mocked URL; call `rerender` afterwards to render the new URL. */
const followPushes = () =>
  nav.push.mockImplementation((url: string) => {
    nav.search = url.split("?")[1] ?? "";
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  nav.search = "";
  nav.pathname = `${BASE}/analytics`;
  nav.params = { institutionId: "i1" };
  role.accessRole = "institution_admin";
  api.overview.mockResolvedValue(overview());
  api.toppers.mockResolvedValue(toppers());
  api.records.mockResolvedValue(records());
  api.filterOptions.mockResolvedValue(options);
  api.exportDataset.mockResolvedValue({ rows: 3, truncated: false });
  api.batch.mockResolvedValue({ id: "b9", name: "Mech 2027", code: "ME27", status: "active" });
  api.policy.mockImplementation((id: string) => Promise.resolve({ institution: { id, name: "Sunrise College", mode: "live", accountStatus: "active", domain: "sunrise.edu", contactEmail: "office@sunrise.edu" }, settings: { timezone: id === "ny" ? "America/New_York" : "Asia/Kolkata" } }));
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.clearAllMocks();
});

describe("filters ↔ URL", () => {
  it("round-trips every filter through the query string", () => {
    const qs = "range=custom&from=2026-11-01&to=2026-11-20&batchId=b1&department=CSE&programme=B.Tech&graduationYear=2027&studyYear=3&semester=5&interviewType=technical_screening&source=practice";
    const { state, invalid } = parseFilters(new URLSearchParams(qs));
    expect(invalid).toEqual([]);
    expect(toSearchParams(state).toString()).toBe(qs);
    expect(toApiFilters(state, "2026-11-29")).toEqual({ from: "2026-11-01", to: "2026-11-20", batchId: "b1", department: "CSE", programme: "B.Tech", graduationYear: 2027, studyYear: 3, semester: 5, interviewType: "technical_screening", source: "practice" });
  });

  it("drops values that can't be right and names them", () => {
    const { state, invalid } = parseFilters(new URLSearchParams("range=forever&semester=x&interviewType=nope&source=all"));
    expect(state).toEqual({ range: "30d" });
    expect(invalid).toEqual(["range", "semester", "interviewType", "source"]);
    const backwards = parseFilters(new URLSearchParams("range=custom&from=2026-11-20&to=2026-11-01"));
    expect(backwards.state).toEqual({ range: "custom" });
    expect(backwards.invalid).toEqual(["from", "to"]);
    const rolled = parseFilters(new URLSearchParams("range=custom&from=2026-02-30&source=toString"));
    expect(rolled.state).toEqual({ range: "custom" });
    expect(rolled.invalid).toEqual(["from", "source"]);
  });

  it("turns presets into whole days, and leaves the default 30 days to the server", () => {
    expect(resolveRange({ range: "30d" }, "2026-11-29")).toEqual({});
    expect(resolveRange({ range: "7d" }, "2026-11-29")).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(resolveRange({ range: "this_month" }, "2026-11-29")).toEqual({ from: "2026-11-01", to: "2026-11-29" });
    expect(resolveRange({ range: "last_month" }, "2026-03-10")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    // Days pinned by a drill link win over the preset.
    expect(resolveRange({ range: "7d", from: "2026-11-01", to: "2026-11-07" }, "2026-11-29")).toEqual({ from: "2026-11-01", to: "2026-11-07" });
  });

  it("works out toppers weeks (Monday start) and calendar months", () => {
    expect(periodBounds("week", "2026-11-29")).toEqual({ start: "2026-11-23", end: "2026-11-29" });
    expect(periodBounds("week", "2026-11-23")).toEqual({ start: "2026-11-23", end: "2026-11-29" });
    expect(periodBounds("month", "2026-02-10")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
  });

  it("uses the institute's timezone for presets before the first request", async () => {
    nav.params = { institutionId: "ny" };
    nav.pathname = "/dashboard/institute/ny/analytics";
    nav.search = "range=7d";
    render(<AnalyticsPage />);
    await flush();
    expect(api.overview).toHaveBeenCalledTimes(1);
    expect(api.overview).toHaveBeenCalledWith("ny", expect.objectContaining({ from: "2026-11-22", to: "2026-11-28" }));
  });

  it("reads the URL into the filter bar and pushes changes (so back/forward works)", async () => {
    nav.search = "range=7d&batchId=b1";
    render(<AnalyticsPage />);
    await flush();
    // The date button shows the real days and the preset; the batch is an active chip.
    expect(text()).toContain("23 Nov – 29 Nov 2026");
    expect(text()).toContain("Last 7 days");
    expect(text()).toMatch(/Batch:\s*CSE A/);
    expect(api.overview).toHaveBeenCalledWith("i1", expect.objectContaining({ batchId: "b1", from: "2026-11-23", to: "2026-11-29" }));

    await filterBy("Semester 5");
    expect(nav.push).toHaveBeenLastCalledWith(`${BASE}/analytics?range=7d&batchId=b1&semester=5`, { scroll: false });
    openDates();
    click(exact("Last 30 days"));
    expect(nav.push).toHaveBeenLastCalledWith(`${BASE}/analytics?batchId=b1`, { scroll: false });
    click(exact("Remove Batch filter"));
    expect(nav.push).toHaveBeenLastCalledWith(`${BASE}/analytics?range=7d`, { scroll: false });
    click(exact("Clear all"));
    expect(nav.push).toHaveBeenLastCalledWith(`${BASE}/analytics`, { scroll: false });
  });

  it("picks a custom range on the calendar and applies it", async () => {
    render(<AnalyticsPage />);
    await flush();
    openDates();
    click(exact("Custom"));
    click(exact("3 November 2026"));
    click(exact("18 November 2026"));
    expect(text()).toContain("16 days");
    click(button("Apply"));
    expect(nav.push).toHaveBeenLastCalledWith(`${BASE}/analytics?range=custom&from=2026-11-03&to=2026-11-18`, { scroll: false });
    // Future days can't be picked.
    openDates();
    expect((exact("30 November 2026") as HTMLButtonElement).disabled).toBe(true);
  });

  it("compares with the period just before and shows the change on key numbers", async () => {
    nav.search = "range=7d&compare=1";
    api.overview.mockImplementation((_id: string, q: { from?: string }) =>
      Promise.resolve(q.from === "2026-11-16" ? overview({ interviews: { ...overview().interviews, completed: { value: 10 } } }) : overview()),
    );
    render(<AnalyticsPage />);
    await flush();
    expect(api.overview).toHaveBeenCalledWith("i1", expect.objectContaining({ from: "2026-11-16", to: "2026-11-22" }));
    expect(text()).toMatch(/[▲▼] \d+%|no change/);
    click(exact("Compare with previous period"));
    expect(nav.push).toHaveBeenLastCalledWith(`${BASE}/analytics?range=7d`, { scroll: false });
  });

  it("works out labels, previous periods and changes", () => {
    expect(rangeLabel("2026-11-01", "2026-11-30")).toBe("1 Nov – 30 Nov 2026");
    expect(rangeLabel("2025-12-12", "2026-01-03")).toBe("12 Dec 2025 – 3 Jan 2026");
    expect(previousRange("2026-11-23", "2026-11-29")).toEqual({ from: "2026-11-16", to: "2026-11-22" });
    expect(resolveRange({ range: "academic_year" }, "2026-11-29")).toEqual({ from: "2026-06-01", to: "2026-11-29" });
    expect(resolveRange({ range: "academic_year" }, "2027-02-10")).toEqual({ from: "2026-06-01", to: "2027-02-10" });
    expect(changeText(120, 100, "count")).toEqual({ text: "▲ 20%", good: true });
    expect(changeText(70, 73, "points")).toEqual({ text: "▼ 3 pts", good: false });
    expect(changeText(5, 2, "count", false)).toEqual({ text: "▲ 150%", good: false });
    expect(changeText(4, 0, "count")).toEqual({ text: "▲ 4 new", good: true });
    expect(changeText(97, 87.9, "rate")).toEqual({ text: "▲ 9 pts", good: true });
  });

  it("says when a shared link had filters it couldn't use", async () => {
    nav.search = "semester=abc";
    render(<AnalyticsPage />);
    await flush();
    expect(text()).toContain("weren't valid, so they were left out");
  });
});

describe("analytics dashboard", () => {
  it("links every key number to its records with the same filters", async () => {
    nav.search = "range=7d&department=CSE";
    render(<AnalyticsPage />);
    await flush();
    // Links carry the filters plus the exact days the server applied.
    const pinned = "range=7d&department=CSE&from=2026-11-23&to=2026-11-29";
    expect(hrefOf("Completed")).toBe(`${BASE}/analytics/records?${pinned}&metric=completed`);
    expect(hrefOf("Active students")).toBe(`${BASE}/analytics/records?${pinned}&metric=active_students`);
    expect(hrefOf("Resumes created")).toBe(`${BASE}/analytics/records?${pinned}&metric=resumes_created`);
    expect(links("Completion rate")).toHaveLength(0);
    expect(hrefOf("See missed interviews")).toBe(`${BASE}/analytics/records?${pinned}&metric=missed`);
    expect(text()).toContain("80%");
    expect(text()).toContain("Updated");
    expect(text()).toContain("times in IST");
  });

  it("drills into a score band from the distribution", async () => {
    nav.search = "batchId=b1";
    render(<AnalyticsPage />);
    await flush();
    expect(hrefOf("0–39")).toBe(`${BASE}/analytics/records?batchId=b1&from=2026-11-23&to=2026-11-29&metric=score_bucket&bucket=0-39`);
    expect(recordsHref(BASE, "score_bucket", "page=3&bucket=40-59", "90-100")).toBe(`${BASE}/analytics/records?bucket=90-100&metric=score_bucket`);
  });

  it("toppers: week/month in the URL, previous and next period, and the not-enough list", async () => {
    followPushes();
    const view = render(<AnalyticsPage />);
    await flush();
    expect(api.toppers).toHaveBeenLastCalledWith("i1", expect.objectContaining({ period: "week" }));
    expect(api.toppers.mock.calls[0][1]).not.toHaveProperty("at");
    expect(text()).toContain("Asha Rao");
    expect(text()).toContain("Not enough attempts");
    expect(text()).toContain("1 completed interview");
    expect(hrefOf("Ravi Kumar")).toBe(`${BASE}/candidates/u2`);
    expect(button("Week").getAttribute("aria-pressed")).toBe("true");
    expect((button("Next week") as HTMLButtonElement).disabled).toBe(true);

    api.toppers.mockResolvedValueOnce(toppers({ start: "2026-11-16", end: "2026-11-22", ranked: [], notEnough: [] }));
    click(button("Previous week"));
    expect(nav.push).toHaveBeenLastCalledWith(`${BASE}/analytics?toppersAt=2026-11-22`, { scroll: false });
    view.rerender(<AnalyticsPage />);
    await flush();
    expect(api.toppers).toHaveBeenLastCalledWith("i1", expect.objectContaining({ period: "week", at: "2026-11-22" }));
    expect(text()).toContain("16 Nov – 22 Nov 2026");
    expect(text()).toContain("No completed interviews in this week");
    expect((button("Next week") as HTMLButtonElement).disabled).toBe(false);

    click(button("Next week"));
    expect(nav.push).toHaveBeenLastCalledWith(`${BASE}/analytics`, { scroll: false });

    click(button("Month"));
    expect(nav.push).toHaveBeenLastCalledWith(`${BASE}/analytics?toppers=month`, { scroll: false });
    view.rerender(<AnalyticsPage />);
    await flush();
    const last = api.toppers.mock.calls.at(-1)![1];
    expect(last.period).toBe("month");
    expect(last).not.toHaveProperty("at");
    expect(text()).toContain("November 2026");
  });

  it("shows export buttons only with the export permission, and exports with the same filters", async () => {
    nav.search = "range=7d";
    render(<AnalyticsPage />);
    await flush();
    const exports = links("Export").length + Array.from(document.querySelectorAll("button")).filter((b) => b.textContent?.trim() === "Export").length;
    expect(exports).toBeGreaterThanOrEqual(7);
    click(Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.trim() === "Export")!);
    await flush();
    expect(api.exportDataset).toHaveBeenCalledWith("i1", "summary", expect.objectContaining({ from: expect.any(String), to: expect.any(String) }));

    cleanup();
    role.accessRole = "institution_moderator";
    render(<AnalyticsPage />);
    await flush();
    expect(Array.from(document.querySelectorAll("button")).some((b) => b.textContent?.includes("Export"))).toBe(false);
  });

  it("shows a retry when the dashboard fails, and the empty state when nothing happened", async () => {
    api.overview.mockRejectedValueOnce(new B2BApiError("Server is down"));
    render(<AnalyticsPage />);
    await flush();
    expect(text()).toContain("Server is down");
    click(button("Try again"));
    await flush();
    expect(api.overview).toHaveBeenCalledTimes(2);
    expect(text()).toContain("Key numbers");

    cleanup();
    const zero = overview();
    for (const k of ["scheduled", "started", "completed", "missed"] as const) zero.interviews[k] = num(0);
    zero.resumes.created = num(0);
    zero.adoption.active = num(0);
    api.overview.mockResolvedValue(zero);
    render(<AnalyticsPage />);
    await flush();
    expect(text()).toContain("No activity in this period");
  });

  it("says when the chosen batch no longer exists", async () => {
    nav.search = "batchId=gone";
    api.overview.mockRejectedValueOnce(new B2BApiError("Not found", "NOT_FOUND", undefined, 404));
    render(<AnalyticsPage />);
    await flush();
    expect(text()).toContain("The chosen batch no longer exists");
    expect(text()).toContain("Clear filters");
  });

  it("explains filters the server rejects", async () => {
    api.overview.mockRejectedValueOnce(new B2BApiError("The range can be at most 366 days.", "ANALYTICS_INVALID", "from", 400));
    render(<AnalyticsPage />);
    await flush();
    expect(text()).toContain("These filters can't be used");
    expect(text()).toContain("at most 366 days");
  });
});

describe("batch dashboard", () => {
  it("locks the batch, hides the batch filter and the batch comparison", async () => {
    nav.params = { institutionId: "i1", batchId: "b9" };
    nav.pathname = `${BASE}/batches/b9/report`;
    nav.search = "batchId=b1&range=7d";
    render(<BatchAnalyticsPage />);
    await flush();
    expect(api.overview).toHaveBeenCalledWith("i1", expect.objectContaining({ batchId: "b9" }));
    click(button(/^Filters\d*$/));
    await flush();
    expect(Array.from(document.querySelectorAll("legend")).map((l) => l.textContent)).not.toContain("Batch");
    click(exact("Close"));
    expect(text()).toContain("Mech 2027");
    expect(text()).not.toContain("Batch comparison");
    const drill = new URL(hrefOf("Completed"), "http://x").searchParams;
    expect(drill.get("batchId")).toBe("b9");
    expect(drill.get("return")).toBe(`${BASE}/batches/b9/report?batchId=b1&range=7d`);

    await filterBy("Semester 6");
    expect(nav.push).toHaveBeenLastCalledWith(`${BASE}/batches/b9/report?range=7d&semester=6`, { scroll: false });
  });

  it("says when the batch doesn't exist", async () => {
    nav.params = { institutionId: "i1", batchId: "zz" };
    api.batch.mockRejectedValue(new B2BApiError("Not found", "NOT_FOUND", undefined, 404));
    render(<BatchAnalyticsPage />);
    await flush();
    expect(text()).toContain("This batch doesn't exist");
  });
});

describe("records page", () => {
  beforeEach(() => {
    nav.pathname = `${BASE}/analytics/records`;
  });

  it("interviews: columns, result and report links, filter summary, server paging", async () => {
    nav.search = "metric=completed&range=7d&batchId=b1";
    api.records.mockResolvedValue(records({ total: 120 }));
    render(<RecordsPage />);
    await flush();
    expect(api.records).toHaveBeenCalledWith("i1", expect.objectContaining({ metric: "completed", batchId: "b1", page: 1, pageSize: 50 }));
    expect(text()).toContain("Interviews completed");
    expect(text()).toContain("Batch: CSE A");
    expect(text()).toContain("Self-practice");
    expect(hrefOf("View result")).toBe(`${BASE}/schedules/a1/students/u1`);
    expect(hrefOf("View report")).toBe(`${BASE}/candidates/u2/reports/iv2?name=Ravi+Kumar&email=ravi%40x.in`);
    expect(hrefOf("Asha Rao")).toBe(`${BASE}/candidates/u1`);
    expect(hrefOf("Back to analytics")).toBe(`${BASE}/analytics?range=7d&batchId=b1`);
    expect(text()).toContain("Last 7 days (23 Nov – 29 Nov 2026)");
    click(button("Next page"));
    expect(nav.push).toHaveBeenLastCalledWith(`${BASE}/analytics/records?metric=completed&range=7d&batchId=b1&page=2`, { scroll: false });
  });

  it("resumes link to the profile's resumes; students have no open column", async () => {
    nav.search = "metric=resumes_created";
    api.records.mockResolvedValue(records({ metric: "resumes_created", kind: "resumes", total: 1, rows: [{ clerkId: "u3", name: "Meera", email: "m@x.in", batchName: null, resumeId: "r1", resumeTitle: "SDE resume", at: "2026-11-25T10:00:00.000Z" }] }));
    render(<RecordsPage />);
    await flush();
    expect(text()).toContain("SDE resume");
    expect(hrefOf("View resumes")).toBe(`${BASE}/candidates/u3?tab=resumes`);

    cleanup();
    nav.search = "metric=active_students";
    api.records.mockResolvedValue(records({ metric: "active_students", kind: "students", total: 1, rows: [{ clerkId: "u4", name: "Kiran", email: "k@x.in", batchName: "CSE A", at: "2026-11-25T10:00:00.000Z" }] }));
    render(<RecordsPage />);
    await flush();
    expect(text()).toContain("Last active");
    expect(text()).not.toContain("Open");
  });

  it("uses the dashboard's exact days, returns to the batch dashboard, and flags bad filters", async () => {
    const back = `${BASE}/batches/b9/report?range=7d`;
    nav.search = `metric=started&range=7d&from=2026-11-20&to=2026-11-26&batchId=b9&semester=zz&return=${encodeURIComponent(back)}`;
    render(<RecordsPage />);
    await flush();
    expect(api.records).toHaveBeenCalledWith("i1", expect.objectContaining({ metric: "started", from: "2026-11-20", to: "2026-11-26", batchId: "b9" }));
    expect(hrefOf("Back to batch analytics")).toBe(back);
    expect(hrefOf("Batch analytics")).toBe(back);
    expect(text()).toContain("weren't valid, so they were left out");

    cleanup();
    nav.search = `metric=started&return=${encodeURIComponent("https://evil.example/x")}`;
    render(<RecordsPage />);
    await flush();
    expect(hrefOf("Back to analytics")).toBe(`${BASE}/analytics`);
  });

  it("score bands, export by permission, empty and unknown lists", async () => {
    nav.search = "metric=score_bucket&bucket=0-39";
    render(<RecordsPage />);
    await flush();
    expect(text()).toContain("Interviews scored 0–39");
    click(button("Export CSV"));
    await flush();
    expect(api.exportDataset).toHaveBeenCalledWith("i1", "records", expect.objectContaining({ metric: "score_bucket", bucket: "0-39" }));

    cleanup();
    role.accessRole = "institution_moderator";
    api.records.mockResolvedValue(records({ total: 0, rows: [] }));
    render(<RecordsPage />);
    await flush();
    expect(text()).not.toContain("Export CSV");
    expect(text()).toContain("No activity in this period");

    cleanup();
    nav.search = "metric=everything";
    render(<RecordsPage />);
    await flush();
    expect(text()).toContain("We don't know this list");
    expect(api.records).toHaveBeenCalledTimes(2);
  });
});

describe("institute overview", () => {
  it("uses the analytics engine for the last 30 days and links into it", async () => {
    nav.pathname = BASE;
    render(<OverviewPage />);
    await flush();
    expect(api.overview).toHaveBeenCalledWith("i1");
    expect(text()).toContain("Sunrise College");
    expect(hrefOf("Completed")).toBe(`${BASE}/analytics/records?from=2026-11-23&to=2026-11-29&metric=completed`);
    expect(hrefOf("Open analytics")).toBe(`${BASE}/analytics`);
    expect(text()).toContain("sunrise.edu · office@sunrise.edu");
    expect(text()).toContain("Scheduled interviews");
  });
});
