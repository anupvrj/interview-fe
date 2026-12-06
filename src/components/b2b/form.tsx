"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/**
 * Forms in the B2B portal: titled sections, fields in a 2-column grid that stacks to 1 on phones,
 * label above the control, `*` for required, help text and errors under the control (linked with
 * aria-describedby). All controls share one height (h-11) and radius.
 */

export const controlClass =
  "h-11 w-full rounded-xl border border-input bg-background px-3.5 text-[14px] text-foreground shadow-none outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-destructive";

export function FormSection({
  title,
  description,
  children,
  className,
  columns = 2,
}: {
  title?: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  columns?: 1 | 2 | 3;
}) {
  return (
    <fieldset className={cn("min-w-0 space-y-4", className)}>
      {title ? (
        <legend className="mb-1 w-full">
          <span className="block text-[15px] font-semibold text-foreground">{title}</span>
          {description ? <span className="mt-0.5 block text-[13px] font-normal text-muted-foreground">{description}</span> : null}
        </legend>
      ) : null}
      <div className={cn("grid gap-4", columns === 2 && "sm:grid-cols-2", columns === 3 && "sm:grid-cols-2 lg:grid-cols-3")}>{children}</div>
    </fieldset>
  );
}

type FieldRender = (ids: { id: string; describedBy?: string; invalid: boolean }) => React.ReactNode;

export function Field({
  label,
  required,
  hint,
  error,
  children,
  className,
  span = 1,
}: {
  label: string;
  required?: boolean;
  hint?: React.ReactNode;
  error?: string | null;
  /** Render prop receiving the ids to wire into the control. */
  children: FieldRender;
  className?: string;
  /** 2 = full width in a 2-column section. */
  span?: 1 | 2 | 3;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const describedBy = error ? errId : hint ? hintId : undefined;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", span === 2 && "sm:col-span-2", span === 3 && "sm:col-span-2 lg:col-span-3", className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-foreground">
        {label}
        {required ? (
          <span className="text-destructive" aria-hidden>
            {" "}*
          </span>
        ) : null}
        {required ? <span className="sr-only"> (required)</span> : null}
      </label>
      {children({ id, describedBy, invalid: !!error })}
      {error ? (
        <p id={errId} className="text-[12px] font-medium text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-[12px] text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function TextField({
  label,
  required,
  hint,
  error,
  value,
  onChange,
  type = "text",
  placeholder,
  span,
  disabled,
  min,
  max,
  autoComplete,
  name,
  suggestions,
}: {
  label: string;
  required?: boolean;
  hint?: React.ReactNode;
  error?: string | null;
  value: string | number;
  onChange: (value: string) => void;
  type?: "text" | "email" | "number" | "date" | "datetime-local" | "password" | "url" | "tel";
  placeholder?: string;
  span?: 1 | 2 | 3;
  disabled?: boolean;
  min?: number | string;
  max?: number | string;
  autoComplete?: string;
  name?: string;
  /** Offered as you type (the institute's picklists); any other value can still be typed. */
  suggestions?: string[];
}) {
  return (
    <Field label={label} required={required} hint={hint} error={error} span={span}>
      {({ id, describedBy, invalid }) => (
        <>
        <input
          list={suggestions?.length ? `${id}-list` : undefined}
          id={id}
          name={name}
          type={type}
          value={value}
          min={min}
          max={max}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete={autoComplete}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          aria-required={required}
          onChange={(e) => onChange(e.target.value)}
          className={controlClass}
        />
        {suggestions?.length ? (
          <datalist id={`${id}-list`}>
            {suggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        ) : null}
        </>
      )}
    </Field>
  );
}

export function TextAreaField({
  label,
  required,
  hint,
  error,
  value,
  onChange,
  placeholder,
  rows = 4,
  span = 2,
}: {
  label: string;
  required?: boolean;
  hint?: React.ReactNode;
  error?: string | null;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  span?: 1 | 2 | 3;
}) {
  return (
    <Field label={label} required={required} hint={hint} error={error} span={span}>
      {({ id, describedBy, invalid }) => (
        <textarea
          id={id}
          rows={rows}
          value={value}
          placeholder={placeholder}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          onChange={(e) => onChange(e.target.value)}
          className={cn(controlClass, "h-auto min-h-[96px] resize-y py-2.5 leading-relaxed")}
        />
      )}
    </Field>
  );
}

const EMPTY_VALUE = "__empty__";

export type Option = { value: string; label: string; disabled?: boolean };

export function SelectField({
  label,
  required,
  hint,
  error,
  value,
  onChange,
  options,
  placeholder = "Select…",
  span,
  disabled,
  emptyLabel,
}: {
  label: string;
  required?: boolean;
  hint?: React.ReactNode;
  error?: string | null;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  span?: 1 | 2 | 3;
  disabled?: boolean;
  /** For optional fields: an item that clears the value (e.g. "Not set"). */
  emptyLabel?: string;
}) {
  return (
    <Field label={label} required={required} hint={hint} error={error} span={span}>
      {({ id, describedBy, invalid }) => (
        <Select value={value || (emptyLabel ? EMPTY_VALUE : undefined)} onValueChange={(v) => onChange(v === EMPTY_VALUE ? "" : v)} disabled={disabled}>
          <SelectTrigger id={id} aria-describedby={describedBy} aria-invalid={invalid} className={cn(controlClass, "justify-between")}>
            <SelectValue placeholder={placeholder} />
          </SelectTrigger>
          <SelectContent>
            {emptyLabel ? <SelectItem value={EMPTY_VALUE}>{emptyLabel}</SelectItem> : null}
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

/**
 * Bare themed single-select (no label/Field wrapper) — the drop-in replacement for a native
 * `<select className={controlClass}>` in filter bars, toolbars and inline rows. Themes the open
 * list (popover, not the OS-native "classic" list) and gives a padded chevron that never touches
 * the edge. An option whose value is "" (e.g. "All departments") is handled transparently.
 */
export function SelectControl({
  value,
  onChange,
  options,
  placeholder = "Select…",
  className,
  disabled,
  ariaLabel,
  ariaInvalid,
  ariaDescribedBy,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
  id?: string;
}) {
  const enc = (v: string) => (v === "" ? EMPTY_VALUE : v);
  return (
    <Select value={enc(value)} onValueChange={(v) => onChange(v === EMPTY_VALUE ? "" : v)} disabled={disabled}>
      <SelectTrigger id={id} aria-label={ariaLabel} aria-invalid={ariaInvalid} aria-describedby={ariaDescribedBy} className={cn(controlClass, "justify-between", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={enc(o.value)} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** On/off row with a label and a sentence of explanation (settings and contract screens). */
export function ToggleRow({
  label,
  description,
  checked,
  onChange,
  disabled,
  disabledReason,
}: {
  label: string;
  description?: React.ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** Why it can't be changed (e.g. "Not included in your plan"). */
  disabledReason?: string;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <label htmlFor={id} className="text-[14px] font-medium text-foreground">
          {label}
        </label>
        {description ? <p className="mt-0.5 text-[12.5px] text-muted-foreground">{description}</p> : null}
        {disabled && disabledReason ? <p className="mt-0.5 text-[12px] font-medium text-amber-800 dark:text-amber-300">{disabledReason}</p> : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
          checked ? "bg-primary" : "bg-muted-foreground/30",
        )}
      >
        <span className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-[22px]" : "translate-x-0.5")} />
      </button>
    </div>
  );
}

/** Footer row for forms: actions right-aligned on desktop, full-width stacked on phones. */
export function FormActions({ children, className, ...rest }: React.HTMLAttributes<HTMLDivElement> & { "data-sticky-actions"?: boolean }) {
  return (
    <div {...rest} className={cn("flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end [&>button]:max-sm:h-11 [&>button]:max-sm:w-full", className)}>
      {children}
    </div>
  );
}
