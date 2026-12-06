// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { cleanup, render } from "@/test-utils/render";
import type { CandidateInterviewSchedule } from "@/lib/api";

const push = vi.fn();
const invalidate = vi.fn(async () => undefined);
const start = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/hooks/useDashboardInvalidation", () => ({ useDashboardInvalidation: () => ({ invalidate }) }));
vi.mock("@/lib/api", () => ({ interviewScheduleApi: { start: (id: string) => start(id) } }));

const { PracticeLimitNotice } = await import("../PracticeLimitNotice");
const { ScheduledInterviewList } = await import("../ScheduledInterviewList");

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

function row(over: Partial<CandidateInterviewSchedule>): CandidateInterviewSchedule {
  return { _id: "s1", scheduledAt: "2026-12-03T10:00:00.000Z", role: "Frontend Developer", status: "scheduled", opensAt: "2026-12-01T04:30:00.000Z", closesAt: "2026-12-06T12:30:00.000Z", ...over };
}

describe("PracticeLimitNotice", () => {
  it("shows the reason, the usage and when practice opens again", () => {
    const { container } = render(
      <PracticeLimitNotice timeZone="Asia/Kolkata" notice={{ reason: "SELF_PRACTICE_LIMIT", label: "Coding round", window: "week", limit: 2, used: 2, resetsAt: "2026-11-29T18:30:00.000Z" }} />,
    );
    const box = container.querySelector('[role="status"]')!;
    expect(box.textContent).toContain("Practice limit reached");
    expect(box.textContent).toContain("2 of 2 used");
    expect(box.textContent).toContain("You can practise again on Mon 30 Nov.");
  });
});

describe("ScheduledInterviewList", () => {
  const list = [
    row({ _id: "open", title: "Mock round 1", displayStatus: "available", interviewTypeLabel: "Technical Screening", durationMinutes: 30 }),
    row({ _id: "going", title: "Coding check", displayStatus: "in_progress", roundType: "coding_practice" }),
    row({ _id: "soon", displayStatus: "upcoming" }),
    row({ _id: "done", title: "Old round", displayStatus: "completed" }),
  ];

  it("shows a status badge on every row and buttons only where the student can act", () => {
    const { container } = render(<ScheduledInterviewList schedules={list} />);
    const buttons = [...container.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));
    expect(buttons).toEqual(["Continue: Coding check", "Start interview: Mock round 1"]);
    expect(container.textContent).toContain("Technical Screening · 30 min");
    expect(container.textContent).toContain("Upcoming");
    expect(container.textContent).toContain("Recent");
    expect(container.textContent).toContain("Completed");
  });

  it("opens the interview after a start", async () => {
    start.mockResolvedValue({ roundType: "ai_mock", interviewId: "iv1" });
    const { container } = render(<ScheduledInterviewList schedules={[list[0]]} />);
    await act(async () => container.querySelector("button")!.click());
    await flush();
    expect(start).toHaveBeenCalledWith("open");
    expect(push).toHaveBeenCalledWith("/interview/iv1/realtime");
  });

  it("shows a plain inline error instead of an alert when the window has closed", async () => {
    start.mockRejectedValue({ response: { data: { code: "WINDOW_CLOSED", message: "x" } } });
    const { container } = render(<ScheduledInterviewList schedules={[list[0]]} />);
    await act(async () => container.querySelector("button")!.click());
    await flush();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("The window for this interview has closed, so it can't be started now.");
    expect(invalidate).toHaveBeenCalledWith(["interviewSchedules"]);
    expect(push).not.toHaveBeenCalled();
  });
});
