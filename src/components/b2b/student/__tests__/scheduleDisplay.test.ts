import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CandidateInterviewSchedule } from "@/lib/api";
import {
  groupSchedules,
  isWindowError,
  scheduleAction,
  scheduleDisplayStatus,
  scheduleDurationText,
  scheduleStartErrorMessage,
  scheduleTitle,
  scheduleTypeLabel,
  scheduleWindow,
  scheduleWindowText,
  visibleScheduleCount,
} from "../scheduleDisplay";

const NOW = new Date("2026-12-03T06:00:00.000Z");

function row(over: Partial<CandidateInterviewSchedule> = {}): CandidateInterviewSchedule {
  return { _id: "s1", scheduledAt: "2026-12-03T10:00:00.000Z", role: "Frontend Developer", status: "scheduled", ...over };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("scheduleDisplayStatus", () => {
  it("uses the server's display status when sent", () => {
    expect(scheduleDisplayStatus(row({ displayStatus: "missed" }))).toBe("missed");
  });

  it("works it out for old rows (open from 24 hours before the slot until expiresAt)", () => {
    expect(scheduleDisplayStatus(row())).toBe("available");
    expect(scheduleDisplayStatus(row({ scheduledAt: "2026-12-05T10:00:00.000Z" }))).toBe("upcoming");
    expect(scheduleDisplayStatus(row({ scheduledAt: "2026-12-01T10:00:00.000Z", expiresAt: "2026-12-02T10:00:00.000Z" }))).toBe("missed");
    expect(scheduleDisplayStatus(row({ status: "started" }))).toBe("in_progress");
    expect(scheduleDisplayStatus(row({ status: "cancelled" }))).toBe("cancelled");
    expect(scheduleDisplayStatus(row({ status: "completed" }))).toBe("completed");
  });

  it("works it out from opensAt/closesAt when the row has them, so badge and window text agree", () => {
    const closed = row({ opensAt: "2026-12-01T04:30:00.000Z", closesAt: "2026-12-02T12:30:00.000Z", expiresAt: "2026-12-09T00:00:00.000Z" });
    expect(scheduleDisplayStatus(closed)).toBe("missed");
    expect(scheduleDisplayStatus(row({ opensAt: "2026-12-04T04:30:00.000Z", scheduledAt: "2026-12-01T10:00:00.000Z" }))).toBe("upcoming");
    expect(scheduleDisplayStatus(row({ opensAt: "2026-12-01T04:30:00.000Z", closesAt: null, expiresAt: "2026-12-02T00:00:00.000Z" }))).toBe("available");
  });
});

describe("row text", () => {
  it("prefers the title, then the role", () => {
    expect(scheduleTitle(row({ title: "  Mock round 1 " }))).toBe("Mock round 1");
    expect(scheduleTitle(row({ title: null }))).toBe("Frontend Developer");
    expect(scheduleTitle(row({ title: "", role: "" }))).toBe("Scheduled interview");
  });

  it("labels the type and length, old or new", () => {
    expect(scheduleTypeLabel(row({ interviewTypeLabel: "Technical Screening" }))).toBe("Technical Screening");
    expect(scheduleTypeLabel(row({ roundType: "coding_practice" }))).toBe("Coding round");
    expect(scheduleTypeLabel(row())).toBe("AI mock interview");
    expect(scheduleDurationText(row({ durationMinutes: 45, interviewDuration: 30 }))).toBe("45 min");
    expect(scheduleDurationText(row({ interviewDuration: 15 }))).toBe("15 min");
    expect(scheduleDurationText(row())).toBeNull();
  });

  it("writes the window from opensAt/closesAt", () => {
    const s = row({ opensAt: "2026-11-30T04:30:00.000Z", closesAt: "2026-12-06T12:30:00.000Z" });
    expect(scheduleWindowText(s, "Asia/Kolkata")).toBe("Opens Mon 30 Nov, 10:00 · Closes Sun 6 Dec, 18:00 GMT+5:30");
  });

  it("falls back to the old window, and leaves out a missing close", () => {
    const s = row({ scheduledAt: "2026-12-01T04:30:00.000Z", expiresAt: "2026-12-02T12:30:00.000Z" });
    expect(scheduleWindow(s).opensAt.toISOString()).toBe("2026-11-30T04:30:00.000Z");
    expect(scheduleWindowText(s, "Asia/Kolkata")).toBe("Opens Mon 30 Nov, 10:00 · Closes Wed 2 Dec, 18:00 GMT+5:30");
    expect(scheduleWindowText(row({ scheduledAt: "2026-12-01T04:30:00.000Z" }), "Asia/Kolkata")).toBe("Opens Mon 30 Nov, 10:00 GMT+5:30");
    expect(scheduleWindowText(row({ opensAt: "2026-11-30T04:30:00.000Z", closesAt: null, expiresAt: "2026-12-02T12:30:00.000Z" }), "Asia/Kolkata")).toBe("Opens Mon 30 Nov, 10:00 GMT+5:30");
  });
});

describe("scheduleAction", () => {
  it("offers Start only when open and Continue when started", () => {
    expect(scheduleAction("available")).toBe("start");
    expect(scheduleAction("in_progress")).toBe("continue");
    for (const s of ["upcoming", "completed", "missed", "cancelled"] as const) expect(scheduleAction(s)).toBeNull();
  });
});

describe("groupSchedules", () => {
  it("puts rows to act on first and recent ones after, without cancelled rows", () => {
    const list = [
      row({ _id: "later", displayStatus: "upcoming", opensAt: "2026-12-10T00:00:00.000Z" }),
      row({ _id: "soon", displayStatus: "upcoming", opensAt: "2026-12-04T00:00:00.000Z" }),
      row({ _id: "open", displayStatus: "available", opensAt: "2026-12-01T00:00:00.000Z" }),
      row({ _id: "going", displayStatus: "in_progress", opensAt: "2026-11-20T00:00:00.000Z" }),
      row({ _id: "old-miss", displayStatus: "missed", opensAt: "2026-11-20T00:00:00.000Z" }),
      row({ _id: "done", displayStatus: "completed", opensAt: "2026-11-25T00:00:00.000Z" }),
      row({ _id: "gone", displayStatus: "cancelled" }),
    ];
    const { active, recent } = groupSchedules(list);
    expect(active.map((r) => r.schedule._id)).toEqual(["going", "open", "soon", "later"]);
    expect(recent.map((r) => r.schedule._id)).toEqual(["done", "old-miss"]);
    expect(visibleScheduleCount(list)).toBe(6);
  });
});

describe("start errors", () => {
  const apiError = (code: string, message = "server says no") => ({ response: { status: 400, data: { success: false, code, message } } });

  it("maps window codes to plain messages", () => {
    expect(scheduleStartErrorMessage(apiError("NOT_OPEN_YET"))).toBe("This interview hasn't opened yet. You can start it once the window opens.");
    expect(scheduleStartErrorMessage(apiError("WINDOW_CLOSED"))).toBe("The window for this interview has closed, so it can't be started now.");
    expect(isWindowError(apiError("WINDOW_CLOSED"))).toBe(true);
    expect(isWindowError(apiError("OTHER"))).toBe(false);
  });

  it("uses the server message, then the error message, then a general one", () => {
    expect(scheduleStartErrorMessage(apiError("RESUME_REQUIRED", "Add a resume first."))).toBe("Add a resume first.");
    expect(scheduleStartErrorMessage(new Error("We couldn't open this interview."))).toBe("We couldn't open this interview.");
    expect(scheduleStartErrorMessage({ response: { data: {} } })).toMatch(/couldn't start this interview/);
    expect(scheduleStartErrorMessage(null)).toMatch(/couldn't start this interview/);
  });
});
