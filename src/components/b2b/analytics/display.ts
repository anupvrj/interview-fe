/** Plain-words labels and number formats for the analytics screens (pure). */
import type { AnalyticsFilterOptionsDto, AnalyticsNum, DrillMetric, ScoreBucketKey } from "@/lib/b2b/api";
import { RANGE_PRESETS, SOURCE_LABELS, type AnalyticsUrlState } from "./filters";

export const METRIC_TITLES: Record<DrillMetric, string> = {
  active_students: "Active students",
  activated_students: "Students who joined",
  participating_students: "Students who completed an interview",
  scheduled: "Scheduled interviews",
  started: "Interviews started",
  completed: "Interviews completed",
  missed: "Missed interviews",
  self_practice: "Self-practice sessions",
  resumes_created: "Resumes created",
  score_bucket: "Interviews by score",
};

/** One line under the records title saying what the list counts. */
export const METRIC_DEFINITIONS: Record<DrillMetric, string> = {
  active_students: "Students who started an interview or made a resume in this period.",
  activated_students: "Students who accepted their invitation in this period.",
  participating_students: "Students with at least one completed interview in this period.",
  scheduled: "Interviews scheduled for students in this period (cancelled ones left out).",
  started: "Scheduled and self-practice interviews started in this period.",
  completed: "Interviews finished in this period.",
  missed: "Scheduled interviews whose window closed without the student finishing.",
  self_practice: "Interviews students started on their own, not from a schedule.",
  resumes_created: "Resumes made in the institute workspace in this period.",
  score_bucket: "Completed interviews with a score in this band.",
};

export const bucketLabel = (b: ScoreBucketKey): string => b.replace("-", "–");

export function metricTitle(metric: DrillMetric, bucket?: ScoreBucketKey): string {
  return metric === "score_bucket" && bucket ? `Interviews scored ${bucketLabel(bucket)}` : METRIC_TITLES[metric];
}

export const countText = (n: number | null | undefined): string => (n == null ? "—" : n.toLocaleString("en-IN"));
export const scoreText = (n: number | null | undefined): string => (n == null ? "—" : String(Math.round(n)));
/** Rates come from the server as percentages (0–100), like the Phase 8 pass rate. */
export const rateText = (n: number | null | undefined): string => (n == null ? "—" : `${Math.round(n)}%`);
export const numText = (n: AnalyticsNum): string => countText(n.value);

/**
 * Query for drill links: the page's filters plus the exact days the server applied (the preset
 * label is kept), so the records page counts the same days, and an optional way back.
 */
export function drillSearch(search: string, applied: { from: string; to: string }, returnTo?: string): string {
  const q = new URLSearchParams(search);
  q.set("from", applied.from);
  q.set("to", applied.to);
  if (returnTo) q.set("return", returnTo);
  return q.toString();
}

/** "/dashboard/institute/i1/analytics/records?metric=completed&batchId=b1". */
export function recordsHref(base: string, metric: DrillMetric, search: string, bucket?: ScoreBucketKey): string {
  const q = new URLSearchParams(search);
  q.set("metric", metric);
  if (bucket) q.set("bucket", bucket);
  else q.delete("bucket");
  q.delete("page");
  return `${base}/analytics/records?${q.toString()}`;
}

/** Href for a number with a drill, or undefined when it has none. */
export function drillHref(base: string, n: AnalyticsNum, search: string): string | undefined {
  return n.drill ? recordsHref(base, n.drill.metric, search, n.drill.bucket) : undefined;
}

const dayFormat = (withYear: boolean) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", ...(withYear && { year: "numeric" as const }), timeZone: "UTC" });

/** "20 Nov" / "20 Nov 2026" for a YYYY-MM-DD day that is already in the institute timezone. */
export function dayText(day: string, withYear = false): string {
  const d = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? day : dayFormat(withYear).format(d);
}

/** Trend axis label: "20 Nov", or "Week of 17 Nov" when the trend is weekly. */
export function periodText(period: string, granularity: "day" | "week", withYear = false): string {
  return granularity === "week" ? `Week of ${dayText(period, withYear)}` : dayText(period, withYear);
}

/** "1 Nov – 30 Nov 2026". */
export function rangeText(from: string, to: string): string {
  return from.slice(0, 4) === to.slice(0, 4) ? `${dayText(from)} – ${dayText(to, true)}` : `${dayText(from, true)} – ${dayText(to, true)}`;
}

/** The active filters in plain words, e.g. ["Last 30 days", "Batch: CSE A", "Semester 5"]. */
export function filterSummary(state: AnalyticsUrlState, options: AnalyticsFilterOptionsDto | null, applied?: { from: string; to: string }): string[] {
  const out: string[] = [];
  const preset = RANGE_PRESETS.find((p) => p.value === state.range)?.label ?? "";
  if (!applied) out.push(preset);
  else out.push(state.range === "custom" ? rangeText(applied.from, applied.to) : `${preset} (${rangeText(applied.from, applied.to)})`);
  if (state.batchId) out.push(`Batch: ${options?.batches.find((b) => b.id === state.batchId)?.name ?? "selected batch"}`);
  if (state.department) out.push(`Department: ${state.department}`);
  if (state.programme) out.push(`Programme: ${state.programme}`);
  if (state.graduationYear) out.push(`Graduating ${state.graduationYear}`);
  if (state.studyYear) out.push(`Year ${state.studyYear}`);
  if (state.semester) out.push(`Semester ${state.semester}`);
  if (state.interviewType) out.push(options?.interviewTypes.find((t) => t.key === state.interviewType)?.label ?? state.interviewType.replace(/_/g, " "));
  if (state.source) out.push(SOURCE_LABELS[state.source]);
  return out;
}
