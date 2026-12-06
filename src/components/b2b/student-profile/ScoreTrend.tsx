"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard, chartTheme } from "@/components/b2b";
import type { StudentProfileDto } from "@/lib/b2b/api";
import { KIND_LABEL, trendDayLabel } from "./display";

type Point = StudentProfileDto["trend"][number];

/** Completed interview scores over time: one line in one hue, 0–100, with a table view of the same points. */
export function ScoreTrend({ trend }: { trend: Point[] }) {
  // The axis shows the year only when the points span more than one year; the table and tooltip always do.
  const spansYears = trend.length > 1 && trend[0].date.slice(0, 4) !== trend[trend.length - 1].date.slice(0, 4);
  const data = trend.map((p, i) => ({ i, label: trendDayLabel(p.date, spansYears), full: trendDayLabel(p.date, true), score: Math.round(p.score), kind: KIND_LABEL[p.kind] }));
  return (
    <ChartCard
      eyebrow="Scores"
      title="Score trend"
      note="Completed interviews with a score, oldest first."
      empty={data.length < 2}
      emptyText={data.length === 1 ? `Only one scored interview so far (${data[0].score} on ${data[0].full}).` : "No scored interviews yet."}
      summary={data.length >= 2 ? scoreSummary(data) : undefined}
      table={{ headers: ["Date", "Interview", "Score"], rows: data.map((d) => [d.full, d.kind, d.score]) }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
          <CartesianGrid {...chartTheme.grid} />
          <XAxis dataKey="i" tickFormatter={(i: number) => data[i]?.label ?? ""} {...chartTheme.axis} minTickGap={24} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} {...chartTheme.axis} />
          <Tooltip
            {...chartTheme.tooltip}
            cursor={{ stroke: "hsl(var(--border))" }}
            labelFormatter={(i) => `${data[Number(i)]?.full ?? ""} · ${data[Number(i)]?.kind ?? ""}`}
            formatter={(v) => [`${v} / 100`, "Score"]}
          />
          <Line type="monotone" dataKey="score" stroke={chartTheme.primary} strokeWidth={2} dot={{ r: 4, fill: "hsl(var(--card))", stroke: chartTheme.primary, strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/** "Line chart of 5 interview scores from 3 Jan to 20 Feb: 62 to 78, lowest 55, highest 81." */
export function scoreSummary(data: { full: string; score: number }[]): string {
  const first = data[0];
  const last = data[data.length - 1];
  const scores = data.map((d) => d.score);
  return `Line chart of ${data.length} interview scores out of 100, from ${first.full} to ${last.full}: ${first.score} to ${last.score}, lowest ${Math.min(...scores)}, highest ${Math.max(...scores)}.`;
}
