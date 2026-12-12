import type { ATSIssue } from "@/types/atsReport";

/**
 * Rewriting a line to fix an ATS finding: the same request and the same "is it fixed?" for the
 * ATS card's Rewrite and for Refine on the page.
 */

/** What to do about it. */
export const findingAdvice = (issue: ATSIssue) => issue.fixBody || issue.suggestion || "";

/** The finding in its own words: what the AI is asked to fix. */
export function findingGoal(issue: ATSIssue): string {
  return [issue.title, issue.description, findingAdvice(issue)].filter(Boolean).join(" — ");
}

/** "Too short" findings say the floor ("recommended: 10–35"); options below it wouldn't fix anything. */
export function findingMinWords(issue: ATSIssue): number | undefined {
  if (!/too short/i.test(issue.title ?? "")) return undefined;
  return Number(issue.description?.match(/recommended:?\s*(\d+)/i)?.[1]) || 10;
}

/** Generic / vague lines: suggestions are starters, the person must add real details. */
export function findingNeedsDetails(issue: ATSIssue): boolean {
  return /vague|generic|lack of specific|too general|not specific|add (more )?detail|specificity|without (clear |concrete )?detail|\b(more|specific|additional|further) (details?|examples?|context|information|contributions|challenges)\b|\belaborat|\bprovide (insights?|context)\b/i.test(
    `${issue.title} ${issue.description} ${findingAdvice(issue)}`,
  );
}

/** "{X}", "{XX%}", "{N}" or "[X%]", "[N users]": a number the AI left for the person to fill in. */
export const BLANK_RE = /\{[^{}\n]{0,15}\}|\[(?:X%?|N|\$X|X [a-z]+|N [a-z]+)\]/;

const numbersIn = (text: string): string[] =>
  text.toLowerCase().match(/\d+(?:[.,]\d+)*|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|dozen|half|twice|doubled|tripled)\b/g) ?? [];

const wordsIn = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];

/**
 * What is still missing for the finding once `text`, made from `option`, is in the resume. Only
 * the person knows it: the figure the option left a blank for, or (a vague line) real details.
 */
export function stillMissing(option: string, text: string, needsDetails = false): "number" | "details" | null {
  const hadNumbers = numbersIn(option);
  const newNumber = numbersIn(text).some((n) => !hadNumbers.includes(n));
  if (BLANK_RE.test(option)) return newNumber ? null : "number";
  if (!needsDetails || newNumber) return null;
  const hadWords = wordsIn(option);
  return wordsIn(text).filter((w) => !hadWords.includes(w)).length >= 2 ? null : "details";
}
