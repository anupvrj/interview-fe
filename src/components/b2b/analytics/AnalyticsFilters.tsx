"use client";

import { useEffect, useState } from "react";
import { Check, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { AnalyticsFilterOptionsDto } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import { DateRangePicker } from "./DateRangePicker";
import { FILTER_KEYS, SOURCE_LABELS, explicitRange, previousRange, rangeLabel, type AnalyticsUrlState, type FilterKey } from "./filters";

type Choice = { value: string; label: string };
type Group = { key: FilterKey; label: string; choices: Choice[] };

/** Each single-choice filter with its choices from the filter options. Pure (exported for tests). */
export function filterGroups(o: AnalyticsFilterOptionsDto): Group[] {
  const nums = (list: number[], word: (n: number) => string) => list.map((n) => ({ value: String(n), label: word(n) }));
  return [
    { key: "batchId", label: "Batch", choices: o.batches.map((b) => ({ value: b.id, label: b.status === "archived" ? `${b.name} (archived)` : b.name })) },
    { key: "department", label: "Department", choices: o.departments.map((d) => ({ value: d, label: d })) },
    { key: "programme", label: "Programme", choices: o.programmes.map((p) => ({ value: p, label: p })) },
    { key: "interviewType", label: "Interview type", choices: o.interviewTypes.map((t) => ({ value: t.key, label: t.label })) },
    { key: "source", label: "Source", choices: Object.entries(SOURCE_LABELS).map(([value, label]) => ({ value, label })) },
    { key: "graduationYear", label: "Graduation year", choices: nums(o.graduationYears, (n) => `Graduating ${n}`) },
    { key: "studyYear", label: "Year of study", choices: nums(o.studyYears, (n) => `Year ${n}`) },
    { key: "semester", label: "Semester", choices: nums(o.semesters, (n) => `Semester ${n}`) },
  ];
}

const NUMERIC: FilterKey[] = ["graduationYear", "studyYear", "semester"];
type Picks = Partial<Record<FilterKey, string>>;

const picksOf = (state: AnalyticsUrlState): Picks => Object.fromEntries(FILTER_KEYS.filter((k) => state[k] !== undefined).map((k) => [k, String(state[k])]));
const toPatch = (picks: Picks): Partial<AnalyticsUrlState> =>
  Object.fromEntries(FILTER_KEYS.map((k) => [k, picks[k] === undefined || picks[k] === "" ? undefined : NUMERIC.includes(k) ? Number(picks[k]) : picks[k]])) as Partial<AnalyticsUrlState>;

/**
 * The analytics filter bar (Figma "Analytics"): the date range button, "compare with previous
 * period", a Filters button opening one panel of chip choices, and the active filters as removable
 * chips. Every value lives in the URL (see useAnalyticsFilters), so a view can be shared.
 */
export function AnalyticsFilters({
  options,
  state,
  set,
  clear,
  today,
  hideBatch,
  className,
  freshness,
}: {
  options: AnalyticsFilterOptionsDto | null;
  state: AnalyticsUrlState;
  set: (patch: Partial<AnalyticsUrlState>) => void;
  clear: () => void;
  today: string;
  hideBatch?: boolean;
  className?: string;
  freshness?: React.ReactNode;
}) {
  const [panel, setPanel] = useState(false);
  const [draft, setDraft] = useState<Picks>({});
  useEffect(() => {
    if (panel) setDraft(picksOf(state));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel]);

  const groups = options ? filterGroups(options).filter((g) => !(hideBatch && g.key === "batchId") && (g.choices.length > 0 || state[g.key] !== undefined)) : [];
  const labelOf = (key: FilterKey, value: string) => groups.find((g) => g.key === key)?.choices.find((c) => c.value === value)?.label ?? value;
  const active = FILTER_KEYS.filter((k) => !(hideBatch && k === "batchId") && state[k] !== undefined);
  const range = explicitRange(state, today);
  const prev = previousRange(range.from, range.to);
  const draftCount = Object.values(draft).filter((v) => v !== undefined && v !== "").length;

  return (
    <div role="group" aria-label="Filters" className={cn("space-y-3", className)}>
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <DateRangePicker state={state} today={today} set={set} />
        <button
          type="button"
          role="switch"
          aria-checked={!!state.compare}
          onClick={() => set({ compare: !state.compare })}
          className="flex h-12 items-center gap-2.5 rounded-xl border border-border px-3.5 text-left text-[13.5px] font-medium text-foreground transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          title={`Compare with ${rangeLabel(prev.from, prev.to)}`}
        >
          <span className={cn("relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full transition-colors", state.compare ? "bg-primary" : "bg-muted-foreground/30")} aria-hidden>
            <span className={cn("inline-block size-3.5 rounded-full bg-white shadow transition-transform", state.compare ? "translate-x-[16px]" : "translate-x-[2px]")} />
          </span>
          Compare with previous period
        </button>
        <Button type="button" variant="outline" className="h-12 rounded-xl" onClick={() => setPanel(true)} disabled={!options}>
          <SlidersHorizontal className="mr-2 size-4" aria-hidden />
          Filters
          {active.length ? <span className="ml-2 rounded-full bg-primary px-1.5 text-[11.5px] font-semibold text-primary-foreground">{active.length}</span> : null}
        </Button>
      </div>

      {active.length || freshness ? (
        <div className="flex flex-wrap items-center gap-2">
          {active.map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 py-1 pl-3 pr-1.5 text-[12.5px] font-medium text-foreground">
              <span className="text-muted-foreground">{groups.find((g) => g.key === k)?.label ?? k}:</span> {labelOf(k, String(state[k]))}
              <button type="button" onClick={() => set({ [k]: undefined } as Partial<AnalyticsUrlState>)} className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Remove ${groups.find((g) => g.key === k)?.label ?? k} filter`}>
                <X className="size-3.5" aria-hidden />
              </button>
            </span>
          ))}
          {active.length ? (
            <button type="button" onClick={clear} className="text-[12.5px] font-medium text-primary hover:underline">Clear all</button>
          ) : null}
          {freshness ? <span className="ml-auto">{freshness}</span> : null}
        </div>
      ) : null}

      <Sheet open={panel} onOpenChange={setPanel}>
        <SheetContent className="lg:w-[440px]">
          <div className="border-b border-border px-6 pb-4 pt-5">
            <SheetTitle className="text-[17px] font-bold tracking-tight">Filters</SheetTitle>
            <SheetDescription className="text-[13px] text-muted-foreground">Pick one in each group. Dates stay as chosen.</SheetDescription>
          </div>
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {groups.map((g) => (
              <fieldset key={g.key}>
                <legend className="mb-2 text-[13.5px] font-semibold text-foreground">{g.label}</legend>
                <div className="flex flex-wrap gap-2">
                  {g.choices.map((c) => {
                    const on = draft[g.key] === c.value;
                    return (
                      <button
                        key={c.value}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setDraft({ ...draft, [g.key]: on ? undefined : c.value })}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          on ? "border-primary bg-primary/14 text-primary" : "border-border text-foreground hover:border-primary/50",
                        )}
                      >
                        {on ? <Check className="size-3.5" aria-hidden /> : null}
                        {c.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            {!groups.length ? <p className="text-[13px] text-muted-foreground">Nothing to filter by yet.</p> : null}
          </div>
          <div className="flex items-center gap-2 border-t border-border px-6 py-4">
            <Button type="button" variant="ghost" className="h-11 rounded-xl" onClick={() => setDraft({})} disabled={!draftCount}>Clear all</Button>
            <Button
              type="button"
              className="ml-auto h-11 rounded-xl px-5"
              onClick={() => {
                set(toPatch(hideBatch ? { ...draft, batchId: picksOf(state).batchId } : draft));
                setPanel(false);
              }}
            >
              Show results{draftCount ? ` (${draftCount} filter${draftCount === 1 ? "" : "s"})` : ""}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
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
