"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState, ErrorState, ExportButton, SectionCard, SkeletonRows, type Column } from "@/components/b2b";
import { analyticsApi, TOPPER_MIN_COMPLETED, type AnalyticsFiltersInput, type ToppersDto } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import { addDays, periodBounds } from "./filters";
import { rangeText, scoreText } from "./display";
import { useLoad } from "./useLoad";

type Period = "week" | "month";
type Ranked = ToppersDto["ranked"][number];

const monthText = (day: string) => new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

/**
 * Weekly or monthly toppers. The date range filter doesn't apply here (the period is the range);
 * every other filter does. Students below the minimum are listed separately, never ranked.
 * The period lives in the URL (`toppers=month`, `toppersAt=YYYY-MM-DD`), so back restores it.
 */
export function ToppersCard({ institutionId, filters, base, today, canExport }: { institutionId: string; filters: AnalyticsFiltersInput; base: string; today: string; canExport: boolean }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const period: Period = params.get("toppers") === "month" ? "month" : "week";
  const rawAt = params.get("toppersAt");
  const at = rawAt && /^\d{4}-\d{2}-\d{2}$/.test(rawAt) && rawAt <= today ? rawAt : undefined;
  // The period shown comes from what was asked for, not from the last answer, so the arrows never act on stale dates.
  const bounds = periodBounds(period, at ?? today);
  const query = { ...filters, from: undefined, to: undefined, period, ...(at && { at }) };
  const { data, error, loading, retry } = useLoad(() => analyticsApi.toppers(institutionId, query), JSON.stringify([institutionId, query]));

  const go = (next: { period: Period; at?: string }) => {
    const q = new URLSearchParams(params.toString());
    if (next.period === "month") q.set("toppers", "month");
    else q.delete("toppers");
    if (next.at) q.set("toppersAt", next.at);
    else q.delete("toppersAt");
    const qs = q.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const label = period === "month" ? monthText(bounds.start) : rangeText(bounds.start, bounds.end);
  const atLatest = bounds.end >= today;
  const step = (days: number, from: string) => {
    const day = addDays(from, days);
    go({ period, at: periodBounds(period, day).end >= today ? undefined : day });
  };
  const profile = (clerkId: string) => `${base}/candidates/${encodeURIComponent(clerkId)}`;

  const columns: Column<Ranked>[] = [
    { key: "rank", header: "Rank", cell: (r) => <span className="font-semibold tabular-nums">#{r.rank}</span>, hideOnMobile: true },
    {
      key: "name",
      header: "Student",
      cell: (r) => (
        <span className="block min-w-0">
          <Link href={profile(r.clerkId)} className="font-semibold text-foreground hover:text-primary hover:underline">
            {r.name}
          </Link>
          <span className="block truncate text-[12px] text-muted-foreground">{r.batchName ?? r.email}</span>
        </span>
      ),
    },
    { key: "completed", header: "Completed", align: "right", cell: (r) => <span className="tabular-nums">{r.completed}</span> },
    { key: "average", header: "Average", align: "right", cell: (r) => <span className="font-semibold tabular-nums">{scoreText(r.average)}</span> },
    { key: "best", header: "Best", align: "right", cell: (r) => <span className="tabular-nums">{scoreText(r.best)}</span> },
  ];

  return (
    <SectionCard
      eyebrow="Toppers"
      title={period === "week" ? "Weekly toppers" : "Monthly toppers"}
      description={`Ranked by average score. Students need ${TOPPER_MIN_COMPLETED} or more completed interviews in the period.`}
      actions={
        canExport ? <ExportButton label="Export" run={() => analyticsApi.exportDataset(institutionId, "toppers", query)} disabled={!data?.ranked.length && !data?.notEnough.length} /> : undefined
      }
    >
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label="Toppers period" className="inline-flex w-full rounded-xl border border-border bg-background p-1 sm:w-auto">
          {(["week", "month"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={period === p}
              onClick={() => go({ period: p })}
              className={cn("h-9 flex-1 rounded-lg px-4 text-[13px] font-medium transition-colors sm:flex-none", period === p ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {p === "week" ? "Week" : "Month"}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-1 sm:justify-end">
          <Button variant="outline" size="sm" className="h-9 rounded-lg" disabled={loading} onClick={() => step(-1, bounds.start)} aria-label={`Previous ${period}`}>
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <span className="min-w-[150px] text-center text-[13px] font-medium text-foreground" aria-live="polite">
            {label}
          </span>
          <Button variant="outline" size="sm" className="h-9 rounded-lg" disabled={loading || atLatest} onClick={() => step(1, bounds.end)} aria-label={`Next ${period}`}>
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
      </div>

      {error ? (
        <ErrorState message={error.message} onRetry={retry} />
      ) : loading && !data ? (
        <SkeletonRows rows={4} />
      ) : data && !data.ranked.length && !data.notEnough.length ? (
        <EmptyState icon={Trophy} title={`No completed interviews in this ${period}`} description="Toppers appear once students complete scored interviews." className="py-8" />
      ) : data ? (
        <div className={cn("space-y-4", loading && "opacity-60")}>
          {data.ranked.length ? (
            <DataTable rows={data.ranked} columns={columns} rowKey={(r) => r.clerkId} caption="Toppers" mobileTitle={(r) => `#${r.rank} ${r.name}`} pageSize={10} />
          ) : (
            <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground">
              No one has {TOPPER_MIN_COMPLETED} completed interviews in this {period} yet.
            </p>
          )}
          {data.notEnough.length ? (
            <div>
              <h3 className="text-[13px] font-semibold text-foreground">Not enough attempts</h3>
              <p className="text-[12px] text-muted-foreground">Fewer than {TOPPER_MIN_COMPLETED} completed interviews in this {period}, so not ranked.</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {data.notEnough.map((s) => (
                  <li key={s.clerkId}>
                    <Link href={profile(s.clerkId)} className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[12.5px] text-foreground hover:border-primary/50 hover:text-primary">
                      {s.name}
                      <span className="tabular-nums text-muted-foreground" aria-hidden>
                        {s.completed}
                      </span>
                      <span className="sr-only">, {s.completed} completed {s.completed === 1 ? "interview" : "interviews"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </SectionCard>
  );
}
