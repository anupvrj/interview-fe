/** Pure display helpers for the staff student page (Phase 9): dates in the institute timezone, badges, links. */
import { WINDOW_LABELS, type StudentInterviewStatus, type StudentProfileDto } from "@/lib/b2b/api";
import { studentResultHref } from "@/components/b2b/results/display";
import { studentBadge, type Badge } from "@/components/b2b/schedule/display";
import { formatShortDate } from "@/components/b2b/student/dates";

export type ProfileInterview = StudentProfileDto["interviews"][number];
export type ProfileTimelineItem = StudentProfileDto["timeline"][number];
export type ProfilePractice = StudentProfileDto["usage"]["practice"][number];
export type ProfileResumeUsage = StudentProfileDto["usage"]["resumes"];

function formatter(options: Intl.DateTimeFormatOptions, timeZone: string): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat("en-IN", { ...options, timeZone });
  } catch {
    // Unknown timezone name from the server: fall back to the browser's own.
    return new Intl.DateTimeFormat("en-IN", options);
  }
}

function valid(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "20 Nov 2026", or "—". */
export function formatDate(iso: string | null | undefined, timeZone: string): string {
  const d = valid(iso);
  return d ? formatter({ day: "numeric", month: "short", year: "numeric" }, timeZone).format(d) : "—";
}

/** "15:30" (24-hour clock). */
export function formatTime(iso: string, timeZone: string): string {
  const d = valid(iso);
  return d ? formatter({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, timeZone).format(d) : "";
}

/** "Fri, 20 Nov 2026": a day heading on the timeline. */
function formatDayHeading(iso: string, timeZone: string): string {
  const d = valid(iso);
  return d ? formatter({ weekday: "short", day: "numeric", month: "short", year: "numeric" }, timeZone).format(d) : "—";
}

/** The calendar day (YYYY-MM-DD) of a moment in the institute timezone. */
export function dayKey(iso: string, timeZone: string): string {
  const d = valid(iso);
  if (!d) return "";
  const parts = Object.fromEntries(formatter({ year: "numeric", month: "2-digit", day: "2-digit" }, timeZone).formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** "20 Nov" (or "20 Nov 2026" with the year) for a YYYY-MM-DD day that is already in the institute timezone. */
export function trendDayLabel(day: string, withYear = false): string {
  const d = valid(`${day}T12:00:00.000Z`);
  return d ? formatter({ day: "numeric", month: "short", ...(withYear ? { year: "numeric" as const } : {}) }, "UTC").format(d) : day;
}

/** Staff resume preview on the older reports page; `?resume=` opens that resume's preview there. */
export function resumePreviewHref(base: string, clerkId: string, resumeId: string, who?: { name: string; email: string }): string {
  const qs = new URLSearchParams({ ...(who?.name && { name: who.name }), ...(who?.email && { email: who.email }), resume: resumeId }).toString();
  return `${base}/candidates/${encodeURIComponent(clerkId)}/reports?${qs}`;
}

/** Timeline items (newest first) grouped by day in the institute timezone, order kept. */
export function groupByDay(items: ProfileTimelineItem[], timeZone: string): { key: string; label: string; items: ProfileTimelineItem[] }[] {
  const groups: { key: string; label: string; items: ProfileTimelineItem[] }[] = [];
  for (const item of items) {
    const key = dayKey(item.at, timeZone);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(item);
    else groups.push({ key, label: formatDayHeading(item.at, timeZone), items: [item] });
  }
  return groups;
}

/** Scheduled rows use the scheduling labels; a practice round left unfinished says so. */
export function interviewBadge(status: StudentInterviewStatus): Badge {
  if (status === "abandoned") return { status: "inactive", label: "Not finished" };
  return studentBadge(status);
}

export const KIND_LABEL: Record<ProfileInterview["kind"], string> = { scheduled: "Scheduled", practice: "Practice" };

export type ProfileLink = { label: string; href: string };

/** Report page on the older staff screen, keeping the name and email for its heading. */
export function practiceReportHref(base: string, clerkId: string, interviewId: string, who?: { name: string; email: string }): string {
  const qs = who ? new URLSearchParams({ ...(who.name && { name: who.name }), ...(who.email && { email: who.email }) }).toString() : "";
  return `${base}/candidates/${encodeURIComponent(clerkId)}/reports/${encodeURIComponent(interviewId)}${qs ? `?${qs}` : ""}`;
}

/**
 * Where a row can go.
 * - Scheduled: the student's result once completed, and always the scheduled interview itself.
 * - Practice: the report once completed (system design sessions have no staff report page yet).
 */
export function interviewLinks(row: ProfileInterview, base: string, clerkId: string, who?: { name: string; email: string }): ProfileLink[] {
  if (row.kind === "scheduled") {
    if (!row.assignmentId) return [];
    const open = { label: "Open interview", href: `${base}/schedules/${encodeURIComponent(row.assignmentId)}` };
    return row.status === "completed" ? [{ label: "View result", href: studentResultHref(base, row.assignmentId, clerkId) }, open] : [open];
  }
  if (row.status !== "completed" || !row.interviewId || row.interviewType === "system_design") return [];
  return [{ label: "View report", href: practiceReportHref(base, clerkId, row.interviewId, who) }];
}

/** Link for a timeline event, when it points at something staff can open. */
export function timelineHref(item: ProfileTimelineItem, base: string, clerkId: string, who?: { name: string; email: string }): string | null {
  if (item.assignmentId) {
    return item.type === "interview_completed" ? studentResultHref(base, item.assignmentId, clerkId) : `${base}/schedules/${encodeURIComponent(item.assignmentId)}`;
  }
  if (item.type === "practice_completed" && item.interviewId) return practiceReportHref(base, clerkId, item.interviewId, who);
  return null;
}

const REASON_TEXT: Record<string, string> = {
  SELF_PRACTICE_OFF: "Self-practice is switched off",
  TYPE_DISABLED: "Not in the institute plan",
  SELF_PRACTICE_LIMIT: "Limit reached",
};

/** One plain line for a practice type: "1 of 3 used per week · 2 left · resets Mon 1 Dec", "Limit reached · resets Mon 1 Dec". */
export function practiceLine(p: ProfilePractice, timeZone: string): string {
  if (!p.enabled) return REASON_TEXT.TYPE_DISABLED;
  if (!p.allowed) {
    const why = (p.reason && REASON_TEXT[p.reason]) || REASON_TEXT.SELF_PRACTICE_LIMIT;
    const reset = p.resetsAt ? formatShortDate(p.resetsAt, timeZone) : "";
    return reset ? `${why} · resets ${reset}` : why;
  }
  if (p.limit == null || p.window === "unlimited") return `${p.used} used · no limit`;
  const left = p.remaining ?? Math.max(p.limit - p.used, 0);
  const reset = p.resetsAt ? ` · resets ${formatShortDate(p.resetsAt, timeZone)}` : "";
  return `${p.used} of ${p.limit} used ${WINDOW_LABELS[p.window]} · ${left} left${reset}`;
}

/** "2 of 3 used · 1 left", "4 made · no limit", "Resume builder is off". */
export function resumeLine(r: ProfileResumeUsage): string {
  if (!r.enabled) return "Resume builder is off for this institute";
  if (r.limit == null) return `${r.used} made · no limit`;
  return `${r.used} of ${r.limit} used · ${r.remaining ?? Math.max(r.limit - r.used, 0)} left`;
}

/** "Joined 20 Nov 2026" or "Invited 18 Nov 2026 · hasn't joined yet". */
export function joinedLine(s: StudentProfileDto["student"], timeZone: string): string {
  if (s.activatedAt) return `Joined ${formatDate(s.activatedAt, timeZone)}`;
  if (s.invitedAt) return `Invited ${formatDate(s.invitedAt, timeZone)} · hasn't joined yet`;
  return "";
}
