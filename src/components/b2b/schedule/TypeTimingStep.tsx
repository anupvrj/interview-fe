"use client";

import { useId } from "react";
import { FormSection, SelectField, TextAreaField, TextField } from "@/components/b2b/form";
import type { InterviewTypeKey, ScheduleOptionsDto } from "@/lib/b2b/api";
import { LIMITS, monthlyQuota, type FieldErrors, type ScheduleFormState } from "@/lib/b2b/scheduleForm";
import { cn } from "@/lib/utils";

type Props = {
  state: ScheduleFormState;
  options: ScheduleOptionsDto;
  errors: FieldErrors;
  zone: string;
  onChange: (patch: Partial<ScheduleFormState>) => void;
  onTypeChange: (key: InterviewTypeKey) => void;
};

/** Step 1: title, interview type, duration and the window when students can start. */
export function TypeTimingStep({ state, options, errors, zone, onChange, onTypeChange }: Props) {
  const type = options.types.find((t) => t.key === state.interviewType);
  const quota = monthlyQuota(options);
  const timeHint = `Time in ${zone} (${options.timezone}), the institute's timezone.`;
  const uid = useId();
  const legendId = `${uid}-type-legend`;
  const helpId = `${uid}-type-help`;
  const typeErrId = `${uid}-type-err`;
  return (
    <div className="space-y-6">
      <FormSection title="What is it called?" columns={1}>
        <TextField
          label="Title"
          required
          value={state.title}
          onChange={(title) => onChange({ title })}
          placeholder="e.g. Week 3 technical screening"
          error={errors.title}
          hint="Students see this title on their dashboard."
        />
      </FormSection>

      <fieldset className="min-w-0 space-y-3" aria-describedby={errors.interviewType ? typeErrId : undefined}>
        <legend className="mb-1">
          <span id={legendId} className="block text-[15px] font-semibold text-foreground">
            Interview type<span className="text-destructive" aria-hidden> *</span>
          </span>
          <span id={helpId} className="mt-0.5 block text-[13px] text-muted-foreground">Types not in your plan are shown but can&apos;t be picked.</span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup"
          aria-labelledby={legendId}
          aria-required
          aria-invalid={!!errors.interviewType}
          aria-describedby={errors.interviewType ? `${typeErrId} ${helpId}` : helpId}
        >
          {options.types.map((t) => {
            const checked = state.interviewType === t.key;
            return (
              <label
                key={t.key}
                className={cn(
                  "flex min-w-0 items-start gap-3 rounded-xl border p-3.5 transition-colors",
                  // No opacity on unavailable types: it dropped their text below 4.5:1. The muted fill and disabled radio show it instead.
                  t.enabled ? "cursor-pointer hover:border-primary/50" : "cursor-not-allowed border-dashed bg-muted/40",
                  checked ? "border-primary bg-primary/5" : "border-border",
                )}
              >
                <input type="radio" name="interviewType" value={t.key} checked={checked} disabled={!t.enabled} onChange={() => onTypeChange(t.key)} className="mt-1 size-4 shrink-0 accent-primary disabled:opacity-50" />
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold text-foreground">{t.label}</span>
                  <span className="mt-0.5 block text-[12.5px] text-muted-foreground">{t.description}</span>
                  {!t.enabled ? <span className="mt-1 block text-[12px] font-medium text-amber-800 dark:text-amber-300">Not in your plan</span> : null}
                </span>
              </label>
            );
          })}
        </div>
        {errors.interviewType ? (
          <p id={typeErrId} className="text-[12px] font-medium text-destructive">
            {errors.interviewType}
          </p>
        ) : null}
      </fieldset>

      <FormSection title="When" description="Students can start any time in this window. The window can be up to 60 days.">
        <SelectField
          // A new type always comes with a duration; remounting then keeps Radix from switching an uncontrolled select to controlled.
          key={state.interviewType || "none"}
          label="Duration"
          required
          value={state.durationMinutes ? String(state.durationMinutes) : ""}
          onChange={(v) => onChange({ durationMinutes: v ? Number(v) : null })}
          options={(type?.durations ?? []).map((d) => ({ value: String(d), label: `${d} minutes` }))}
          placeholder={type ? "Choose a duration" : "Choose a type first"}
          disabled={!type}
          error={errors.durationMinutes}
        />
        <div className="hidden sm:block" aria-hidden />
        <TextField label="Opens" required type="datetime-local" value={state.opensAt} onChange={(opensAt) => onChange({ opensAt })} error={errors.opensAt} hint={timeHint} />
        <TextField label="Closes" required type="datetime-local" value={state.closesAt} onChange={(closesAt) => onChange({ closesAt })} error={errors.closesAt} hint="The last moment a student can start." />
      </FormSection>

      <p className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-[13px] text-muted-foreground" role="note">
        {quota.limit == null
          ? `${quota.used.toLocaleString("en-IN")} interviews scheduled this month. Your plan has no monthly limit.`
          : `${quota.used.toLocaleString("en-IN")} of ${quota.limit.toLocaleString("en-IN")} interviews scheduled this month (${quota.left?.toLocaleString("en-IN")} left). Each student counts once, in the month the window opens.`}
      </p>

      <FormSection title="Staff notes" columns={1}>
        <TextAreaField
          label="Notes (staff only)"
          value={state.notes}
          onChange={(notes) => onChange({ notes })}
          rows={3}
          placeholder="Anything your team should know. Students never see this."
          error={errors.notes}
          hint={`${state.notes.length} / ${LIMITS.notes}`}
        />
      </FormSection>
    </div>
  );
}
