"use client";

import { track } from "@/lib/analytics/productEvents";
import { useEffect, useState } from "react";
import { Check, ChevronRight, Gauge, Info, Loader2, MessageCircleQuestion, Pencil, RefreshCw, Sparkles, Target } from "lucide-react";
import { resumeApi, type SectionAiResult } from "@/lib/api";
import { sectionChips, type ChipContext } from "@/lib/sectionChips";
import { DoneRow } from "./DoneRow";
import { resumeRefusalFrom } from "@/components/b2b/student/ResumePolicyGuard";
import type { SuggestionAt } from "@/lib/suggestionApply";
import { spliceSelection, type AiSelection } from "@/lib/aiSelection";
import { SuggestionPicker } from "./SuggestionPicker";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { saveMockFocusLines } from "@/lib/mockFocusLines";

/** The bullet (or summary) the user last put their caret in. */
export interface AiTarget {
  path: string;
  kind: "bullet" | "summary";
  text: string;
  role?: string;
  company?: string;
  /** Where it is: the field, and which bullet in it (null: the whole field, e.g. the summary). */
  at: SuggestionAt;
  /** Part of the line was selected: reword only that span and splice it back. */
  selection?: AiSelection;
  /** Set by the "AI" button: a new id asks for options right away. */
  requestId?: number;
}

/** Placeholder text has nothing true to reword; rewriting it would only invent claims. */
function isSampleText(text: string): boolean {
  return /^(sample|your)\b/i.test(text.trim());
}

function canRewrite(text: string): boolean {
  return text.length >= 3 && !isSampleText(text);
}

/** A whole field or section for the AI to write (empty) or rewrite: a job's bullets, the summary, Skills… */
export interface AiBlock {
  sectionId: string;
  sectionType: string;
  sectionTitle: string;
  /** What it is, for the panel: "Staff Data Engineer at PhonePe", "Summary", "Experience (4 jobs)". */
  label: string;
  /** As the section writer takes them: one entry for summary / skills / custom, else one per job. */
  entries: Array<{ index: number; title: string; lines: string[] }>;
  context: ChipContext & { industry?: string };
  resumeText: string;
  requestId?: number;
}

export type AiScope = "line" | "block";

const LINE_CHIPS = ["More professional", "More concise", "More impact", "More technical", "Fix grammar and clarity"];

const WRITE_EXAMPLES: Record<string, string> = {
  profileSummary: "e.g. 9 years in data engineering, fintech, led a team of 5, want a Staff role",
  experience: "e.g. managed a team of 6, moved our pipelines to Spark, cut report time from a day to an hour",
  projects: "e.g. built a Kafka lag monitor in Go, 900 GitHub stars, used by 30+ companies",
  education: "e.g. final-year project on fraud detection, top 5% of the class",
  custom: "e.g. what you want this section to say, in your own words",
};

export function AiAssistPanel({
  target,
  block = null,
  scope = "line",
  onScope,
  onApplyBlock,
  targetRole,
  onTailor,
  onFixMistakes,
  liveText,
  textAt,
  onApply,
  onUndo,
  evidence,
}: {
  /** Where each AI-written line came from (Resume Writer v2), shown as "Based on…". */
  evidence?: { path: string; text: string; sources: string[] }[];
  /** What's at that spot in the resume now (follows undo/redo and typing on the page). */
  textAt?: (at: SuggestionAt) => string | null;
  /** Put `text` in place of `original` at `at`; returns where it went (null: couldn't). */
  onApply: (text: string, at: SuggestionAt, original: string) => SuggestionAt | null;
  onUndo?: () => void;
  /** Lower-cased resume text now, so "In your resume" clears after an undo. */
  liveText?: string;
  target: AiTarget | null;
  /** The whole field / entry / section around the caret (or picked from the item menu). */
  block?: AiBlock | null;
  /** What's being written: the line (or selected words) or the whole block. */
  scope?: AiScope;
  onScope?: (scope: AiScope) => void;
  /** Put a chosen version of the block in; false when it couldn't (the page changed meanwhile). */
  onApplyBlock?: (block: AiBlock, entries: Array<{ index: number; lines: string[] }>) => boolean;
  targetRole?: string;
  /** Left out when that tab is switched off: its shortcut card is hidden. */
  onTailor?: () => void;
  onFixMistakes?: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  /** "Practice defending this line": interview follow-ups for the line. */
  const [defend, setDefend] = useState<{ question: string; showWith: string }[] | null>(null);
  const [defendLoading, setDefendLoading] = useState(false);
  /** What's in that bullet now (it changes as options are put in). */
  const [current, setCurrent] = useState<{ text: string; at: SuggestionAt } | null>(target ? { text: target.text, at: target.at } : null);
  /** The selected span being reworded (moves as options are put in), else the whole line. */
  const [selection, setSelection] = useState<AiSelection | null>(target?.selection ?? null);
  /** How the person wants it ("more concise"), sent with every request. */
  const [instruction, setInstruction] = useState("");
  /** The text being rewritten, editable before asking (null: follow the page). */
  const [lineDraft, setLineDraft] = useState<string | null>(null);
  const [blockDraft, setBlockDraft] = useState<string | null>(null);
  /** Empty field: what the person wants it to say. */
  const [note, setNote] = useState("");
  const [blockOptions, setBlockOptions] = useState<SectionAiResult[]>([]);
  const [appliedOption, setAppliedOption] = useState<number | null>(null);
  void liveText;

  const useBlock = scope === "block" && !!block;
  // Another bullet, or a new "AI" press → start over. Same bullet edited on the page → follow its text.
  const targetKey = target ? `${target.at.path}#${target.at.index ?? ""}#${target.requestId ?? ""}` : "";
  const blockKey = block ? `${block.sectionId}#${block.entries.map((e) => e.index).join(",")}#${block.requestId ?? ""}` : "";
  const resetKey = useBlock ? `b:${blockKey}` : `l:${targetKey}`;
  useEffect(() => {
    setSuggestions([]);
    setBlockOptions([]);
    setAppliedOption(null);
    setDefend(null);
    setError(null);
    setLineDraft(null);
    setBlockDraft(null);
    setCurrent(target ? { text: target.text, at: target.at } : null);
    setSelection(target?.selection ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);
  // A new press of the AI button: fresh instructions too.
  useEffect(() => {
    setInstruction("");
    setNote("");
  }, [target?.requestId, block?.requestId]);
  useEffect(() => {
    if (target) setCurrent((prev) => (prev && prev.text !== target.text ? { ...prev, text: target.text } : prev));
  }, [target?.text]);

  // The bullet as it is now on the page (after undo/redo or typing), else what we last knew.
  const currentText = (current && textAt?.(current.at)) || current?.text || target?.text || "";
  const lineSource = lineDraft ?? (selection ? selection.text : currentText);

  const blockEmpty = !!block && block.entries.every((e) => !e.lines.length);
  const oneEntry = !!block && block.entries.length === 1;
  const blockSource = blockDraft ?? (oneEntry ? block!.entries[0].lines.join("\n") : "");
  const needsNote = blockEmpty && !!block && !["profileSummary", "skills"].includes(block.sectionType);
  const chips = useBlock ? sectionChips(block!.sectionType, { ...block!.context, empty: blockEmpty }) : LINE_CHIPS;

  const run = async (span: AiSelection | null = selection) => {
    if (!target) return;
    const text = lineSource.trim();
    if (!canRewrite(text)) {
      setError("Write a few words first. AI improves what you wrote and never makes things up.");
      return;
    }
    setLoading(true);
    setError(null);
    track("resume_ai_enhancement_requested", { kind: span ? `${target.kind}_selection` : String(target.kind) });
    try {
      const out = await resumeApi.aiRewrite({
        text,
        kind: target.kind,
        role: target.role,
        company: target.company,
        targetRole,
        instruction: instruction.trim() || undefined,
        goal: span
          ? `Reword only this phrase, taken from the line "${currentText.slice(0, 300)}". Reply with a phrase that fits back in its place in that sentence, not a whole new bullet.`
          : undefined,
      });
      setSuggestions(out);
      if (out.length === 0) setError("No better wording found — try adding a little more detail first.");
    } catch (e) {
      setError(resumeRefusalFrom(e)?.message ?? "Couldn't get suggestions right now. Your resume is unchanged — try again in a moment.");
    } finally {
      setLoading(false);
    }
  };

  const runBlock = async () => {
    if (!block) return;
    if (needsNote && note.trim().length < 8) {
      setError("Tell AI a little about it first — a few words is enough.");
      return;
    }
    // The person may have edited the text in the box: that's what gets rewritten.
    const entries = oneEntry
      ? [{ ...block.entries[0], lines: blockSource.split("\n").map((l) => l.trim()).filter(Boolean) }]
      : block.entries;
    setLoading(true);
    setError(null);
    setAppliedOption(null);
    track("resume_ai_enhancement_requested", { kind: `section_${block.sectionType}${blockEmpty ? "_write" : ""}` });
    try {
      const r = await resumeApi.aiSection({
        sectionType: block.sectionType,
        sectionTitle: block.sectionTitle,
        entries,
        note: note.trim() || undefined,
        instruction: instruction.trim() || undefined,
        targetRole: block.context.targetRole,
        seniority: block.context.seniority,
        industry: block.context.industry,
        resumeText: block.resumeText,
        variants: 3,
      });
      const useful = r.options.filter((o) => o.entries.some((e) => e.lines.length));
      setBlockOptions(useful);
      if (!useful.length) setError("Nothing came back for this — add a little more detail and try again.");
    } catch (e) {
      setError(resumeRefusalFrom(e)?.message ?? "Couldn't write this right now. Your resume is unchanged — try again in a moment.");
    } finally {
      setLoading(false);
    }
  };

  const toggleChip = (c: string) =>
    setInstruction((v) => {
      const on = v.includes(c);
      return on ? v.replace(c, "").replace(/;\s*;/g, ";").replace(/^;\s*|;\s*$/g, "").trim() : [v.trim(), c].filter(Boolean).join("; ");
    });

  const practice = async () => {
    if (!target) return;
    setDefendLoading(true);
    setError(null);
    track("resume_ai_defend_requested", { kind: String(target.kind) });
    try {
      const out = await resumeApi.aiDefend({ text: currentText, role: target.role, company: target.company, targetRole });
      setDefend(out);
      if (!out.length) setError("No questions for this line — add a little more detail first.");
    } catch (e) {
      setError(resumeRefusalFrom(e)?.message ?? "Couldn't get questions right now. Try again in a moment.");
    } finally {
      setDefendLoading(false);
    }
  };

  const label = "text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";
  const box = "mt-1 w-full rounded-lg border border-border bg-background p-2.5 text-[13px] leading-relaxed text-foreground outline-none focus:border-primary";
  const instructions = (
    <div className="mt-3">
      <p className={label}>How should it read? (optional)</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {chips.map((c) => {
          const on = instruction.includes(c);
          return (
            <button
              key={c}
              type="button"
              aria-pressed={on}
              onClick={() => toggleChip(c)}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition-colors",
                on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground hover:border-primary/60",
              )}
            >
              {c}
            </button>
          );
        })}
      </div>
      <input
        aria-label="Instructions for AI"
        value={instruction}
        onChange={(e) => setInstruction(e.target.value)}
        placeholder="e.g. more technical, mention leading the migration"
        className={cn(box, "h-9 py-0")}
      />
    </div>
  );

  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-6">
      <section className="rounded-xl border border-border bg-card p-3.5" data-testid="ai-write">
        <h4 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Sparkles className="h-4 w-4 text-primary" aria-hidden />
          <span className="flex-1">Write with AI</span>
          <span
            tabIndex={0}
            role="img"
            aria-label="How it works: AI only uses what you wrote and tell it. Where a number would help, it leaves [X%] for you to fill in."
            title="AI only uses what you wrote and tell it. Where a number would help, it leaves [X%] for you to fill in."
            className="grid h-6 w-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Info className="h-3.5 w-3.5" aria-hidden />
          </span>
        </h4>

        {target && block && onScope ? (
          <div role="radiogroup" aria-label="What to rewrite" className="mt-2.5 grid grid-cols-2 gap-1 rounded-lg bg-muted/60 p-1 text-[12px] font-medium">
            {(
              [
                ["line", selection ? "Selected words" : target.kind === "summary" ? "This sentence" : "This line"],
                ["block", blockEmpty ? `Write ${block.label}` : `Whole ${block.label}`],
              ] as const
            ).map(([id, text]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={scope === id}
                onClick={() => onScope(id)}
                className={cn("truncate rounded-md px-2 py-1", scope === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                title={text}
              >
                {text}
              </button>
            ))}
          </div>
        ) : null}

        {useBlock ? (
          <>
            {needsNote || blockEmpty ? (
              <label className="mt-3 block">
                <span className={label}>What do you want to say?{needsNote ? "" : " (optional)"}</span>
                <textarea
                  aria-label="What do you want to say"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder={WRITE_EXAMPLES[block!.sectionType] ?? WRITE_EXAMPLES.custom}
                  className={box}
                />
                <span className="mt-1 block text-[11px] text-muted-foreground">Rough notes are fine. AI turns them into resume lines for {block!.label}.</span>
              </label>
            ) : oneEntry ? (
              <label className="mt-3 block">
                <span className={label}>Rewriting {block!.label} · one line per row</span>
                <textarea
                  data-testid="ai-block-source"
                  aria-label="Text to rewrite"
                  value={blockSource}
                  onChange={(e) => setBlockDraft(e.target.value)}
                  rows={Math.min(8, Math.max(3, blockSource.split("\n").length + 1))}
                  className={box}
                />
              </label>
            ) : (
              <p className="mt-3 rounded-lg bg-muted/60 px-2.5 py-2 text-xs text-muted-foreground">
                Rewriting all of {block!.label}: {block!.entries.reduce((n, e) => n + e.lines.length, 0)} lines.
              </p>
            )}
            {instructions}
            {!blockOptions.length ? (
              <Button type="button" size="sm" className="mt-3 w-full" onClick={() => void runBlock()} disabled={loading}>
                {loading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
                {loading ? "Writing options…" : blockEmpty ? "Write it" : "Show me options"}
              </Button>
            ) : null}
            {error ? <p className="mt-2 text-xs text-muted-foreground">{error}</p> : null}
            {blockOptions.length ? (
              <div className="mt-3 space-y-2" data-testid="ai-block-options">
                {blockOptions.map((opt, i) => (
                  <BlockOption
                    key={i}
                    n={i + 1}
                    block={block!}
                    option={opt}
                    applied={appliedOption === i}
                    disabled={loading}
                    onUse={() => {
                      if (onApplyBlock?.(block!, opt.entries)) setAppliedOption(i);
                    }}
                    onUndo={() => {
                      onUndo?.();
                      setAppliedOption(null);
                    }}
                  />
                ))}
                <Button type="button" size="sm" variant="outline" className="w-full" onClick={() => void runBlock()} disabled={loading}>
                  {loading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
                  {loading ? "Writing…" : "Try again"}
                </Button>
              </div>
            ) : null}
          </>
        ) : target ? (
          <>
            {selection ? (
              <>
                <p className={cn(label, "mt-3")}>In this line</p>
                <p data-testid="ai-coach-target" className="mt-1 line-clamp-4 rounded-lg bg-muted/60 px-2.5 py-2 text-xs leading-relaxed text-foreground">
                  {currentText.slice(selection.start, selection.start + selection.text.length) === selection.text ? (
                    <>
                      {currentText.slice(0, selection.start)}
                      <mark className="rounded bg-primary/15 px-0.5 text-foreground">{selection.text}</mark>
                      {currentText.slice(selection.start + selection.text.length)}
                    </>
                  ) : (
                    currentText
                  )}
                </p>
              </>
            ) : null}
            <label className="mt-3 block">
              <span className={label}>{selection ? "Selected words" : target.kind === "summary" ? "Your summary" : "This line"}</span>
              <textarea
                data-testid={selection ? "ai-line-source" : "ai-coach-target"}
                aria-label="Text to rewrite"
                value={lineSource}
                onChange={(e) => setLineDraft(e.target.value)}
                rows={Math.min(6, Math.max(2, Math.ceil(lineSource.length / 48)))}
                className={box}
              />
            </label>
            {(() => {
              const key = target.at.index === null ? target.at.path : `${target.at.path}.${target.at.index}`;
              const words = (t: string) => new Set(t.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
              const similar = (a: string, b: string) => {
                const wa = words(a), wb = words(b);
                const shared = [...wa].filter((w) => wb.has(w)).length;
                return shared / Math.max(1, Math.min(wa.size, wb.size)) >= 0.6;
              };
              const hit =
                evidence?.find((e) => e.text === target.text) ??
                evidence?.find((e) => e.path === key && similar(e.text, target.text));
              if (!hit?.sources.length) return null;
              return (
                <details data-testid="ai-coach-based-on" className="mt-2 rounded-lg border border-border px-2.5 py-1.5 text-xs">
                  <summary className="cursor-pointer font-medium text-muted-foreground">Based on your resume ({hit.sources.length})</summary>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-foreground">
                    {hit.sources.slice(0, 4).map((src) => (
                      <li key={src}>{src}</li>
                    ))}
                  </ul>
                </details>
              );
            })()}
            {isSampleText(target.text) ? (
              <p className="mt-3 rounded-lg bg-amber-50 px-2.5 py-2 text-xs leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                This is still sample text. Write what you really did in a few words first. AI will make it sharper without making
                anything up.
              </p>
            ) : null}
            {instructions}
            {/* The first ask is the big button; after that, new options and Rewrite live in the card. */}
            {!suggestions.length ? (
              <Button type="button" size="sm" className="mt-3 w-full" onClick={() => void run()} disabled={loading || !canRewrite(lineSource.trim())}>
                {loading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
                {loading ? "Writing 3 options…" : "Show me 3 options"}
              </Button>
            ) : null}
            {error ? <p className="mt-2 text-xs text-muted-foreground">{error}</p> : null}
            {(suggestions.length || loading) && current ? (
              <SuggestionPicker
                key={targetKey}
                options={suggestions}
                rewriting={loading}
                onRewrite={() => void run()}
                onUndo={onUndo}
                onApply={(text) => {
                  // A selected span goes back into its line; otherwise the option is the whole line.
                  const spliced = selection ? spliceSelection(currentText, selection, text) : null;
                  if (selection && !spliced) return false;
                  const line = spliced ? spliced.text : text;
                  const at = onApply(line, current.at, currentText);
                  if (at) {
                    setCurrent({ text: line, at });
                    setLineDraft(null);
                    if (spliced) setSelection(spliced.selection);
                  }
                  return !!at;
                }}
              />
            ) : null}
          </>
        ) : (
          <p className="mt-2 flex items-start gap-2 rounded-lg bg-muted/60 px-2.5 py-2 text-xs leading-relaxed text-muted-foreground">
            <Pencil className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            Click into any part of your resume and press Reword in the text bar. Select words to rewrite just those, or start in an empty
            section and AI helps you write it.
          </p>
        )}
      </section>
      {!useBlock && target?.kind === "bullet" && canRewrite(target.text) ? (
        <section className="rounded-xl border border-border bg-card p-3.5">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <MessageCircleQuestion className="h-4 w-4 text-primary" aria-hidden />
            Practise defending this line
          </h4>
          {!defend?.length ? (
            <>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {defendLoading ? "Thinking of questions…" : "See the questions an interviewer may ask about this bullet, and what a strong answer shows."}
              </p>
              <Button type="button" size="sm" variant="outline" className="mt-2.5 w-full" onClick={() => void practice()} disabled={defendLoading}>
                {defendLoading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <MessageCircleQuestion className="mr-1.5 h-3.5 w-3.5" />}
                Show interview questions
              </Button>
            </>
          ) : (
            <>
              <ol data-testid="ai-coach-defend" className="mt-2.5 space-y-2 text-xs">
                {defend.map((q, i) => (
                  <li key={i} className="rounded-lg bg-muted/60 px-2.5 py-2">
                    <p className="font-medium text-foreground">
                      {i + 1}. {q.question}
                    </p>
                    <p className="mt-1 text-muted-foreground">A strong answer shows: {q.showWith}</p>
                  </li>
                ))}
              </ol>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-2.5 w-full"
                onClick={() => {
                  saveMockFocusLines([{ text: currentText, questions: defend.map((q) => q.question) }]);
                  track("resume_ai_defend_requested", { kind: "mock_interview" });
                  window.location.assign("/dashboard/interviews/new");
                }}
              >
                Practise in a mock interview
              </Button>
            </>
          )}
        </section>
      ) : null}
      {onTailor || onFixMistakes ? (
      <section className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">More ways to improve</p>
        {[
          ...(onTailor ? [{ icon: Target, title: "Match a job", note: "Paste a job ad. Opens the Job match tab.", onClick: onTailor }] : []),
          ...(onFixMistakes ? [{ icon: Gauge, title: "Raise my score", note: "See what to fix. Opens the ATS score tab.", onClick: onFixMistakes }] : []),
        ].map(({ icon: Icon, title, note, onClick }) => (
          <button
            key={title}
            type="button"
            onClick={onClick}
            className="flex w-full items-center gap-2.5 rounded-xl border border-border bg-card p-3 text-left hover:border-primary/60"
          >
            <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-foreground">{title}</span>
              <span className="block text-xs text-muted-foreground">{note}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        ))}
      </section>
      ) : null}
    </div>
  );
}

/** One version of a block, shown in its own shape (bullets, paragraphs, skills), with Use this / Undo. */
function BlockOption({
  n,
  block,
  option,
  applied,
  disabled,
  onUse,
  onUndo,
}: {
  n: number;
  block: AiBlock;
  option: SectionAiResult;
  applied: boolean;
  disabled: boolean;
  onUse: () => void;
  onUndo: () => void;
}) {
  return (
    <div className={cn("rounded-lg border p-2.5", applied ? "border-emerald-500/50" : "border-border")} data-testid="ai-block-option">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Option {n}</p>
      {option.entries.map((r) => {
        const entry = block.entries.find((e) => e.index === r.index);
        return (
          <div key={r.index} className="mt-1">
            {block.entries.length > 1 && entry?.title ? <p className="text-[11px] font-semibold text-muted-foreground">{entry.title}</p> : null}
            {block.sectionType === "skills" ? (
              <p className="text-[12.5px] text-foreground">{r.lines.join(" · ")}</p>
            ) : block.sectionType === "profileSummary" ? (
              r.lines.map((l, i) => (
                <p key={i} className="mt-1 text-[12.5px] leading-relaxed text-foreground">
                  {l}
                </p>
              ))
            ) : (
              <ul className="list-disc space-y-1 pl-4 text-[12.5px] leading-relaxed text-foreground">
                {r.lines.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      {option.dropped ? (
        <p className="mt-1 text-[11px] text-muted-foreground">Left out {option.dropped} line{option.dropped === 1 ? "" : "s"} that added things you didn&apos;t say.</p>
      ) : null}
      <div className="mt-2">
        {applied ? (
          <DoneRow onUndo={onUndo} testId="ai-block-applied" />
        ) : (
          <Button type="button" size="sm" variant="outline" className="h-8" onClick={onUse} disabled={disabled}>
            <Check className="mr-1 h-3.5 w-3.5" /> Use this
          </Button>
        )}
      </div>
    </div>
  );
}
