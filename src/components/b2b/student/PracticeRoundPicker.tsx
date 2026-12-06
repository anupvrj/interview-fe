"use client";

import type { ReactNode } from "react";
import { InterviewCategoryPicker } from "@/components/dashboard-2026/InterviewCategoryPicker";
import type { PracticeLimitsDto } from "@/lib/b2b/api";
import type { InterviewCategory, InterviewCategoryId } from "@/lib/interviewCategories";
import { aiRoundCards, institutePractice, withPracticeAllowance } from "./practiceDisplay";

/**
 * The round grid on the AI interview setup page. Personal workspace: every round the platform offers.
 * Institute workspace: only the rounds in the institute's plan, each with what's left to practise.
 * Shows `fallback` when there is no round to pick.
 */
export function PracticeRoundPicker({ categories, practice, onPick, fallback }: {
  categories: InterviewCategory[];
  practice: PracticeLimitsDto | null | undefined;
  onPick: (id: InterviewCategoryId) => void;
  fallback: ReactNode;
}) {
  if (!institutePractice(practice)) {
    return categories.length ? <InterviewCategoryPicker hideHeading onPick={onPick} /> : <>{fallback}</>;
  }
  const rounds = withPracticeAllowance(aiRoundCards(categories, onPick), practice);
  return rounds.length ? <InterviewCategoryPicker hideHeading showAiRounds={false} extraRounds={rounds} onPick={onPick} /> : <>{fallback}</>;
}
