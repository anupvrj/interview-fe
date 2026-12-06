"use client";

import { useState } from "react";
import { Table2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Mono } from "@/components/marketing-2026/primitives";

/** Shared Recharts styling so every B2B chart matches the candidate dashboard in light and dark mode. */
export const chartTheme = {
  axis: { stroke: "hsl(var(--muted-foreground))", fontSize: 12, tickLine: false, axisLine: false },
  grid: { stroke: "hsl(var(--border))", strokeDasharray: "3 4", vertical: false },
  tooltip: {
    contentStyle: { background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12.5, color: "hsl(var(--foreground))" },
    labelStyle: { color: "hsl(var(--muted-foreground))" },
    cursor: { fill: "hsl(var(--muted) / 0.4)" },
  },
  primary: "#7367F0",
  secondary: "#1F8FFF",
  palette: ["#7367F0", "#1F8FFF", "#28C76F", "#FF9F43", "#EA5455", "#00CFE8"],
} as const;

/**
 * Chart card: title, date-range note, the chart, and a "View as table" toggle so the data is
 * readable without the chart (accessibility). Shows a clear message when there isn't enough data.
 */
export function ChartCard({
  eyebrow,
  title,
  note,
  children,
  table,
  empty,
  emptyText = "Not enough data for this range yet.",
  height = 240,
  className,
  actions,
  summary,
  footer,
}: {
  eyebrow?: string;
  title: string;
  note?: string;
  children: React.ReactNode;
  /** Same data as a simple table: header labels + rows. */
  table?: { headers: string[]; rows: (string | number)[][] };
  empty?: boolean;
  emptyText?: string;
  height?: number;
  className?: string;
  actions?: React.ReactNode;
  /** One-sentence text alternative for the chart (WCAG 1.1.1); the chart is exposed as an image with it. */
  summary?: string;
  /** Small print under the chart. */
  footer?: React.ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={cn("min-w-0 rounded-[18px] border border-border bg-card p-5 md:p-6", className)}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {eyebrow ? <Mono className="text-[11px] uppercase tracking-wider text-muted-foreground">{eyebrow}</Mono> : null}
          <h3 className="mt-1 text-[17px] font-bold tracking-tight text-foreground">{title}</h3>
          {note ? <p className="mt-0.5 text-[12px] text-muted-foreground">{note}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          {table && !empty ? (
            <button
              type="button"
              onClick={() => setAsTable((v) => !v)}
              aria-pressed={asTable}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Table2 className="size-4" aria-hidden />
              <span className="max-sm:sr-only">{asTable ? "View chart" : "View as table"}</span>
            </button>
          ) : null}
        </div>
      </header>
      <div className="mt-4" style={asTable || empty ? undefined : { height }}>
        {empty ? (
          <p className="grid place-items-center rounded-xl border border-dashed border-border py-12 text-center text-[13px] text-muted-foreground" style={{ minHeight: height * 0.6 }}>
            {emptyText}
          </p>
        ) : asTable && table ? (
          <div className="max-h-[320px] overflow-auto rounded-xl border border-border">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-muted/60 text-left text-[12px] text-muted-foreground">
                <tr>{table.headers.map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody>
                {table.rows.map((r, i) => (
                  <tr key={i} className="border-t border-border">
                    {r.map((c, j) => <td key={j} className="px-3 py-2 tabular-nums">{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : summary ? (
          <div role="img" aria-label={summary} className="h-full w-full">
            {children}
          </div>
        ) : (
          children
        )}
      </div>
      {footer}
    </section>
  );
}
