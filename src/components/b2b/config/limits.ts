import type { InstitutionContract, InstitutionSettings, InterviewTypeKey, UsageWindow } from "@/lib/b2b/api";

export type PresetKey = "light" | "balanced" | "plan";

export const PRESETS: { key: PresetKey; label: string; hint: string; share: number }[] = [
  { key: "light", label: "Light", hint: "About a quarter of the plan", share: 0.25 },
  { key: "balanced", label: "Balanced", hint: "About half of the plan", share: 0.5 },
  { key: "plan", label: "Plan max", hint: "Use the full plan", share: 1 },
];

/** The admin's limit for a type: their own value, else the plan's ceiling. */
export function ownLimit(settings: InstitutionSettings, contract: InstitutionContract, key: InterviewTypeKey): number | null {
  const cap = contract.interviewTypes[key]?.selfPractice;
  if (!cap || cap.window === "unlimited") return null;
  const own = settings.interviewLimits[key];
  return own ?? cap.limit ?? 0;
}

/** A preset's limits: a share of each type's plan ceiling, at least 1 so a preset never switches a type off. */
export function applyPreset(contract: InstitutionContract, keys: InterviewTypeKey[], share: number): Partial<Record<InterviewTypeKey, number | null>> {
  const out: Partial<Record<InterviewTypeKey, number | null>> = {};
  for (const k of keys) {
    const cap = contract.interviewTypes[k]?.selfPractice;
    if (!cap || cap.window === "unlimited" || cap.limit == null) continue;
    out[k] = share >= 1 ? cap.limit : Math.max(1, Math.round(cap.limit * share));
  }
  return out;
}

/** Which preset (if any) the current limits match exactly. */
export function matchingPreset(contract: InstitutionContract, settings: InstitutionSettings, keys: InterviewTypeKey[]): PresetKey | null {
  for (const p of PRESETS) {
    const want = applyPreset(contract, keys, p.share);
    const ks = Object.keys(want) as InterviewTypeKey[];
    if (ks.length && ks.every((k) => ownLimit(settings, contract, k) === want[k])) return p.key;
  }
  return null;
}

const PER_WEEK: Partial<Record<UsageWindow, number>> = { day: 7, week: 1, month: 7 / 30 };

/** Practice interviews one student could do in a week across all limited types (total-window types are skipped). */
export function weeklyPerStudent(contract: InstitutionContract, settings: InstitutionSettings, keys: InterviewTypeKey[]): { perWeek: number; hasUnlimited: boolean } {
  let perWeek = 0;
  let hasUnlimited = false;
  for (const k of keys) {
    const cap = contract.interviewTypes[k]?.selfPractice;
    if (!cap) continue;
    if (cap.window === "unlimited") {
      hasUnlimited = true;
      continue;
    }
    const factor = PER_WEEK[cap.window];
    const lim = ownLimit(settings, contract, k) ?? 0;
    if (factor) perWeek += lim * factor;
  }
  return { perWeek: Math.round(perWeek * 10) / 10, hasUnlimited };
}

/** How many settings differ, for the save bar ("3 settings edited"). */
export function countChanges(a: InstitutionSettings, b: InstitutionSettings): number {
  let n = 0;
  if (a.timezone !== b.timezone) n++;
  if (a.selfPracticeEnabled !== b.selfPracticeEnabled) n++;
  if (a.resumeEnabled !== b.resumeEnabled) n++;
  if (a.resumeLimit !== b.resumeLimit) n++;
  const keys = new Set([...Object.keys(a.interviewLimits), ...Object.keys(b.interviewLimits)]) as Set<InterviewTypeKey>;
  for (const k of keys) if ((a.interviewLimits[k] ?? null) !== (b.interviewLimits[k] ?? null)) n++;
  const ha = new Set(a.hiddenProducts);
  const hb = new Set(b.hiddenProducts);
  for (const p of new Set([...ha, ...hb])) if (ha.has(p) !== hb.has(p)) n++;
  return n;
}
