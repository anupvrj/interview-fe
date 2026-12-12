/** Pure display helpers for the scheduling pages (badges, labels, filters in the URL). */
import type { AssignmentListItem, AssignmentPreviewDto, AssignmentStatus, AssignmentStudentRow, InterviewTypeKey, ScheduleDisplayStatus } from "@/lib/b2b/api";

export type Badge = { status: string; label: string };

/** Drafts and cancelled ones show their status; published ones show where the window is. */
export function assignmentBadge(item: Pick<AssignmentListItem, "status" | "windowState">): Badge {
  if (item.status === "draft") return { status: "draft", label: "Draft" };
  if (item.status === "cancelled") return { status: "cancelled", label: "Cancelled" };
  if (item.windowState === "open") return { status: "available", label: "Open now" };
  if (item.windowState === "upcoming") return { status: "scheduled", label: "Upcoming" };
  return { status: "archived", label: "Closed" };
}

const STUDENT_LABEL: Record<ScheduleDisplayStatus, string> = {
  upcoming: "Not open yet",
  available: "Not started",
  in_progress: "In progress",
  completed: "Completed",
  missed: "Missed",
  cancelled: "Cancelled",
};
const STUDENT_TONE: Record<ScheduleDisplayStatus, string> = {
  upcoming: "scheduled",
  available: "available",
  in_progress: "in_progress",
  completed: "completed",
  missed: "missed",
  cancelled: "cancelled",
};

export function studentBadge(status: ScheduleDisplayStatus): Badge {
  return { status: STUDENT_TONE[status], label: STUDENT_LABEL[status] };
}

export const STUDENT_STATUS_ORDER: ScheduleDisplayStatus[] = ["available", "upcoming", "in_progress", "completed", "missed", "cancelled"];

export const SKIP_REASON_LABEL: Record<AssignmentPreviewDto["skipped"][number]["reason"], string> = {
  suspended: "Suspended",
  not_a_student: "Not a student of your institute",
  duplicate: "Listed twice (counted once)",
};

export const LANGUAGE_LABEL: Record<"en" | "hi", string> = { en: "English", hi: "Hindi" };

export const STATUS_FILTER_OPTIONS: { value: AssignmentStatus | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "draft", label: "Drafts" },
  { value: "published", label: "Published" },
  { value: "cancelled", label: "Cancelled" },
];

/** "3 of 40 done" plus the parts, for the progress cell. */
export function progressParts(counts: AssignmentListItem["counts"]): { done: number; total: number; percent: number } {
  const total = counts.completed + counts.inProgress + counts.missed + counts.pending;
  return { done: counts.completed, total, percent: total ? Math.round((counts.completed / total) * 100) : 0 };
}

/** List filters as they live in the URL. */
export type AssignmentFilters = { status: AssignmentStatus | "all"; type: string; batch: string; from: string; to: string; q: string; page: number };

const STATUSES = new Set(["all", "draft", "published", "cancelled"]);

export function readAssignmentFilters(params: Pick<URLSearchParams, "get">): AssignmentFilters {
  const status = params.get("status") ?? "all";
  return {
    status: (STATUSES.has(status) ? status : "all") as AssignmentFilters["status"],
    type: params.get("type") ?? "",
    batch: params.get("batch") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    q: params.get("q") ?? "",
    page: Math.max(1, Number(params.get("page") ?? 1) || 1),
  };
}

export function hasActiveFilters(f: AssignmentFilters): boolean {
  return f.status !== "all" || !!f.type || !!f.batch || !!f.from || !!f.to || !!f.q;
}

/**
 * Staff report link for a student's row, or null. System design sessions have no staff report page yet
 * (their id is not an interview id), so they get no link.
 */
export function reportHref(base: string, interviewType: InterviewTypeKey, row: Pick<AssignmentStudentRow, "clerkId" | "interviewId">): string | null {
  if (!row.interviewId || interviewType === "system_design") return null;
  return `${base}/candidates/${encodeURIComponent(row.clerkId)}/reports/${encodeURIComponent(row.interviewId)}`;
}

/**
 * Earlier batch runs without the rows that scheduled interviews created. Those rows are grouped
 * under `scheduleGroupId = assignment id`, so they would show up twice and link to the old run page.
 */
export function withoutAssignmentRuns<T extends { scheduleGroupId: string | null }>(runs: T[], assignmentIds: Iterable<string>): T[] {
  const ids = new Set(assignmentIds);
  return runs.filter((r) => !r.scheduleGroupId || !ids.has(r.scheduleGroupId));
}
