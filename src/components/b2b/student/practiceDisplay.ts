/**
 * Pure helpers for the student's self-practice allowance in the institute workspace.
 * In the personal workspace every helper returns "no change", so personal screens look as before.
 */
import type { ExtraRoundCard } from "@/components/dashboard-2026/InterviewCategoryPicker";
import type { InterviewTypeKey, PracticeBlockReason, PracticeLimitErrorDetails, PracticeLimitsDto, PracticeTypeDto, UsageWindow } from "@/lib/b2b/api";
import { allRoundAvailable, interviewCategoryEmblem, interviewCategoryLabel, type InterviewCategory, type InterviewCategoryCatalog } from "@/lib/interviewCategories";
import { formatShortDate } from "./dates";

/** The allowance, only when the student is in the institute workspace; null in the personal one. */
export function institutePractice(data: PracticeLimitsDto | null | undefined): PracticeLimitsDto | null {
  return data?.context === "institute" ? data : null;
}

export function practiceTypeOf(data: PracticeLimitsDto | null | undefined, key: InterviewTypeKey): PracticeTypeDto | null {
  return institutePractice(data)?.types.find((t) => t.key === key) ?? null;
}

/** True when the institute has switched self-practice off (institute workspace only). */
export function selfPracticeOff(data: PracticeLimitsDto | null | undefined): boolean {
  const inst = institutePractice(data);
  return inst != null && !inst.selfPracticeEnabled;
}

/** Whether to show a practice card for this type. Always true in the personal workspace. */
export function isPracticeTypeShown(data: PracticeLimitsDto | null | undefined, key: InterviewTypeKey): boolean {
  const inst = institutePractice(data);
  if (!inst) return true;
  if (!inst.selfPracticeEnabled) return false;
  return practiceTypeOf(inst, key)?.enabled === true;
}

/**
 * Whether the all-in-one round can be offered: switched on for the platform and, in the institute
 * workspace, part of the institute's plan (institutes have it off by default).
 */
export function allRoundOffered(catalog: InterviewCategoryCatalog | undefined, data: PracticeLimitsDto | null | undefined): boolean {
  return allRoundAvailable(catalog) && isPracticeTypeShown(data, "all_round");
}

/** What the AI interview setup page shows: a spinner, the round picker first, or the form. */
export type SetupView = "loading" | "pick-round" | "form";

/**
 * Loading until the ?category= round and the allowance are known. Then the form when a round is
 * chosen or the all-in-one round can be offered; otherwise the student picks a round first.
 */
export function interviewSetupView({ ready, roundChosen, allRound }: { ready: boolean; roundChosen: boolean; allRound: boolean }): SetupView {
  if (!ready) return "loading";
  return roundChosen || allRound ? "form" : "pick-round";
}

const WINDOW_PHRASE: Record<UsageWindow, string> = { day: "today", week: "this week", month: "this month", total: "in total", unlimited: "" };

/** "2 of 3 left this week", "Unlimited". */
export function allowanceText(type: Pick<PracticeTypeDto, "window" | "limit" | "remaining" | "used">): string {
  if (type.limit == null || type.window === "unlimited") return "Unlimited";
  const left = type.remaining ?? Math.max(type.limit - type.used, 0);
  return `${left} of ${type.limit} left ${WINDOW_PHRASE[type.window]}`.trim();
}

/** A card that may belong to an interview type (null for formats the institute doesn't govern, like peer interviews). */
export type PracticeCard = { typeKey: InterviewTypeKey | null; meta: string };

/** A dashboard grid card tagged with its interview type. */
export type RoundCard = ExtraRoundCard & PracticeCard;

/**
 * Institute workspace: drops cards for types that are off and adds the allowance to the card footer.
 * Personal workspace: returns the same array untouched.
 */
export function withPracticeAllowance<T extends PracticeCard>(cards: T[], data: PracticeLimitsDto | null | undefined): T[] {
  const inst = institutePractice(data);
  if (!inst) return cards;
  return cards.flatMap((card) => {
    if (card.typeKey == null) return [card];
    if (!isPracticeTypeShown(inst, card.typeKey)) return [];
    const type = practiceTypeOf(inst, card.typeKey);
    return type ? [{ ...card, meta: `${card.meta} · ${allowanceText(type).toUpperCase()}` }] : [card];
  });
}

/** AI round cards for the dashboard grid, built here so the institute workspace can tag and filter them. */
export function aiRoundCards(categories: InterviewCategory[], onPick: (id: InterviewCategory["id"]) => void): RoundCard[] {
  return categories.map((r) => ({
    key: r.id,
    typeKey: r.id,
    emblem: interviewCategoryEmblem(r),
    title: r.name,
    description: r.shortDescription,
    meta: `${r.defaultDurationMinutes} MIN`,
    onClick: () => onPick(r.id),
  }));
}

const OTHER_TYPE_LABELS: Partial<Record<InterviewTypeKey, string>> = {
  all_round: "All-in-one round",
  coding_practice: "Coding round",
  system_design: "System design",
};

/** Display name of an interview type when the server didn't send one. */
export function practiceTypeLabel(key: InterviewTypeKey): string {
  return interviewCategoryLabel(key) ?? OTHER_TYPE_LABELS[key] ?? "Practice";
}

/** Why a practice start is blocked, with the numbers to show. */
export type PracticeNotice = {
  reason: PracticeBlockReason;
  label: string;
  window: UsageWindow;
  limit: number | null;
  used: number;
  resetsAt: string | null;
};

/** The notice for a type before starting, or null when it can start (always null in the personal workspace). */
export function practiceNoticeForType(data: PracticeLimitsDto | null | undefined, key: InterviewTypeKey): PracticeNotice | null {
  const inst = institutePractice(data);
  if (!inst) return null;
  const type = practiceTypeOf(inst, key);
  const base = { label: type?.label ?? practiceTypeLabel(key), window: type?.window ?? "unlimited", limit: type?.limit ?? null, used: type?.used ?? 0, resetsAt: type?.resetsAt ?? null };
  if (!inst.selfPracticeEnabled) return { ...base, reason: "SELF_PRACTICE_OFF" };
  if (!type || !type.enabled) return { ...base, reason: "TYPE_DISABLED" };
  if (type.allowed) return null;
  return { ...base, reason: type.reason ?? "SELF_PRACTICE_LIMIT" };
}

/** The notice for a 403 refusal from the server (see practiceBlockFrom). */
export function practiceNoticeFromRefusal(
  refusal: { code: PracticeBlockReason; details: PracticeLimitErrorDetails | null },
  key: InterviewTypeKey,
  data: PracticeLimitsDto | null | undefined,
): PracticeNotice {
  const d = refusal.details;
  const typeKey = d?.typeKey ?? key;
  return {
    reason: refusal.code,
    label: practiceTypeOf(data, typeKey)?.label ?? practiceTypeLabel(typeKey),
    window: d?.window ?? "unlimited",
    limit: d?.limit ?? null,
    used: d?.used ?? 0,
    resetsAt: d?.resetsAt ?? null,
  };
}

/** Plain copy for a notice. Dates are shown in the institute's timezone. */
export function practiceNoticeCopy(notice: PracticeNotice, timeZone?: string): { title: string; body: string; usage: string | null; next: string } {
  if (notice.reason === "SELF_PRACTICE_OFF") {
    return {
      title: "Self-practice is switched off",
      body: "Your institute has switched off self-practice. Interviews your institute schedules for you still appear on your dashboard.",
      usage: null,
      next: "Ask your placement office if you have questions.",
    };
  }
  if (notice.reason === "TYPE_DISABLED") {
    return {
      title: "Not included for your institute",
      body: `${notice.label} practice isn't part of your institute's plan. You can still practise the other rounds.`,
      usage: null,
      next: "Ask your placement office if you have questions.",
    };
  }
  const phrase = WINDOW_PHRASE[notice.window];
  const resetDate = notice.resetsAt ? formatShortDate(notice.resetsAt, timeZone) : "";
  return {
    title: "Practice limit reached",
    body: `You've used all your ${notice.label} practice sessions${phrase ? ` ${phrase}` : ""}.`,
    usage: notice.limit != null ? `${notice.used} of ${notice.limit} used` : null,
    next: resetDate ? `You can practise again on ${resetDate}.` : "Ask your placement office if you need more.",
  };
}
