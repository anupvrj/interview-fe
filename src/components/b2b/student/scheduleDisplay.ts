/** Pure helpers for showing a student's scheduled interviews. */
import type { CandidateInterviewSchedule } from "@/lib/api";
import type { ScheduleDisplayStatus } from "@/lib/b2b/api";
import { instituteScheduleRoundLabel } from "@/lib/institute-schedule-round";
import { formatShortDateTime } from "./dates";

/** Old rows open 24 hours before the slot (same rule as the server). */
const LEGACY_OPEN_BEFORE_MS = 24 * 60 * 60 * 1000;

/**
 * The server's display status, or one worked out for older servers from the same window the row
 * shows (so the badge and the "Opens … · Closes …" text always agree).
 */
export function scheduleDisplayStatus(s: CandidateInterviewSchedule, now: Date = new Date()): ScheduleDisplayStatus {
  if (s.displayStatus) return s.displayStatus;
  if (s.status === "started") return "in_progress";
  if (s.status !== "scheduled") return s.status;
  const { opensAt, closesAt } = scheduleWindow(s);
  if (now < opensAt) return "upcoming";
  if (closesAt && now > closesAt) return "missed";
  return "available";
}

export function scheduleTitle(s: CandidateInterviewSchedule): string {
  return s.title?.trim() || s.role?.trim() || "Scheduled interview";
}

export function scheduleTypeLabel(s: CandidateInterviewSchedule): string {
  return s.interviewTypeLabel?.trim() || instituteScheduleRoundLabel(s.roundType);
}

/** "30 min", or null when the row has no length. */
export function scheduleDurationText(s: CandidateInterviewSchedule): string | null {
  const minutes = s.durationMinutes ?? s.interviewDuration;
  return minutes ? `${minutes} min` : null;
}

/** When the student can start: opensAt/closesAt, or the old rule (24 hours before the slot until expiresAt). */
export function scheduleWindow(s: CandidateInterviewSchedule): { opensAt: Date; closesAt: Date | null } {
  const opensAt = s.opensAt ? new Date(s.opensAt) : new Date(new Date(s.scheduledAt).getTime() - LEGACY_OPEN_BEFORE_MS);
  const close = s.closesAt !== undefined ? s.closesAt : s.expiresAt;
  return { opensAt, closesAt: close ? new Date(close) : null };
}

/**
 * "Opens Mon 1 Dec, 10:00 · Closes Sun 7 Dec, 18:00 GMT+5:30": in the given timezone (the browser's when
 * none), with the timezone name at the end so the time can't be misread.
 */
export function scheduleWindowText(s: CandidateInterviewSchedule, timeZone?: string): string {
  const { opensAt, closesAt } = scheduleWindow(s);
  if (!closesAt) return `Opens ${formatShortDateTime(opensAt, timeZone, { withZone: true })}`;
  return `Opens ${formatShortDateTime(opensAt, timeZone)} · Closes ${formatShortDateTime(closesAt, timeZone, { withZone: true })}`;
}

/** The button a row shows: Start when open, Continue when already started, none otherwise. */
export function scheduleAction(status: ScheduleDisplayStatus): "start" | "continue" | null {
  if (status === "available") return "start";
  if (status === "in_progress") return "continue";
  return null;
}

const ACTIVE: ScheduleDisplayStatus[] = ["in_progress", "available", "upcoming"];
const RECENT: ScheduleDisplayStatus[] = ["completed", "missed"];

export type ScheduleRow = { schedule: CandidateInterviewSchedule; status: ScheduleDisplayStatus };

/**
 * Splits the list into rows to act on (in progress, open, then upcoming; soonest first) and recent
 * finished or missed ones (newest first). Cancelled rows are left out.
 */
export function groupSchedules(list: CandidateInterviewSchedule[]): { active: ScheduleRow[]; recent: ScheduleRow[] } {
  const rows = list.map((schedule) => ({ schedule, status: scheduleDisplayStatus(schedule) }));
  const opens = (r: ScheduleRow) => scheduleWindow(r.schedule).opensAt.getTime();
  const active = rows
    .filter((r) => ACTIVE.includes(r.status))
    .sort((a, b) => ACTIVE.indexOf(a.status) - ACTIVE.indexOf(b.status) || opens(a) - opens(b));
  const recent = rows.filter((r) => RECENT.includes(r.status)).sort((a, b) => opens(b) - opens(a));
  return { active, recent };
}

/** How many rows the student list shows (cancelled ones are left out). */
export function visibleScheduleCount(list: CandidateInterviewSchedule[]): number {
  const { active, recent } = groupSchedules(list);
  return active.length + recent.length;
}

const START_ERRORS: Record<string, string> = {
  NOT_OPEN_YET: "This interview hasn't opened yet. You can start it once the window opens.",
  WINDOW_CLOSED: "The window for this interview has closed, so it can't be started now.",
};

/** Plain message for a failed start: known codes first, then the server's message, then a general one. */
export function scheduleStartErrorMessage(err: unknown): string {
  const data = (err as { response?: { data?: { code?: unknown; message?: unknown } } } | null)?.response?.data;
  const code = typeof data?.code === "string" ? data.code : undefined;
  if (code && START_ERRORS[code]) return START_ERRORS[code];
  if (typeof data?.message === "string" && data.message.trim()) return data.message;
  if (!data && err instanceof Error && err.message) return err.message;
  return "We couldn't start this interview. Check that you have a saved resume, then try again.";
}

/** True when a failed start means the row's status changed on the server (refresh the list). */
export function isWindowError(err: unknown): boolean {
  const code = (err as { response?: { data?: { code?: unknown } } } | null)?.response?.data?.code;
  return code === "NOT_OPEN_YET" || code === "WINDOW_CLOSED";
}
