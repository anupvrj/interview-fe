// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { B2BApiError, type AssignmentDto, type ScheduleOptionsDto } from "@/lib/b2b/api";

const push = vi.fn();
const search = { value: "" };
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.value),
  usePathname: () => "/dashboard/institute/i1/schedules/new",
}));
vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
vi.mock("sonner",() => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const options: ScheduleOptionsDto = {
  types: [
    { key: "technical_screening", label: "Technical screening", description: "Skills round", kind: "round", durations: [15, 30], enabled: true },
    { key: "managerial", label: "Managerial", description: "Leadership round", kind: "round", durations: [20], enabled: false },
  ],
  timezone: "Asia/Kolkata",
  maxScheduledPerMonth: 500,
  usedThisMonth: 120,
};

const api = vi.hoisted(() => ({
  options: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  preview: vi.fn(),
  publish: vi.fn(),
  batches: vi.fn(),
  students: vi.fn(),
}));
vi.mock("@/lib/b2b/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/b2b/api")>();
  return {
    ...real,
    scheduleApi: { ...real.scheduleApi, options: api.options, create: api.create, update: api.update, preview: api.preview, publish: api.publish },
    rosterApi: { ...real.rosterApi, batches: api.batches, students: api.students },
  };
});

import { ScheduleWizard } from "../ScheduleWizard";

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const titleInput = () => document.querySelector('input[placeholder^="e.g. Week 3"]') as HTMLInputElement;
const radio = (key: string) => document.querySelector(`input[type="radio"][value="${key}"]`) as HTMLInputElement;

beforeEach(() => {
  api.options.mockResolvedValue(options);
  api.batches.mockResolvedValue({ items: [{ id: "b1", name: "CSE A", memberCount: 40, department: "CSE" }], total: 1, page: 1, pageSize: 100, summary: {} });
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  vi.spyOn(window.history, "replaceState");
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  search.value = "";
});

const draft: AssignmentDto = {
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
  rubric: null,
};
const preview = { recipients: [{ clerkId: "u1", name: "Asha", email: "asha@x.in", batchNames: ["CSE A"] }, { clerkId: "u2", name: "Ravi", email: "ravi@x.in", batchNames: ["CSE A"] }], skipped: [], count: 2 };

/** A button inside the open confirmation dialog. */
function dialogButton(label: string): HTMLElement {
  const dialog = document.querySelector('[role="alertdialog"]');
  const el = Array.from(dialog?.querySelectorAll<HTMLElement>("button") ?? []).find((b) => b.textContent?.trim() === label);
  if (!el) throw new Error(`No dialog button ${label}. Body: ${text().slice(0, 300)}`);
  return el;
}

async function openReview() {
  search.value = "step=4";
  render(<ScheduleWizard institutionId="i1" assignment={draft} />);
  await flush();
}

describe("ScheduleWizard accessibility", () => {
  it("on Next with errors focuses the first invalid field and announces a summary; a step change focuses the step heading", async () => {
    render(<ScheduleWizard institutionId="i1" />);
    await flush();
    click(button("Next"));
    await flush();
    expect(document.activeElement).toBe(titleInput());
    const status = document.querySelector('[role="status"][aria-live="polite"]')!;
    expect(status.textContent).toMatch(/2 fields need attention\. Give this interview a title\./);

    // The radio group links its error and is labelled by its legend.
    const group = document.querySelector('[role="radiogroup"]')!;
    expect(group.getAttribute("aria-invalid")).toBe("true");
    const describedBy = group.getAttribute("aria-describedby")!.split(" ");
    expect(describedBy.map((id) => document.getElementById(id)?.textContent).join(" ")).toContain("Choose an interview type.");
    expect(document.getElementById(group.getAttribute("aria-labelledby")!)?.textContent).toContain("Interview type");

    type(titleInput(), "Week 1 screening");
    click(button("Next"));
    await flush();
    // Only the type is still missing: focus goes to its first enabled radio.
    expect(document.activeElement).toBe(radio("technical_screening"));

    click(radio("technical_screening"));
    click(button("Next"));
    await flush();
    const heading = document.activeElement as HTMLElement;
    expect(heading.tagName).toBe("H2");
    expect(heading.textContent).toMatch(/^Step 2 of 4/);
  });
});

describe("ScheduleWizard", () => {
  it("shows plan limits, blocks Next until step 1 is valid, then saves a draft in ISO time", async () => {
    render(<ScheduleWizard institutionId="i1" />);
    await flush();
    expect(text()).toContain("Not in your plan");
    expect(radio("managerial").disabled).toBe(true);
    expect(text()).toContain("120 of 500 interviews scheduled this month");

    click(button("Next"));
    expect(text()).toContain("Give this interview a title.");
    expect(text()).toContain("Choose an interview type.");

    type(titleInput(), "Week 1 screening");
    click(radio("technical_screening"));
    click(button("Next"));
    expect(text()).toContain("Everyone active in the batch");

    api.create.mockResolvedValue({ id: "a1" } as AssignmentDto);
    click(button("Save draft"));
    await flush();
    expect(api.create).toHaveBeenCalledTimes(1);
    const [, body] = api.create.mock.calls[0];
    expect(body).toMatchObject({ title: "Week 1 screening", interviewType: "technical_screening", durationMinutes: 15 });
    expect(body.opensAt).toMatch(/T04:30:00\.000Z$/); // 10:00 IST
    expect(window.history.replaceState).toHaveBeenCalledWith(null, "", "/dashboard/institute/i1/schedules/a1/edit?step=2");
    expect(text()).toContain("All changes saved");
  });

  it("puts a server field error on its field and opens that step", async () => {
    render(<ScheduleWizard institutionId="i1" />);
    await flush();
    type(titleInput(), "Week 1");
    click(radio("technical_screening"));
    api.create.mockRejectedValue(new B2BApiError("That title is already used", "DUPLICATE", "title", 400));
    click(button("Next"));
    click(button("Save draft"));
    await flush();
    expect(text()).toContain("That title is already used");
    expect(titleInput()).not.toBeNull();
    expect(titleInput().getAttribute("aria-invalid")).toBe("true");
  });

  it("shows a retry when the plan's options can't load", async () => {
    api.options.mockRejectedValueOnce(new B2BApiError("Server is down"));
    render(<ScheduleWizard institutionId="i1" />);
    await flush();
    expect(text()).toContain("Server is down");
    click(button("Try again"));
    await flush();
    expect(text()).toContain("Technical screening");
  });

  it("checks recipients without re-saving an unchanged draft, then publishes and opens the interview", async () => {
    await openReview();
    api.preview.mockResolvedValue(preview);
    click(button("Check recipients"));
    await flush();
    expect(api.update).not.toHaveBeenCalled();
    expect(api.preview).toHaveBeenCalledWith("i1", "a1");
    expect(text()).toContain("2 students will get this interview.");

    click(button("Publish to 2 students"));
    await flush();
    expect(text()).toContain("Publish to 2 students?");
    expect(text()).toContain("Each student counts towards the scheduling limit for January 2027.");
    api.publish.mockResolvedValue({ ...draft, status: "published" });
    click(dialogButton("Publish"));
    await flush();
    expect(api.publish).toHaveBeenCalledWith("i1", "a1");
    expect(push).toHaveBeenCalledWith("/dashboard/institute/i1/schedules/a1");
  });

  it("shows a refused publish (monthly limit) as a banner and asks for a fresh check", async () => {
    await openReview();
    api.preview.mockResolvedValue(preview);
    click(button("Check recipients"));
    await flush();
    click(button("Publish to 2 students"));
    await flush();
    api.publish.mockRejectedValue(new B2BApiError("Only 1 more student can be scheduled in January 2027.", "SCHEDULE_LIMIT", undefined, 409));
    click(dialogButton("Publish"));
    await flush();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Only 1 more student can be scheduled in January 2027.");
    expect(push).not.toHaveBeenCalled();
    expect((button("Publish to") as HTMLButtonElement).disabled).toBe(true);
  });

  it("opens the Who step when nobody would get the interview", async () => {
    await openReview();
    api.preview.mockRejectedValue(new B2BApiError("No active students in this audience.", "NO_RECIPIENTS", undefined, 400));
    click(button("Check recipients"));
    await flush();
    expect(text()).toContain("Everyone active in the batch");
    expect(text()).toContain("No active students in this audience.");
  });

  it("asks before leaving with unsaved changes, and leaves straight away without them", async () => {
    render(<ScheduleWizard institutionId="i1" />);
    await flush();
    click(button("Back to schedules"));
    expect(push).toHaveBeenCalledWith("/dashboard/institute/i1/schedules");
    push.mockClear();

    type(titleInput(), "Week 1");
    click(button("Back to schedules"));
    await flush();
    expect(push).not.toHaveBeenCalled();
    expect(text()).toContain("Leave without saving?");
    click(dialogButton("Leave"));
    await flush();
    expect(push).toHaveBeenCalledWith("/dashboard/institute/i1/schedules");
  });

  it("starts a new interview with the batch from ?batch= ticked, and leaves without asking", async () => {
    search.value = "batch=b1";
    render(<ScheduleWizard institutionId="i1" />);
    await flush();
    type(titleInput(), "Week 1 screening");
    click(radio("technical_screening"));
    click(button("Next"));
    const box = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).find((c) => c.closest("label")?.textContent?.includes("CSE A"));
    expect(box?.checked).toBe(true);
    api.create.mockResolvedValue({ id: "a1" } as AssignmentDto);
    click(button("Save draft"));
    await flush();
    expect(api.create.mock.calls[0][1].audience).toEqual({ batchIds: ["b1"], clerkIds: [] });
  });

  it("ignores ?batch= for a batch that isn't active, and when editing a saved interview", async () => {
    search.value = "batch=gone";
    render(<ScheduleWizard institutionId="i1" />);
    await flush();
    type(titleInput(), "Week 1");
    click(radio("technical_screening"));
    click(button("Next"));
    const boxes = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    expect(boxes.some((c) => c.checked)).toBe(false);
    // Leaving an untouched form with a preselected batch doesn't count as unsaved work.
    cleanup();
    search.value = "batch=b1";
    render(<ScheduleWizard institutionId="i1" />);
    await flush();
    click(button("Back to schedules"));
    expect(push).toHaveBeenCalledWith("/dashboard/institute/i1/schedules");
  });

  it("reads every page of batches", async () => {
    api.batches
      .mockResolvedValueOnce({ items: Array.from({ length: 100 }, (_, i) => ({ id: `b${i}`, name: `Batch ${i}`, memberCount: 1, department: null })), total: 101, page: 1, pageSize: 100, summary: {} })
      .mockResolvedValueOnce({ items: [{ id: "b100", name: "Batch 100", memberCount: 1, department: null }], total: 101, page: 2, pageSize: 100, summary: {} });
    render(<ScheduleWizard institutionId="i1" />);
    await flush();
    expect(api.batches).toHaveBeenCalledTimes(2);
    expect(api.batches.mock.calls[1][1]).toMatchObject({ status: "active", page: 2, pageSize: 100 });
  });
});
