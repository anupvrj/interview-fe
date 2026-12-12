// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { B2BApiError, type AssignmentDto } from "@/lib/b2b/api";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const api = vi.hoisted(() => ({ update: vi.fn(), list: vi.fn(), runs: vi.fn(), catalog: vi.fn(), sdProblems: vi.fn() }));
vi.mock("@/lib/b2b/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/b2b/api")>();
  return { ...real, scheduleApi: { ...real.scheduleApi, update: api.update, list: api.list } };
});
vi.mock("@/lib/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...real,
    adminApi: { ...real.adminApi, listInstitutionBatchScheduleRuns: api.runs, listCodingProblemsCatalog: api.catalog },
    systemDesignApi: { ...real.systemDesignApi, listProblems: api.sdProblems },
  };
});

import { EarlierSchedulesTab } from "../EarlierSchedulesTab";
import { ExtendCloseDialog } from "../ExtendCloseDialog";
import { GuidanceSummary } from "../GuidanceSummary";
import { internalLinkTarget } from "../leaveGuard";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function type(el: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("ExtendCloseDialog", () => {
  const assignment = { id: "a1", opensAt: "2027-01-10T04:30:00.000Z", closesAt: "2027-01-17T04:30:00.000Z" } as AssignmentDto;
  const renderDialog = (onSaved = vi.fn()) => {
    render(<ExtendCloseDialog open onOpenChange={vi.fn()} institutionId="i1" assignment={assignment} timeZone="Asia/Kolkata" zone="IST" onSaved={onSaved} />);
    return document.querySelector('input[type="datetime-local"]') as HTMLInputElement;
  };

  it("refuses a closing time that isn't later than the current one", async () => {
    const input = renderDialog();
    await flush();
    type(input, "2027-01-16T10:00");
    click(button("Extend"));
    await flush();
    expect(text()).toContain("Pick a time after the current closing time.");
    expect(api.update).not.toHaveBeenCalled();
  });

  it("sends only the new closing time, in ISO", async () => {
    const onSaved = vi.fn();
    const input = renderDialog(onSaved);
    await flush();
    expect(input.value).toBe("2027-01-19T10:00"); // two more days suggested
    api.update.mockResolvedValue({ ...assignment, closesAt: "2027-01-19T04:30:00.000Z" });
    click(button("Extend"));
    await flush();
    expect(api.update).toHaveBeenCalledWith("i1", "a1", { closesAt: "2027-01-19T04:30:00.000Z" });
    expect(onSaved).toHaveBeenCalled();
  });

  it("shows a server refusal on the field", async () => {
    const input = renderDialog();
    await flush();
    type(input, "2027-03-30T10:00");
    click(button("Extend"));
    await flush();
    expect(text()).toContain("The window can be at most 60 days from the opening time.");
    type(input, "2027-01-20T10:00");
    api.update.mockRejectedValue(new B2BApiError("This interview was cancelled.", "NOT_DRAFT", "closesAt", 409));
    click(button("Extend"));
    await flush();
    expect(text()).toContain("This interview was cancelled.");
  });
});

describe("EarlierSchedulesTab", () => {
  it("leaves out runs created by scheduled interviews", async () => {
    const run = (runId: string, scheduleGroupId: string | null, role: string) => ({
      batchId: "b1", batchName: "CSE A", runId, role, roundType: null, scheduledAt: "2026-10-01T04:30:00.000Z", expiresAt: null,
      passingScore: null, candidateCount: 3, pendingCount: 0, createdAt: "2026-10-01T04:30:00.000Z", scheduleGroupId,
    });
    api.runs.mockResolvedValue({ runs: [run("g-old", "old", "Old drive"), run("g-a1", "a1", "New assignment")] });
    api.list.mockResolvedValue({ items: [{ id: "a1" }], total: 1, page: 1, pageSize: 100, summary: {} });
    render(<EarlierSchedulesTab institutionId="i1" timeZone="Asia/Kolkata" />);
    await flush();
    expect(api.list).toHaveBeenCalledWith("i1", { status: "all", page: 1, pageSize: 100 });
    expect(text()).toContain("Old drive");
    expect(text()).not.toContain("New assignment");
  });
});

describe("GuidanceSummary", () => {
  const base = { durationMinutes: 45, experience: 0, language: "en" as const, topics: [], questions: [] };

  it("names the coding problems, falling back to the id", async () => {
    api.catalog.mockImplementation(async ({ search }: { search: string }) => (search === "two-sum" ? [{ problemId: "two-sum", title: "Two Sum", difficulty: "easy", categories: [] }] : []));
    render(<GuidanceSummary content={{ ...base, interviewType: "coding_practice", codingProblemIds: ["two-sum", "gone-1"] }} typeLabel="Coding" />);
    await flush();
    expect(text()).toContain("Two Sum");
    expect(text()).toContain("gone-1");
    expect(text()).toContain("Coding problems (2)");
  });

  it("names the system design problem", async () => {
    api.sdProblems.mockResolvedValue([{ id: "url-shortener", title: "Design a URL shortener", difficulty: "medium", category: "web" }]);
    render(<GuidanceSummary content={{ ...base, interviewType: "system_design", systemDesignProblemId: "url-shortener" }} typeLabel="System design" />);
    await flush();
    expect(text()).toContain("Design a URL shortener");
  });
});

describe("internalLinkTarget", () => {
  const here = new URL("https://app.test/dashboard/institute/i1/schedules/new");
  const clickOn = (href: string, extra: Partial<MouseEvent> = {}, attrs: Record<string, string> = {}) => {
    const a = document.createElement("a");
    a.href = href;
    for (const [k, v] of Object.entries(attrs)) a.setAttribute(k, v);
    const span = document.createElement("span");
    a.appendChild(span);
    return internalLinkTarget({ target: span, button: 0, defaultPrevented: false, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...extra }, here);
  };

  it("returns the in-app path for a plain click on a link", () => {
    expect(clickOn("https://app.test/dashboard/institute/i1/batches?x=1")).toBe("/dashboard/institute/i1/batches?x=1");
  });

  it("leaves new-tab, modified, external, download and same-page clicks alone", () => {
    expect(clickOn("https://app.test/a", { metaKey: true })).toBeNull();
    expect(clickOn("https://app.test/a", {}, { target: "_blank" })).toBeNull();
    expect(clickOn("https://other.test/a")).toBeNull();
    expect(clickOn("https://app.test/a", {}, { download: "" })).toBeNull();
    expect(clickOn("https://app.test/dashboard/institute/i1/schedules/new#top")).toBeNull();
  });
});
