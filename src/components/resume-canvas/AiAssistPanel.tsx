"use client";

import { track } from "@/lib/analytics/productEvents";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Check, ChevronDown, Loader2, MessageCircleQuestion, RefreshCw, Sparkles, X } from "lucide-react";
import { resumeApi, type SectionAiResult } from "@/lib/api";
import { sectionChips, type ChipContext } from "@/lib/sectionChips";
import { DoneRow } from "./DoneRow";
import { resumeRefusalFrom } from "@/components/b2b/student/ResumePolicyGuard";
import { looseText, type SuggestionAt } from "@/lib/suggestionApply";
import { spliceSelection, type AiSelection, type SelectedLines } from "@/lib/aiSelection";
import { SuggestionPicker } from "./SuggestionPicker";
import { findingAdvice, findingGoal, findingMinWords, findingNeedsDetails } from "./findingRewrite";
import type { FixItem } from "./FixMistakesPanel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { saveMockFocusLines } from "@/lib/mockFocusLines";
import { isSampleLine } from "@/lib/sampleText";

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
  return isSampleLine(text) || /^your\b/i.test(text.trim());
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
  /** Several lines were selected: only they are rewritten, one for one. */
  part?: { path: string } & SelectedLines;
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

export type AiAssistPanelProps = {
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
  /** Open ATS findings about what's being rewritten: the AI fixes them too, as Rewrite on their cards does. */
  findings?: FixItem[];
  /** `line` went in and answers these findings. */
  onFindingsFixed?: (findings: FixItem[], line: string) => void;
  /** Left out when that tab is switched off: its shortcut card is hidden. */
  onTailor?: () => void;
  onFixMistakes?: () => void;
  /** On-page floating chat: tighter padding. Side panel was the default. */
  layout?: "panel" | "popover";
  /** Close the floating bar (shown in the ⋮ menu). */
  onClose?: () => void;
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
  layout = "panel",
  onClose,
  findings = [],
  onFindingsFixed,
}: AiAssistPanelProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  /** The findings the options were written for (they leave `findings` once one goes in). */
  const [asked, setAsked] = useState<FixItem[]>([]);
  /** They need facts only the person has: a rewording alone doesn't fix them. */
  const [askForDetails, setAskForDetails] = useState(false);
  /** "Practice defending this line": interview follow-ups for the line. */
  const [defend, setDefend] = useState<{ question: string; showWith: string }[] | null>(null);
  const [defendLoading, setDefendLoading] = useState(false);
  /** What's in that bullet now (it changes as options are put in). */
  const [current, setCurrent] = useState<{ text: string; at: SuggestionAt } | null>(target ? { text: target.text, at: target.at } : null);
  /** The selected span being reworded (moves as options are put in), else the whole line. */
  const [selection, setSelection] = useState<AiSelection | null>(target?.selection ?? null);
  /** What this bullet has said (as picked, as edited, as put in): other words in its place are another bullet. */
  const wordings = useRef<string[]>(target ? [target.text] : []);
  /** How the person wants it ("more concise"), sent with every request. */
  const [instruction, setInstruction] = useState("");
  /** The text being rewritten, editable before asking (null: follow the page). */
  const [lineDraft, setLineDraft] = useState<string | null>(null);
  const [blockDraft, setBlockDraft] = useState<string | null>(null);
  /** Empty field: what the person wants it to say. */
  const [note, setNote] = useState("");
  const [blockOptions, setBlockOptions] = useState<SectionAiResult[]>([]);
  const [appliedOption, setAppliedOption] = useState<number | null>(null);
  /** Last prompt shown as a user bubble in the chat (chips / typed send). */
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  /** Collapsed by default so the Docs bar stays slim; same edit-before-ask path as the old coach. */
  const [editOpen, setEditOpen] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  void liveText;

  const useBlock = scope === "block" && !!block;
  // Another bullet, or a new "AI" press → start over. Same bullet edited on the page → follow its text.
  const targetKey = target ? `${target.at.path}#${target.at.index ?? ""}#${target.requestId ?? ""}` : "";
  const blockKey = block ? `${block.sectionId}#${block.entries.map((e) => e.index).join(",")}#${block.requestId ?? ""}` : "";
  const resetKey = useBlock ? `b:${blockKey}` : `l:${targetKey}`;
  /** What's being worked on now: an answer about another line is dropped. */
  const resetKeyRef = useRef(resetKey);
  resetKeyRef.current = resetKey;
  useEffect(() => {
    setSuggestions([]);
    setAsked([]);
    setAskForDetails(false);
    setBlockOptions([]);
    setAppliedOption(null);
    setDefend(null);
    setError(null);
    setLineDraft(null);
    setBlockDraft(null);
    setLastPrompt(null);
    setEditOpen(false);
    setCurrent(target ? { text: target.text, at: target.at } : null);
    wordings.current = target ? [target.text] : [];
    setSelection(target?.selection ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);
  // A new press of the AI button: fresh instructions too.
  useEffect(() => {
    setInstruction("");
    setNote("");
    setLastPrompt(null);
    setEditOpen(Boolean(target?.selection));
  }, [target?.requestId, block?.requestId, target?.selection]);
  useEffect(() => {
    if (!target) return;
    wordings.current.push(target.text);
    setCurrent((prev) => (prev && prev.text !== target.text ? { ...prev, text: target.text } : prev));
  }, [target?.text]);
  useEffect(() => {
    // Start at the first option.
    if (threadRef.current) threadRef.current.scrollTop = 0;
  }, [loading, suggestions, blockOptions, lastPrompt, error, defend]);

  // The bullet as it is now on the page (after undo/redo or typing), else what we last knew.
  const onPage = current && textAt?.(current.at);
  const isThisBullet = !!onPage && wordings.current.some((w) => looseText(w) === looseText(onPage));
  const currentText = (isThisBullet && onPage) || current?.text || target?.text || "";
  const lineSource = lineDraft ?? (selection ? selection.text : currentText);

  const blockEmpty = !!block && block.entries.every((e) => !e.lines.length);
  const oneEntry = !!block && block.entries.length === 1;
  const blockSource = blockDraft ?? (oneEntry ? block!.entries[0].lines.join("\n") : "");
  const needsNote = blockEmpty && !!block && !["profileSummary", "skills"].includes(block.sectionType);
  const part = useBlock ? block!.part : undefined;
  /** "5 selected bullets" */
  const partLabel = part ? `${part.lines.length} selected ${part.bullets ? "bullet" : "line"}${part.lines.length === 1 ? "" : "s"}` : "";
  const chips = useBlock && !part ? sectionChips(block!.sectionType, { ...block!.context, empty: blockEmpty }) : LINE_CHIPS;

  const run = async (span: AiSelection | null = selection, instructionOverride?: string) => {
    if (!target) return;
    const text = lineSource.trim();
    if (!canRewrite(text)) {
      setError("Write a few words first. AI improves what you wrote and never makes things up.");
      return;
    }
    const how = (instructionOverride ?? instruction).trim();
    // "Rewrite" after one went in: still for the same findings.
    const fixing = findings.length ? findings : asked;
    const each = Math.floor(400 / Math.max(1, fixing.length));
    const need = fixing.map((f) => findingGoal(f.issue).slice(0, each)).join(" Also: ");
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
        instruction: how || undefined,
        goal: span
          ? `Reword only this phrase, taken from the line "${currentText.slice(0, 300)}". Reply with a phrase that fits back in its place in that sentence, not a whole new bullet.${need ? ` Also fix this: ${need}` : ""}`
          : need || undefined,
        minWords: span ? undefined : fixing.map((f) => findingMinWords(f.issue)).find(Boolean),
      });
      if (resetKeyRef.current !== resetKey) return;
      setSuggestions(out.options);
      setAsked(fixing);
      setAskForDetails(fixing.length > 0 && (out.needsDetails || fixing.some((f) => findingNeedsDetails(f.issue))));
      if (out.options.length === 0) setError("No better wording found — try adding a little more detail first.");
    } catch (e) {
      setError(resumeRefusalFrom(e)?.message ?? "Couldn't get suggestions right now. Your resume is unchanged — try again in a moment.");
    } finally {
      setLoading(false);
    }
  };

  const runBlock = async (instructionOverride?: string) => {
    if (!block) return;
    if (needsNote && note.trim().length < 8) {
      setError("Tell AI a little about it first — a few words is enough.");
      return;
    }
    // The person may have edited the text in the box: that's what gets rewritten.
    const entries = oneEntry
      ? [{ ...block.entries[0], lines: blockSource.split("\n").map((l) => l.trim()).filter(Boolean) }]
      : block.entries;
    if (block.part && !entries[0].lines.some(canRewrite)) {
      setError("Write a few words first. AI improves what you wrote and never makes things up.");
      return;
    }
    const how = (instructionOverride ?? instruction).trim();
    setLoading(true);
    setError(null);
    setAppliedOption(null);
    track("resume_ai_enhancement_requested", { kind: `section_${block.sectionType}${blockEmpty ? "_write" : block.part ? "_lines" : ""}` });
    try {
      const r = await resumeApi.aiSection({
        sectionType: block.sectionType,
        sectionTitle: block.sectionTitle,
        entries,
        note: note.trim() || undefined,
        instruction:
          [how, findings.length && `Also fix what the ATS check found: ${findings.map((f) => `“${(f.issue.excerpt ?? "").slice(0, 40)}” ${f.issue.title}`).join("; ")}`]
            .filter(Boolean)
            .join(". ") || undefined,
        targetRole: block.context.targetRole,
        seniority: block.context.seniority,
        industry: block.context.industry,
        resumeText: block.resumeText,
        variants: 3,
        keepLines: !!block.part,
      });
      if (resetKeyRef.current !== resetKey) return;
      const useful = r.options.filter((o) => o.entries.some((e) => e.lines.length));
      setBlockOptions(useful);
      if (!useful.length) setError("Nothing came back for this — add a little more detail and try again.");
    } catch (e) {
      setError(resumeRefusalFrom(e)?.message ?? "Couldn't write this right now. Your resume is unchanged — try again in a moment.");
    } finally {
      setLoading(false);
    }
  };

  const practice = async () => {
    if (!target) return;
    setDefendLoading(true);
    setError(null);
    track("resume_ai_defend_requested", { kind: String(target.kind) });
    try {
      const out = await resumeApi.aiDefend({ text: currentText, role: target.role, company: target.company, targetRole });
      if (resetKeyRef.current !== resetKey) return;
      setDefend(out);
      if (!out.length) setError("No questions for this line — add a little more detail first.");
    } catch (e) {
      setError(resumeRefusalFrom(e)?.message ?? "Couldn't get questions right now. Try again in a moment.");
    } finally {
      setDefendLoading(false);
    }
  };

  const send = (prompt?: string) => {
    const text = (prompt ?? instruction).trim();
    if (prompt !== undefined) setInstruction(text);
    setLastPrompt(text || (useBlock ? (blockEmpty ? "Write this section" : "Rewrite this section") : "Improve this"));
    if (useBlock) void runBlock(text || undefined);
    else void run(selection, text || undefined);
  };

  const sendChip = (chip: string) => {
    setInstruction(chip);
    setLastPrompt(chip);
    if (useBlock) void runBlock(chip);
    else void run(selection, chip);
  };

  /** Always on the bar: exactly what the AI is about to work on ("Rewriting" + this). */
  const workingOn = useBlock
    ? part
      ? partLabel
      : `${blockEmpty ? "" : "all of "}${block!.label}`
    : !target
      ? null
      : selection
        ? "selected words"
        : target.kind === "summary"
          ? "your summary"
          : "this line";
  const workingVerb = useBlock && blockEmpty ? "Writing" : "Rewriting";

  const canSend = useBlock
    ? !loading && (!needsNote || note.trim().length >= 8 || instruction.trim().length > 0)
    : !loading && !!target && canRewrite(lineSource.trim());

  const placeholder = useBlock
    ? blockEmpty
      ? WRITE_EXAMPLES[block!.sectionType]?.replace(/^e\.g\.\s*/, "") ?? "What should this say?"
      : part
        ? `Refine ${partLabel}…`
        : "How should this section read?"
    : selection
      ? "Refine selected text…"
      : "Refine this line…";

  void layout;

  // Docs chrome: Rephrase + one secondary chip; the rest under More ▾.
  const primaryChip = useBlock && blockEmpty ? "Write it" : "Rephrase";
  const secondaryChip = useBlock && blockEmpty ? chips[0] ?? null : "More concise";
  const menuChips = chips.filter((c) => c !== "More professional" && c !== secondaryChip);

  const hasResults =
    loading ||
    defendLoading ||
    !!error ||
    suggestions.length > 0 ||
    blockOptions.length > 0 ||
    !!defend?.length;

  const evidenceHit = (() => {
    if (useBlock || !target || !evidence?.length) return null;
    const key = target.at.index === null ? target.at.path : `${target.at.path}.${target.at.index}`;
    const words = (t: string) => new Set(t.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
    const similar = (a: string, b: string) => {
      const wa = words(a);
      const wb = words(b);
      const shared = [...wa].filter((w) => wb.has(w)).length;
      return shared / Math.max(1, Math.min(wa.size, wb.size)) >= 0.6;
    };
    return (
      evidence.find((e) => e.text === target.text) ??
      evidence.find((e) => e.path === key && similar(e.text, target.text)) ??
      null
    );
  })();

  useEffect(() => {
    if (!moreOpen) return;
    let armed = false;
    const arm = window.setTimeout(() => {
      armed = true;
    }, 0);
    const onDown = (e: MouseEvent) => {
      if (!armed) return;
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => {
      window.clearTimeout(arm);
      document.removeEventListener("mousedown", onDown);
    };
  }, [moreOpen]);

  const chipBtn =
    "inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-foreground/90 hover:bg-muted/80 disabled:opacity-40";

  const needsNoteField = useBlock && (needsNote || blockEmpty);
  const showUpper =
    hasResults ||
    editOpen ||
    needsNoteField ||
    findings.length > 0 ||
    !!evidenceHit?.sources.length ||
    isSampleText(target?.text ?? "") ||
    (!target && !block);

  return (
    <div className="flex flex-col overflow-visible rounded-2xl" data-testid="ai-write">
      {/* Coach outputs / edit source — only expands when needed so fresh bar stays slim */}
      {showUpper ? (
        <div
          ref={threadRef}
          className="max-h-[min(280px,40vh)] space-y-2 overflow-y-auto rounded-t-2xl border-b border-border/70 px-3 py-2"
        >
          {!target && !block ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Click into any part of your resume and press Refine — AI rewrites that line (or the words you selected).
            </p>
          ) : null}

          {needsNoteField ? (
            <textarea
              aria-label="What do you want to say"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder={WRITE_EXAMPLES[block!.sectionType] ?? WRITE_EXAMPLES.custom}
              className="w-full resize-none rounded-md border border-border bg-muted/20 px-2.5 py-1.5 text-[12.5px] outline-none focus:border-primary"
            />
          ) : null}

          {editOpen && useBlock && !blockEmpty && oneEntry ? (
            <textarea
              data-testid="ai-block-source"
              aria-label="Text to rewrite"
              value={blockSource}
              onChange={(e) => setBlockDraft(e.target.value)}
              rows={Math.min(5, Math.max(2, blockSource.split("\n").length + 1))}
              className="w-full resize-none rounded-md border border-border bg-background px-2.5 py-1.5 text-[12.5px] leading-relaxed outline-none focus:border-primary"
            />
          ) : null}

          {useBlock && !blockEmpty && !oneEntry ? (
            <p className="text-xs text-muted-foreground">
              Rewriting all of {block!.label}: {block!.entries.reduce((n, e) => n + e.lines.length, 0)} lines.
            </p>
          ) : null}

          {editOpen && !useBlock && target ? (
            <>
              {selection ? (
                <p className="line-clamp-3 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs leading-relaxed text-foreground">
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
              ) : null}
              <textarea
                data-testid={selection ? "ai-line-source" : "ai-coach-target"}
                aria-label="Text to rewrite"
                value={lineSource}
                onChange={(e) => setLineDraft(e.target.value)}
                rows={Math.min(4, Math.max(2, Math.ceil(lineSource.length / 64)))}
                className="w-full resize-none rounded-md border border-border bg-background px-2.5 py-1.5 text-[12.5px] leading-relaxed outline-none focus:border-primary"
              />
            </>
          ) : null}

          {evidenceHit?.sources.length ? (
            <details data-testid="ai-coach-based-on" className="rounded-md border border-border px-2.5 py-1.5 text-xs">
              <summary className="cursor-pointer font-medium text-muted-foreground">
                Based on your resume ({evidenceHit.sources.length})
              </summary>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-foreground">
                {evidenceHit.sources.slice(0, 4).map((src) => (
                  <li key={src}>{src}</li>
                ))}
              </ul>
            </details>
          ) : null}

          {target && isSampleText(target.text) ? (
            <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              This is still sample text. Write what you really did first — AI sharpens it without making anything up.
            </p>
          ) : null}

          {findings.length ? (
            <p data-testid="ai-ats-findings" className="text-xs text-muted-foreground">
              <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-500 align-middle" aria-hidden />
              AI will also work on the ATS point{findings.length === 1 ? "" : "s"} here:{" "}
              <span className="font-medium text-foreground">{findings.map((f) => f.issue.title).join(" · ")}</span>
              {findings.length === 1 && findingAdvice(findings[0].issue) ? `. ${findingAdvice(findings[0].issue)}` : null}
            </p>
          ) : null}

          {loading || defendLoading ? (
            <p className="text-xs text-muted-foreground">
              <Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" aria-hidden />
              {defendLoading ? "Thinking of questions…" : "Writing options…"}
            </p>
          ) : null}
          {error ? <p className="text-xs text-muted-foreground">{error}</p> : null}

          {!useBlock && suggestions.length > 0 && current ? (
            <SuggestionPicker
              key={targetKey}
              options={suggestions}
              fixesFinding={asked.length > 0}
              needsDetails={askForDetails}
              rewriting={loading}
              onRewrite={() => void run()}
              onUndo={onUndo}
              onApply={(text, fixed) => {
                const spliced = selection ? spliceSelection(currentText, selection, text) : null;
                if (selection && !spliced) return false;
                const line = spliced ? spliced.text : text;
                const at = onApply(line, current.at, currentText);
                if (at) {
                  setCurrent({ text: line, at });
                  wordings.current.push(line);
                  setLineDraft(null);
                  if (spliced) setSelection(spliced.selection);
                  if (fixed && asked.length) onFindingsFixed?.(asked, line);
                }
                return !!at;
              }}
            />
          ) : null}

          {useBlock && blockOptions.length ? (
            <div className="space-y-2" data-testid="ai-block-options">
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
            </div>
          ) : null}

          {defend?.length ? (
            <div className="space-y-2">
              <ol data-testid="ai-coach-defend" className="space-y-1.5 text-xs">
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
                className="h-8 w-full"
                onClick={() => {
                  saveMockFocusLines([{ text: currentText, questions: defend.map((q) => q.question) }]);
                  track("resume_ai_defend_requested", { kind: "mock_interview" });
                  window.location.assign("/dashboard/interviews/new");
                }}
              >
                Practise in a mock interview
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <p data-testid={selection ? "ai-line-source" : "ai-coach-target"} className="sr-only">
          {selection?.text || lineSource || currentText}
        </p>
      )}

      {/* Docs-style: actions row | hairline | flat composer */}
      <div className="relative z-10 shrink-0 overflow-visible rounded-b-2xl bg-background">
        <div className="flex items-center gap-0.5 px-2 py-1">
          <button
            type="button"
            disabled={loading || (!useBlock && !target)}
            onClick={() =>
              sendChip(primaryChip === "Rephrase" ? "More professional" : primaryChip === "Write it" ? "" : primaryChip)
            }
            className={chipBtn}
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />
            {primaryChip}
          </button>
          {secondaryChip ? (
            <button
              type="button"
              disabled={loading || (!useBlock && !target)}
              onClick={() => sendChip(secondaryChip)}
              className={cn(chipBtn, "hidden sm:inline-flex")}
            >
              {secondaryChip}
            </button>
          ) : null}

          <div className="relative" ref={moreRef}>
            <button
              type="button"
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setMoreOpen((v) => !v);
              }}
              className={chipBtn}
            >
              More
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            </button>
            {moreOpen ? (
              <div
                data-ai-more-menu
                role="menu"
                className="absolute bottom-full left-0 z-[80] mb-1 max-h-[min(320px,50vh)] min-w-[220px] overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-lg"
                onMouseDown={(e) => e.stopPropagation()}
              >
                {secondaryChip ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-muted sm:hidden"
                    onClick={() => {
                      sendChip(secondaryChip);
                      setMoreOpen(false);
                    }}
                  >
                    {secondaryChip}
                  </button>
                ) : null}
                {(target || block) && !needsNoteField ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-muted"
                    onClick={() => {
                      setEditOpen((v) => !v);
                      setMoreOpen(false);
                    }}
                  >
                    {editOpen ? "Hide source text" : "Edit source text"}
                  </button>
                ) : null}
                {target && block && !part && onScope ? (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-muted"
                      onClick={() => {
                        onScope("line");
                        setMoreOpen(false);
                      }}
                    >
                      {selection ? "Selected words" : "This line"} {scope === "line" ? "✓" : ""}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-muted"
                      onClick={() => {
                        onScope("block");
                        setMoreOpen(false);
                      }}
                    >
                      Whole {block.label} {scope === "block" ? "✓" : ""}
                    </button>
                    <div className="my-1 h-px bg-border" />
                  </>
                ) : null}
                {menuChips.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="menuitem"
                    className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-muted"
                    onClick={() => {
                      sendChip(c);
                      setMoreOpen(false);
                    }}
                  >
                    {c}
                  </button>
                ))}
                {!useBlock && target?.kind === "bullet" && canRewrite(target.text) ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-muted"
                    disabled={defendLoading}
                    onClick={() => {
                      void practice();
                      setMoreOpen(false);
                    }}
                  >
                    <MessageCircleQuestion className="h-3.5 w-3.5" aria-hidden />
                    {defendLoading ? "Thinking…" : "Practise defending"}
                  </button>
                ) : null}
                {onFixMistakes ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-muted"
                    onClick={() => {
                      onFixMistakes();
                      setMoreOpen(false);
                    }}
                  >
                    Open ATS score
                  </button>
                ) : null}
                {onTailor ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-muted"
                    onClick={() => {
                      onTailor();
                      setMoreOpen(false);
                    }}
                  >
                    Open Job match
                  </button>
                ) : null}
                {hasResults ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-muted"
                    onClick={() => {
                      send();
                      setMoreOpen(false);
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                    Try again
                  </button>
                ) : null}
                {onClose ? (
                  <>
                    <div className="my-1 h-px bg-border" />
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground"
                      onClick={() => {
                        setMoreOpen(false);
                        onClose();
                      }}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                      Close
                    </button>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
          {workingOn ? (
            <span data-testid="ai-working-on" title={`${workingVerb} ${workingOn}`} className="ml-auto min-w-0 truncate pl-2 pr-1.5 text-xs text-muted-foreground">
              <span className="max-sm:sr-only">{workingVerb} </span>
              {workingOn}
            </span>
          ) : null}
        </div>

        <form
          className="flex items-center gap-2 border-t border-border/70 px-3 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSend) send();
          }}
        >
          <input
            ref={inputRef}
            aria-label="Message to AI"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder={placeholder}
            disabled={!target && !block}
            className="h-9 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted-foreground/80 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!canSend}
            aria-label="Send"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground transition-colors enabled:bg-primary enabled:text-primary-foreground disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
          </button>
        </form>
      </div>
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
