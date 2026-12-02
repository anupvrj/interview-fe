"use client";

import { X } from "lucide-react";
import { controlClass, SelectControl } from "@/components/b2b";
import type { AnalyticsFilterOptionsDto } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import { RANGE_PRESETS, SOURCE_LABELS, hasActiveFilters, type AnalyticsUrlState, type FilterKey, type RangePreset } from "./filters";

type Choice = { value: string; label: string };

/** Each single-choice filter: its label, the "all" wording and its choices from the filter options. */
function filterChoices(o: AnalyticsFilterOptionsDto): { key: FilterKey; label: string; all: string; choices: Choice[] }[] {
  const nums = (list: number[], word: (n: number) => string) => list.map((n) => ({ value: String(n), label: word(n) }));
  return [
    { key: "batchId", label: "Batch", all: "All batches", choices: o.batches.map((b) => ({ value: b.id, label: b.status === "archived" ? `${b.name} (archived)` : b.name })) },
    { key: "department", label: "Department", all: "All departments", choices: o.departments.map((d) => ({ value: d, label: d })) },
    { key: "programme", label: "Programme", all: "All programmes", choices: o.programmes.map((p) => ({ value: p, label: p })) },
    { key: "graduationYear", label: "Graduation year", all: "Any graduation year", choices: nums(o.graduationYears, (n) => `Graduating ${n}`) },
    { key: "studyYear", label: "Year of study", all: "Any year of study", choices: nums(o.studyYears, (n) => `Year ${n}`) },
    { key: "semester", label: "Semester", all: "Any semester", choices: nums(o.semesters, (n) => `Semester ${n}`) },
    { key: "interviewType", label: "Interview type", all: "All interview types", choices: o.interviewTypes.map((t) => ({ value: t.key, label: t.label })) },
    { key: "source", label: "Source", all: "Scheduled and self-practice", choices: Object.entries(SOURCE_LABELS).map(([value, label]) => ({ value, label })) },
  ];
}

const NUMERIC: FilterKey[] = ["graduationYear", "studyYear", "semester"];
const selectWidth = "sm:w-auto sm:min-w-[170px]";

/**
 * The analytics filter bar: date range (presets or custom) and one choice per filter. Every value
 * lives in the URL (see useAnalyticsFilters), so the same view can be shared or revisited.
 * Filters with nothing to choose from are left out; `hideBatch` hides the batch on the batch dashboard.
 */
export function AnalyticsFilters({
  options,
  state,
  set,
  clear,
  hideBatch,
  className,
}: {
  options: AnalyticsFilterOptionsDto | null;
  state: AnalyticsUrlState;
  set: (patch: Partial<AnalyticsUrlState>) => void;
  clear: () => void;
  hideBatch?: boolean;
  className?: string;
}) {
  const filters = options ? filterChoices(options).filter((f) => !(hideBatch && f.key === "batchId") && (f.choices.length > 0 || state[f.key] !== undefined)) : [];
  const active = hasActiveFilters(state, hideBatch ? ["batchId"] : []);
  const choose = (key: FilterKey, raw: string) => set({ [key]: raw === "" ? undefined : NUMERIC.includes(key) ? Number(raw) : raw } as Partial<AnalyticsUrlState>);

  return (
    <div role="group" aria-label="Filters" className={cn("grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 sm:flex sm:flex-wrap sm:items-center", className)}>
      <SelectControl
        ariaLabel="Date range"
        value={state.range}
        onChange={(v) => set({ range: v as RangePreset })}
        options={RANGE_PRESETS.map((p) => ({ value: p.value, label: p.label }))}
        className={selectWidth}
      />
      {state.range === "custom" ? (
        <>
          <input type="date" aria-label="From date" value={state.from ?? ""} max={state.to} onChange={(e) => set({ from: e.target.value || undefined })} className={cn(controlClass, "sm:w-auto")} />
          <input type="date" aria-label="To date" value={state.to ?? ""} min={state.from} onChange={(e) => set({ to: e.target.value || undefined })} className={cn(controlClass, "sm:w-auto")} />
        </>
      ) : null}
      {filters.map((f) => {
        const value = state[f.key] === undefined ? "" : String(state[f.key]);
        const known = value === "" || f.choices.some((c) => c.value === value);
        const options = [{ value: "", label: f.all }, ...f.choices, ...(known ? [] : [{ value, label: value }])];
        return (
          <SelectControl
            key={f.key}
            ariaLabel={f.label}
            value={value}
            onChange={(v) => choose(f.key, v)}
            options={options}
            className={cn(selectWidth, value && "border-primary/60 text-primary")}
          />
        );
      })}
      {active ? (
        <button type="button" onClick={clear} className="inline-flex h-11 items-center justify-center gap-1 rounded-xl px-3 text-[13px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
          <X className="size-4" aria-hidden /> Clear filters
        </button>
      ) : null}
    </div>
  );
}

/** Shown when a shared link carried filter values that can't be right (they were dropped). */
export function InvalidFiltersNotice() {
  return (
    <p role="status" className="rounded-xl border border-amber-300/60 bg-amber-50/60 px-3 py-2 text-[13px] text-foreground dark:border-amber-500/30 dark:bg-amber-500/5">
      Some filters in this link weren&apos;t valid, so they were left out.
    </p>
  );
}
