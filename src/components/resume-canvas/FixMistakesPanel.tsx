"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, CheckCircle2, ChevronDown, Copy, EyeOff, Info, Loader2, Lock, RefreshCw, Sparkles } from "lucide-react";
import { resumeApi } from "@/lib/api";
import { resumeRefusalFrom } from "@/components/b2b/student/ResumePolicyGuard";
import type { ATSCheckId, ATSCheckResult, ATSIgnoredIssue, ATSIssue, ATSReportV3 } from "@/types/atsReport";
import { countSetAsideIssues } from "@/types/atsReport";
import { SetAsideLink } from "@/components/ats-checker/SetAsideLink";
import type { SuggestionAt } from "@/lib/suggestionApply";
import { SuggestionPicker } from "./SuggestionPicker";
import type { RoleRef } from "@/lib/aiBuildMetaApply";
import { AtsParseCard } from "./AtsParseCard";
import { SkillPlacementBox, orphanSkillsFrom, type SkillPlacementApi } from "./SkillPlacementBox";
import { ScoreBreakdown } from "./ScoreBreakdown";
import type { AtsParseResult } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ProBadge } from "@/components/ui/badge";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";
import { ScoreRing, scoreBand } from "./CanvasChrome";
import type { CanvasMark } from "./CanvasInteractionLayer";
import { isSampleLine } from "@/lib/sampleText";
import { keywordOnResume } from "./jobKeywords";
import { BetaBadge } from "@/components/ui/beta-badge";
import { findingGoal, findingMinWords, findingNeedsDetails } from "./findingRewrite";
import type { ResumeEditorFeatureId } from "@/lib/api";

/** Our own check: "{XX%}"-style blanks left by suggestions, which would print as-is. */
const PLACEHOLDER_CHECK = "placeholderValues" as ATSCheckId;
const PLACEHOLDER_RE = /\{[^{}\n]{1,15}\}/g;
/** Title the backend uses when a check got no answer from the model (scored 0 until re-run). */
export const INCOMPLETE_TITLE = "Analysis incomplete";

/**
 * Blanks still on the resume. The excerpt is the few words before the blank plus the
 * blank, so two identical "{XX%}" in different bullets highlight separately.
 */
export function placeholderIssues(text: string): ATSIssue[] {
  const issues: ATSIssue[] = [];
  for (const line of text.split(/\n/)) {
    for (const match of line.matchAll(PLACEHOLDER_RE)) {
      const context = line.trim().replace(/\s+/g, " ");
      const before = line.slice(0, match.index ?? 0).trim().split(/\s+/).slice(-4).join(" ");
      issues.push({
        title: "Fill in the real number",
        description: `“${context.length > 140 ? `${context.slice(0, 137)}…` : context}” — replace ${match[0]} with your actual result before you send this.`,
        excerpt: `${before} ${match[0]}`.trim(),
        severity: "fail",
      } as ATSIssue);
    }
  }
  for (const raw of text.split(/\n/)) {
    const line = raw.trim().replace(/\s+/g, " ");
    if (!isSampleLine(line)) continue;
    issues.push({
      title: "Replace the sample text",
      description: `“${line.length > 140 ? `${line.slice(0, 137)}…` : line}” is sample text from a new entry — write your own or delete the entry.`,
      excerpt: line,
      severity: "fail",
    } as ATSIssue);
  }
  return issues;
}

const isSampleText = (excerpt: string) => excerpt.split(/\n/).some(isSampleLine);

/** Words only: punctuation and line breaks differ between the quote and the page (lists, tags). */
const squash = (text: string) =>
  text
    .replace(/<[^>]+>/g, " ")
    .replace(/[^\p{L}\p{N}{}%]+/gu, " ")
    .trim()
    .toLowerCase();

/** Fix-list groups, in the order a user should work through them. Every scored check is covered. */
const GROUPS: Array<{ title: string; checks: ATSCheckId[]; tone: CanvasMark["tone"] }> = [
  { title: "Fill in", checks: [PLACEHOLDER_CHECK], tone: "error" },
  { title: "Typos", checks: ["spellingGrammar"], tone: "error" },
  { title: "Red flags recruiters notice", checks: ["credibility", "interviewRisks"], tone: "weak" },
  { title: "Sections & contact", checks: ["essentialSections", "contactInformation", "sectionOrder", "headerLinks", "emailAddress", "datesLinksConsistency", "design", "atsParseRate"], tone: "weak" },
  { title: "Clarity", checks: ["repetition", "bulletsConsistency", "actionVerbs"], tone: "weak" },
  { title: "Fit for the job", checks: ["mustHaveSkillsMatch", "hardSkillsMatch", "softSkillsMatch", "titleMatch", "experienceMatch", "preferredSkillsMatch", "educationMatch", "certificationMatch", "responsibilitiesMatch"], tone: "weak" },
  { title: "Seniority & skills", checks: ["careerProgression", "leadershipSignals", "skillEvidence", "peerBenchmarking"], tone: "weak" },
  { title: "Bias risks", checks: ["ageismDateBias", "employmentGaps"], tone: "weak" },
  { title: "Impact", checks: ["quantifyingImpact"], tone: "weak" },
];

/** "Skills not shown in your work" (ours, or the AI's wording of it). */
const isOrphanSkillsFinding = (issue: ATSIssue) => /skills not shown in your work|orphan/i.test(issue.title ?? "");

/** Findings about structure (dates, links, sections): they quote an entry to point at it, not to reword it. */
const STRUCTURE_CHECKS = new Set<ATSCheckId>(["essentialSections", "contactInformation", "sectionOrder", "headerLinks", "emailAddress", "datesLinksConsistency", "design", "atsParseRate"]);

/** Where a finding lives on the page, for findings that quote no text (e.g. "Missing LinkedIn"). */
const CHECK_SECTION: Partial<Record<ATSCheckId, string>> = {
  contactInformation: "personalInfo",
  headerLinks: "personalInfo",
  emailAddress: "personalInfo",
  titleMatch: "personalInfo",
  mustHaveSkillsMatch: "skills",
  hardSkillsMatch: "skills",
  softSkillsMatch: "skills",
  preferredSkillsMatch: "skills",
  skillEvidence: "skills",
  peerBenchmarking: "skills",
  educationMatch: "education",
  ageismDateBias: "education",
  certificationMatch: "certificates",
  employmentGaps: "experience",
  careerProgression: "experience",
  leadershipSignals: "experience",
  experienceMatch: "experience",
  responsibilitiesMatch: "experience",
  actionVerbs: "experience",
  quantifyingImpact: "experience",
  bulletsConsistency: "experience",
};

/** Findings that praise the resume — shown in the full report, not as things to fix. */
const POSITIVE_KINDS = new Set(["positive", "credibility_positive", "skill_present"]);

/** Short card labels in our own words (not the backend's check names). */
const CARD_LABEL: Partial<Record<ATSCheckId, string>> = {
  [PLACEHOLDER_CHECK]: "Sample text",
  spellingGrammar: "Typo",
  quantifyingImpact: "Add a result",
  repetition: "Repeated word",
  bulletsConsistency: "Bullet length",
  actionVerbs: "Action verbs",
  datesLinksConsistency: "Dates & links",
  headerLinks: "Links",
  emailAddress: "Email",
  essentialSections: "Sections",
  contactInformation: "Contact",
  sectionOrder: "Section order",
  design: "Layout",
  atsParseRate: "Readability",
  credibility: "Credibility",
  interviewRisks: "Interview risk",
  peerBenchmarking: "Common skill",
  careerProgression: "Career story",
  leadershipSignals: "Leadership",
  skillEvidence: "Skill proof",
  ageismDateBias: "Age bias",
  employmentGaps: "Gaps",
  mustHaveSkillsMatch: "Required skills",
  hardSkillsMatch: "Hard skills",
  softSkillsMatch: "Soft skills",
  titleMatch: "Job title",
  experienceMatch: "Experience",
  preferredSkillsMatch: "Nice-to-have skills",
  educationMatch: "Education",
  certificationMatch: "Certifications",
  responsibilitiesMatch: "Responsibilities",
};

export interface FixItem {
  id: string;
  check: ATSCheckResult;
  issue: ATSIssue;
  tone: CanvasMark["tone"];
  /** The model didn't answer for this check — re-run, don't fix or dismiss. */
  incomplete: boolean;
  /** A single word with real replacement words (typo / repeated word chips). */
  wordFix: boolean;
  /** Resume text the finding is about ("" when its excerpt quotes the job ad instead). */
  quote: string;
  /** Replacement words offered as one-tap chips. */
  chips: string[];
}

/** Job-fit checks quote the job ad ("Kafka, Docker…"), not the resume. */
const JOB_FIT_CHECKS = new Set<ATSCheckId>(GROUPS.find((g) => g.title === "Fit for the job")!.checks);
/** Labels from the text the AI reads ("Skills: Python, Go"); the page shows only the list. */
const LAYOUT_LABEL = /^(?:Technical Skills|Skills|Technologies|Tools|Languages|Certifications|Interests):\s*/i;
const quoteOf = (id: ATSCheckId, issue: ATSIssue) =>
  JOB_FIT_CHECKS.has(id) ? "" : (issue.excerpt?.trim().replace(LAYOUT_LABEL, "") ?? "");

function checksById(report: ATSReportV3): Map<ATSCheckId, ATSCheckResult> {
  const map = new Map<ATSCheckId, ATSCheckResult>();
  for (const category of Object.values(report.categories ?? {})) {
    for (const check of category?.checks ?? []) map.set(check.id, check);
  }
  return map;
}

/** Chips must be replacement words, not advice like "vary your vocabulary". */
export function isWordFix(issue: ATSIssue): boolean {
  const excerpt = issue.excerpt?.trim() ?? "";
  if (!excerpt || /\s/.test(excerpt)) return false;
  const alts = (issue.alternatives ?? []).filter(Boolean);
  return alts.length > 0 && alts.every((a) => a.trim().split(/\s+/).length <= 2 && !/\b(your|use|try|vary|avoid)\b/i.test(a));
}

const bare = (word: string) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/**
 * A typo quoted inside a phrase ("over 7 years of experiance" → "… experience"):
 * the one word that changes, so it can be marked and fixed like a single-word typo.
 */
export function typoWord(issue: ATSIssue): { word: string; fix: string } | null {
  const from = issue.excerpt?.trim().split(/\s+/) ?? [];
  const to = issue.rewriteSuggestion?.trim().split(/\s+/) ?? [];
  if (from.length < 2 || from.length !== to.length) return null;
  const changed = from.map((w, i) => i).filter((i) => bare(from[i]) !== bare(to[i]));
  if (changed.length !== 1) return null;
  const word = bare(from[changed[0]]);
  const fix = bare(to[changed[0]]);
  return word && fix ? { word, fix } : null;
}

/**
 * Findings grouped for the panel. With `liveText` (the resume's text now), findings
 * about text that is no longer there are dropped and blanks like "{XX%}" are listed
 * even before the next check.
 */
/**
 * The live placeholder check (same one the hackathon submit and downloads use) as panel
 * findings — it also catches template values like "Tech Company Inc." or "Your Name".
 */
export function placeholderFindingsToIssues(found: Array<{ field: string; message: string }>): ATSIssue[] {
  return found.map((f) => ({
    title: "Replace the placeholder",
    description: f.message,
    // The quoted value is what's on the page ("Skills still contain placeholders (“Skill 1”, …)").
    excerpt: f.message.match(/“([^”]+)”/)?.[1] ?? f.message,
    severity: "fail",
  }) as ATSIssue);
}

/** Sample text the user set aside (Done / Not relevant). The key is "title|excerpt" (see the server's issueDedupe). */
function setAsidePlaceholders(ignored: ATSIgnoredIssue[]): Set<string> {
  return new Set(
    ignored
      .filter((i) => i.checkId === PLACEHOLDER_CHECK && i.issueKey.includes("|"))
      .map((i) => i.issueKey.slice(i.issueKey.indexOf("|") + 1).trim().toLowerCase()),
  );
}

export function withoutSetAside(issues: ATSIssue[], ignored: ATSIgnoredIssue[] = []): ATSIssue[] {
  const setAside = setAsidePlaceholders(ignored);
  return issues.filter((issue) => !setAside.has((issue.excerpt ?? issue.title).trim().toLowerCase()));
}

/** What a finding is about, so its card keeps its id: the check, its title and its quote. */
function findingKey(issue: ATSIssue): string {
  // The orphan-skills finding's list shrinks as skills get added: keyed by its title, it stays
  // the same card (its suggestions aren't worked out again).
  if (isOrphanSkillsFinding(issue)) return issue.title!;
  // "5 times: used" is the same finding once it's "4 times: used".
  const title = (issue.title ?? "").replace(/^\d+ times:\s*/i, "");
  return `${title}|${issue.excerpt ?? ""}`;
}

export function buildFixItems(
  report: ATSReportV3 | null,
  liveText?: string,
  /** Findings from the live placeholder check (see placeholderFindingsToIssues). */
  serverPlaceholders: ATSIssue[] = [],
  /** Quotes (squashed) of cards a suggestion was just applied to: keep showing them. */
  keepQuotes?: Set<string>,
  /**
   * The page's text when this report arrived. A quote that wasn't on the page even then is
   * the AI's own reading ("… Issued: 2024-08"): it can't have been edited away, and it still
   * counts in the score, so its card stays.
   */
  reportText?: string,
  /** Findings the user set aside: sample text found live must stay off the list too. */
  ignored: ATSIgnoredIssue[] = [],
): Array<{ title: string; items: FixItem[] }> {
  if (!report && !liveText) return [];
  const checks = report ? checksById(report) : new Map<ATSCheckId, ATSCheckResult>();
  if (liveText) {
    // Live blanks/sample lines (update as you type) plus what the server also counts —
    // placeholder headings and contact details — so the list matches the score.
    const fromReport = checks.get(PLACEHOLDER_CHECK)?.issues ?? [];
    const seenExcerpts = setAsidePlaceholders(ignored);
    const issues = [...placeholderIssues(liveText), ...serverPlaceholders, ...fromReport].filter((issue) => {
      const key = (issue.excerpt ?? issue.title).trim().toLowerCase();
      if (seenExcerpts.has(key)) return false;
      seenExcerpts.add(key);
      return true;
    });
    checks.set(PLACEHOLDER_CHECK, {
      id: PLACEHOLDER_CHECK,
      label: "Blanks to fill",
      description: "",
      status: issues.length ? "fail" : "pass",
      score: issues.length ? 0 : 100,
      issueCount: issues.length,
      issues,
    } as unknown as ATSCheckResult);
  }
  const live = liveText ? squash(liveText) : null;
  const wordOnPage = (word: string) => ` ${live} `.includes(` ${squash(word)} `);
  const onPageThen = reportText !== undefined ? squash(reportText) : null;
  return GROUPS.map((group) => ({
    title: group.title,
    items: group.checks.flatMap((id) => {
      const check = checks.get(id);
      if (!check || check.status === "skipped") return [];
      // Content-based ids (ignoring an issue re-sends the report, so indexes would shift);
      // only identical findings get #2, #3…
      const seen = new Map<string, number>();
      const current = check.issues.filter(
        (issue) =>
          !POSITIVE_KINDS.has(issue.kind ?? "") &&
          // Sample text is listed once under "Fill in", not as a short bullet or vague claim too.
          (id === PLACEHOLDER_CHECK || !quoteOf(id, issue) || !isSampleText(quoteOf(id, issue))) &&
          // Quoted text the user has since changed: the card no longer applies.
          (!live ||
            !quoteOf(id, issue) ||
            (isWordFix(issue)
              ? wordOnPage(quoteOf(id, issue))
              : live.includes(squash(quoteOf(id, issue))) ||
                !!keepQuotes?.has(squash(quoteOf(id, issue))) ||
                (onPageThen !== null && !onPageThen.includes(squash(quoteOf(id, issue)))))),
      );
      return current.map((issue) => {
        const key = findingKey(issue);
        const typo = id === "spellingGrammar" && !isWordFix(issue) ? typoWord(issue) : null;
        const wordFix = isWordFix(issue) || !!typo;
        const n = (seen.get(key) ?? 0) + 1;
        seen.set(key, n);
        return {
          id: `${id}:${key}#${n}`,
          check,
          issue,
          tone: group.tone,
          incomplete: issue.title === INCOMPLETE_TITLE,
          wordFix,
          quote: typo?.word ?? quoteOf(id, issue),
          chips: typo ? [typo.fix] : wordFix ? (issue.alternatives ?? []).filter(Boolean).slice(0, 5) : [],
        };
      });
    }),
  }));
}

/** Can AI reword the line this finding quotes? (Not a typo's word, a blank, or a date / section finding.) */
function canRewriteFinding({ check, quote, wordFix }: FixItem): boolean {
  return !wordFix && check.id !== PLACEHOLDER_CHECK && !STRUCTURE_CHECKS.has(check.id) && quote.split(/\s+/).length >= 4 && !/^(sample|your)\b/i.test(quote);
}

/** The open findings about this text that a rewrite of it can fix, the picked card's first. */
export function findingsOnText(groups: Array<{ items: FixItem[] }>, resolved: Set<string>, lines: string[], activeId?: string | null): FixItem[] {
  const texts = lines.map(squash).filter((t) => t.split(" ").length >= 4);
  const titles = new Set<string>();
  return groups
    .flatMap((g) => g.items)
    .filter((i) => !i.incomplete && !resolved.has(i.id) && canRewriteFinding(i) && !isOrphanSkillsFinding(i.issue))
    // The quote is (part of) the line, or the line is part of the quote.
    .filter((i) => texts.some((t) => t.includes(squash(i.quote)) || squash(i.quote).includes(t)))
    .sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId))
    .filter((i) => !titles.has(i.issue.title) && titles.add(i.issue.title))
    .slice(0, 3);
}

/**
 * Highlights for the page: the exact text each open finding is about (red boxes by
 * default). Findings without a quote carry their section, outlined when picked.
 */
export function fixMarks(groups: Array<{ items: FixItem[] }>, resolved: Set<string>): CanvasMark[] {
  return groups.flatMap((g) =>
    g.items
      .filter((item) => !resolved.has(item.id) && !item.incomplete)
      .filter((item) => item.quote.length > 1 || !!CHECK_SECTION[item.check.id])
      .map((item) => ({
        id: item.id,
        text: item.quote,
        tone: item.tone,
        wholeWord: item.wordFix,
        // A typo's word is marked inside the phrase it was quoted in.
        phrase: item.wordFix && item.issue.excerpt !== item.quote ? item.issue.excerpt : undefined,
        section: CHECK_SECTION[item.check.id],
        // Shown on hover so a highlight says why it's marked before you click it.
        label: item.issue.title,
      })),
  );
}

/**
 * Why the number is low while sample text is left (`cap`: where the last check held it, if it did).
 * The score only moves on a check, so sample text found since then hasn't lowered it yet.
 */
export function sampleCapText(cap: number | undefined, score?: number | null): string {
  if (typeof cap === "number" && typeof score === "number" && score > cap) {
    return `Your next check will hold the score at ${cap} until sample text is replaced.`;
  }
  return typeof cap === "number" ? `Held at ${cap} until sample text is replaced.` : "Sample text holds your score down until it's replaced.";
}

/** Cards shown first: things to change in the text right now. */
const TOP_GROUPS = new Set(["Fill in", "Typos", "Clarity", "Impact"]);

/** Every other check is a score row (expand for its findings), grouped the way a reader judges a resume. */
const ROW_SECTIONS: Array<{ title: string; checks: ATSCheckId[]; handled?: boolean; cardsAbove?: boolean }> = [
  { title: "Writing", checks: [PLACEHOLDER_CHECK, "spellingGrammar", "repetition", "bulletsConsistency", "quantifyingImpact"], cardsAbove: true },
  { title: "How a recruiter reads it", checks: ["credibility", "interviewRisks", "peerBenchmarking", "skillEvidence", "careerProgression", "leadershipSignals", "ageismDateBias", "employmentGaps"] },
  { title: "Basics", checks: ["essentialSections", "contactInformation", "sectionOrder", "datesLinksConsistency", "headerLinks", "emailAddress"] },
  { title: "Fit for this job", checks: ["mustHaveSkillsMatch", "hardSkillsMatch", "softSkillsMatch", "titleMatch", "actionVerbs", "experienceMatch", "educationMatch", "certificationMatch", "responsibilitiesMatch", "preferredSkillsMatch"] },
  { title: "Taken care of by the builder", checks: ["atsParseRate", "fileFormatSize", "design", "fileNameCheck"], handled: true },
];

/** Our own names for the score rows. */
const ROW_LABEL: Partial<Record<ATSCheckId, string>> = {
  credibility: "Credibility",
  interviewRisks: "Interview questions it raises",
  peerBenchmarking: "Skills recruiters expect",
  skillEvidence: "Skills backed by your work",
  careerProgression: "Career story",
  leadershipSignals: "Leadership",
  ageismDateBias: "Age signals",
  employmentGaps: "Gaps & short stints",
  essentialSections: "Sections",
  contactInformation: "Contact details",
  sectionOrder: "Section order",
  datesLinksConsistency: "Dates & links",
  headerLinks: "Profile links",
  emailAddress: "Email",
  placeholderValues: "Sample text & blanks",
  spellingGrammar: "Spelling & grammar",
  repetition: "Repeated words",
  bulletsConsistency: "Bullet style",
  quantifyingImpact: "Numbers & impact",
  mustHaveSkillsMatch: "Must-have skills",
  hardSkillsMatch: "Technical skills",
  softSkillsMatch: "Soft skills",
  titleMatch: "Job title",
  actionVerbs: "Action verbs",
  experienceMatch: "Years of experience",
  educationMatch: "Education",
  certificationMatch: "Certifications",
  responsibilitiesMatch: "Job responsibilities",
  preferredSkillsMatch: "Nice-to-have skills",
  atsParseRate: "Readable by ATS",
  fileFormatSize: "File format & size",
  design: "Layout",
  fileNameCheck: "File name",
};

function rowBand(score: number): { label: string; className: string } {
  if (score >= 80) return { label: "strong", className: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" };
  if (score >= 60) return { label: "fair", className: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" };
  return { label: "weak", className: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" };
}

const POSITIVE = new Set(["positive", "credibility_positive", "skill_present"]);

/** One check as a row: score pill, and on expand its summary, what works, findings and quick actions. */
function CheckRow({
  check,
  handled,
  cardsAbove,
  onShowAbove,
  items,
  activeId,
  activeIds,
  renderCard,
  onAddSkill,
  liveText,
}: {
  check: ATSCheckResult;
  handled?: boolean;
  /** Its cards are in "Fix these first" above: the row shows the status and points there. */
  cardsAbove?: boolean;
  onShowAbove?: (item: FixItem) => void;
  items: FixItem[];
  activeId: string | null;
  activeIds?: string[];
  renderCard: (item: FixItem) => React.ReactNode;
  onAddSkill?: (skill: string) => void;
  liveText?: string;
}) {
  const open = items.filter((i) => !i.incomplete);
  const incomplete = items.some((i) => i.incomplete);
  const selected = activeIds?.length ? activeIds : activeId ? [activeId] : [];
  const holdsActive = !cardsAbove && open.some((i) => selected.includes(i.id));
  const [expanded, setExpanded] = useState(false);
  const isOpen = expanded || holdsActive;
  const score = handled && check.status === "pass" ? 100 : check.score;
  const band = rowBand(score);
  const summary = check.summary as { headline?: string; intro?: string; strongTrustSignal?: string } | undefined;
  const positives = check.issues.filter((i) => POSITIVE.has(i.kind ?? ""));
  const meta = (check.meta ?? {}) as { benchmarkSkills?: Array<{ name: string; present: boolean }>; missing?: string[] };
  const skills = meta.benchmarkSkills ?? [];
  const live = (liveText ?? "").toLowerCase();
  // A skill the user has just added counts as present right away.
  const missingSkills = skills.filter((sk) => !sk.present && !live.includes(sk.name.toLowerCase()));
  const presentCount = skills.length - missingSkills.length;
  // Required skills from the job ad still missing ("REST or gRPC" offers each form).
  const jobSkills =
    check.id === "mustHaveSkillsMatch"
      ? [...new Set((meta.missing ?? []).flatMap((m) => m.split(/\s+or\s+/i)).map((m) => m.trim()).filter(Boolean))].filter(
          (sk) => !keywordOnResume(sk, live),
        )
      : [];
  // Peer skills are counted live (adding one from the chips removes it right away).
  const toFix = check.id === "peerBenchmarking" && skills.length ? missingSkills.length : open.length;
  const headline =
    check.id === "peerBenchmarking" && skills.length
      ? missingSkills.length
        ? `${missingSkills.length} skill${missingSkills.length === 1 ? "" : "s"} recruiters usually look for ${missingSkills.length === 1 ? "is" : "are"} missing.`
        : "You cover the skills recruiters usually look for."
      : summary?.headline || summary?.intro;

  return (
    <div>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={isOpen}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-muted/40"
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="truncate text-sm font-medium text-foreground">{ROW_LABEL[check.id] ?? check.label}</span>
          {check.beta ? <BetaBadge /> : null}
        </span>
        {toFix ? <span className="text-[11px] text-muted-foreground">{toFix} to fix</span> : null}
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", incomplete ? "bg-muted text-muted-foreground" : band.className)}>
          {incomplete ? "not checked" : `${score}% · ${handled && check.status === "pass" ? "handled" : band.label}`}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
      </button>
      {isOpen ? (
        <div className="space-y-2.5 px-3 pb-3">
          {headline ? <p className="text-xs text-muted-foreground">{headline}</p> : null}
          {handled && check.status === "pass" ? (
            <p className="text-xs text-muted-foreground">Our PDF export already handles this.</p>
          ) : null}
          {check.id === "peerBenchmarking" && skills.length ? (
            <div className="rounded-lg border border-border p-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                <span>Typical skills for this role</span>
                <span>
                  {presentCount} / {skills.length}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-muted">
                <div className="h-1.5 rounded-full bg-primary" style={{ width: `${Math.round((presentCount / skills.length) * 100)}%` }} />
              </div>
              {missingSkills.length && onAddSkill ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {missingSkills.map((sk) => (
                    <Chip key={sk.name} add title="I have this — add it to Skills" onClick={() => onAddSkill(sk.name)}>
                      {sk.name}
                    </Chip>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          {jobSkills.length && onAddSkill ? (
            <div className="rounded-lg border border-border p-2.5">
              <p className="text-[11px] font-semibold text-muted-foreground">Have any of these? Add them to Skills</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {jobSkills.map((sk) => (
                  <Chip key={sk} add title="I have this — add it to Skills" onClick={() => onAddSkill(sk)}>
                    {sk}
                  </Chip>
                ))}
              </div>
            </div>
          ) : null}
          {summary?.strongTrustSignal || positives.length ? (
            <div className="rounded-lg bg-emerald-50 p-2.5 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
              <p className="mb-1 font-semibold">Working for you</p>
              <ul className="space-y-0.5">
                {summary?.strongTrustSignal ? <li>{summary.strongTrustSignal}</li> : null}
                {positives.slice(0, 4).map((p) => (
                  <li key={p.title}>{p.description || p.title}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {open.length && cardsAbove ? (
            <button type="button" onClick={() => onShowAbove?.(open[0])} className="text-xs font-semibold text-primary hover:underline">
              Show {open.length === 1 ? "it" : `the ${open.length}`} above
            </button>
          ) : open.length && !(check.id === "peerBenchmarking" && skills.length) ? (
            <div className="space-y-2">{open.map((item) => renderCard(item))}</div>
          ) : !handled && !incomplete && !(check.id === "peerBenchmarking" && missingSkills.length) ? (
            score < 80 && check.issues.some((i) => !POSITIVE.has(i.kind ?? "")) ? (
              // Its findings were about text that has changed since — the score is from before.
              <p className="text-xs text-muted-foreground">You&apos;ve changed these lines. Re-check to update.</p>
            ) : score < 80 ? (
              // Scored low without pointing at any line: say so rather than suggest the user changed something.
              <p className="text-xs text-muted-foreground">No specific line flagged.</p>
            ) : (
              <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" /> All good.
              </p>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** One row of chips instead of on/off switches: All, or just the kinds of tips you pick. */
function FilterChips({
  groups,
  hidden,
  onChange,
  count,
}: {
  groups: Array<{ title: string; items: FixItem[] }>;
  hidden?: Set<string>;
  onChange: (next: Set<string>) => void;
  count: (item: FixItem) => boolean;
}) {
  const kinds = [...TOP_GROUPS].map((title) => ({
    title,
    n: (groups.find((g) => g.title === title)?.items ?? []).filter(count).length,
    on: !hidden?.has(title),
  }));
  const all = kinds.every((k) => k.on);
  const total = kinds.filter((k) => k.on).reduce((n, k) => n + k.n, 0);
  const pick = (title: string) => {
    // From "All", a chip shows just that kind; after that, chips add or remove kinds.
    const shown = new Set(all ? [title] : kinds.filter((k) => k.on !== (k.title === title)).map((k) => k.title));
    onChange(shown.size === 0 || shown.size === kinds.length ? new Set() : new Set(kinds.map((k) => k.title).filter((t) => !shown.has(t))));
  };
  return (
    <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Show tips for">
      <Chip selected={all} onClick={() => onChange(new Set())}>
        All {all ? total : ""}
      </Chip>
      {kinds
        .filter((k) => k.n > 0 || (!all && k.on))
        .map((k) => (
          <Chip key={k.title} selected={!all && k.on} onClick={() => pick(k.title)}>
            {k.title} {k.n}
          </Chip>
        ))}
    </div>
  );
}

/** Pencil with a spark: "rewrite with AI" in one glyph. */
function AiPencilIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21.17 6.81a1 1 0 0 0-3.98-3.98L5.84 14.17a2 2 0 0 0-.5.83l-1.32 4.36a.5.5 0 0 0 .62.62l4.36-1.32a2 2 0 0 0 .83-.5z" />
      <path d="m15 5 4 4" />
      <path d="M6 1.8l.9 2.3 2.3.9-2.3.9L6 8.2l-.9-2.3L2.8 5l2.3-.9z" fill="currentColor" strokeWidth={1} />
    </svg>
  );
}

function TipIconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:h-3.5 [&_svg]:w-3.5"
    >
      {children}
    </button>
  );
}

function IssueCard({
  item,
  active,
  onLocate,
  onApply,
  onApplyRewrite,
  onUndo,
  onIgnore,
  onDone,
  targetRole,
  lineOf,
  skillPlacement,
  roleOf,
  onAddRoleLine,
  aiOff = false,
}: {
  /** No AI rewrites here (institute plan without the AI writer). */
  aiOff?: boolean;
  roleOf?: (quote: string) => RoleRef | null;
  onAddRoleLine?: (role: RoleRef, text: string) => boolean;
  /** Orphan skills: find where each belongs and add it there (not a replacement). */
  skillPlacement?: SkillPlacementApi;
  item: FixItem;
  active: boolean;
  onLocate: (opts?: { toggle?: boolean }) => void;
  onApply: (improved: string) => boolean;
  /**
   * Put a reworded sentence in (edited or not). `previous`: what this card last put in and
   * where, so applying another option replaces it. Returns where it went, or null.
   */
  onApplyRewrite?: (text: string, previous: { at: SuggestionAt; text: string } | null, fixed: boolean) => SuggestionAt | null;
  onUndo?: () => void;
  onIgnore: () => void;
  /** "I've handled it": hides the card until the next check (doesn't change the score). */
  onDone?: () => void;
  targetRole?: string;
  /** The whole bullet a quote is part of (see lineContaining). */
  lineOf?: (quote: string) => string | null;
}) {
  const { issue, check } = item;
  const [ai, setAi] = useState<{ loading: boolean; options: string[]; needsDetails?: boolean; error?: string }>({ loading: false, options: [] });
  const [copied, setCopied] = useState(false);
  /** What this card last put in the resume, and where (applying again replaces it). */
  /** What went in from this card, oldest first (Undo steps back one). */
  const [appliedStack, setAppliedStack] = useState<Array<{ at: SuggestionAt; text: string }>>([]);
  const applied = appliedStack.length ? appliedStack[appliedStack.length - 1] : null;
  const excerpt = item.quote;
  const jobQuote = !excerpt ? (issue.excerpt?.trim() ?? "") : "";
  const isWord = item.wordFix;
  const isBlank = check.id === PLACEHOLDER_CHECK;
  const chips = item.chips;
  const label = CARD_LABEL[check.id] ?? "Suggestion";
  const heading =
    isWord && check.id === "spellingGrammar"
      ? "Possible typo"
      : isWord && check.id === "repetition"
        ? "Used a lot — try a different word"
        : issue.title;
  const locatable = !!excerpt || !!CHECK_SECTION[check.id];
  // Whole-bullet suggestions only: a fragment would replace the entire line.
  const canTapRewrite =
    !!excerpt && !isWord && !isBlank && !!issue.rewriteSuggestion && issue.rewriteSuggestion.trim() !== excerpt;
  // A finding about a role as a whole (it quotes the role's heading): add a line there instead.
  const role = excerpt && roleOf && onAddRoleLine && !isWord && !isBlank ? roleOf(excerpt) : null;
  const canAskAi = !aiOff && !role && canRewriteFinding(item);
  const howToFix = issue.fixBody || issue.suggestion;
  /** Generic / vague lines: coach suggestions are starters — user must add real details. */
  const needsDetails = !isWord && !isBlank && (findingNeedsDetails(issue) || !!ai.needsDetails);
  // Skills listed but never shown in the work: these need adding in the right place, not replacing.
  const orphanSkills =
    check.id === "skillEvidence" && skillPlacement && /orphan|not (evidenced|shown|backed|mentioned)|listed but/i.test(`${issue.title} ${issue.description}`)
      ? orphanSkillsFrom(issue.excerpt ?? excerpt ?? "")
      : [];
  // Picked from elsewhere (job checklist "Show", a mark on the page): bring the card into view.
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active) return;
    // The picked card goes to the top of the panel (not just "into view" at its bottom edge),
    // so what the red box on the page means is the first thing the user reads.
    const frame = requestAnimationFrame(() => {
      const card = cardRef.current;
      if (!card) return;
      let scroller: HTMLElement | null = card.parentElement;
      while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
      if (!scroller) {
        card.scrollIntoView({ block: "start", behavior: "smooth" });
        return;
      }
      const top = card.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 8;
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      scroller.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  const rewrite = async () => {
    setAi({ loading: true, options: [] });
    if (role) {
      try {
        const goal = findingGoal(issue);
        const { options } = await resumeApi.aiRewrite({ text: role.lines.join("\n") || role.title, kind: "newBullet", role: role.title, company: role.company, targetRole, goal });
        setAi({ loading: false, options, error: options.length ? undefined : "Couldn't write a new line from what this role already says. Add one yourself on the page." });
      } catch (e) {
        setAi({ loading: false, options: [], error: resumeRefusalFrom(e)?.message ?? "Couldn't reach AI. Try again." });
      }
      return;
    }
    try {
      // Options replace the whole bullet, so the AI rewrites the whole bullet (keeping all of it),
      // not just the part the finding quotes.
      const line = lineOf?.(excerpt) ?? excerpt;
      const focus = line !== excerpt ? ` — the problem is in: “${excerpt}”` : "";
      const { options, needsDetails } = await resumeApi.aiRewrite({ text: line, kind: "bullet", targetRole, goal: `${findingGoal(issue)}${focus}`, minWords: findingMinWords(issue) });
      setAi({ loading: false, options, needsDetails, error: options.length ? undefined : "No better wording found." });
    } catch (e) {
      setAi({ loading: false, options: [], error: resumeRefusalFrom(e)?.message ?? "Couldn't reach AI. Try again." });
    }
  };

  // One line of guidance: the fix if there is one, else what's wrong (the heading already names it).
  const guidance = isWord || isBlank ? (isBlank ? issue.description : "") : howToFix || issue.description;
  const suggestions = [...(canTapRewrite ? [issue.rewriteSuggestion!] : []), ...ai.options].filter((o, i, all) => all.indexOf(o) === i);
  const showPicker = !role && !!onApplyRewrite && !orphanSkills.length && suggestions.length > 0;
  // One main action: AI writes options only while there are none to pick from (the picker
  // then offers "New options" itself).
  const showAiButton = (role && !ai.options.length) || (canAskAi && !orphanSkills.length && !showPicker && !(!onApplyRewrite && ai.options.length));

  return (
    <div
      ref={cardRef}
      role={locatable ? "button" : undefined}
      tabIndex={locatable ? 0 : undefined}
      onClick={
        locatable
          ? (e) => onLocate({ toggle: e.metaKey || e.ctrlKey || e.shiftKey })
          : undefined
      }
      onKeyDown={(e) => {
        // On the card itself: Return in a text box or on a button inside it is theirs.
        if (locatable && e.key === "Enter" && e.target === e.currentTarget) onLocate({ toggle: e.metaKey || e.ctrlKey || e.shiftKey });
      }}
      data-guide="ats-finding"
      data-active={active || undefined}
      title={locatable ? "Click to highlight · Cmd/Ctrl+click to select several" : undefined}
      className={cn(
        "rounded-[14px] border bg-card p-3 text-left transition-shadow",
        locatable && "cursor-pointer",
        active ? "border-primary shadow-md" : "border-border hover:shadow-sm",
      )}
    >
      <div className="flex items-start gap-1.5">
        <span className={cn("mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full", item.tone === "error" ? "bg-red-500" : "bg-amber-500")} title={label} />
        <p className="min-w-0 flex-1 text-sm font-medium leading-snug text-foreground">{heading}</p>
      </div>
      {excerpt && !isBlank ? (
        <p
          className={cn(
            "mt-1 text-xs",
            isWord && !applied ? "font-mono text-rose-700 dark:text-rose-300" : "line-clamp-3 text-muted-foreground",
          )}
        >
          {applied ? `“${applied.text}”` : isWord ? excerpt : `“${excerpt}”`}
        </p>
      ) : null}
      {jobQuote ? <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">Job ad: {jobQuote}</p> : null}
      {!applied && guidance ? <p className="mt-1.5 text-xs leading-relaxed text-foreground/75">{guidance}</p> : null}
      {!applied && issue.interviewQuestion ? (
        <p className="mt-1 text-xs italic text-muted-foreground">They may ask: “{issue.interviewQuestion}”</p>
      ) : null}
      {needsDetails && !showPicker && !applied ? (
        <p className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">Needs more detail — add what you did, the tools and a result.</p>
      ) : null}
      {chips.length || (canTapRewrite && !onApplyRewrite && !orphanSkills.length) ? (
        <div className="mt-2 flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
          {chips.map((chip) => (
            <Chip key={chip} onClick={() => onApply(chip)} title="Swap it in" className="px-3 py-1 font-semibold">
              {chip}
            </Chip>
          ))}
          {canTapRewrite && !onApplyRewrite && !orphanSkills.length ? (
            <button
              type="button"
              onClick={() => onApply(issue.rewriteSuggestion!)}
              title="Use this wording"
              className="w-full rounded-md border border-border px-2.5 py-1.5 text-left text-xs text-foreground hover:border-primary/60 hover:bg-primary/[0.04]"
            >
              {issue.rewriteSuggestion}
            </button>
          ) : null}
        </div>
      ) : null}
      {orphanSkills.length && skillPlacement ? <SkillPlacementBox skills={orphanSkills} api={skillPlacement} /> : null}
      {role && ai.options.length ? (
        <div onClick={(e) => e.stopPropagation()}>
          <p className="mt-2 text-[11px] text-muted-foreground">
            New bullet under <span className="font-semibold text-foreground">{role.title}</span>
          </p>
          <SuggestionPicker
            options={ai.options}
            applyLabel="Add this line"
            needsDetails={needsDetails}
            onUndo={onUndo}
            onRewrite={() => void rewrite()}
            rewriting={ai.loading}
            onApply={(text) => {
              const ok = onAddRoleLine!(role, text);
              if (ok) onDone?.();
              return ok;
            }}
          />
        </div>
      ) : null}
      {showPicker ? (
        <SuggestionPicker
          options={suggestions}
          fixesFinding
          needsDetails={needsDetails}
          applyLabel={needsDetails ? "Put in after editing" : "Put this in"}
          onRewrite={canAskAi ? () => void rewrite() : undefined}
          rewriting={ai.loading}
          onUndo={
            onUndo
              ? () => {
                  onUndo();
                  setAppliedStack((stack) => stack.slice(0, -1));
                }
              : undefined
          }
          onApply={(text, fixed) => {
            const at = onApplyRewrite!(text, applied, fixed);
            if (at) setAppliedStack((stack) => [...stack, { at, text }]);
            return !!at;
          }}
        />
      ) : null}
      {!role && !onApplyRewrite && ai.options.length ? (
        <ul className="mt-2 space-y-1.5" onClick={(e) => e.stopPropagation()}>
          {ai.options.map((option) => (
            <li key={option}>
              <button
                type="button"
                onClick={() => onApply(option)}
                className="w-full rounded-md border border-border px-2.5 py-1.5 text-left text-xs hover:border-primary hover:bg-muted/40"
              >
                {option}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {ai.error ? <p className="mt-1.5 text-xs text-muted-foreground">{ai.error}</p> : null}
      <div className="mt-2.5 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        {showAiButton ? (
          <button
            type="button"
            onClick={() => void rewrite()}
            disabled={ai.loading}
            aria-label={role ? undefined : "Rewrite with AI"}
            title={role ? undefined : "Rewrite with AI"}
            className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            {ai.loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AiPencilIcon />}
            {role ? "Write a line for this role" : "Rewrite"}
          </button>
        ) : null}
        <div className="ml-auto flex items-center gap-0.5">
          {onDone ? (
            <TipIconButton label="Mark done" onClick={onDone}>
              <Check />
            </TipIconButton>
          ) : null}
          <TipIconButton label="Not relevant" onClick={onIgnore}>
            <EyeOff />
          </TipIconButton>
          {excerpt && typeof navigator !== "undefined" && navigator.clipboard ? (
            <TipIconButton
              label={copied ? "Copied" : "Copy the line"}
              onClick={() => {
                void navigator.clipboard
                  .writeText(excerpt)
                  .then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1500);
                  })
                  .catch(() => {});
              }}
            >
              {copied ? <Check className="text-emerald-500" /> : <Copy />}
            </TipIconButton>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function FixMistakesPanel({
  top,
  report,
  score,
  checking,
  edited,
  resolved,
  activeId,
  activeIds,
  onLocate,
  onApply,
  onIgnore,
  onRecheck,
  onFixAll,
  fixingAll = false,
  fixAllLocked = false,
  skillPlacement,
  aiOff = false,
  onCheckAtsParse,
  targetRole,
  liveText,
  reportText,
  onDone,
  onAddSkill,
  hiddenGroups,
  onHiddenGroupsChange,
  livePlaceholders,
  onApplyRewrite,
  onUndo,
  lineOf,
  onRestoreSetAside,
  improvedFrom,
  roleOf,
  onAddRoleLine,
  extra,
  betaTools,
  ignoredIssues,
  children,
}: {
  /** Findings the user set aside (sample text found live stays off the list too). */
  ignoredIssues?: ATSIgnoredIssue[];
  /** Tools Super Admin marked Beta: shown with a "Beta" tag. */
  betaTools?: ReadonlySet<ResumeEditorFeatureId>;
  /** Sample-text notice and "What's left for you": shown under the score. */
  top?: React.ReactNode;
  /** The score before the AI rewrite ("Improve with AI", or the rewrite kept at sign-up). */
  improvedFrom?: number;
  /** Brings back the findings they set aside (Ignore / Mark as fixed). */
  onRestoreSetAside?: () => Promise<void>;
  /** The whole bullet a quote is part of (AI Coach rewrites that, not just the quote). */
  lineOf?: (quote: string) => string | null;
  /** Live placeholder findings (sample text the report may not know about yet). */
  livePlaceholders?: ATSIssue[];
  /** Put a (possibly edited) reworded sentence in (`fixed`: it answers the finding); returns where it went, or null. */
  onApplyRewrite?: (item: FixItem, text: string, previous: { at: SuggestionAt; text: string } | null, fixed: boolean) => SuggestionAt | null;
  onUndo?: () => void;
  /** Suggestion types the user switched off (their cards and page marks are hidden). */
  hiddenGroups?: Set<string>;
  onHiddenGroupsChange?: (next: Set<string>) => void;
  /** The resume's text now (keeps the list in step with edits). */
  liveText?: string;
  /** The page's text when `report` arrived (see buildFixItems). */
  reportText?: string;
  onDone?: (item: FixItem) => void;
  /** One-click "add to Skills" for skills recruiters expect. */
  onAddSkill?: (skill: string) => void;
  report: ATSReportV3 | null;
  score: number | null;
  checking: boolean;
  /** Last full-check score is stale (edits since); findings may have refreshed without a new number. */
  edited: boolean;
  resolved: Set<string>;
  activeId: string | null;
  /** Multi-selected finding ids (Cmd/Ctrl+click). Falls back to [activeId]. */
  activeIds?: string[];
  onLocate: (id: string, opts?: { toggle?: boolean }) => void;
  onApply: (item: FixItem, improved: string) => boolean;
  onIgnore: (item: FixItem) => void;
  onRecheck: () => void;
  /** Absent: no "Match a job" button. */
  onTailor?: () => void;
  /**
   * Institute plan without the AI writer: no AI rewrites on the cards (the page also leaves out
   * Fix all, Match a job, new role lines and skill placement).
   */
  aiOff?: boolean;
  /** How ATS read the resume (builds the real PDF; run on demand). */
  onCheckAtsParse?: () => Promise<AtsParseResult>;
  /** "Fix all with AI": rewrite to fix every AI-fixable finding, then review each change. */
  onFixAll?: () => void;
  /** Fix all is a paid feature this person doesn't have: show a lock (clicking still opens the upgrade). */
  fixAllLocked?: boolean;
  /** Orphan skills: where each belongs on the resume, added on one click. */
  skillPlacement?: SkillPlacementApi;
  fixingAll?: boolean;
  targetRole?: string;
  /** The full ATS report, shown under the fix list. */
  children?: React.ReactNode;
  /** Shown under the score: e.g. the skills recruiters for this role look for. */
  extra?: React.ReactNode;
  /** The role a finding points at by its heading (not a line): its fix is a new line there. */
  roleOf?: (quote: string) => RoleRef | null;
  /** Add a line under that role; false when it couldn't. */
  onAddRoleLine?: (role: RoleRef, text: string) => boolean;
}) {
  // Cards a suggestion was applied to stay (showing what went in) so another option can replace it.
  const [keepQuotes, setKeepQuotes] = useState<Set<string>>(() => new Set());
  // …and survive the re-score after each save, which drops findings that are now fixed.
  const [pinned, setPinned] = useState<Map<string, FixItem>>(() => new Map());
  // A new full check read the resume again: what was fixed or kept on show before it is history.
  const appliedIds = useRef<Set<string>>(new Set());
  const [checkedText, setCheckedText] = useState(report?.analyzedText);
  if (report && report.analyzedText !== checkedText) {
    setCheckedText(report.analyzedText);
    setKeepQuotes(new Set());
    setPinned(new Map());
    appliedIds.current = new Set();
  }
  const groups = useMemo(() => {
    const built = buildFixItems(report, liveText, livePlaceholders, keepQuotes, reportText, ignoredIssues);
    if (!pinned.size) return built;
    // A fresh report can reuse a pinned card's id for another finding (the 2nd copy of a
    // repeated bullet becomes "#1" once the 1st is fixed): give that one its own id. The same
    // finding back again (its fix was undone) is compared by content: each report is new objects.
    const sameFinding = (a: ATSIssue, b: ATSIssue) =>
      a === b || (a.title === b.title && a.excerpt === b.excerpt) || (isOrphanSkillsFinding(a) && isOrphanSkillsFinding(b));
    const renamed = built.map((group) => ({
      ...group,
      items: group.items.map((i) => (pinned.has(i.id) && !sameFinding(pinned.get(i.id)!.issue, i.issue) ? { ...i, id: `${i.id}~next` } : i)),
    }));
    const shown = new Set(renamed.flatMap((g) => g.items.map((i) => i.id)));
    return renamed.map((group) => {
      const checks = GROUPS.find((g) => g.title === group.title)?.checks ?? [];
      const missing = [...pinned.values()].filter((i) => !shown.has(i.id) && (checks as readonly string[]).includes(i.check.id));
      return missing.length ? { ...group, items: [...group.items, ...missing] } : group;
    });
  }, [report, liveText, livePlaceholders, keepQuotes, pinned, reportText, ignoredIssues]);
  // Adding a skill where it belongs can resolve the whole finding: the card stays (pinned) so the
  // box doesn't vanish under the cursor.
  const placementFor = (item: FixItem): SkillPlacementApi | undefined =>
    skillPlacement && {
      ...skillPlacement,
      add: (p) => {
        const at = skillPlacement.add(p);
        if (at) setPinned((prev) => (prev.has(item.id) ? prev : new Map(prev).set(item.id, item)));
        return at;
      },
      rewrite: (p) => {
        const at = skillPlacement.rewrite(p);
        if (at) setPinned((prev) => (prev.has(item.id) ? prev : new Map(prev).set(item.id, item)));
        return at;
      },
    };
  const rewriteFor = (item: FixItem) =>
    onApplyRewrite
      ? (text: string, previous: { at: SuggestionAt; text: string } | null, fixed: boolean) => {
          const at = onApplyRewrite(item, text, previous, fixed);
          if (at) {
            if (item.quote) setKeepQuotes((prev) => new Set(prev).add(squash(item.quote)));
            setPinned((prev) => (prev.has(item.id) ? prev : new Map(prev).set(item.id, item)));
          }
          return at;
        }
      : undefined;
  const sampleLeft = groups.reduce(
    (n, g) => n + g.items.filter((i) => i.check.id === PLACEHOLDER_CHECK && !resolved.has(i.id)).length,
    0,
  );
  // A card kept only to show what a suggestion put in (its quote is gone from the resume) is
  // fixed, not open: counting it made "N things to improve" one more than the report.
  const liveWords = liveText ? squash(liveText) : null;
  const isApplied = (i: FixItem) =>
    !!i.quote && !!liveWords && keepQuotes.has(squash(i.quote)) && !liveWords.includes(squash(i.quote));
  const isOpen = (i: FixItem) => !i.incomplete && !resolved.has(i.id) && !isApplied(i);
  // Every finding counts, also the kinds filtered out of the list below.
  const open = groups.reduce((n, g) => n + g.items.filter(isOpen).length, 0);
  // Fixed cards stay counted after the re-score drops their findings from the report, and stop
  // counting if the fix is undone (the card is open again).
  for (const group of groups) {
    for (const i of group.items) {
      if (resolved.has(i.id)) appliedIds.current.delete(i.id);
      else if (isApplied(i)) appliedIds.current.add(i.id);
      else if (!i.incomplete) appliedIds.current.delete(i.id);
    }
  }
  const fixedCount = resolved.size + appliedIds.current.size;
  const unfinished = useMemo(
    () => [...new Set(groups.flatMap((g) => g.items.filter((i) => i.incomplete).map((i) => i.check.label)))],
    [groups],
  );
  const band = scoreBand(score);
  const [showBreakdown, setShowBreakdown] = useState(false);

  return (
    <div className="relative space-y-4 p-4" aria-busy={checking}>
      {/* While the check runs, only its button spins; the rest of the panel is veiled so nothing
          is applied to a report that's about to be replaced. */}
      {checking ? <div className="absolute inset-0 z-[5] cursor-progress rounded-none bg-background/60 backdrop-blur-[1px]" aria-hidden /> : null}
      <div data-guide="ats-score" className="relative rounded-2xl bg-gradient-to-br from-primary/10 via-background to-background p-4 ring-1 ring-border">
        <div className="flex items-center gap-4">
          <div className={cn(edited && !checking && "opacity-70")} title={edited ? "Score from your last full check" : undefined}>
            <ScoreRing score={score} size={64} />
          </div>
          <div className="min-w-0 flex-1">
            <p className={cn("text-xs font-bold uppercase tracking-wide", band.text)}>{band.label}</p>
            <p className="mt-0.5 text-sm font-semibold text-foreground">
              {open > 0 ? `${open} thing${open === 1 ? "" : "s"} to improve` : "Nothing urgent to improve"}
            </p>
            {!checking && !edited && fixedCount ? (
              <p className="mt-0.5 text-xs text-emerald-700 dark:text-emerald-300">{fixedCount} fixed this session</p>
            ) : null}
          </div>
        </div>
        {edited && !checking ? (
          <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            Score is from your last check. Re-check to include your edits.
          </p>
        ) : null}
        {!edited && typeof improvedFrom === "number" && typeof score === "number" && score > improvedFrom ? (
          <p className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">Up from {improvedFrom} after the AI rewrite.</p>
        ) : null}
        {sampleLeft > 0 && typeof improvedFrom === "number" ? (
          <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
            Fill in {sampleLeft} {"{XX%}"} spot{sampleLeft === 1 ? "" : "s"} with real numbers to lift your score.
          </p>
        ) : sampleLeft > 0 ? (
          <p className="mt-2 text-xs font-semibold text-rose-600 dark:text-rose-400">{sampleCapText(report?.scoreCap, score)}</p>
        ) : null}
        {unfinished.length ? (
          <p className="mt-2 text-xs text-amber-800 dark:text-amber-200">
            {unfinished.join(", ")} didn&apos;t finish. Re-check to complete the score.
          </p>
        ) : null}
        {/* One row: the action on the left (filled once edits make the score out of date, so
            it reads as the next step), the breakdown toggle as a quiet link on the right. */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <Button
            type="button"
            size="sm"
            variant={edited && !checking ? "default" : "outline"}
            onClick={onRecheck}
            disabled={checking}
            title="Score the resume again with your latest edits"
            className="relative z-10 h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
          >
            {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {checking ? "Checking…" : "Re-check"}
          </Button>
          {report ? (
            <button
              type="button"
              aria-expanded={showBreakdown}
              onClick={() => setShowBreakdown((v) => !v)}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Score details
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showBreakdown && "rotate-180")} aria-hidden />
            </button>
          ) : null}
        </div>
        {showBreakdown && report ? (
          <div className="mt-3">
            <ScoreBreakdown report={report} />
          </div>
        ) : null}
      </div>
      {top}
      {onFixAll && report && report.issueCount > 0 ? (
        <div data-testid="fix-all" className="rounded-xl border border-primary/30 bg-primary/5 p-3">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden /> Fix all with AI
            {betaTools?.has("fixAllWithAi") ? <BetaBadge /> : null}
            {fixAllLocked ? <ProBadge className="bg-primary/15 text-primary" /> : null}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            {fixingAll
              ? "Rewriting now… about a minute. You can edit again when it's done."
              : "Rewrites wording and structure, then re-checks. You can undo any line."}
          </p>
          <Button type="button" size="sm" className="mt-2.5 w-full" onClick={onFixAll} disabled={fixingAll || checking}>
            {fixingAll ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : fixAllLocked ? (
              <Lock className="mr-1.5 h-3.5 w-3.5" />
            ) : (
              <Sparkles className="mr-1.5 h-3.5 w-3.5" />
            )}
            {fixingAll ? "Fixing with AI… (about a minute)" : "Fix all with AI"}
          </Button>
        </div>
      ) : null}

      {(() => {
        const top = groups.filter((g) => TOP_GROUPS.has(g.title) && !hiddenGroups?.has(g.title));
        const visible = top
          .map((g) => ({ ...g, items: g.items.filter((i) => !i.incomplete && !resolved.has(i.id)) }))
          .filter((g) => g.items.length);
        const filtering = !!hiddenGroups && [...TOP_GROUPS].some((t) => hiddenGroups.has(t));
        if (!visible.length && !filtering) return null;
        return (
          <div className="space-y-4">
            <div>
              <div className="flex items-baseline justify-between">
                <p className="font-mono text-[11px] uppercase tracking-wider text-primary">Fix these first</p>
                <span className="text-[11px] tabular-nums text-muted-foreground">{visible.reduce((n, g) => n + g.items.filter(isOpen).length, 0)}</span>
              </div>
              {onHiddenGroupsChange ? (
                <FilterChips groups={groups} hidden={hiddenGroups} onChange={onHiddenGroupsChange} count={isOpen} />
              ) : null}
            </div>
            {visible.map((group) => (
              <section key={group.title}>
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-foreground">{group.title}</h4>
                  <span className="text-[11px] tabular-nums text-muted-foreground">{group.items.filter(isOpen).length}</span>
                </div>
                <div className="space-y-2">
                  {group.items.map((item) => (
                    <IssueCard
                      key={item.id}
                      item={item}
                      active={(activeIds?.length ? activeIds : activeId ? [activeId] : []).includes(item.id) || activeId === item.id}
                      onLocate={(opts) => onLocate(item.id.replace(/~next$/, ""), opts)}
                      onApply={(improved) => onApply(item, improved)}
                      onApplyRewrite={rewriteFor(item)}
                      onUndo={onUndo}
                      onIgnore={() => onIgnore(item)}
                      onDone={onDone ? () => onDone(item) : undefined}
                      targetRole={targetRole}
                      lineOf={lineOf}
                      skillPlacement={placementFor(item)}
                      roleOf={roleOf}
                      onAddRoleLine={onAddRoleLine}
                      aiOff={aiOff}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        );
      })()}

      {extra}

      {report ? (
        <div className="flex items-baseline justify-between border-t border-border pt-3">
          <p className="font-mono text-[11px] uppercase tracking-wider text-primary">Your full report</p>
          <span className="text-[11px] tabular-nums text-muted-foreground">
            {(() => {
              const rows = ROW_SECTIONS.flatMap((s) => s.checks).map((id) => checksById(report).get(id)).filter((c): c is ATSCheckResult => !!c && c.status !== "skipped");
              const ok = rows.filter((c) => c.status === "pass" && !c.issueCount).length;
              return `${ok} of ${rows.length} checks passed`;
            })()}
          </span>
        </div>
      ) : null}
      {report
        ? ROW_SECTIONS.map((section) => {
            const checks = checksById(report);
            const rows = section.checks
              .map((id) => checks.get(id))
              .filter((c): c is ATSCheckResult => !!c && c.status !== "skipped");
            if (!rows.length) return null;
            return (
              <section key={section.title} className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{section.title}</p>
                <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                  {rows.map((check) => (
                    <CheckRow
                      key={check.id}
                      check={check}
                      handled={section.handled}
                      cardsAbove={section.cardsAbove}
                      onShowAbove={(item) => onLocate(item.id.replace(/~next$/, ""), undefined)}
                      items={groups.flatMap((g) => g.items).filter((i) => i.check.id === check.id && !resolved.has(i.id))}
                      activeId={activeId}
                      activeIds={activeIds}
                      renderCard={(item) => (
                        <IssueCard
                          key={item.id}
                          item={item}
                          active={(activeIds?.length ? activeIds : activeId ? [activeId] : []).includes(item.id) || activeId === item.id}
                          onLocate={(opts) => onLocate(item.id.replace(/~next$/, ""), opts)}
                          onApply={(improved) => onApply(item, improved)}
                          onApplyRewrite={rewriteFor(item)}
                          onUndo={onUndo}
                          onIgnore={() => onIgnore(item)}
                          onDone={onDone ? () => onDone(item) : undefined}
                          targetRole={targetRole}
                          lineOf={lineOf}
                          skillPlacement={placementFor(item)}
                          roleOf={roleOf}
                          onAddRoleLine={onAddRoleLine}
                          aiOff={aiOff}
                        />
                      )}
                      onAddSkill={onAddSkill}
                      liveText={liveText}
                    />
                  ))}
                </div>
              </section>
            );
          })
        : null}

      {onCheckAtsParse ? <AtsParseCard onCheck={onCheckAtsParse} beta={betaTools?.has("atsParsePreview")} /> : null}
      {onRestoreSetAside ? <SetAsideLink count={countSetAsideIssues(report, ignoredIssues ?? [])} onRestore={onRestoreSetAside} /> : null}

    </div>
  );
}
