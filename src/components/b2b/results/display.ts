/** Pure display helpers for institute results (Phase 8): badges, sorting, score text. */
import { COVERAGE_LABELS, type AssessmentRowStatus, type AssignmentResultsDto, type CoverageStatus } from "@/lib/b2b/api";
import type { Badge } from "@/components/b2b/schedule/display";

/** StatusBadge keys that carry the right tone (covered = success … not applicable = muted). */
const COVERAGE_TONE: Record<CoverageStatus, string> = {
  covered: "completed",
  partial: "in_progress",
  not_covered: "failed",
  not_asked: "pending",
  insufficient_evidence: "inactive",
  not_applicable: "archived",
};

export function coverageBadge(status: CoverageStatus): Badge {
  return { status: COVERAGE_TONE[status], label: COVERAGE_LABELS[status] };
}

/** Bar segment fills, matched to the badge tones above. */
export const COVERAGE_FILL: Record<CoverageStatus, string> = {
  covered: "bg-emerald-500",
  partial: "bg-amber-500",
  not_covered: "bg-red-500",
  not_asked: "bg-primary/60",
  insufficient_evidence: "bg-muted-foreground/40",
  not_applicable: "bg-muted-foreground/20",
};

/** Plain explanation of each status, shown on the student page. */
export const COVERAGE_HELP: Record<CoverageStatus, string> = {
  covered: "The student dealt with it well, and we quote what they said.",
  partial: "The student touched on it but left parts out.",
  not_covered: "The interviewer raised it, and the student didn't answer it.",
  not_asked: "The interviewer never raised it, so it doesn't count against the student.",
  insufficient_evidence: "The transcript doesn't show enough to decide either way.",
  not_applicable: "It didn't apply to this interview.",
};

const ASSESSMENT_BADGE: Record<AssessmentRowStatus, Badge> = {
  none: { status: "inactive", label: "No assessment" },
  pending: { status: "pending", label: "Being prepared" },
  complete: { status: "completed", label: "Ready" },
  failed: { status: "failed", label: "Failed" },
};

export function assessmentBadge(status: AssessmentRowStatus): Badge {
  return ASSESSMENT_BADGE[status];
}

export function passedBadge(passed: boolean | null): Badge | null {
  if (passed == null) return null;
  return passed ? { status: "passed", label: "Passed" } : { status: "failed", label: "Not passed" };
}

/** "72" or "—". */
export function scoreText(score: number | null | undefined): string {
  return score == null ? "—" : String(Math.round(score));
}

export function missedOf(counts: Record<CoverageStatus, number>): number {
  return counts.not_covered + counts.not_asked;
}

export type MissedItem = { kind: "Question" | "Topic"; label: string; required: boolean; counts: Record<CoverageStatus, number> };

/** Questions and topics, most missed (not covered + not asked) first; required questions win ties. */
export function missedMost(summary: Pick<AssignmentResultsDto["summary"], "questions" | "topics">): MissedItem[] {
  const items: MissedItem[] = [
    ...summary.questions.map((q) => ({ kind: "Question" as const, label: q.text, required: q.required, counts: q.counts })),
    ...summary.topics.map((t) => ({ kind: "Topic" as const, label: t.name, required: false, counts: t.counts })),
  ];
  // Array#sort is stable, so equal items keep the institute's order.
  return items.sort((a, b) => missedOf(b.counts) - missedOf(a.counts) || Number(b.required) - Number(a.required));
}

export function studentResultHref(base: string, assignmentId: string, clerkId: string): string {
  return `${base}/schedules/${encodeURIComponent(assignmentId)}/students/${encodeURIComponent(clerkId)}`;
}

/** Shown when the interview had nothing to assess (no rubric, topics or questions). */
export const NOT_ASSESSABLE_TEXT =
  "This interview had no rubric, topics or questions, so there's no institute assessment. The student's report score is shown above.";
