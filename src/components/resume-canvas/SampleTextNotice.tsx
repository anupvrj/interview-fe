"use client";

import { Loader2, Pencil, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Sample text from a template is still on the resume: say so up front (it would print as
 * written, it holds the ATS score down, and it blocks the hackathon submit). One main action
 * (AI writes it from the person's own story), with Show me and Remove beside it.
 */
export function SampleTextNotice({
  examples,
  count,
  removing,
  compact,
  onShow,
  onRemove,
  onTellUs,
  cap,
  score,
  inPanel = false,
}: Readonly<{
  /** Where the last check held the score, if it did (the score beside this says the same number). */
  cap?: number;
  /** The score on screen. Above `cap` when the sample text was found after the last check. */
  score?: number | null;
  /** Inside the ATS score panel: a card with the actions on their own row. */
  inPanel?: boolean;
  /** "Tell us about your work": replace the samples with the person's real story (questions/voice/paste). */
  onTellUs?: () => void;
  /** A few of the sample values, as they appear on the page. */
  examples: string[];
  count: number;
  removing: boolean;
  /** Phones: one tighter line. */
  compact?: boolean;
  onShow: () => void;
  onRemove: () => void;
}>) {
  const notYet = typeof cap === "number" && typeof score === "number" && score > cap;
  const held = notYet ? `will be held at ${cap} from the next check` : typeof cap === "number" ? `is held at ${cap}` : "stays below 60";
  if (inPanel) {
    return (
      <div role="status" className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
        <p className="flex items-start gap-2 text-sm font-semibold leading-snug">
          <Pencil className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          {count === 1 ? "1 sample item" : `${count} sample items`} still on your resume
        </p>
        <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">Until you replace {count === 1 ? "it" : "them"}, your ATS score {held}.</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {onTellUs ? (
            <Button type="button" size="sm" onClick={onTellUs} className="h-8 px-2.5 text-xs">
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              Write it for me
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="outline" onClick={onRemove} disabled={removing} className="h-8 border-amber-400/60 bg-transparent px-2.5 text-xs">
            {removing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
            Remove samples
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onShow} className="h-8 px-2 text-xs text-amber-900 hover:bg-amber-500/10 dark:text-amber-100">
            Show me
          </Button>
        </div>
      </div>
    );
  }
  const shown = examples.slice(0, 2).map((e) => `“${e.length > 28 ? `${e.slice(0, 26)}…` : e}”`).join(", ");
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-3 border-b border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100",
        compact ? "flex-wrap gap-x-1.5 gap-y-1 px-3 py-1.5" : "px-4 py-2",
      )}
    >
      {compact ? null : (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400" aria-hidden>
          <Pencil className="h-4 w-4" />
        </span>
      )}
      <div className={cn("min-w-0 flex-1 leading-snug", compact ? "basis-full text-xs" : "text-sm")}>
        <p className="font-semibold">
          {count === 1 ? "1 sample item" : `${count} sample items`} still on your resume
          {compact || !shown ? null : (
            <span className="font-normal text-amber-800 dark:text-amber-200"> ({shown}{count > 2 ? ", …" : ""})</span>
          )}
        </p>
        {compact ? null : (
          <p className="text-xs text-amber-800 dark:text-amber-200">
            {onTellUs ? "Tell us about your work and AI writes it in your words. " : ""}
            Until then, your ATS score {held}.
          </p>
        )}
      </div>
      <Button type="button" size="sm" variant="ghost" onClick={onShow} className="h-8 shrink-0 px-2 text-xs text-amber-900 hover:bg-amber-500/10 dark:text-amber-100">
        Show me
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={onRemove}
        disabled={removing}
        className="h-8 shrink-0 border-amber-400/60 bg-transparent px-2.5 text-xs"
      >
        {removing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
        Remove samples
      </Button>
      {onTellUs ? (
        <Button type="button" size="sm" onClick={onTellUs} className="h-8 shrink-0 px-2.5 text-xs">
          <Sparkles className="h-3.5 w-3.5" aria-hidden />
          Write it for me
        </Button>
      ) : null}
    </div>
  );
}
