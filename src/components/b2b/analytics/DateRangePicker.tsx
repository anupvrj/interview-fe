"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDashboardDarkClass } from "@/lib/dashboard-portal";
import { RANGE_PRESETS, daysBetween, explicitRange, previousRange, rangeLabel, type AnalyticsUrlState, type RangePreset } from "./filters";

/** The server's limit (analyticsRules.MAX_RANGE_DAYS). */
export const MAX_RANGE_DAYS = 366;
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** YYYY-MM of a day, and month arithmetic on YYYY-MM. */
const monthOf = (d: string) => d.slice(0, 7);
function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return t.toISOString().slice(0, 7);
}

/** The days of a month as a Monday-first grid (null = padding). Pure, for tests. */
export function monthGrid(ym: string): (string | null)[] {
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${ym}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** Next selection after clicking a day: first click starts, second click ends (swapped if earlier). Pure. */
export function pickDay(sel: { from: string | null; to: string | null }, day: string): { from: string; to: string | null } {
  if (!sel.from || sel.to) return { from: day, to: null };
  return day < sel.from ? { from: day, to: sel.from } : { from: sel.from, to: day };
}

function Month({ ym, today, sel, hover, onPick, onHover }: { ym: string; today: string; sel: { from: string | null; to: string | null }; hover: string | null; onPick: (d: string) => void; onHover: (d: string | null) => void }) {
  const [y, m] = ym.split("-").map(Number);
  const end = sel.to ?? (sel.from && hover && hover >= sel.from ? hover : null);
  return (
    <div className="min-w-0">
      <p className="mb-2 text-[13.5px] font-semibold text-foreground">{MONTH_NAMES[m - 1]} {y}</p>
      <div role="grid" aria-label={`${MONTH_NAMES[m - 1]} ${y}`} className="grid grid-cols-7">
        {WEEKDAYS.map((w) => (
          <span key={w} role="columnheader" className="grid h-7 place-items-center text-[11px] font-medium text-muted-foreground">{w}</span>
        ))}
        {monthGrid(ym).map((d, i) => {
          if (!d) return <span key={`p${i}`} aria-hidden />;
          const future = d > today;
          const isStart = d === sel.from;
          const isEnd = d === end;
          const inRange = !!sel.from && !!end && d > sel.from && d < end;
          return (
            <button
              key={d}
              type="button"
              disabled={future}
              onClick={() => onPick(d)}
              onMouseEnter={() => onHover(d)}
              onFocus={() => onHover(d)}
              aria-pressed={isStart || isEnd}
              aria-label={`${Number(d.slice(8))} ${MONTH_NAMES[m - 1]} ${y}${d === today ? ", today" : ""}`}
              className={cn(
                "relative grid h-9 place-items-center text-[13px] tabular-nums transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:text-muted-foreground/40",
                inRange && "bg-primary/14 text-foreground",
                isStart || isEnd ? "rounded-[10px] bg-primary font-semibold text-primary-foreground" : "rounded-[10px] text-foreground hover:bg-muted",
                inRange && "rounded-none",
                d === today && !isStart && !isEnd && "ring-1 ring-inset ring-primary/60",
              )}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Date range control for analytics (Figma "Analytics"): a button that shows the actual dates, opening
 * presets + a calendar (two months on wide screens, one on phones, where it is a bottom sheet).
 * Presets apply at once; a custom range applies with "Apply". Future days and ranges over the
 * server's limit can't be chosen.
 */
export function DateRangePicker({ state, today, set }: { state: AnalyticsUrlState; today: string; set: (patch: Partial<AnalyticsUrlState>) => void }) {
  const [open, setOpen] = useState(false);
  const current = explicitRange(state, today);
  const [sel, setSel] = useState<{ from: string | null; to: string | null }>({ from: current.from, to: current.to });
  const [hover, setHover] = useState<string | null>(null);
  const [view, setView] = useState(addMonths(monthOf(current.to), -1));
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const isCustom = state.range === "custom" || (!!state.from && !!state.to);
  const presetLabel = isCustom ? `${daysBetween(current.from, current.to)} days` : RANGE_PRESETS.find((p) => p.value === state.range)?.label ?? "";

  // Reset the draft whenever it opens.
  useEffect(() => {
    if (!open) return;
    setSel({ from: current.from, to: current.to });
    setView(addMonths(monthOf(current.to), -1));
    const t = window.setTimeout(() => panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus(), 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (root.current && !root.current.contains(t) && !panel.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        root.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const len = sel.from && sel.to ? daysBetween(sel.from, sel.to) : 0;
  const tooLong = len > MAX_RANGE_DAYS;
  // The right-hand month never goes past the current month.
  const canGoNext = useMemo(() => addMonths(view, 1) < monthOf(today), [view, today]);

  const applyPreset = (p: RangePreset) => {
    if (p === "custom") return;
    set({ range: p, from: undefined, to: undefined });
    setOpen(false);
  };
  const apply = () => {
    if (!sel.from) return;
    const to = sel.to ?? sel.from;
    set({ range: "custom", from: sel.from, to });
    setOpen(false);
  };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-12 w-full items-center gap-3 rounded-xl border bg-background px-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto",
          open ? "border-primary ring-2 ring-ring/40" : "border-primary/70 hover:border-primary",
        )}
      >
        <CalendarDays className="size-[18px] shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold text-foreground">{rangeLabel(current.from, current.to)}</span>
          <span className="block truncate text-[11.5px] text-muted-foreground">{presetLabel}</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open ? (
        <PhonePortal>
          <div className="fixed inset-0 z-40 bg-black/50 sm:hidden" aria-hidden onClick={() => setOpen(false)} />
          <div
            ref={panel}
            role="dialog"
            aria-label="Choose dates"
            className={cn(
              "fixed inset-x-0 bottom-0 z-50 max-h-[90svh] overflow-y-auto rounded-t-[22px] border border-border bg-card shadow-[0_24px_60px_-12px_rgba(0,0,0,0.55)]",
              "sm:absolute sm:inset-x-auto sm:bottom-auto sm:left-0 sm:top-full sm:mt-2 sm:max-h-none sm:overflow-visible sm:rounded-[18px]",
            )}
          >
            <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-border sm:hidden" aria-hidden />
            <div className="flex flex-col sm:flex-row">
              <ul aria-label="Quick ranges" className="flex gap-1.5 overflow-x-auto border-border p-3 sm:w-[190px] sm:flex-col sm:gap-0.5 sm:border-r">
                {RANGE_PRESETS.map((p, i) => {
                  const active = p.value === "custom" ? isCustom : !isCustom && state.range === p.value;
                  return (
                    <li key={p.value} className="shrink-0">
                      <button
                        type="button"
                        data-autofocus={i === 0 ? true : undefined}
                        onClick={() => (p.value === "custom" ? setSel({ from: null, to: null }) : applyPreset(p.value))}
                        className={cn(
                          "flex w-full items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1.5 text-left text-[13px] font-medium transition-colors sm:rounded-lg sm:border-0 sm:px-2.5 sm:py-2",
                          active ? "border-primary bg-primary/14 text-primary" : "border-border text-foreground hover:bg-muted",
                        )}
                      >
                        <span className="flex-1">{p.value === "custom" ? "Custom" : p.label}</span>
                        {active ? <Check className="hidden size-3.5 sm:block" aria-hidden /> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="p-4 sm:p-5">
                <div className="mb-4 flex items-center gap-2">
                  {(["from", "to"] as const).map((k) => (
                    <div key={k} className={cn("min-w-0 flex-1 rounded-[10px] border bg-background px-3 py-1.5 sm:w-[160px] sm:flex-none", (k === "from" ? !sel.from || !!sel.to : !!sel.from && !sel.to) ? "border-primary" : "border-border")}>
                      <p className="text-[11px] text-muted-foreground">{k === "from" ? "From" : "To"}</p>
                      <p className="truncate text-[13.5px] font-semibold text-foreground">{sel[k] ? rangeLabel(sel[k]!, sel[k]!) : k === "from" ? "Pick a day" : sel.from ? "Pick an end" : "—"}</p>
                    </div>
                  ))}
                  <div className="ml-auto flex shrink-0 gap-1">
                    <button type="button" aria-label="Previous month" onClick={() => setView(addMonths(view, -1))} className="grid size-8 place-items-center rounded-lg border border-border text-muted-foreground hover:text-foreground">
                      <ChevronLeft className="size-4" aria-hidden />
                    </button>
                    <button type="button" aria-label="Next month" disabled={!canGoNext} onClick={() => setView(addMonths(view, 1))} className="grid size-8 place-items-center rounded-lg border border-border text-muted-foreground hover:text-foreground disabled:opacity-40">
                      <ChevronRight className="size-4" aria-hidden />
                    </button>
                  </div>
                </div>

                <div className="grid gap-7 lg:grid-cols-2" onMouseLeave={() => setHover(null)}>
                  <div className="hidden lg:block">
                    <Month ym={view} today={today} sel={sel} hover={hover} onPick={(d) => setSel(pickDay(sel, d))} onHover={setHover} />
                  </div>
                  <Month ym={addMonths(view, 1)} today={today} sel={sel} hover={hover} onPick={(d) => setSel(pickDay(sel, d))} onHover={setHover} />
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-border pt-3.5">
                  <p className={cn("w-full text-[12.5px] sm:mr-auto sm:w-auto", tooLong ? "font-medium text-destructive" : "text-muted-foreground")} role="status">
                    {tooLong
                      ? `Choose ${MAX_RANGE_DAYS} days or less`
                      : sel.from && sel.to
                        ? `${len} day${len === 1 ? "" : "s"}${state.compare ? ` · compared with ${rangeLabel(previousRange(sel.from, sel.to).from, previousRange(sel.from, sel.to).to)}` : ""}`
                        : sel.from
                          ? "Pick the last day (or Apply for one day)"
                          : "Pick the first day"}
                  </p>
                  <Button type="button" variant="ghost" className="h-11 flex-1 rounded-xl sm:h-10 sm:flex-none" onClick={() => setOpen(false)}>Cancel</Button>
                  <Button type="button" className="h-11 flex-[2] rounded-xl px-5 sm:h-10 sm:flex-none" disabled={!sel.from || tooLong} onClick={apply}>
                    {sel.from && sel.to && sel.from !== sel.to ? `Apply ${rangeLabel(sel.from, sel.to)}` : "Apply"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </PhonePortal>
      ) : null}
    </div>
  );
}

/**
 * On phones the picker is a bottom sheet: render it at the end of <body> so no parent (sticky,
 * blurred or transformed) can trap its fixed position. From `sm` up it stays in place as a popover.
 */
function PhonePortal({ children }: { children: React.ReactNode }) {
  const dark = useDashboardDarkClass();
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setPhone(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return phone ? createPortal(<div className={cn(dark)}>{children}</div>, document.body) : <>{children}</>;
}

