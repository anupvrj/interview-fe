"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { controlClass } from "@/components/b2b/form";
import { RUBRIC_LIMITS, type RubricWeight } from "@/lib/b2b/api";
import { moveItem } from "@/lib/b2b/scheduleForm";
import { cn } from "@/lib/utils";
import { RUBRIC_WEIGHTS, newCriterion, sampleCriteria, weightShares, type CriterionDraft, type RubricErrors } from "./rubricModel";

type Props = {
  criteria: CriterionDraft[];
  errors: RubricErrors;
  onChange: (next: CriterionDraft[], structural?: boolean) => void;
};

/** True when nothing has been typed into the criteria yet (the sample can replace them without loss). */
const isBlank = (criteria: CriterionDraft[]) => criteria.every((c) => !c.label.trim() && !c.description.trim());

/**
 * The criteria builder: label, what good looks like, weight 1–5, live share of the total weight,
 * reorder with arrow buttons, add and remove.
 */
export function CriteriaEditor({ criteria, errors, onChange }: Props) {
  const listRef = useRef<HTMLOListElement>(null);
  const [announcement, setAnnouncement] = useState("");
  const shares = weightShares(criteria);
  const set = (i: number, patch: Partial<CriterionDraft>) => onChange(criteria.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const move = (i: number, dir: -1 | 1) => {
    const next = moveItem(criteria, i, dir);
    if (next === criteria) return;
    onChange(next, true);
    setAnnouncement(`${criteria[i].label.trim() || `Criterion ${i + 1}`} moved to position ${i + dir + 1} of ${criteria.length}.`);
    // Keep keyboard focus on the moved criterion: the same arrow, or the other one when it reached the top or bottom.
    requestAnimationFrame(() => {
      const arrow = (d: number) => listRef.current?.querySelector<HTMLButtonElement>(`[data-move="${i + dir}:${d}"]`);
      const same = arrow(dir);
      (same && !same.disabled ? same : arrow(-dir))?.focus();
    });
  };
  const full = criteria.length >= RUBRIC_LIMITS.criteriaMax;

  return (
    <fieldset className="min-w-0 space-y-3" aria-describedby="criteria-hint">
      <legend className="w-full">
        <span className="flex items-center justify-between gap-2">
          <span className="text-[15px] font-semibold text-foreground">Criteria</span>
          <span className="text-[12px] tabular-nums text-muted-foreground">
            {criteria.length} / {RUBRIC_LIMITS.criteriaMax}
          </span>
        </span>
        <span id="criteria-hint" className="mt-0.5 block text-[13px] font-normal text-muted-foreground">
          What each student is scored on. A higher weight counts for more in the overall rubric score.
        </span>
      </legend>

      {isBlank(criteria) ? (
        <div className="flex flex-col gap-2 rounded-xl border border-dashed border-primary/40 bg-primary/5 p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] text-foreground">Not sure where to begin? Start with four common criteria and edit them.</p>
          <Button type="button" variant="outline" className="h-10 rounded-xl max-sm:w-full" onClick={() => onChange(sampleCriteria(), true)}>
            <Sparkles className="mr-2 size-4" aria-hidden />
            Start from a sample
          </Button>
        </div>
      ) : null}

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <ol ref={listRef} className="space-y-2">
        {criteria.map((c, i) => {
          const labelErr = errors[`criteria.${i}.label`];
          const descErr = errors[`criteria.${i}.description`];
          const weightErr = errors[`criteria.${i}.weight`];
          const n = i + 1;
          return (
            <li key={c.id} className="rounded-xl border border-border bg-background/60 p-3">
              <div className="flex items-start gap-2">
                <span className="mt-2.5 w-6 shrink-0 text-right font-mono text-[12px] text-muted-foreground" aria-hidden>
                  {n}.
                </span>
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_150px]">
                  <div className="min-w-0">
                    <input
                      value={c.label}
                      onChange={(e) => set(i, { label: e.target.value })}
                      placeholder="e.g. Communication"
                      aria-label={`Criterion ${n} name`}
                      aria-invalid={!!labelErr}
                      aria-describedby={labelErr ? `crit-${c.id}-label-err` : undefined}
                      maxLength={RUBRIC_LIMITS.criterionLabelMax}
                      className={cn(controlClass, "h-10")}
                    />
                    {labelErr ? (
                      <p id={`crit-${c.id}-label-err`} className="mt-1 text-[12px] font-medium text-destructive">
                        {labelErr}
                      </p>
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <select
                        value={c.weight}
                        onChange={(e) => set(i, { weight: Number(e.target.value) as RubricWeight })}
                        aria-label={`Criterion ${n} weight`}
                        aria-invalid={!!weightErr}
                        aria-describedby={weightErr ? `crit-${c.id}-weight-err` : undefined}
                        className={cn(controlClass, "h-10 min-w-0 flex-1")}
                      >
                        {RUBRIC_WEIGHTS.map((w) => (
                          <option key={w} value={w}>
                            Weight {w}
                          </option>
                        ))}
                      </select>
                      <span className="w-11 shrink-0 text-right text-[12px] tabular-nums text-muted-foreground" title="Share of the total weight">
                        {shares[i]}%
                      </span>
                    </div>
                    {weightErr ? (
                      <p id={`crit-${c.id}-weight-err`} className="mt-1 text-[12px] font-medium text-destructive">
                        {weightErr}
                      </p>
                    ) : null}
                  </div>
                  <div className="min-w-0 sm:col-span-2">
                    <textarea
                      value={c.description}
                      onChange={(e) => set(i, { description: e.target.value })}
                      rows={2}
                      maxLength={RUBRIC_LIMITS.criterionDescriptionMax}
                      placeholder="What good looks like, e.g. explains ideas clearly and checks they were understood."
                      aria-label={`Criterion ${n}: what good looks like`}
                      aria-invalid={!!descErr}
                      aria-describedby={descErr ? `crit-${c.id}-desc-err` : undefined}
                      className={cn(controlClass, "h-auto min-h-[64px] resize-y py-2 leading-relaxed")}
                    />
                    <div className="mt-1 flex items-start justify-between gap-2">
                      {descErr ? (
                        <p id={`crit-${c.id}-desc-err`} className="text-[12px] font-medium text-destructive">
                          {descErr}
                        </p>
                      ) : (
                        <span />
                      )}
                      <span className="shrink-0 text-[11.5px] tabular-nums text-muted-foreground">
                        {c.description.length} / {RUBRIC_LIMITS.criterionDescriptionMax}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <Button type="button" variant="ghost" size="icon" className="size-8" data-move={`${i}:-1`} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move criterion ${n} up`}>
                    <ArrowUp className="size-4" aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" className="size-8" data-move={`${i}:1`} disabled={i === criteria.length - 1} onClick={() => move(i, 1)} aria-label={`Move criterion ${n} down`}>
                    <ArrowDown className="size-4" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    disabled={criteria.length <= RUBRIC_LIMITS.criteriaMin}
                    onClick={() => onChange(criteria.filter((_, j) => j !== i), true)}
                    aria-label={`Remove criterion ${n}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {errors.criteria ? (
        <p role="alert" className="text-[12px] font-medium text-destructive">
          {errors.criteria}
        </p>
      ) : null}
      <Button type="button" variant="outline" onClick={() => onChange([...criteria, newCriterion()], true)} disabled={full} className="h-10 rounded-xl max-sm:w-full">
        <Plus className="mr-2 size-4" aria-hidden />
        Add criterion
      </Button>
      {full ? <p className="text-[12px] text-muted-foreground">That&apos;s the most a rubric can have ({RUBRIC_LIMITS.criteriaMax}).</p> : null}
    </fieldset>
  );
}
