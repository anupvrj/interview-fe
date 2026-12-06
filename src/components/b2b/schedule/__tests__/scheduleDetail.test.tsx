// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { B2BApiError, type AssignmentDto, type ScheduleOptionsDto } from "@/lib/b2b/api";
import { instituteCaps } from "@/lib/b2b/caps";

vi.mock("next/navigation", () => ({
  useParams: () => ({ institutionId: "i1", assignmentId: "a1" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/dashboard/institute/i1/schedules/a1",
}));
vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const caps = vi.hoisted(() => ({ manageSchedules: true, export: true }));
vi.mock("@/components/b2b/schedule/ScheduleAccess", () => ({
  useScheduleCaps: () => ({ caps: { ...instituteCaps(null), manageSchedules: caps.manageSchedules, export: caps.export }, ready: true }),
}));

const api = vi.hoisted(() => ({ options: vi.fn(), get: vi.fn(), students: vi.fn(), cancel: vi.fn() }));
vi.mock("@/lib/b2b/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/b2b/api")>();
  return {
    ...real,
    scheduleApi: { ...real.scheduleApi, options: api.options, get: api.get, students: api.students, cancel: api.cancel },
    // The Results section (Phase 8) is covered by results.test.tsx; keep it quiet here.
    resultsApi: { ...real.resultsApi, results: () => new Promise(() => {}) },
  };
});

import AssignmentDetailPage from "@/app/dashboard/institute/[institutionId]/schedules/[assignmentId]/page";

const options: ScheduleOptionsDto = { types: [], timezone: "America/New_York", maxScheduledPerMonth: null, usedThisMonth: 0 };
const published: AssignmentDto = {
  id: "a1",
  title: "Design round",
  interviewType: "system_design",
  interviewTypeLabel: "System design",
  durationMinutes: 45,
  status: "published",
  role: "",
  experience: 2,
  language: "en",
  topics: [],
  questions: [],
  codingProblemIds: [],
  systemDesignProblemId: null,
  passingScore: null,
  targetCompany: null,
  jobDescription: null,
  opensAt: "2026-12-01T15:00:00.000Z",
  closesAt: "2026-12-08T15:00:00.000Z",
  windowState: "open",
  audienceSummary: "CSE A",
  recipients: 1,
  counts: { completed: 1, inProgress: 0, missed: 0, pending: 0 },
  createdAt: "2026-11-20T04:30:00.000Z",
  audience: { batchIds: ["b1"], clerkIds: [], batches: [{ id: "b1", name: "CSE A" }], students: [] },
  snapshot: null,
  publishedAt: "2026-11-21T04:30:00.000Z",
  cancelledAt: null,
  notes: null,
  createdBy: { clerkId: "staff1", name: "Meera" },
  rubric: null,
};
const students = {
  items: [{ scheduleId: "s1", clerkId: "u1", name: "Asha", email: "asha@x.in", batchName: "CSE A", displayStatus: "completed", startedAt: null, completedAt: null, interviewId: "sd-session-1", score: 72 }],
  counts: { upcoming: 0, available: 0, in_progress: 0, completed: 1, missed: 0, cancelled: 0 },
};

beforeEach(() => {
  caps.manageSchedules = true;
  caps.export = true;
  api.options.mockResolvedValue(options);
  api.get.mockResolvedValue(published);
  api.students.mockResolvedValue(students);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const hasButton = (label: string) => Array.from(document.querySelectorAll("button, a")).some((b) => b.textContent?.trim() === label);

describe("AssignmentDetailPage", () => {
  it("says the interview doesn't exist on a 404 (another institute's id)", async () => {
    api.get.mockRejectedValue(new B2BApiError("Not found", "NOT_FOUND", undefined, 404));
    render(<AssignmentDetailPage />);
    await flush();
    expect(text()).toContain("This interview doesn't exist");
  });

  it("shows times in the institute timezone once it has loaded, and no report link for system design", async () => {
    render(<AssignmentDetailPage />);
    await flush();
    expect(text()).toContain("Opens Tue, 1 Dec, 2026, 10:00");
    expect(text()).toContain("Asha");
    expect(hasButton("Report")).toBe(false);
  });

  it("shows an error with retry instead of guessing the timezone", async () => {
    api.options.mockRejectedValueOnce(new B2BApiError("Settings are down"));
    render(<AssignmentDetailPage />);
    await flush();
    expect(text()).toContain("Settings are down");
    expect(text()).not.toContain("Opens");
    click(button("Try again"));
    await flush();
    expect(text()).toContain("Design round");
  });

  it("hides the change buttons from view-only staff", async () => {
    caps.manageSchedules = false;
    caps.export = false;
    render(<AssignmentDetailPage />);
    await flush();
    expect(text()).toContain("Design round");
    expect(hasButton("Cancel")).toBe(false);
    expect(hasButton("Extend closing time")).toBe(false);
    expect(hasButton("Export attendance")).toBe(false);
  });

  it("cancels after a clear confirmation", async () => {
    render(<AssignmentDetailPage />);
    await flush();
    click(button("Cancel"));
    await flush();
    const dialog = document.querySelector('[role="alertdialog"]')!;
    const confirm = Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent?.trim() === "Yes, cancel it")!;
    api.cancel.mockResolvedValue({ ...published, status: "cancelled", cancelledAt: "2026-12-02T15:00:00.000Z" });
    click(confirm);
    await flush();
    expect(api.cancel).toHaveBeenCalledWith("i1", "a1");
    expect(text()).toContain("This interview was cancelled");
  });
});
