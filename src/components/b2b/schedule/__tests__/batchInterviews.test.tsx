// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { B2BApiError, type AssignmentListDto, type BatchDto, type ScheduleOptionsDto } from "@/lib/b2b/api";
import { instituteCaps } from "@/lib/b2b/caps";

vi.mock("next/navigation", () => ({
  useParams: () => ({ institutionId: "i1", batchId: "b1" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/dashboard/institute/i1/batches/b1/rounds",
}));
vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const caps = vi.hoisted(() => ({ manageSchedules: true, export: true }));
vi.mock("@/components/b2b/schedule/ScheduleAccess", () => ({
  useScheduleCaps: () => ({ caps: { ...instituteCaps(null), manageSchedules: caps.manageSchedules, export: caps.export }, ready: true }),
}));

const api = vi.hoisted(() => ({ options: vi.fn(), list: vi.fn(), exportList: vi.fn(), batch: vi.fn(), runs: vi.fn() }));
vi.mock("@/lib/b2b/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/b2b/api")>();
  return {
    ...real,
    scheduleApi: { ...real.scheduleApi, options: api.options, list: api.list, exportList: api.exportList },
    rosterApi: { ...real.rosterApi, batch: api.batch },
  };
});
vi.mock("@/lib/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api")>();
  return { ...real, adminApi: { ...real.adminApi, listBatchScheduleRuns: api.runs } };
});

import BatchInterviewsPage from "@/app/dashboard/institute/[institutionId]/batches/[batchId]/rounds/page";

const options: ScheduleOptionsDto = { types: [], timezone: "Asia/Kolkata", maxScheduledPerMonth: null, usedThisMonth: 0 };
const batch = { id: "b1", name: "CSE A 2027", code: "CSEA", status: "active", memberCount: 40, maxStudents: null, coordinators: [] } as unknown as BatchDto;
const item = (id: string, title: string, extra: Partial<AssignmentListDto["items"][number]> = {}): AssignmentListDto["items"][number] => ({
  id,
  title,
  interviewType: "technical_screening",
  interviewTypeLabel: "Technical screening",
  durationMinutes: 30,
  status: "published",
  opensAt: "2026-12-01T04:30:00.000Z",
  closesAt: "2026-12-08T04:30:00.000Z",
  windowState: "open",
  audienceSummary: "CSE A 2027",
  recipients: 40,
  counts: { completed: 12, inProgress: 3, missed: 0, pending: 25 },
  createdAt: "2026-11-20T04:30:00.000Z",
  ...extra,
});
const listOf = (items: AssignmentListDto["items"]): AssignmentListDto => ({ items, total: items.length, page: 1, pageSize: 25, summary: { drafts: 0, open: 0, upcoming: 0, closed: 0, cancelled: 0 } });
const legacyRun = { runId: "r1", role: "Backend developer", roundType: null, scheduledAt: "2026-03-02T04:30:00.000Z", passingScore: 60, candidateCount: 38, createdAt: "2026-03-01T04:30:00.000Z", scheduleGroupId: null };

beforeEach(() => {
  caps.manageSchedules = true;
  caps.export = true;
  api.options.mockResolvedValue(options);
  api.batch.mockResolvedValue(batch);
  api.list.mockResolvedValue(listOf([item("a1", "Week 3 screening"), item("a2", "Mock HR round", { status: "draft", windowState: "upcoming" })]));
  api.runs.mockResolvedValue({ runs: [] });
  api.exportList.mockResolvedValue({ rows: 2, truncated: false });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const hrefs = () => Array.from(document.querySelectorAll("a")).map((a) => a.getAttribute("href"));

describe("Interviews for a batch", () => {
  it("lists the batch's scheduled interviews, linking each one, with dates in the institute timezone", async () => {
    render(<BatchInterviewsPage />);
    await flush();
    expect(api.list).toHaveBeenCalledWith("i1", expect.objectContaining({ batchId: "b1", status: "all", page: 1 }));
    expect(text()).toContain("Interviews for");
    expect(text()).toContain("CSE A 2027");
    expect(text()).toContain("Week 3 screening");
    expect(text()).toContain("Open now");
    expect(text()).toContain("12 / 40");
    expect(text()).toContain("Draft");
    expect(text()).toContain("Not published");
    expect(text()).toContain("Tue, 1 Dec, 10:00"); // 04:30Z in IST
    expect(hrefs()).toContain("/dashboard/institute/i1/schedules/a1");
    expect(hrefs()).toContain("/dashboard/institute/i1/batches/b1");
    // Members, batch edit and the legacy scheduler are gone from this page.
    expect(text()).not.toContain("Add users");
    expect(text()).not.toContain("Edit batch");
    expect(text()).not.toContain("Earlier rounds");
  });

  it("shows the schedule button with ?batch= and export only with the right permissions", async () => {
    render(<BatchInterviewsPage />);
    await flush();
    expect(button("Schedule interview for this batch").getAttribute("href")).toBe("/dashboard/institute/i1/schedules/new?batch=b1");
    click(button("Export CSV"));
    await flush();
    expect(api.exportList).toHaveBeenCalledWith("i1", { batchId: "b1", status: "all" });
    cleanup();

    caps.manageSchedules = false;
    caps.export = false;
    render(<BatchInterviewsPage />);
    await flush();
    expect(text()).toContain("Week 3 screening");
    expect(text()).not.toContain("Schedule interview for this batch");
    expect(text()).not.toContain("Export CSV");
  });

  it("offers to schedule from the empty state, and not for an archived batch", async () => {
    api.list.mockResolvedValue(listOf([]));
    render(<BatchInterviewsPage />);
    await flush();
    expect(text()).toContain("No interviews scheduled for this batch yet");
    expect(Array.from(document.querySelectorAll("a")).filter((a) => a.textContent?.includes("Schedule interview for this batch"))).toHaveLength(2);
    expect(text()).not.toContain("Export CSV");
    cleanup();

    api.batch.mockResolvedValue({ ...batch, status: "archived" });
    render(<BatchInterviewsPage />);
    await flush();
    expect(text()).toContain("This batch is archived");
    expect(text()).not.toContain("Schedule interview for this batch");
  });

  it("shows earlier rounds only when there are some, without rounds made by the new scheduler", async () => {
    api.runs.mockResolvedValue({ runs: [legacyRun, { ...legacyRun, runId: "r2", role: "From new scheduler", scheduleGroupId: "a1" }] });
    api.list.mockResolvedValue(listOf([item("a1", "Week 3 screening")]));
    render(<BatchInterviewsPage />);
    await flush();
    expect(text()).toContain("Earlier rounds");
    expect(text()).toContain("Scheduled before the new interview scheduler. Kept for your records.");
    expect(text()).toContain("Backend developer");
    expect(text()).not.toContain("From new scheduler");
    expect(hrefs()).toContain("/dashboard/institute/i1/batches/b1/runs/r1");
    // The institute-wide list (no batch filter) is read to spot rounds made by the new scheduler.
    expect(api.list).toHaveBeenCalledWith("i1", expect.objectContaining({ status: "all", page: 1, pageSize: 100 }));
  });

  it("says when the batch doesn't exist, and retries other errors", async () => {
    api.batch.mockRejectedValue(new B2BApiError("Not found", "NOT_FOUND", undefined, 404));
    render(<BatchInterviewsPage />);
    await flush();
    expect(text()).toContain("This batch doesn't exist");
    cleanup();

    api.batch.mockResolvedValue(batch);
    api.list.mockRejectedValue(new B2BApiError("Server is busy", "X", undefined, 500));
    render(<BatchInterviewsPage />);
    await flush();
    expect(text()).toContain("Server is busy");
    api.list.mockResolvedValue(listOf([item("a1", "Week 3 screening")]));
    click(button("Try again"));
    await flush();
    expect(text()).toContain("Week 3 screening");
  });
});
