/**
 * Pure helpers for the rubric editor: form state <-> API input, client checks that mirror
 * RUBRIC_LIMITS (the server always re-checks), weight shares and server field-error mapping.
 * No React, no network.
 */
import {
  RUBRIC_INTERVIEW_TYPES,
  RUBRIC_LIMITS,
  type RubricDto,
  type RubricInput,
  type RubricInterviewType,
  type RubricWeight,
  type ScheduleOptionsDto,
} from "@/lib/b2b/api";

export const RUBRIC_WEIGHTS: readonly RubricWeight[] = [1, 2, 3, 4, 5];

/** One criterion row in the editor. `id` is a client-only React key; `key` is the server's stable slug. */
export type CriterionDraft = { id: string; key?: string; label: string; description: string; weight: RubricWeight };

export type RubricFormState = {
  name: string;
  description: string;
  interviewTypes: RubricInterviewType[];
  criteria: CriterionDraft[];
};

/** Error keys use the server's field paths: `name`, `description`, `criteria`, `criteria.2.label`… */
export type RubricErrors = Record<string, string>;

let seq = 0;
const nextId = () => `c${++seq}`;

export function newCriterion(patch: Partial<Omit<CriterionDraft, "id">> = {}): CriterionDraft {
  return { id: nextId(), label: "", description: "", weight: 3, ...patch };
}

export function emptyRubricForm(): RubricFormState {
  return { name: "", description: "", interviewTypes: [], criteria: [newCriterion()] };
}

/** "Start from a sample": four generic criteria staff can edit. */
export function sampleCriteria(): CriterionDraft[] {
  return [
    newCriterion({ label: "Communication", description: "Explains ideas clearly and in order, checks they were understood and listens to the question.", weight: 3 }),
    newCriterion({ label: "Problem solving", description: "Breaks a problem into steps, weighs options and explains why they chose one.", weight: 4 }),
    newCriterion({ label: "Technical depth", description: "Knows the fundamentals well, gives concrete examples and handles follow-up questions.", weight: 4 }),
    newCriterion({ label: "Structure", description: "Answers have a clear beginning, middle and end; uses examples like STAR for experience questions.", weight: 2 }),
  ];
}

export function formFromRubric(r: Pick<RubricDto, "name" | "description" | "interviewTypes" | "criteria">): RubricFormState {
  return {
    name: r.name,
    description: r.description ?? "",
    interviewTypes: [...(r.interviewTypes ?? [])],
    criteria: r.criteria.map((c) => newCriterion({ key: c.key, label: c.label, description: c.description, weight: c.weight })),
  };
}

const squash = (s: string) => s.trim().replace(/\s+/g, " ");

export function toRubricInput(state: RubricFormState): RubricInput {
  return {
    name: squash(state.name),
    description: state.description.trim(),
    interviewTypes: RUBRIC_INTERVIEW_TYPES.filter((t) => state.interviewTypes.includes(t)),
    criteria: state.criteria.map((c) => ({ ...(c.key ? { key: c.key } : {}), label: squash(c.label), description: c.description.trim(), weight: c.weight })),
  };
}

/** All client-side errors, keyed like the server's `field`. Empty object = OK to send. */
export function validateRubric(state: RubricFormState): RubricErrors {
  const e: RubricErrors = {};
  const name = squash(state.name);
  if (!name) e.name = "Give this rubric a name.";
  else if (name.length > RUBRIC_LIMITS.nameMax) e.name = `Keep the name under ${RUBRIC_LIMITS.nameMax} characters.`;
  if (state.description.trim().length > RUBRIC_LIMITS.descriptionMax) e.description = `Keep the description under ${RUBRIC_LIMITS.descriptionMax} characters.`;

  const n = state.criteria.length;
  if (n < RUBRIC_LIMITS.criteriaMin) e.criteria = "Add at least one criterion.";
  else if (n > RUBRIC_LIMITS.criteriaMax) e.criteria = `Use at most ${RUBRIC_LIMITS.criteriaMax} criteria.`;

  const seen = new Set<string>();
  state.criteria.forEach((c, i) => {
    const label = squash(c.label);
    if (!label) e[`criteria.${i}.label`] = "Name this criterion (or remove the row).";
    else if (label.length > RUBRIC_LIMITS.criterionLabelMax) e[`criteria.${i}.label`] = `Keep it under ${RUBRIC_LIMITS.criterionLabelMax} characters.`;
    else if (seen.has(label.toLowerCase())) e[`criteria.${i}.label`] = "Another criterion already has this name.";
    seen.add(label.toLowerCase());
    if (c.description.trim().length > RUBRIC_LIMITS.criterionDescriptionMax) e[`criteria.${i}.description`] = `Keep it under ${RUBRIC_LIMITS.criterionDescriptionMax} characters.`;
    if (!RUBRIC_WEIGHTS.includes(c.weight)) e[`criteria.${i}.weight`] = "Pick a weight from 1 to 5.";
  });
  return e;
}

/** Each criterion's share of the total weight, in whole percent (sums to 100 when there is any weight). */
export function weightShares(criteria: Pick<CriterionDraft, "weight">[]): number[] {
  const total = criteria.reduce((s, c) => s + c.weight, 0);
  if (!total) return criteria.map(() => 0);
  const raw = criteria.map((c) => (c.weight / total) * 100);
  const floors = raw.map(Math.floor);
  // Hand out the leftover points to the largest remainders so the shares add up to 100.
  let left = 100 - floors.reduce((s, v) => s + v, 0);
  const order = raw.map((v, i) => [v - floors[i], i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    floors[i] += 1;
    left -= 1;
  }
  return floors;
}

const KNOWN_FIELD = /^(name|description|interviewTypes|criteria)(\.(\d+)(\.(label|description|weight))?)?$/;

/** Server `field` (`criteria.2.label`, `criteria[2].label`) -> an editor error key, or null when unknown. */
export function rubricErrorKey(field: string | undefined | null): string | null {
  if (!field) return null;
  const normal = field.replace(/\[(\d+)\]/g, ".$1");
  const m = KNOWN_FIELD.exec(normal);
  if (!m) return null;
  // A whole-criterion error (`criteria.2`) shows on that criterion's label.
  return m[3] !== undefined && !m[5] ? `criteria.${m[3]}.label` : normal;
}

// ---------- labels ----------

const FALLBACK_TYPE_LABELS: Record<RubricInterviewType, string> = {
  general_screening: "General screening",
  technical_screening: "Technical screening",
  managerial: "Managerial",
  salary_negotiation: "Salary negotiation",
  culture_fit_hr: "Culture fit / HR",
  all_round: "All-in-one interview",
};

/** Interview type labels from the institute's catalogue, with plain fallbacks while it loads. */
export function rubricTypeLabels(types?: ScheduleOptionsDto["types"] | null): Record<RubricInterviewType, string> {
  const out = { ...FALLBACK_TYPE_LABELS };
  for (const t of types ?? []) if ((RUBRIC_INTERVIEW_TYPES as readonly string[]).includes(t.key)) out[t.key as RubricInterviewType] = t.label;
  return out;
}

/** "Any AI interview" or "Technical screening, Managerial". */
export function typesSummary(types: RubricInterviewType[], labels: Record<RubricInterviewType, string>): string {
  return types.length ? types.map((t) => labels[t]).join(", ") : "Any AI interview";
}
