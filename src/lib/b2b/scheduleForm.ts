/**
 * Pure helpers for the institute scheduling wizard: form state <-> API input, client-side checks
 * that mirror the Phase 7 contract (the server always re-checks), and date-time handling in the
 * institute's timezone. No React, no network.
 */
import { isRubricInterviewType, type AssignmentDto, type AssignmentInput, type BatchDto, type InterviewTypeKey, type RubricInterviewType, type ScheduleOptionsDto, type ScheduleQuestion, type ScheduleTopic } from "./api";

// ---------- limits (CONTRACT.md §2.1) ----------

export const LIMITS = {
  title: 120,
  role: 120,
  topicName: 80,
  targetCompany: 120,
  jobDescription: 8000,
  notes: 2000,
  topics: 15,
  questions: 20,
  questionText: 500,
  experienceMax: 40,
  codingProblemsMax: 10,
  windowDays: 60,
} as const;

export const TOPIC_DEPTHS = ["basic", "intermediate", "advanced"] as const;
export type TopicDepth = (typeof TOPIC_DEPTHS)[number];
export const TOPIC_WEIGHTS = [1, 2, 3, 4, 5] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Types run by the AI interviewer (they take a role, topics and questions). */
export function isAiType(key: InterviewTypeKey | ""): boolean {
  return key !== "" && key !== "coding_practice" && key !== "system_design";
}

// ---------- form state ----------

export type ScheduleStudentChip = { clerkId: string; name: string | null; email: string | null };

/** What the wizard edits. Dates are `datetime-local` values in the institute timezone. */
export type ScheduleFormState = {
  title: string;
  interviewType: InterviewTypeKey | "";
  durationMinutes: number | null;
  role: string;
  experience: string;
  language: "en" | "hi";
  targetCompany: string;
  jobDescription: string;
  topics: ScheduleTopic[];
  questions: ScheduleQuestion[];
  passingScore: string;
  codingProblemIds: string[];
  systemDesignProblemId: string;
  batchIds: string[];
  students: ScheduleStudentChip[];
  opensAt: string;
  closesAt: string;
  notes: string;
  /** Scoring rubric family id ("" = none). AI types only. */
  rubricFamilyId: string;
};

/** Keys the server may name in `B2BApiError.field` (first path segment). */
export type ScheduleField =
  | "title"
  | "interviewType"
  | "durationMinutes"
  | "role"
  | "experience"
  | "language"
  | "targetCompany"
  | "jobDescription"
  | "topics"
  | "questions"
  | "passingScore"
  | "codingProblemIds"
  | "systemDesignProblemId"
  | "audience"
  | "opensAt"
  | "closesAt"
  | "notes"
  | "rubricFamilyId";

export type FieldErrors = Partial<Record<ScheduleField, string>>;

export const WIZARD_STEPS = [
  { step: 1, label: "Type & timing" },
  { step: 2, label: "Who" },
  { step: 3, label: "Content" },
  { step: 4, label: "Review" },
] as const;
export type WizardStep = 1 | 2 | 3 | 4;

const FIELD_STEP: Record<ScheduleField, WizardStep> = {
  title: 1,
  interviewType: 1,
  durationMinutes: 1,
  opensAt: 1,
  closesAt: 1,
  notes: 1,
  audience: 2,
  role: 3,
  experience: 3,
  language: 3,
  targetCompany: 3,
  jobDescription: 3,
  topics: 3,
  questions: 3,
  passingScore: 3,
  codingProblemIds: 3,
  systemDesignProblemId: 3,
  rubricFamilyId: 3,
};

/** `topics[2].name` / `audience.batchIds` -> `topics` / `audience`; null if we don't know it. */
export function baseField(field: string | undefined | null): ScheduleField | null {
  if (!field) return null;
  const head = field.split(/[.[]/)[0] as ScheduleField;
  return head in FIELD_STEP ? head : null;
}

/** The wizard step that holds a field (unknown fields land on the review step). */
export function stepOfField(field: string | undefined | null): WizardStep {
  const base = baseField(field);
  return base ? FIELD_STEP[base] : 4;
}

/** Earliest step that has an error, or null. */
export function firstErrorStep(errors: FieldErrors): WizardStep | null {
  const steps = (Object.keys(errors) as ScheduleField[]).map((f) => FIELD_STEP[f]);
  return steps.length ? (Math.min(...steps) as WizardStep) : null;
}

export function emptyForm(now: Date, timeZone: string): ScheduleFormState {
  const window = defaultWindow(now, timeZone);
  return {
    title: "",
    interviewType: "",
    durationMinutes: null,
    role: "",
    experience: "0",
    language: "en",
    targetCompany: "",
    jobDescription: "",
    topics: [],
    questions: [],
    passingScore: "",
    codingProblemIds: [],
    systemDesignProblemId: "",
    batchIds: [],
    students: [],
    opensAt: window.opensAt,
    closesAt: window.closesAt,
    notes: "",
    rubricFamilyId: "",
  };
}

/**
 * A new form with one batch already chosen (from "Schedule interview for this batch", `?batch=`).
 * Only a batch in `batches` (the institute's active ones) is picked; anything else leaves the form as it is.
 */
export function withPreselectedBatch(state: ScheduleFormState, batchId: string | null | undefined, batches: Pick<BatchDto, "id">[]): ScheduleFormState {
  if (!batchId || state.batchIds.length || !batches.some((b) => b.id === batchId)) return state;
  return { ...state, batchIds: [batchId] };
}

export function formFromAssignment(a: AssignmentDto, timeZone: string): ScheduleFormState {
  return {
    title: a.title ?? "",
    interviewType: a.interviewType,
    durationMinutes: a.durationMinutes ?? null,
    role: a.role ?? "",
    experience: String(a.experience ?? 0),
    language: a.language === "hi" ? "hi" : "en",
    targetCompany: a.targetCompany ?? "",
    jobDescription: a.jobDescription ?? "",
    topics: (a.topics ?? []).map((t) => ({ ...t })),
    questions: (a.questions ?? []).map((q) => ({ ...q })),
    passingScore: a.passingScore == null ? "" : String(a.passingScore),
    codingProblemIds: [...(a.codingProblemIds ?? [])],
    systemDesignProblemId: a.systemDesignProblemId ?? "",
    batchIds: [...a.audience.batchIds],
    students: a.audience.students.map((s) => ({ clerkId: s.clerkId, name: s.name, email: s.email })),
    opensAt: isoToZonedLocal(a.opensAt, timeZone),
    closesAt: isoToZonedLocal(a.closesAt, timeZone),
    notes: a.notes ?? "",
    rubricFamilyId: a.rubricFamilyId ?? a.rubric?.familyId ?? "",
  };
}

/**
 * Changing the type keeps the duration if the new type allows it, else picks the first allowed one.
 * The rubric is cleared when the new type can't use it (coding, system design, or not in its types).
 */
export function withInterviewType(state: ScheduleFormState, key: InterviewTypeKey, types: ScheduleOptionsDto["types"], rubrics: ScheduleRubric[] = []): ScheduleFormState {
  const durations = types.find((t) => t.key === key)?.durations ?? [];
  const durationMinutes = state.durationMinutes != null && durations.includes(state.durationMinutes) ? state.durationMinutes : durations[0] ?? null;
  const rubric = rubrics.find((r) => r.familyId === state.rubricFamilyId);
  const rubricFamilyId = rubric && rubricAllowsType(rubric, key) ? state.rubricFamilyId : "";
  return { ...state, interviewType: key, durationMinutes, rubricFamilyId };
}

// ---------- scoring rubric (Phase 8) ----------

export type ScheduleRubric = NonNullable<ScheduleOptionsDto["rubrics"]>[number];

/** True when a rubric may be used for this type: AI types only, and in its interview types when it lists any. */
export function rubricAllowsType(rubric: { interviewTypes: RubricInterviewType[] }, type: InterviewTypeKey | ""): boolean {
  return isRubricInterviewType(type) && (rubric.interviewTypes.length === 0 || rubric.interviewTypes.includes(type));
}

/** The active rubrics that can be picked for this type. */
export function rubricsForType(rubrics: ScheduleRubric[] | undefined, type: InterviewTypeKey | ""): ScheduleRubric[] {
  return (rubrics ?? []).filter((r) => rubricAllowsType(r, type));
}

// ---------- topics and questions ----------

const toWeight = (n: unknown): ScheduleTopic["weight"] => {
  const v = Math.round(Number(n));
  return (Number.isFinite(v) ? Math.min(5, Math.max(1, v)) : 3) as ScheduleTopic["weight"];
};
const toDepth = (d: unknown): TopicDepth => (TOPIC_DEPTHS.includes(d as TopicDepth) ? (d as TopicDepth) : "intermediate");

/** Trimmed topics without blank names; weight clamped to 1–5 and a known depth. */
export function normaliseTopics(topics: ScheduleTopic[]): ScheduleTopic[] {
  return topics
    .map((t) => ({ name: t.name.trim().replace(/\s+/g, " "), weight: toWeight(t.weight), depth: toDepth(t.depth) }))
    .filter((t) => t.name.length > 0);
}

/** Trimmed questions without blank text. */
export function normaliseQuestions(questions: ScheduleQuestion[]): ScheduleQuestion[] {
  return questions.map((q) => ({ text: q.text.trim(), required: !!q.required })).filter((q) => q.text.length > 0);
}

export function newTopic(): ScheduleTopic {
  return { name: "", weight: 3, depth: "intermediate" };
}

export function newQuestion(): ScheduleQuestion {
  return { text: "", required: true };
}

/** Moves one item up (-1) or down (+1); returns the same list when the move is out of range. */
export function moveItem<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const to = index + direction;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

// ---------- state -> API input ----------

const blankToNull = (s: string) => (s.trim() ? s.trim() : null);

/** Builds the request body. Fields that don't apply to the chosen type are sent empty. */
export function toAssignmentInput(state: ScheduleFormState, timeZone: string): AssignmentInput {
  const type = state.interviewType as InterviewTypeKey;
  const ai = isAiType(type);
  const passing = state.passingScore.trim();
  return {
    title: state.title.trim(),
    interviewType: type,
    durationMinutes: state.durationMinutes ?? 0,
    role: state.role.trim(),
    experience: Number(state.experience) || 0,
    language: state.language,
    targetCompany: blankToNull(state.targetCompany),
    jobDescription: blankToNull(state.jobDescription),
    topics: ai ? normaliseTopics(state.topics) : [],
    questions: ai ? normaliseQuestions(state.questions) : [],
    passingScore: passing === "" ? null : Number(passing),
    codingProblemIds: type === "coding_practice" ? [...state.codingProblemIds] : [],
    systemDesignProblemId: type === "system_design" ? blankToNull(state.systemDesignProblemId) : null,
    audience: { batchIds: [...state.batchIds], clerkIds: state.students.map((s) => s.clerkId) },
    opensAt: zonedLocalToIso(state.opensAt, timeZone) ?? "",
    closesAt: zonedLocalToIso(state.closesAt, timeZone) ?? "",
    notes: blankToNull(state.notes),
    rubricFamilyId: ai && state.rubricFamilyId ? state.rubricFamilyId : null,
  };
}

// ---------- validation ----------

export type ValidationContext = {
  types: ScheduleOptionsDto["types"];
  timeZone: string;
  now: Date;
  /** "save" = what a draft needs; "publish" = everything the server checks before publishing. */
  mode: "save" | "publish";
  /** Active rubrics from schedule options; when given, a picked rubric must be one of them and fit the type. */
  rubrics?: ScheduleRubric[];
};

const isWholeNumber = (s: string) => /^\d+$/.test(s.trim());

function checkTypeAndTiming(state: ScheduleFormState, ctx: ValidationContext, errors: FieldErrors) {
  if (!state.title.trim()) errors.title = "Give this interview a title.";
  else if (state.title.trim().length > LIMITS.title) errors.title = `Keep the title under ${LIMITS.title} characters.`;

  const type = ctx.types.find((t) => t.key === state.interviewType);
  if (!type) errors.interviewType = "Choose an interview type.";
  else if (!type.enabled) errors.interviewType = `${type.label} is not in your plan.`;
  else if (state.durationMinutes == null || !type.durations.includes(state.durationMinutes)) errors.durationMinutes = "Choose a duration.";

  const opens = zonedLocalToIso(state.opensAt, ctx.timeZone);
  const closes = zonedLocalToIso(state.closesAt, ctx.timeZone);
  if (!opens) errors.opensAt = "Choose when students can start.";
  if (!closes) errors.closesAt = "Choose the last time students can start.";
  if (opens && closes) {
    const o = Date.parse(opens);
    const c = Date.parse(closes);
    if (c <= o) errors.closesAt = "The closing time must be after the opening time.";
    else if (c - o > LIMITS.windowDays * DAY_MS) errors.closesAt = `Keep the window to ${LIMITS.windowDays} days or less.`;
    else if (ctx.mode === "publish" && c <= ctx.now.getTime()) errors.closesAt = "The closing time has already passed.";
  }
  if (state.notes.length > LIMITS.notes) errors.notes = `Keep notes under ${LIMITS.notes} characters.`;
}

function checkAudience(state: ScheduleFormState, ctx: ValidationContext, errors: FieldErrors) {
  if (ctx.mode === "publish" && !state.batchIds.length && !state.students.length) errors.audience = "Choose at least one batch or student.";
}

function topicsError(topics: ScheduleTopic[]): string | null {
  if (topics.length > LIMITS.topics) return `Add at most ${LIMITS.topics} topics.`;
  if (topics.some((t) => !t.name.trim())) return "Every topic needs a name (or remove the empty row).";
  if (topics.some((t) => t.name.trim().length > LIMITS.topicName)) return `Keep topic names under ${LIMITS.topicName} characters.`;
  const names = topics.map((t) => t.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) return "Each topic should appear only once.";
  return null;
}

function questionsError(questions: ScheduleQuestion[]): string | null {
  if (questions.length > LIMITS.questions) return `Add at most ${LIMITS.questions} questions.`;
  if (questions.some((q) => !q.text.trim())) return "Every question needs text (or remove the empty row).";
  if (questions.some((q) => q.text.trim().length > LIMITS.questionText)) return `Keep each question under ${LIMITS.questionText} characters.`;
  return null;
}

function checkContent(state: ScheduleFormState, ctx: ValidationContext, errors: FieldErrors) {
  const type = state.interviewType;
  const ai = isAiType(type);
  const role = state.role.trim();
  if (ai && ctx.mode === "publish" && !role) errors.role = "Enter the role students are interviewing for.";
  else if (role.length > LIMITS.role) errors.role = `Keep the role under ${LIMITS.role} characters.`;

  if (!isWholeNumber(state.experience) || Number(state.experience) > LIMITS.experienceMax) errors.experience = `Use a whole number of years from 0 to ${LIMITS.experienceMax}.`;
  if (state.targetCompany.trim().length > LIMITS.targetCompany) errors.targetCompany = `Keep the company name under ${LIMITS.targetCompany} characters.`;
  if (state.jobDescription.length > LIMITS.jobDescription) errors.jobDescription = `Keep the job description under ${LIMITS.jobDescription.toLocaleString("en-IN")} characters.`;

  const passing = state.passingScore.trim();
  if (passing && (!isWholeNumber(passing) || Number(passing) > 100)) errors.passingScore = "Use a whole number from 0 to 100, or leave it empty.";

  if (ai) {
    const t = topicsError(state.topics);
    if (t) errors.topics = t;
    const q = questionsError(state.questions);
    if (q) errors.questions = q;
  }
  if (type === "coding_practice") {
    const n = state.codingProblemIds.length;
    if (n > LIMITS.codingProblemsMax) errors.codingProblemIds = `Choose at most ${LIMITS.codingProblemsMax} problems.`;
    else if (ctx.mode === "publish" && n === 0) errors.codingProblemIds = "Choose at least one coding problem.";
  }
  if (type === "system_design" && ctx.mode === "publish" && !state.systemDesignProblemId.trim()) errors.systemDesignProblemId = "Choose a system design problem.";
  if (ai && state.rubricFamilyId && ctx.rubrics) {
    const rubric = ctx.rubrics.find((r) => r.familyId === state.rubricFamilyId);
    if (!rubric) errors.rubricFamilyId = "This rubric was archived or removed. Pick another, or none.";
    else if (!rubricAllowsType(rubric, type)) errors.rubricFamilyId = "This rubric isn't set up for this interview type. Pick another, or none.";
  }
}

/** All client-side errors, keyed by the same field names the server uses. */
export function validateForm(state: ScheduleFormState, ctx: ValidationContext): FieldErrors {
  const errors: FieldErrors = {};
  checkTypeAndTiming(state, ctx, errors);
  checkAudience(state, ctx, errors);
  checkContent(state, ctx, errors);
  return errors;
}

/** Only the errors that belong to one step (used by "Next"). */
export function validateStep(state: ScheduleFormState, step: WizardStep, ctx: ValidationContext): FieldErrors {
  const all = validateForm(state, ctx);
  return Object.fromEntries(Object.entries(all).filter(([field]) => FIELD_STEP[field as ScheduleField] === step)) as FieldErrors;
}

/** Checks a new closing time for a published interview: later than now and the current one, within the window cap. */
export function validateExtendedClose(local: string, current: { opensAt: string; closesAt: string }, timeZone: string, now: Date): string | null {
  const iso = zonedLocalToIso(local, timeZone);
  if (!iso) return "Choose a date and time.";
  const next = Date.parse(iso);
  if (next <= Date.parse(current.closesAt)) return "Pick a time after the current closing time.";
  if (next <= now.getTime()) return "Pick a time in the future.";
  if (next - Date.parse(current.opensAt) > LIMITS.windowDays * DAY_MS) return `The window can be at most ${LIMITS.windowDays} days from the opening time.`;
  return null;
}

// ---------- monthly quota ----------

/** "120 of 500 used this month" style numbers; null limit = no monthly limit. */
export function monthlyQuota(options: Pick<ScheduleOptionsDto, "maxScheduledPerMonth" | "usedThisMonth">): { used: number; limit: number | null; left: number | null } {
  const limit = options.maxScheduledPerMonth;
  return { used: options.usedThisMonth, limit, left: limit == null ? null : Math.max(0, limit - options.usedThisMonth) };
}

// ---------- dates in the institute timezone ----------

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function wallParts(utcMs: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour") % 24, minute: get("minute"), second: get("second") };
}

/** Milliseconds the zone is ahead of UTC at that instant. */
function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const p = wallParts(utcMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** `2026-12-01T10:00` read as a wall-clock time in `timeZone` -> ISO string; null if not a valid value. */
export function zonedLocalToIso(local: string, timeZone: string): string | null {
  const m = LOCAL_RE.exec(local.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const first = guess - zoneOffsetMs(guess, timeZone);
  const second = guess - zoneOffsetMs(first, timeZone);
  const back = isoToZonedLocal(new Date(second).toISOString(), timeZone);
  // Rejects dates that don't exist (31 Feb) by round-tripping.
  if (back.slice(0, 10) !== local.slice(0, 10)) return null;
  return new Date(second).toISOString();
}

const pad = (n: number) => String(n).padStart(2, "0");

/** ISO instant -> `datetime-local` value as the wall clock in `timeZone`. */
export function isoToZonedLocal(iso: string, timeZone: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const p = wallParts(ms, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

function addDaysToLocalDate(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Default window: opens tomorrow at 10:00 and closes 7 days later at 10:00, in the institute timezone. */
export function defaultWindow(now: Date, timeZone: string): { opensAt: string; closesAt: string } {
  const today = isoToZonedLocal(now.toISOString(), timeZone).slice(0, 10);
  return { opensAt: `${addDaysToLocalDate(today, 1)}T10:00`, closesAt: `${addDaysToLocalDate(today, 8)}T10:00` };
}

/** Date filter (`YYYY-MM-DD`, inclusive) -> ISO bounds for the `from` / `to` query in the institute timezone. */
export function dayBoundsIso(from: string | undefined, to: string | undefined, timeZone: string): { from?: string; to?: string } {
  const out: { from?: string; to?: string } = {};
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) out.from = zonedLocalToIso(`${from}T00:00`, timeZone) ?? undefined;
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    const nextDay = zonedLocalToIso(`${addDaysToLocalDate(to, 1)}T00:00`, timeZone);
    if (nextDay) out.to = new Date(Date.parse(nextDay) - 1).toISOString();
  }
  return out;
}

/** "Tue 1 Dec 2026, 10:00" in the institute timezone. */
export function formatInZone(iso: string | null | undefined, timeZone: string, withYear = false): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(ms));
}

/** Short zone name for labels, e.g. "IST". Falls back to the zone id. */
export function zoneLabel(timeZone: string, at: Date = new Date()): string {
  const name = new Intl.DateTimeFormat("en-IN", { timeZone, timeZoneName: "short" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value;
  return name || timeZone;
}

// ---------- monthly scheduling limit ----------

const monthKey = (ms: number, timeZone: string) => isoToZonedLocal(new Date(ms).toISOString(), timeZone).slice(0, 7);

/** "December 2026": the month, in the institute timezone, that an interview opening at `iso` counts against. */
export function quotaMonthLabel(iso: string, timeZone: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "the month it opens";
  return new Intl.DateTimeFormat("en-IN", { timeZone, month: "long", year: "numeric" }).format(new Date(ms));
}

/**
 * How far a publish to `count` students would go over the monthly limit. Only known when the window
 * opens in the current month (the options carry this month's usage); null when it fits or can't be told.
 */
export function quotaShortfall(
  options: Pick<ScheduleOptionsDto, "maxScheduledPerMonth" | "usedThisMonth">,
  opensAtIso: string,
  count: number,
  timeZone: string,
  now: Date,
): { left: number; over: number } | null {
  const { limit, left } = monthlyQuota(options);
  const opens = Date.parse(opensAtIso);
  if (limit == null || left == null || Number.isNaN(opens)) return null;
  if (monthKey(opens, timeZone) !== monthKey(now.getTime(), timeZone)) return null;
  return count > left ? { left, over: count - left } : null;
}
