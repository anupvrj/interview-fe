import { COVERAGE_LABELS, COVERAGE_STATUSES, type CoverageStatus } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import { COVERAGE_FILL, scoreText } from "./display";

/** One 0–100 score as a single-hue bar; the number is always shown beside it. */
export function ScoreBar({ label, score, className }: { label: string; score: number | null; className?: string }) {
  const value = score == null ? null : Math.max(0, Math.min(100, score));
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value ?? undefined}
        aria-valuetext={value == null ? "Not scored" : `${Math.round(value)} out of 100`}
        className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
      >
        {value != null ? <div className="h-full rounded-full bg-primary" style={{ width: `${value}%` }} /> : null}
      </div>
      <span className="w-9 shrink-0 text-right text-[13px] font-semibold tabular-nums text-foreground">{scoreText(score)}</span>
    </div>
  );
}

/** Stacked bar of students per coverage status, with the counts written out (never colour only). */
export function CoverageCounts({ counts }: { counts: Record<CoverageStatus, number> }) {
  const total = COVERAGE_STATUSES.reduce((s, k) => s + counts[k], 0);
  const present = COVERAGE_STATUSES.filter((k) => counts[k] > 0);
  if (!total) return <p className="text-[12.5px] text-muted-foreground">No assessed students yet.</p>;
  return (
    <div className="space-y-1.5">
      <div aria-hidden className="flex h-2 overflow-hidden rounded-full bg-muted">
        {present.map((k) => (
          <div key={k} className={COVERAGE_FILL[k]} style={{ width: `${(counts[k] / total) * 100}%` }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
        {present.map((k) => (
          <li key={k} className="inline-flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2 rounded-full", COVERAGE_FILL[k])} />
            {COVERAGE_LABELS[k]} <span className="font-semibold tabular-nums text-foreground">{counts[k]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Key for the coverage colours. */
export function CoverageLegend() {
  return (
    <ul aria-label="Colour key" className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-muted-foreground">
      {COVERAGE_STATUSES.map((k) => (
        <li key={k} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2.5 rounded-full", COVERAGE_FILL[k])} />
          {COVERAGE_LABELS[k]}
        </li>
      ))}
    </ul>
  );
}
