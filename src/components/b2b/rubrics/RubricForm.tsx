"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/b2b/ConfirmDialog";
import { FormActions, FormSection, TextAreaField, TextField } from "@/components/b2b/form";
import { useLeaveGuard } from "@/components/b2b/schedule/leaveGuard";
import { B2BApiError, RUBRIC_INTERVIEW_TYPES, RUBRIC_LIMITS, type RubricInput, type RubricInterviewType } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import { focusFirstInvalid } from "@/lib/a11y/focusFirstInvalid";
import { CriteriaEditor } from "./CriteriaEditor";
import { rubricErrorKey, toRubricInput, validateRubric, type CriterionDraft, type RubricErrors, type RubricFormState } from "./rubricModel";

type Props = {
  initial: RubricFormState;
  typeLabels: Record<RubricInterviewType, string>;
  submitLabel: string;
  /** Shown above the buttons, e.g. "Saving creates version 3". */
  note?: React.ReactNode;
  /** Where "Cancel" goes. */
  cancelHref: string;
  /** Sends the input. Throw a B2BApiError to show it: field errors land on their inputs. */
  onSubmit: (input: RubricInput) => Promise<void>;
  /** Editing an existing rubric: saving needs at least one change (an unchanged save would make no new version). */
  requireChanges?: boolean;
  /** A custom message for some errors (e.g. someone else changed the rubric); null = default banner. */
  describeError?: (e: B2BApiError) => React.ReactNode | null;
};

/** Create/edit form for a rubric: name, description, interview types and the criteria builder. */
export function RubricForm({ initial, typeLabels, submitLabel, note, cancelHref, onSubmit, requireChanges, describeError }: Props) {
  const [state, setState] = useState(initial);
  const [errors, setErrors] = useState<RubricErrors>({});
  const [banner, setBanner] = useState<React.ReactNode>(null);
  const [busy, setBusy] = useState(false);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(toRubricInput(initial)));
  const input = useMemo(() => toRubricInput(state), [state]);
  const json = JSON.stringify(input);
  const dirty = json !== savedJson;
  const guard = useLeaveGuard(dirty);
  const formRef = useRef<HTMLFormElement>(null);
  // Bumped after a failed submit; the effect runs once the error markup has rendered.
  const [focusErrors, setFocusErrors] = useState(0);
  useEffect(() => {
    if (focusErrors) focusFirstInvalid(formRef.current);
  }, [focusErrors]);

  const patch = (p: Partial<RubricFormState>) => {
    setState((s) => ({ ...s, ...p }));
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(p)) delete next[k];
      return next;
    });
  };
  const changeCriteria = (criteria: CriterionDraft[], structural?: boolean) => {
    // Row errors are keyed by position; after adding, removing or moving rows they'd point at the wrong row.
    setErrors((e) => (structural ? Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith("criteria"))) : e));
    setState((s) => ({ ...s, criteria }));
  };
  const toggleType = (t: RubricInterviewType) => patch({ interviewTypes: state.interviewTypes.includes(t) ? state.interviewTypes.filter((x) => x !== t) : [...state.interviewTypes, t] });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const found = validateRubric(state);
    setErrors(found);
    if (Object.keys(found).length) {
      toast.error("Please fix the highlighted fields.");
      setFocusErrors((n) => n + 1);
      return;
    }
    setBusy(true);
    try {
      await onSubmit(input);
      setSavedJson(json);
    } catch (err) {
      const b = err instanceof B2BApiError ? err : new B2BApiError("Couldn't save the rubric. Please try again.");
      const key = rubricErrorKey(b.field);
      if (key) {
        setErrors((prev) => ({ ...prev, [key]: b.message }));
        toast.error("Please fix the highlighted fields.");
        setFocusErrors((n) => n + 1);
      } else {
        setBanner(describeError?.(b) ?? b.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={(e) => void submit(e)} noValidate className="space-y-6">
      {banner ? (
        <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-[13.5px] text-destructive">
          {banner}
        </div>
      ) : null}

      <FormSection title="About this rubric" description="Staff see the name when they schedule an interview. Students never see the rubric.">
        <TextField
          label="Name"
          required
          value={state.name}
          onChange={(name) => patch({ name })}
          placeholder="e.g. Campus placement – technical round"
          error={errors.name}
          span={2}
        />
        <TextAreaField
          label="Description"
          value={state.description}
          onChange={(description) => patch({ description })}
          rows={3}
          placeholder="Optional. When to use it, for which roles."
          error={errors.description}
          hint={`${state.description.length} / ${RUBRIC_LIMITS.descriptionMax}`}
        />
      </FormSection>

      <fieldset
        className="min-w-0 space-y-2"
        aria-describedby={errors.interviewTypes ? "rubric-types-err rubric-types-hint" : "rubric-types-hint"}
        aria-invalid={errors.interviewTypes ? true : undefined}
      >
        <legend className="w-full">
          <span className="block text-[15px] font-semibold text-foreground">Interview types</span>
          <span id="rubric-types-hint" className="mt-0.5 block text-[13px] font-normal text-muted-foreground">
            Optional. Leave all unticked to allow any AI interview. Coding and system design rounds don&apos;t use rubrics.
          </span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {RUBRIC_INTERVIEW_TYPES.map((t) => {
            const on = state.interviewTypes.includes(t);
            return (
              <label
                key={t}
                className={cn(
                  "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[13px] transition-colors focus-within:ring-2 focus-within:ring-primary/25",
                  on ? "border-primary bg-primary/5 text-foreground" : "border-border text-muted-foreground hover:border-primary/40",
                )}
              >
                <input type="checkbox" checked={on} onChange={() => toggleType(t)} className="size-4 accent-primary" />
                {typeLabels[t]}
              </label>
            );
          })}
        </div>
        {errors.interviewTypes ? <p id="rubric-types-err" className="text-[12px] font-medium text-destructive">{errors.interviewTypes}</p> : null}
      </fieldset>

      <CriteriaEditor criteria={state.criteria} errors={errors} onChange={changeCriteria} />

      <div className="space-y-3">
        {note ? <p className="text-[13px] text-muted-foreground">{note}</p> : null}
        {requireChanges && !dirty ? (
          <p className="text-[13px] font-medium text-foreground" aria-live="polite">
            No changes to save yet.
          </p>
        ) : null}
        <FormActions>
          <Button type="button" variant="ghost" onClick={() => guard.leave(cancelHref)}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || (requireChanges && !dirty)}>
            {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Save className="mr-2 size-4" aria-hidden />}
            {submitLabel}
          </Button>
        </FormActions>
      </div>

      <ConfirmDialog
        open={!!guard.pending}
        onOpenChange={(open) => (open ? undefined : guard.stay())}
        title="Leave without saving?"
        description="Your changes to this rubric will be lost."
        confirmLabel="Leave"
        destructive
        onConfirm={guard.confirmLeave}
      />
    </form>
  );
}
