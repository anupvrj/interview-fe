/**
 * Analytics filters as they live in the URL (pure helpers, no React).
 * The URL uses the API's own names (`batchId`, `interviewType`, …) plus `range`, so a drill-down
 * link is just the records path with the same query.
 */
import { INTERVIEW_TYPE_KEYS, type AnalyticsFiltersInput, type InterviewTypeKey } from "@/lib/b2b/api";

export const RANGE_PRESETS = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "academic_year", label: "This academic year" },
  { value: "custom", label: "Custom range" },
] as const;
/** Indian academic years start in June. */
export const ACADEMIC_YEAR_START_MONTH = 6;
export type RangePreset = (typeof RANGE_PRESETS)[number]["value"];
export const DEFAULT_RANGE: RangePreset = "30d";
/** The institute timezone default (metric dictionary); the server's answer always wins. */
export const DEFAULT_TZ = "Asia/Kolkata";

export const SOURCE_LABELS = { scheduled: "Scheduled by the institute", practice: "Self-practice" } as const;
type Source = keyof typeof SOURCE_LABELS;

/** Filters other than the date range, in the order the filter bar shows them. */
export const FILTER_KEYS = ["batchId", "department", "programme", "graduationYear", "studyYear", "semester", "interviewType", "source"] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

export type AnalyticsUrlState = {
  range: RangePreset;
  from?: string;
  to?: string;
  batchId?: string;
  department?: string;
  programme?: string;
  graduationYear?: number;
  studyYear?: number;
  semester?: number;
  interviewType?: InterviewTypeKey;
  source?: Source;
  /** Show changes against the period just before (URL `compare=1`). */
  compare?: boolean;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day: 2026-02-30 doesn't survive the round trip, so it isn't one. */
const isDay = (v: string) => {
  if (!DAY.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const NUMBER_KEYS = ["graduationYear", "studyYear", "semester"] as const;
const TEXT_KEYS = ["batchId", "department", "programme"] as const;

/** Reads the URL. Values that can't be right are dropped and named in `invalid`, so the page can say so. */
export function parseFilters(params: URLSearchParams): { state: AnalyticsUrlState; invalid: string[] } {
  const invalid: string[] = [];
  const rawRange = params.get("range");
  const range = RANGE_PRESETS.some((p) => p.value === rawRange) ? (rawRange as RangePreset) : DEFAULT_RANGE;
  if (rawRange && range !== rawRange) invalid.push("range");
  const state: AnalyticsUrlState = { range };
  if (params.get("compare") === "1") state.compare = true;
  // Explicit days are kept with any range: a custom range, or a drill link that pins the dashboard's exact dates.
  for (const k of ["from", "to"] as const) {
    const v = params.get(k);
    if (!v) continue;
    if (isDay(v)) state[k] = v;
    else invalid.push(k);
  }
  if (state.from && state.to && state.from > state.to) {
    delete state.from;
    delete state.to;
    invalid.push("from", "to");
  }
  for (const k of TEXT_KEYS) {
    const v = params.get(k)?.trim();
    if (v) state[k] = v;
  }
  for (const k of NUMBER_KEYS) {
    const v = params.get(k);
    if (!v) continue;
    const n = Number(v);
    if (Number.isInteger(n) && n > 0) state[k] = n;
    else invalid.push(k);
  }
  const type = params.get("interviewType");
  if (type) {
    if ((INTERVIEW_TYPE_KEYS as readonly string[]).includes(type)) state.interviewType = type as InterviewTypeKey;
    else invalid.push("interviewType");
  }
  const source = params.get("source");
  if (source) {
    if (own(SOURCE_LABELS, source)) state.source = source as Source;
    else invalid.push("source");
  }
  return { state, invalid };
}

/** The URL query for a state (the default range is left out, so a clean page has a clean URL). */
export function toSearchParams(state: AnalyticsUrlState): URLSearchParams {
  const q = new URLSearchParams();
  if (state.range !== DEFAULT_RANGE) q.set("range", state.range);
  if (state.from) q.set("from", state.from);
  if (state.to) q.set("to", state.to);
  if (state.compare) q.set("compare", "1");
  for (const k of FILTER_KEYS) {
    const v = state[k];
    if (v !== undefined && v !== "") q.set(k, String(v));
  }
  return q;
}

/** True when any filter (date range included) differs from the default view. */
export function hasActiveFilters(state: AnalyticsUrlState, ignore: FilterKey[] = []): boolean {
  return state.range !== DEFAULT_RANGE || FILTER_KEYS.some((k) => !ignore.includes(k) && state[k] !== undefined);
}

/** Today's date (YYYY-MM-DD) in a timezone. */
export function todayIn(timeZone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  }
}

/** Adds whole days to a YYYY-MM-DD date. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * The from/to a preset means on `today`; explicit days (custom, or pinned by a drill link) win.
 * The default range sends nothing: the server's default is the same 30 days.
 */
export function resolveRange(state: Pick<AnalyticsUrlState, "range" | "from" | "to">, today: string): { from?: string; to?: string } {
  if (state.from || state.to) return { ...(state.from && { from: state.from }), ...(state.to && { to: state.to }) };
  switch (state.range) {
    case "today":
      return { from: today, to: today };
    case "academic_year": {
      const y = Number(today.slice(0, 4));
      const m = Number(today.slice(5, 7));
      const start = `${m >= ACADEMIC_YEAR_START_MONTH ? y : y - 1}-${String(ACADEMIC_YEAR_START_MONTH).padStart(2, "0")}-01`;
      return { from: start, to: today };
    }
    case "7d":
      return { from: addDays(today, -6), to: today };
    case "90d":
      return { from: addDays(today, -89), to: today };
    case "this_month":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "last_month": {
      const lastDay = addDays(`${today.slice(0, 7)}-01`, -1);
      return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay };
    }
    default:
      return {};
  }
}

/** The query every analytics endpoint takes. */
export function toApiFilters(state: AnalyticsUrlState, today: string): AnalyticsFiltersInput {
  const out: AnalyticsFiltersInput = { ...resolveRange(state, today) };
  for (const k of FILTER_KEYS) {
    const v = state[k];
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

/** The toppers period containing `day`: Monday–Sunday for a week, the calendar month for a month. */
export function periodBounds(period: "week" | "month", day: string): { start: string; end: string } {
  if (period === "month") {
    const start = `${day.slice(0, 7)}-01`;
    return { start, end: addDays(`${addDays(start, 31).slice(0, 7)}-01`, -1) };
  }
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const start = addDays(day, -weekday);
  return { start, end: addDays(start, 6) };
}

/** Always explicit from/to (the default 30 days included), for labels and comparisons. */
export function explicitRange(state: Pick<AnalyticsUrlState, "range" | "from" | "to">, today: string): { from: string; to: string } {
  const r = resolveRange(state, today);
  const to = r.to ?? today;
  return { from: r.from ?? (state.to ? addDays(to, -29) : addDays(today, -29)), to };
}

/** Whole days from `from` to `to`, both included. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** The period of the same length just before. */
export function previousRange(from: string, to: string): { from: string; to: string } {
  const len = daysBetween(from, to);
  const prevTo = addDays(from, -1);
  return { from: addDays(prevTo, -(len - 1)), to: prevTo };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayText = (d: string, withYear: boolean) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}${withYear ? ` ${d.slice(0, 4)}` : ""}`;

/** "1 Nov – 30 Nov 2026", "12 Dec 2025 – 3 Jan 2026", or "18 Nov 2026". */
export function rangeLabel(from: string, to: string): string {
  if (from === to) return dayText(from, true);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${dayText(from, !sameYear)} – ${dayText(to, true)}`;
}

/**
 * Change against the previous period, as shown on a KPI: "▲ 12%" for counts, "▲ 3 pts" for scores
 * and rates. `higherIsBetter` false flips the colour (e.g. missed interviews). Null when either side
 * is missing or the previous value was zero for a percentage.
 */
export function changeText(now: number | null | undefined, before: number | null | undefined, kind: "count" | "points" | "rate", higherIsBetter = true): { text: string; good: boolean | null } | null {
  if (now == null || before == null) return null;
  const diff = now - before;
  if (diff === 0) return { text: "no change", good: null };
  const arrow = diff > 0 ? "▲" : "▼";
  let text: string;
  if (kind === "count") {
    if (before === 0) return { text: `${arrow} ${Math.abs(diff).toLocaleString("en-IN")} new`, good: diff > 0 === higherIsBetter };
    text = `${arrow} ${Math.round((Math.abs(diff) / before) * 100)}%`;
  } else if (kind === "rate") {
    // Rates arrive as percentages (97 = 97%), so the change is already in points.
    text = `${arrow} ${Math.round(Math.abs(diff))} pts`;
  } else {
    text = `${arrow} ${Math.round(Math.abs(diff) * 10) / 10} pts`;
  }
  return { text, good: diff > 0 === higherIsBetter };
}
