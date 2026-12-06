/** Where a records row can go (pure). */
import type { AnalyticsRecordsDto } from "@/lib/b2b/api";
import { studentResultHref } from "@/components/b2b/results/display";
import { practiceReportHref } from "@/components/b2b/student-profile/display";

export type RecordRow = AnalyticsRecordsDto["rows"][number];
export type RecordLink = { label: string; href: string };

export const profileHref = (base: string, clerkId: string) => `${base}/candidates/${encodeURIComponent(clerkId)}`;

/**
 * - Scheduled interview: the student's result once completed, otherwise the schedule.
 * - Practice interview: the staff report once completed (system design has no staff report page).
 * - Resume: the resumes tab of the student's profile.
 */
export function recordLink(row: RecordRow, kind: AnalyticsRecordsDto["kind"], base: string): RecordLink | null {
  if (kind === "resumes") return { label: "View resumes", href: `${profileHref(base, row.clerkId)}?tab=resumes` };
  if (kind === "students") return null;
  if (row.assignmentId) {
    return row.status === "completed"
      ? { label: "View result", href: studentResultHref(base, row.assignmentId, row.clerkId) }
      : { label: "Open interview", href: `${base}/schedules/${encodeURIComponent(row.assignmentId)}` };
  }
  if (row.interviewId && row.status === "completed" && row.interviewType !== "system_design") {
    return { label: "View report", href: practiceReportHref(base, row.clerkId, row.interviewId, { name: row.name, email: row.email }) };
  }
  return null;
}
