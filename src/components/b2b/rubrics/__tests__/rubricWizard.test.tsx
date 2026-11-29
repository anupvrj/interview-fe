// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { B2BApiError, type AssignmentDto, type RubricDetailDto, type ScheduleOptionsDto } from "@/lib/b2b/api";

const search = { value: "" };
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.value),
  usePathname: () => "/dashboard/institute/i1/schedules/a1/edit",
}));
vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const api = vi.hoisted(() => ({ options: vi.fn(), update: vi.fn(), batches: vi.fn(), getRubric: vi.fn() }));
vi.mock("@/lib/b2b/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/b2b/api")>();
  return {
    ...real,
    scheduleApi: { ...real.scheduleApi, options: api.options, update: api.update },
    rosterApi: { ...real.rosterApi, batches: api.batches },
    rubricApi: { ...real.rubricApi, get: api.getRubric },
  };
});

import { ContentStep } from "@/components/b2b/schedule/ContentStep";
import { ScheduleWizard } from "@/components/b2b/schedule/ScheduleWizard";
import { emptyForm } from "@/lib/b2b/scheduleForm";

const options: ScheduleOptionsDto = {
  types: [
    { key: "technical_screening", label: "Technical screening", description: "", kind: "round", durations: [30], enabled: true },
    { key: "managerial", label: "Managerial", description: "", kind: "round", durations: [20], enabled: true },
  ],
  timezone: "Asia/Kolkata",
  maxScheduledPerMonth: null,
  usedThisMonth: 0,
  rubrics: [{ familyId: "f1", name: "Tech round", interviewTypes: ["technical_screening"] }],
};
const rubric: RubricDetailDto = {
  familyId: "f1",
  version: 3,
  name: "Tech round",
  description: "",
  interviewTypes: ["technical_screening"],
  criteria: [
    { key: "communication", label: "Communication", description: "Explains clearly", weight: 3 },
    { key: "depth", label: "Technical depth", description: "", weight: 1 },
  ],
  status: "active",
  usedBy: 1,
  createdAt: "2026-11-01T04:30:00.000Z",
  updatedAt: "2026-11-01T04:30:00.000Z",
  versions: [],
};
const draft = {
  id: "a1",
  title: "Week 3 screening",
  interviewType: "technical_screening",
  interviewTypeLabel: "Technical screening",
  durationMinutes: 30,
  status: "draft",
  role: "Backend developer",
  experience: 0,
  language: "en",
  topics: [],
  questions: [],
  codingProblemIds: [],
  systemDesignProblemId: null,
  passingScore: null,
  targetCompany: null,
  jobDescription: null,
  opensAt: "2027-01-10T04:30:00.000Z",
  closesAt: "2027-01-17T04:30:00.000Z",
  windowState: "upcoming",
  audienceSummary: "CSE A",
  recipients: 0,
  counts: { completed: 0, inProgress: 0, missed: 0, pending: 0 },
  createdAt: "2026-11-20T04:30:00.000Z",
  audience: { batchIds: ["b1"], clerkIds: [], batches: [{ id: "b1", name: "CSE A" }], students: [] },
  snapshot: null,
  publishedAt: null,
  cancelledAt: null,
  notes: null,
  createdBy: { clerkId: "staff1", name: "Meera" },
  rubricFamilyId: "f1",
  rubric: { familyId: "f1", version: null, name: "Tech round" },
} as AssignmentDto;

const radio = (key: string) => document.querySelector(`input[type="radio"][value="${key}"]`) as HTMLInputElement;
const detailState = { rubric: null, loading: false, error: null, retry: () => undefined };
const noRefresh = () => Promise.resolve();

beforeEach(() => {
  api.options.mockResolvedValue(options);
  api.batches.mockResolvedValue({ items: [{ id: "b1", name: "CSE A", memberCount: 40, department: "CSE" }], total: 1, page: 1, pageSize: 100, summary: {} });
  api.getRubric.mockResolvedValue(rubric);
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  vi.spyOn(window.history, "replaceState");
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  search.value = "";
});

describe("rubric picker on the content step", () => {
  const form = (interviewType: "technical_screening" | "coding_practice" | "system_design") => ({ ...emptyForm(new Date("2026-11-29T06:00:00Z"), "Asia/Kolkata"), interviewType, durationMinutes: 30 });

  it("shows for AI types with a link to manage rubrics", () => {
    render(<ContentStep institutionId="i1" state={form("technical_screening")} errors={{}} rubrics={options.rubrics} rubricDetail={detailState} onRefreshRubrics={noRefresh} onChange={() => undefined} />);
    expect(text()).toContain("Scoring rubric (optional)");
    expect(button("Manage rubrics").getAttribute("href")).toBe("/dashboard/institute/i1/schedules/rubrics");
  });

  it("is hidden for coding and system design", () => {
    render(<ContentStep institutionId="i1" state={form("coding_practice")} errors={{}} rubrics={options.rubrics} rubricDetail={detailState} onRefreshRubrics={noRefresh} onChange={() => undefined} />);
    expect(text()).not.toContain("Scoring rubric");
    cleanup();
    render(<ContentStep institutionId="i1" state={form("system_design")} errors={{}} rubrics={options.rubrics} rubricDetail={detailState} onRefreshRubrics={noRefresh} onChange={() => undefined} />);
    expect(text()).not.toContain("Scoring rubric");
  });

  it("refreshes the list on request, and retries a failed criteria load", async () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const retry = vi.fn();
    render(
      <ContentStep
        institutionId="i1"
        state={{ ...form("technical_screening"), rubricFamilyId: "f1" }}
        errors={{}}
        rubrics={options.rubrics}
        rubricDetail={{ rubric: null, loading: false, error: "Server is down", retry }}
        onRefreshRubrics={refresh}
        onChange={() => undefined}
      />,
    );
    click(button("Refresh list"));
    await flush();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(text()).toContain("Couldn't load the criteria: Server is down");
    click(button("Retry"));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("says when no rubric fits the type", () => {
    render(<ContentStep institutionId="i1" state={{ ...form("technical_screening"), interviewType: "managerial" }} errors={{}} rubrics={options.rubrics} rubricDetail={detailState} onRefreshRubrics={noRefresh} onChange={() => undefined} />);
    expect(text()).toContain("No rubrics fit this interview type yet.");
  });
});

describe("ScheduleWizard with a rubric", () => {
  it("previews the picked rubric's criteria and shows it on the review step", async () => {
    search.value = "step=3";
    render(<ScheduleWizard institutionId="i1" assignment={draft} />);
    await flush();
    expect(api.getRubric).toHaveBeenCalledWith("i1", "f1");
    expect(text()).toContain("2 criteria (version 3)");
    expect(text()).toContain("Explains clearly");
    expect(text()).toContain("75%");

    click(button("Next"));
    await flush();
    expect(text()).toContain("Scoring rubric");
    expect(text()).toContain("Tech round");
    expect(text()).toContain("Rubric criteria (2)");
  });

  it("re-reads the rubric list when staff come back to the tab, keeping the picked rubric", async () => {
    search.value = "step=3";
    render(<ScheduleWizard institutionId="i1" assignment={draft} />);
    await flush();
    expect(api.options).toHaveBeenCalledTimes(1);
    api.options.mockResolvedValue({ ...options, rubrics: [...options.rubrics!, { familyId: "f2", name: "Brand new", interviewTypes: [] }] });
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await flush();
    expect(api.options).toHaveBeenCalledTimes(2);
    // Still on the content step with the same rubric and its preview.
    expect(text()).toContain("2 criteria (version 3)");
    // A failed refresh keeps the wizard (no error screen).
    api.options.mockRejectedValue(new B2BApiError("Server is down"));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await flush();
    expect(text()).toContain("Scoring rubric (optional)");
    expect(text()).not.toContain("Server is down");
  });

  it("retries the criteria preview after a failed load", async () => {
    search.value = "step=3";
    api.getRubric.mockRejectedValueOnce(new B2BApiError("Server is down"));
    render(<ScheduleWizard institutionId="i1" assignment={draft} />);
    await flush();
    expect(text()).toContain("Couldn't load the criteria: Server is down");
    click(button("Retry"));
    await flush();
    expect(api.getRubric).toHaveBeenCalledTimes(2);
    expect(text()).toContain("2 criteria (version 3)");
  });

  it("clears the rubric when the type changes to one it doesn't allow, and saves that", async () => {
    render(<ScheduleWizard institutionId="i1" assignment={draft} />);
    await flush();
    click(radio("managerial"));
    api.update.mockResolvedValue(draft);
    click(button("Save draft"));
    await flush();
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.update.mock.calls[0][2]).toMatchObject({ interviewType: "managerial", rubricFamilyId: null });
  });

  it("round-trips an unchanged rubric and shows a server rubric error on the picker", async () => {
    search.value = "step=3";
    render(<ScheduleWizard institutionId="i1" assignment={{ ...draft, role: "Backend dev" }} />);
    await flush();
    api.update.mockRejectedValue(new B2BApiError("That rubric is archived.", "RUBRIC_ARCHIVED", undefined, 409));
    // Any edit makes the draft dirty; the role field is on this step.
    const role = document.querySelector('input[placeholder="e.g. Java backend developer"]') as HTMLInputElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(role, "Backend developer");
      role.dispatchEvent(new Event("input", { bubbles: true }));
    });
    click(button("Save draft"));
    await flush();
    expect(api.update.mock.calls[0][2].rubricFamilyId).toBe("f1");
    expect(text()).toContain("That rubric is archived.");
    expect(text()).toContain("Scoring rubric (optional)");
  });
});
