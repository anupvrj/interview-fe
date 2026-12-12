"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, EyeOff, FileText, Loader2, RotateCcw, Sparkles, Target, X, XCircle } from "lucide-react";
import { resumeApi, type Resume, type ResumeEditorFeatureId } from "@/lib/api";
import { resumeRefusalFrom } from "@/components/b2b/student/ResumePolicyGuard";
import type { ATSCheckId, ATSCheckResult, ATSReportV3 } from "@/types/atsReport";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { OverflowMenu } from "@/components/ui/overflow-menu";
import { BetaBadge } from "@/components/ui/beta-badge";
import { cn } from "@/lib/utils";
import { ScoreRing } from "./CanvasChrome";
import { SuggestionPicker } from "./SuggestionPicker";
import { keywordCount, keywordForms, keywordOnResume, partialJobKeywords } from "./jobKeywords";

type JobMatch = NonNullable<Resume["jobMatchFeedback"]>;

const MIN_JD_CHARS = 80;
/** Found keywords shown before "Show N more". */
const FOUND_SHOWN = 6;

/** Same 80 / 60 bands as the ATS score. */
function matchPill(score: number): { label: string; className: string } {
  if (score >= 80) return { label: "Strong match", className: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" };
  if (score >= 60) return { label: "Good match", className: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" };
  return { label: "Weak match", className: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" };
}

/** The job's title, for the result card: the ad's first short line. */
function jobTitleOf(jd: string): string {
  const first = jd.split(/\n/).map((l) => l.trim()).find(Boolean) ?? "";
  return first.length > 70 ? `${first.slice(0, 67)}…` : first || "This job";
}

/** Fit-only checklist — spelling/repetition/contact stay on ATS score. */
const FIT_CHECKLIST: Array<{ id: ATSCheckId; label: string }> = [
  { id: "titleMatch", label: "Job title" },
  { id: "mustHaveSkillsMatch", label: "Must-have skills" },
  { id: "experienceMatch", label: "Years of experience" },
  { id: "educationMatch", label: "Education" },
  { id: "responsibilitiesMatch", label: "Responsibilities" },
  { id: "preferredSkillsMatch", label: "Nice-to-have skills" },
  { id: "certificationMatch", label: "Certifications" },
];

const PRAISE = new Set(["positive", "credibility_positive", "skill_present"]);

function findCheck(report: ATSReportV3 | null | undefined, id: ATSCheckId): ATSCheckResult | undefined {
  if (!report) return undefined;
  for (const category of Object.values(report.categories ?? {})) {
    const hit = category?.checks?.find((c) => c.id === id);
    if (hit) return hit;
  }
  return undefined;
}

/**
 * Job match beside the page: paste a job → match score, a keyword table with counts
 * (found keywords are highlighted on the page), a job checklist that links into the ATS
 * fixes, and AI help to point the summary at this job.
 */
export function TailorPanel({
  jobDescription,
  match,
  score,
  stale = false,
  running,
  tailoring,
  excluded,
  onToggleExclude,
  onCheck,
  onTailor,
  onAddSkill,
  resumeText,
  report,
  onShowCheck,
  summaryText,
  onApplySummary,
  onUndo,
  targetRole,
  betaTools,
}: {
  /** Current resume text (lower-cased): keywords move to "found" as you add them. */
  resumeText: string;
  jobDescription: string;
  match: JobMatch | null;
  score: number | null;
  /** The resume has changed since it was compared. */
  stale?: boolean;
  running: boolean;
  tailoring: boolean;
  excluded: Set<string>;
  onToggleExclude: (keyword: string) => void;
  /** Compare: a rejected promise shows the error under the job box (the text stays). */
  onCheck: (jobDescription: string) => Promise<void> | void;
  /** "Rewrite for this job". Absent: no button (switched off by Super Admin). */
  onTailor?: (jobDescription: string) => void;
  /** User confirms they have a missing skill → add it to Skills. */
  onAddSkill: (skill: string) => void;
  /** Last ATS report, for the job checklist. */
  report?: ATSReportV3 | null;
  /** Open the ATS panel on this check's first finding. */
  onShowCheck?: (checkId: ATSCheckId) => void;
  /** The summary as plain text, and how to replace it. */
  summaryText?: string;
  onApplySummary?: (text: string) => void;
  /** Undo the last change (the summary option just put in). */
  onUndo?: () => void;
  targetRole?: string;
  /** Tools Super Admin marked Beta: shown with a "Beta" tag. */
  betaTools?: ReadonlySet<ResumeEditorFeatureId>;
}) {
  const [draft, setDraft] = useState(jobDescription);
  const [editing, setEditing] = useState(!match);
  const [error, setError] = useState<string | null>(null);
  const [showAllFound, setShowAllFound] = useState(false);
  const [summaryAi, setSummaryAi] = useState<{ loading: boolean; options: string[]; error?: string }>({ loading: false, options: [] });
  useEffect(() => {
    setDraft(jobDescription);
  }, [jobDescription]);
  useEffect(() => {
    if (match) setEditing(false);
  }, [match]);

  const jobText = jobDescription.toLowerCase();
  const rows = useMemo(() => {
    if (!match) return [];
    // Requirements the ATS check found only partly (e.g. "Kafka") belong in the list too.
    const partial = partialJobKeywords(report);
    // The check knows more names for a skill ("NodeJS" for Node.js): what it found is found.
    const matched = new Set(match.matchedSkills.map((k) => k.trim().toLowerCase()));
    const seen = new Set<string>();
    const all = [...match.missingSkills, ...partial, ...match.matchedSkills].filter((k) => {
      const key = k.trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return all.map((keyword) => {
      const inResume = keywordCount(keyword, resumeText);
      return {
        keyword,
        inResume,
        inJob: Math.max(1, keywordCount(keyword, jobText)),
        found: inResume > 0 || matched.has(keyword.trim().toLowerCase()) || keywordOnResume(keyword, resumeText),
      };
    });
  }, [match, report, resumeText, jobText]);
  const counted = rows.filter((r) => !excluded.has(r.keyword));
  const found = counted.filter((r) => r.found).length;
  // Missing first (what to act on), the ones not counted after them, then what's already there.
  const missingRows = rows.filter((r) => !r.found && !excluded.has(r.keyword));
  const offRows = rows.filter((r) => excluded.has(r.keyword));
  const foundRows = rows.filter((r) => r.found && !excluded.has(r.keyword));

  const compare = async () => {
    setError(null);
    try {
      await onCheck(draft.trim());
    } catch {
      setError("We couldn't compare right now. Your text is kept. Try again in a moment.");
    }
  };

  const tailorSummary = async () => {
    if (!summaryText?.trim()) return;
    setSummaryAi((prev) => ({ ...prev, loading: true, error: undefined }));
    try {
      // Job keywords not on the resume: the summary must not claim them.
      const avoidTerms = rows.filter((r) => !r.found).flatMap((r) => keywordForms(r.keyword));
      const { options } = await resumeApi.aiRewrite({ text: summaryText, kind: "summary", targetRole, jobDescription, avoidTerms });
      setSummaryAi({ loading: false, options, error: options.length ? undefined : "No better wording found." });
    } catch (e) {
      setSummaryAi((prev) => ({ ...prev, loading: false, error: resumeRefusalFrom(e)?.message ?? "Couldn't reach AI. Try again." }));
    }
  };

  if (editing || !match) {
    const tooShort = draft.trim().length > 0 && draft.trim().length < MIN_JD_CHARS;
    // Emptied on purpose: stop comparing with that job.
    const removing = !!jobDescription && !draft.trim();
    return (
      <div className="p-4">
        <section className="rounded-xl border border-border bg-card p-3.5">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Target className="h-4 w-4 text-primary" aria-hidden /> Match a job
          </h4>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Paste a job ad. You&apos;ll get a match score, the keywords you&apos;re missing, and what to change.
          </p>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={12}
            aria-label="Job description"
            aria-invalid={!!error || undefined}
            placeholder="Paste the full job description here…"
            className={cn(
              "mt-3 w-full resize-y rounded-lg border bg-background p-3 text-sm text-foreground outline-none focus:border-primary",
              error ? "border-rose-500/60" : "border-border",
            )}
          />
          {tooShort || error ? (
            <p role={error ? "alert" : undefined} className="mt-1.5 flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {error ?? "Paste the whole job ad. A few lines isn't enough to compare."}
            </p>
          ) : null}
          <div className="mt-3 flex gap-2">
            <Button type="button" className="flex-1" disabled={running || (draft.trim().length < MIN_JD_CHARS && !removing)} onClick={() => void compare()}>
              {running ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : error ? <RotateCcw className="mr-1.5 h-4 w-4" /> : null}
              {running ? (removing ? "Removing…" : "Comparing…") : error ? "Try again" : removing ? "Remove this job" : match ? "Compare again" : "Compare with my resume"}
            </Button>
            {match && !running ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setError(null);
                  setDraft(jobDescription);
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </section>
      </div>
    );
  }

  const shownScore = score ?? match.matchScore;
  const pill = matchPill(shownScore);
  const foundShown = showAllFound ? foundRows : foundRows.slice(0, FOUND_SHOWN);

  const keywordRow = (row: (typeof rows)[number]) => {
    const off = excluded.has(row.keyword);
    // "REST or gRPC": which one?
    const choices = row.keyword.split(/\s+or\s+/i);
    return (
      <li key={row.keyword} className="flex items-center gap-2 px-2.5 py-1.5 text-xs">
        {row.found && !off ? (
          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-label="On your resume" />
        ) : (
          <X className={cn("h-3.5 w-3.5 shrink-0", off ? "text-muted-foreground" : "text-rose-500")} aria-label="Not on your resume" />
        )}
        <span className={cn("min-w-0 flex-1 truncate", off ? "text-muted-foreground line-through" : "text-foreground")}>{row.keyword}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground" title="Times on your resume / in the job ad">
          {off ? "Not counted" : `${row.found ? Math.max(1, row.inResume) : 0} / ${row.inJob}`}
        </span>
        {!row.found && !off
          ? choices.map((skill) => (
              <Chip key={skill} add title="I have this — add it to Skills" aria-label={`I have ${skill}: add it to Skills`} onClick={() => onAddSkill(skill)}>
                {choices.length > 1 ? skill : "I have it"}
              </Chip>
            ))
          : null}
        <OverflowMenu
          label={`More for ${row.keyword}`}
          groups={[[{ label: off ? "Count it again" : "Not relevant for me", icon: off ? <RotateCcw /> : <EyeOff />, onSelect: () => onToggleExclude(row.keyword) }]]}
        />
      </li>
    );
  };

  return (
    <div className="space-y-5 p-4">
      <section className="rounded-xl border border-border bg-card p-3.5">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <p className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground" title={jobDescription}>
            {jobTitleOf(jobDescription)}
          </p>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setEditing(true)} disabled={tailoring}>
            Change job
          </Button>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <ScoreRing score={shownScore} size={56} />
          <div className="min-w-0 flex-1">
            <span className={cn("inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold", pill.className)}>{pill.label}</span>
            {match.headline ? (
              <p className="mt-1 text-sm font-medium text-foreground">
                {match.headline}
                {betaTools?.has("jobMatchAiSummary") ? <BetaBadge className="ml-1.5 align-middle" /> : null}
              </p>
            ) : null}
          </div>
        </div>
        {match.summary ? <p className="mt-2 text-xs text-muted-foreground">{match.summary}</p> : null}
        {(stale || running) && jobDescription.trim() ? (
          <p className="mt-2 flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
            {running ? null : "Your resume changed."}
            <Button type="button" size="sm" variant="ghost" className="h-7 px-1.5 text-xs text-primary" onClick={() => void compare()} disabled={running || tailoring}>
              {running ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="mr-1 h-3.5 w-3.5" />}
              {running ? "Comparing…" : "Compare again"}
            </Button>
          </p>
        ) : null}
        {error ? <p role="alert" className="mt-1 text-xs text-amber-800 dark:text-amber-200">{error}</p> : null}
        {onTailor ? (
          <>
            <Button type="button" size="sm" className="mt-3 w-full" onClick={() => onTailor(jobDescription)} disabled={tailoring}>
              {tailoring ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
              {tailoring ? "Rewriting for this job…" : "Rewrite for this job"}
              {betaTools?.has("rewriteForJob") ? <BetaBadge className="ml-1.5" /> : null}
            </Button>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {tailoring ? "About a minute." : "Uses only what's already in your resume. You choose: a new copy or this one."}
            </p>
          </>
        ) : null}
      </section>

      <section className="space-y-2">
        <div className="flex items-baseline justify-between">
          <h4 className="text-sm font-semibold text-foreground">Keywords from the job</h4>
          <span className="text-xs tabular-nums text-muted-foreground">
            {found} of {counted.length} found
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-muted">
          <div className="h-1.5 rounded-full bg-primary transition-all" style={{ width: `${counted.length ? Math.round((found / counted.length) * 100) : 0}%` }} />
        </div>
        {missingRows.length || offRows.length ? (
          <div>
            <p className="mb-1 flex justify-between text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
              <span>Missing · {missingRows.length}</span>
              <span>Yours / job</span>
            </p>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {missingRows.map(keywordRow)}
              {offRows.map(keywordRow)}
            </ul>
          </div>
        ) : null}
        {foundRows.length ? (
          <div>
            <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">Found · {foundRows.length}</p>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">{foundShown.map(keywordRow)}</ul>
            {foundRows.length > FOUND_SHOWN ? (
              <Button type="button" size="sm" variant="ghost" className="mt-1 h-7 px-2 text-xs" onClick={() => setShowAllFound((v) => !v)}>
                {showAllFound ? "Show fewer" : `Show ${foundRows.length - FOUND_SHOWN} more`}
              </Button>
            ) : null}
          </div>
        ) : null}
        <p className="text-[11px] text-muted-foreground">Found keywords are underlined on your resume.</p>
      </section>

      {report ? (
        <section className="space-y-1.5">
          <h4 className="text-sm font-semibold text-foreground">Job checklist</h4>
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border text-xs">
            {FIT_CHECKLIST.map(({ id, label }) => {
              const check = findCheck(report, id);
              if (!check || check.status === "skipped") return null;
              const findings = check.issues.filter((i) => !PRAISE.has(i.kind ?? ""));
              const ok = check.status === "pass" || findings.length === 0;
              const note = ok
                ? (check.summary as { headline?: string } | undefined)?.headline || "Looks good."
                : findings[0]?.title || findings[0]?.description;
              return (
                <li key={id} className="flex items-start gap-2 px-2.5 py-2">
                  {ok ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : check.status === "fail" ? (
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold text-foreground">{label}</span>
                    <span className="block text-muted-foreground">{note}</span>
                  </span>
                  {!ok && onShowCheck ? (
                    <Button type="button" size="sm" variant="ghost" className="-my-1 h-7 shrink-0 px-2 text-xs" onClick={() => onShowCheck(id)}>
                      Show
                    </Button>
                  ) : null}
                </li>
              );
            })}
            {summaryText && onApplySummary ? (
              <li className="px-2.5 py-2">
                <div className="flex items-start gap-2">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold text-foreground">Summary</span>
                    {betaTools?.has("tailorSummary") ? <BetaBadge className="ml-1.5 align-middle" /> : null}
                    <span className="block text-muted-foreground">Point your summary at this job, using only what you already wrote.</span>
                  </span>
                </div>
                {!summaryAi.options.length ? (
                  <Button type="button" size="sm" variant="outline" className="mt-2 w-full" disabled={summaryAi.loading} onClick={() => void tailorSummary()}>
                    {summaryAi.loading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
                    {summaryAi.loading ? "Writing options…" : "Tailor my summary"}
                  </Button>
                ) : (
                  <SuggestionPicker
                    options={summaryAi.options}
                    rewriting={summaryAi.loading}
                    onRewrite={() => void tailorSummary()}
                    onUndo={onUndo}
                    onApply={(text) => {
                      onApplySummary(text);
                      return true;
                    }}
                  />
                )}
                {summaryAi.error ? <p className="mt-1.5 text-muted-foreground">{summaryAi.error}</p> : null}
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}

      {match.strengths.length || match.gaps.length ? (
        <section className="space-y-3 rounded-xl border border-border bg-card p-3.5">
          {match.strengths.length ? (
            <div>
              <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">What already fits</p>
              <ul className="space-y-1 text-xs text-foreground">
                {match.strengths.map((s) => (
                  <li key={s} className="flex gap-1.5">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {match.gaps.length ? (
            <div>
              <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">Gaps to work on</p>
              <ul className="space-y-1 text-xs text-foreground">
                {match.gaps.map((g) => (
                  <li key={g} className="flex gap-1.5">
                    <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                    {g}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
