"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard, chartTheme } from "@/components/b2b";
import type { AnalyticsOverviewDto, ScoreBucketKey } from "@/lib/b2b/api";
import { bucketLabel, countText, periodText, recordsHref, scoreText } from "./display";

type Overview = AnalyticsOverviewDto;

/**
 * Two series from the kit's categorical palette, in its order. Slot 2 (#1F8FFF) hard-fails the
 * dataviz validator next to primary (CVD ΔE 4.7, normal-vision ΔE 11), so the second series takes
 * slot 3 (#28C76F): CVD ΔE 31, normal ΔE 37. In light mode its contrast is 2.2:1; in dark mode it
 * sits just above the lightness band (L 0.73 vs 0.67). So identity never rests on colour: every
 * two-series chart has a legend, direct labels and a table view.
 */
const SERIES = {
  started: { label: "Started", color: chartTheme.palette[0] },
  completed: { label: "Completed", color: chartTheme.palette[2] },
} as const;

const TEXT = "hsl(var(--foreground))";

/** Names a line at its last point (direct label), in text colour; `dy` keeps the two names apart. */
function endLabel(name: string, lastIndex: number, dy: number) {
  function EndLabel(props: { x?: number | string; y?: number | string; index?: number }) {
    if (props.index !== lastIndex || props.x == null || props.y == null) return <g />;
    return (
      <text x={Number(props.x) + 8} y={Number(props.y) + dy} fill={TEXT} fontSize={12} dominantBaseline="middle">
        {name}
      </text>
    );
  }
  return EndLabel;
}

/** The plot itself, named for screen readers (the table view carries the numbers). */
function Plot({ label, children }: { label: string; children: React.ReactElement }) {
  return (
    <div role="img" aria-label={label} className="h-full min-h-0 w-full">
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** Legend for two or more series: a colour swatch beside a label in text colour. */
function SeriesLegend({ keys }: { keys: (keyof typeof SERIES)[] }) {
  return (
    <ul aria-label="Chart key" className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
      {keys.map((k) => (
        <li key={k} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-[3px] w-3 rounded-full" style={{ background: SERIES[k].color }} />
          {SERIES[k].label}
        </li>
      ))}
    </ul>
  );
}

const tooltipValue = (v: unknown, name: unknown) => [countText(Number(v)), String(name)] as [string, string];

/** Interviews started and completed per day (or week), as two lines on one count axis. */
export function ActivityTrend({ data, actions }: { data: Overview; actions?: React.ReactNode }) {
  const { trend, granularity } = data;
  const spansYears = trend.length > 1 && trend[0].period.slice(0, 4) !== trend[trend.length - 1].period.slice(0, 4);
  const rows = trend.map((t) => ({ ...t, label: periodText(t.period, granularity, spansYears), full: periodText(t.period, granularity, true) }));
  const empty = !trend.some((t) => t.started || t.completed);
  return (
    <ChartCard
      eyebrow="Activity"
      title="Interviews over time"
      note={granularity === "week" ? "Per week (Monday start)." : "Per day."}
      empty={empty}
      emptyText="No interviews in this period."
      actions={actions}
      height={280}
      table={{ headers: [granularity === "week" ? "Week of" : "Day", "Started", "Completed"], rows: rows.map((r) => [r.full, r.started, r.completed]) }}
    >
      <div className="flex h-full flex-col gap-2">
        <SeriesLegend keys={["started", "completed"]} />
        <div className="min-h-0 flex-1">
          <Plot label={`Line chart of interviews started and completed ${granularity === "week" ? "per week" : "per day"}${rows.length ? `, ${rows[0].full} to ${rows[rows.length - 1].full}` : ""}: ${sum(rows.map((r) => r.started))} started, ${sum(rows.map((r) => r.completed))} completed.`}>
            <LineChart data={rows} margin={{ top: 12, right: 76, left: -18, bottom: 0 }}>
              <CartesianGrid {...chartTheme.grid} />
              <XAxis dataKey="label" {...chartTheme.axis} minTickGap={24} />
              <YAxis allowDecimals={false} {...chartTheme.axis} />
              <Tooltip {...chartTheme.tooltip} cursor={{ stroke: "hsl(var(--border))" }} labelFormatter={(_, p) => (p?.[0]?.payload as { full?: string } | undefined)?.full ?? ""} formatter={tooltipValue} />
              {(["started", "completed"] as const).map((k) => (
                <Line
                  key={k}
                  type="monotone"
                  dataKey={k}
                  name={SERIES[k].label}
                  stroke={SERIES[k].color}
                  strokeWidth={2}
                  dot={rows.length <= 14 ? { r: 4, fill: "hsl(var(--card))", stroke: SERIES[k].color, strokeWidth: 2 } : false}
                  activeDot={{ r: 5 }}
                  label={endLabel(SERIES[k].label, rows.length - 1, k === "started" ? -8 : 8)}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </Plot>
        </div>
      </div>
    </ChartCard>
  );
}

/** Average score per day (or week): its own small chart on a 0–100 axis, never a second axis on the activity chart. */
export function AverageScoreTrend({ data, actions }: { data: Overview; actions?: React.ReactNode }) {
  const { trend, granularity } = data;
  const rows = trend.map((t) => ({ ...t, label: periodText(t.period, granularity), full: periodText(t.period, granularity, true), score: t.averageScore == null ? null : Math.round(t.averageScore) }));
  const scored = rows.filter((r) => r.score != null);
  return (
    <ChartCard
      eyebrow="Scores"
      title="Average score over time"
      note="Completed interviews with a score, out of 100."
      empty={!scored.length}
      emptyText="No scored interviews in this period."
      actions={actions}
      height={200}
      table={{ headers: [granularity === "week" ? "Week of" : "Day", "Average score"], rows: scored.map((r) => [r.full, scoreText(r.score)]) }}
    >
      <Plot label={`Line chart of the average score ${granularity === "week" ? "per week" : "per day"}, out of 100, for ${scored.length} ${scored.length === 1 ? "period" : "periods"} with scores.`}>
        <LineChart data={rows} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
          <CartesianGrid {...chartTheme.grid} />
          <XAxis dataKey="label" {...chartTheme.axis} minTickGap={24} />
          <YAxis domain={[0, 100]} ticks={[0, 50, 100]} {...chartTheme.axis} />
          <Tooltip {...chartTheme.tooltip} cursor={{ stroke: "hsl(var(--border))" }} labelFormatter={(_, p) => (p?.[0]?.payload as { full?: string } | undefined)?.full ?? ""} formatter={(v) => [`${v} / 100`, "Average score"]} />
          <Line type="monotone" dataKey="score" stroke={chartTheme.primary} strokeWidth={2} connectNulls={false} dot={{ r: 4, fill: "hsl(var(--card))", stroke: chartTheme.primary, strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
        </LineChart>
      </Plot>
    </ChartCard>
  );
}

/** Started and completed per interview type, as grouped horizontal bars (long type names stay readable). */
export function TypeSplit({ data, actions }: { data: Overview; actions?: React.ReactNode }) {
  const rows = data.byType.filter((t) => t.started || t.completed);
  return (
    <ChartCard
      eyebrow="Interview types"
      title="By interview type"
      note="Started and completed in this period."
      empty={!rows.length}
      emptyText="No interviews in this period."
      actions={actions}
      height={Math.max(160, rows.length * 56 + 40)}
      table={{ headers: ["Interview type", "Started", "Completed", "Average score"], rows: rows.map((t) => [t.label, t.started, t.completed, scoreText(t.averageScore)]) }}
    >
      <div className="flex h-full flex-col gap-2">
        <SeriesLegend keys={["started", "completed"]} />
        <div className="min-h-0 flex-1">
          <Plot label={`Bar chart of interviews started and completed by interview type: ${rows.map((t) => `${t.label}, ${t.started} started, ${t.completed} completed`).join("; ")}.`}>
            <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 36, left: 0, bottom: 0 }} barGap={2} barCategoryGap="28%">
              <CartesianGrid {...chartTheme.grid} vertical horizontal={false} />
              <XAxis type="number" allowDecimals={false} {...chartTheme.axis} />
              <YAxis type="category" dataKey="label" width={112} {...chartTheme.axis} tick={{ fill: "hsl(var(--foreground))", fontSize: 12 }} />
              <Tooltip {...chartTheme.tooltip} formatter={tooltipValue} />
              {(["started", "completed"] as const).map((k) => (
                <Bar key={k} dataKey={k} name={SERIES[k].label} fill={SERIES[k].color} radius={[0, 4, 4, 0]} maxBarSize={16} isAnimationActive={false}>
                  <LabelList dataKey={k} position="right" fill={TEXT} fontSize={12} formatter={(v: unknown) => `${countText(Number(v))} ${SERIES[k].label.toLowerCase()}`} />
                </Bar>
              ))}
            </BarChart>
          </Plot>
        </div>
      </div>
    </ChartCard>
  );
}

/** Completed interviews per score band. A bar (or the link under it) opens those interviews. */
export function ScoreDistribution({ data, base, search, actions }: { data: Overview; base: string; search: string; actions?: React.ReactNode }) {
  const router = useRouter();
  const rows = data.distribution.map((d) => ({ ...d, label: bucketLabel(d.bucket) }));
  const total = rows.reduce((s, r) => s + r.count, 0);
  const open = (bucket: ScoreBucketKey) => router.push(recordsHref(base, "score_bucket", search, bucket));
  return (
    <ChartCard
      eyebrow="Scores"
      title="Score distribution"
      note="Completed interviews with a score. Select a band to see them."
      empty={!total}
      emptyText="No scored interviews in this period."
      actions={actions}
      height={260}
      table={{ headers: ["Score band", "Interviews"], rows: rows.map((r) => [r.label, r.count]) }}
    >
      <div className="flex h-full flex-col gap-3">
        <div className="min-h-0 flex-1">
          <Plot label={`Bar chart of completed interviews by score band: ${rows.map((r) => `${r.label}, ${r.count}`).join("; ")}.`}>
            <BarChart data={rows} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
              <CartesianGrid {...chartTheme.grid} />
              <XAxis dataKey="label" {...chartTheme.axis} />
              <YAxis allowDecimals={false} {...chartTheme.axis} />
              <Tooltip {...chartTheme.tooltip} formatter={(v) => [countText(Number(v)), "Interviews"]} labelFormatter={(l) => `Score ${l}`} />
              <Bar dataKey="count" name="Interviews" fill={chartTheme.primary} radius={[4, 4, 0, 0]} maxBarSize={56} cursor="pointer" onClick={(d: { payload?: { bucket?: ScoreBucketKey } }) => d.payload?.bucket && open(d.payload.bucket)} isAnimationActive={false} />
            </BarChart>
          </Plot>
        </div>
        <ul aria-label="Open a score band" className="flex flex-wrap gap-x-3 gap-y-1.5 text-[12.5px]">
          {rows.map((r) => (
            <li key={r.bucket}>
              <Link href={recordsHref(base, "score_bucket", search, r.bucket)} className="inline-flex min-h-[24px] items-center gap-1 py-1 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                {r.label}: <span className="font-semibold tabular-nums text-foreground">{countText(r.count)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}
