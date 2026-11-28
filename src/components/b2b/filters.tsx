"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDashboardDarkClass } from "@/lib/dashboard-portal";
import { controlClass, type Option } from "./form";

export const DATE_PRESETS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "this_week", label: "This week" },
  { value: "last_week", label: "Last week" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "academic_year", label: "This academic year" },
  { value: "custom", label: "Custom range" },
] as const;

export type DatePreset = (typeof DATE_PRESETS)[number]["value"];

/** Filter values as they live in the URL: `?range=30d&batch=a,b&type=technical_screening`. */
export type FilterValues = {
  range: DatePreset;
  from?: string;
  to?: string;
  multi: Record<string, string[]>;
  search?: string;
};

const list = (v: string | null) => (v ? v.split(",").filter(Boolean) : []);

/**
 * Read/write filters in the URL so a filtered view survives reloads and can be shared.
 * `multiKeys` are the multi-select filters this page supports (e.g. ["batch", "type"]).
 */
export function useUrlFilters(multiKeys: string[], defaultRange: DatePreset = "30d") {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const keySig = multiKeys.join("|");

  const values: FilterValues = useMemo(() => {
    const range = (params.get("range") as DatePreset) || defaultRange;
    const multi: Record<string, string[]> = {};
    for (const k of keySig.split("|").filter(Boolean)) multi[k] = list(params.get(k));
    return { range, from: params.get("from") ?? undefined, to: params.get("to") ?? undefined, multi, search: params.get("q") ?? undefined };
  }, [params, keySig, defaultRange]);

  const update = useCallback(
    (patch: Partial<{ range: DatePreset; from: string | null; to: string | null; q: string | null } & Record<string, string | string[] | null>>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || (Array.isArray(v) && !v.length) || v === "") next.delete(k);
        else next.set(k, Array.isArray(v) ? v.join(",") : String(v));
      }
      if (patch.range && patch.range !== "custom") {
        next.delete("from");
        next.delete("to");
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const clear = useCallback(() => router.replace(pathname, { scroll: false }), [pathname, router]);
  return { values, update, clear };
}

/** Multi-select dropdown with checkboxes, used for batch / department / type / status filters. */
export function MultiSelectFilter({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const dark = useDashboardDarkClass();
  const summary = !value.length ? label : value.length === 1 ? options.find((o) => o.value === value[0])?.label ?? label : `${label} · ${value.length}`;
  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        className={cn(controlClass, "inline-flex w-full items-center justify-between gap-2 sm:w-auto sm:min-w-[150px]", value.length && "border-primary/60 text-primary")}
        aria-label={`Filter by ${label}`}
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className="size-4 shrink-0 opacity-60" aria-hidden />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align="start"
          sideOffset={6}
          className={cn(dark, "z-[200] max-h-80 min-w-[220px] overflow-y-auto rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-card")}
        >
          {options.length ? (
            options.map((o) => {
              const on = value.includes(o.value);
              return (
                <Dropdown.CheckboxItem
                  key={o.value}
                  checked={on}
                  onSelect={(e) => e.preventDefault()}
                  onCheckedChange={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
                  className="flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-2 text-[13.5px] outline-none data-[highlighted]:bg-muted"
                >
                  <span className={cn("grid size-4 place-items-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "border-border")}>
                    {on ? <Check className="size-3" aria-hidden /> : null}
                  </span>
                  <span className="truncate">{o.label}</span>
                </Dropdown.CheckboxItem>
              );
            })
          ) : (
            <p className="px-2.5 py-2 text-[13px] text-muted-foreground">No options</p>
          )}
          {value.length ? (
            <button type="button" onClick={() => onChange([])} className="mt-1 w-full rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-primary hover:bg-muted">
              Clear {label.toLowerCase()}
            </button>
          ) : null}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

export type FilterDef = { key: string; label: string; options: Option[] };

/**
 * Filter bar: date range (presets + custom) and multi-selects, with removable chips for active
 * filters. Stacks on phones. Every chart/table/export on the page reads the same URL values.
 */
export function FilterBar({
  filters,
  values,
  update,
  clear,
  showDate = true,
  className,
}: {
  filters: FilterDef[];
  values: FilterValues;
  update: ReturnType<typeof useUrlFilters>["update"];
  clear: () => void;
  showDate?: boolean;
  className?: string;
}) {
  const chips = filters.flatMap((f) =>
    (values.multi[f.key] ?? []).map((v) => ({ key: f.key, value: v, label: `${f.label}: ${f.options.find((o) => o.value === v)?.label ?? v}` })),
  );
  return (
    <div className={cn("space-y-2", className)}>
      <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 sm:flex sm:flex-wrap sm:items-center">
        {showDate ? (
          <label className="contents">
            <span className="sr-only">Date range</span>
            <select
              value={values.range}
              onChange={(e) => update({ range: e.target.value as DatePreset })}
              className={cn(controlClass, "sm:w-auto sm:min-w-[170px]")}
              aria-label="Date range"
            >
              {DATE_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {showDate && values.range === "custom" ? (
          <>
            <input type="date" aria-label="From date" value={values.from ?? ""} onChange={(e) => update({ from: e.target.value || null })} className={cn(controlClass, "sm:w-auto")} />
            <input type="date" aria-label="To date" value={values.to ?? ""} onChange={(e) => update({ to: e.target.value || null })} className={cn(controlClass, "sm:w-auto")} />
          </>
        ) : null}
        {filters.map((f) => (
          <MultiSelectFilter key={f.key} label={f.label} options={f.options} value={values.multi[f.key] ?? []} onChange={(next) => update({ [f.key]: next })} />
        ))}
      </div>
      {chips.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((c) => (
            <button
              key={`${c.key}:${c.value}`}
              type="button"
              onClick={() => update({ [c.key]: (values.multi[c.key] ?? []).filter((v) => v !== c.value) })}
              className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/5 px-2.5 py-1 text-[12px] text-primary hover:bg-primary/10"
              aria-label={`Remove filter ${c.label}`}
            >
              {c.label}
              <X className="size-3" aria-hidden />
            </button>
          ))}
          <button type="button" onClick={clear} className="px-1.5 text-[12px] font-medium text-muted-foreground hover:text-foreground">
            Clear all
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Turn URL filter values into the API query shape used by every analytics endpoint. */
export function filtersToQuery(values: FilterValues, tz?: string): Record<string, string> {
  const q: Record<string, string> = { range: values.range };
  if (values.range === "custom") {
    if (values.from) q.from = values.from;
    if (values.to) q.to = values.to;
  }
  for (const [k, v] of Object.entries(values.multi)) if (v.length) q[k] = v.join(",");
  if (values.search) q.q = values.search;
  if (tz) q.tz = tz;
  return q;
}
