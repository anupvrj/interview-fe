"use client";

import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, ExportButton, FreshnessNote, KpiStrip, SectionCard, Skeleton, type Kpi } from "@/components/b2b";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { analyticsApi, type AnalyticsDataset, type AnalyticsOverviewDto } from "@/lib/b2b/api";
import { instituteCaps } from "@/lib/b2b/caps";
import { AnalyticsFilters, InvalidFiltersNotice } from "./AnalyticsFilters";
import { ActivityTrend, AverageScoreTrend, ScoreDistribution, TypeSplit } from "./charts";
import { BatchComparison, DepartmentComparison } from "./ComparisonTables";
import { METRIC_DEFINITIONS, countText, drillHref, drillSearch, numText, rateText, recordsHref, scoreText } from "./display";
import { ToppersCard } from "./ToppersCard";
import { useAnalyticsFilters } from "./useAnalyticsFilters";
import { changeText, explicitRange, previousRange, rangeLabel } from "./filters";
import { useFilterOptions, useInstituteTimezone, useLoad } from "./useLoad";

/**
 * The institute analytics dashboard: filters, key numbers (each opens its records), charts,
 * comparisons and toppers. With `lockedBatchId` it is the batch dashboard: the batch filter is
 * fixed and hidden, and the batch comparison is left out.
 */
export function AnalyticsDashboard({ institutionId, lockedBatchId }: { institutionId: string; lockedBatchId?: string }) {
  const caps = instituteCaps(useActiveRole()?.profile);
  const f = useAnalyticsFilters({ lockedBatchId, timeZone: useInstituteTimezone(institutionId) });
  const options = useFilterOptions(institutionId);
  const overview = useLoad(() => analyticsApi.overview(institutionId, f.api), JSON.stringify([institutionId, f.api]), f.ready);
  const data = overview.data;
  // "Compare with previous period": the same filters for the days just before.
  const range = explicitRange(f.state, f.today);
  const prevRange = previousRange(range.from, range.to);
  const prevApi = { ...f.api, ...prevRange };
  const previous = useLoad(() => analyticsApi.overview(institutionId, prevApi), JSON.stringify([institutionId, prevApi]), f.ready && !!f.state.compare);
  const before = f.state.compare ? previous.data ?? null : null;
  const vsText = `vs ${rangeLabel(prevRange.from, prevRange.to)}`;
  const base = `/dashboard/institute/${institutionId}`;
  // Drill links pin the days the server used; from the batch dashboard they also carry the way back.
  const drill = data ? drillSearch(f.search, data.filters, lockedBatchId ? f.here : undefined) : f.search;

  const exportAction = (dataset: AnalyticsDataset, empty = false) =>
    caps.export ? <ExportButton label="Export" disabled={empty} run={() => analyticsApi.exportDataset(institutionId, dataset, f.api)} /> : undefined;
  const clearButton = (
    <Button variant="outline" onClick={f.clear}>
      Clear filters
    </Button>
  );

  return (
    <>
      <SectionCard className="z-20 border-border/80 bg-card md:sticky md:top-3 md:bg-card/95 md:backdrop-blur" bodyClassName="space-y-3">
        <AnalyticsFilters
          options={options.data}
          state={f.state}
          set={f.set}
          clear={f.clear}
          today={f.today}
          hideBatch={!!lockedBatchId}
          freshness={data ? <FreshnessNote generatedAt={data.generatedAt} tz={data.timezone} /> : null}
        />
        {f.invalid.length ? <InvalidFiltersNotice /> : null}
      </SectionCard>

      {overview.error ? (
        <SectionCard>
          {overview.error.code === "ANALYTICS_INVALID" ? (
            <EmptyState title="These filters can't be used" description={overview.error.message} action={clearButton} />
          ) : overview.error.status === 404 && lockedBatchId ? (
            <EmptyState title="This batch doesn't exist" description="It may have been deleted, or it belongs to another institute." />
          ) : overview.error.status === 404 && f.state.batchId ? (
            <EmptyState title="The chosen batch no longer exists" description="It may have been deleted. Clear the filters to see the whole institute." action={clearButton} />
          ) : (
            <ErrorState message={overview.error.message} onRetry={overview.retry} />
          )}
        </SectionCard>
      ) : !data ? (
        <DashboardSkeleton />
      ) : (
        <div className={overview.loading ? "space-y-5 opacity-60 transition-opacity lg:space-y-6" : "space-y-5 lg:space-y-6"} aria-busy={overview.loading}>
          <KeyNumbers data={data} before={before} vsText={vsText} base={base} search={drill} actions={exportAction("summary")} />
          {noActivity(data) ? (
            <SectionCard>
              <EmptyState icon={BarChart3} title="No activity in this period" description="Nothing was scheduled, started or made in this range. Try a longer date range or fewer filters." action={clearButton} />
            </SectionCard>
          ) : (
            <>
              <div className="grid gap-5 lg:grid-cols-3 lg:gap-6">
                <div className="min-w-0 lg:col-span-2">
                  <ActivityTrend data={data} actions={exportAction("trend")} />
                </div>
                <AverageScoreTrend data={data} />
              </div>
              <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
                <TypeSplit data={data} actions={exportAction("by_type")} />
                <ScoreDistribution data={data} base={base} search={drill} actions={exportAction("distribution")} />
              </div>
            </>
          )}
          <ToppersCard institutionId={institutionId} filters={f.api} base={base} today={f.today} canExport={caps.export} />
          {lockedBatchId ? null : <BatchComparison rows={data.batches} base={base} search={f.search} actions={exportAction("batches", !data.batches.length)} />}
          <DepartmentComparison rows={data.departments} actions={exportAction("departments", !data.departments.length)} />
        </div>
      )}
    </>
  );
}

function noActivity(d: AnalyticsOverviewDto): boolean {
  const i = d.interviews;
  return !i.scheduled.value && !i.started.value && !i.completed.value && !i.missed.value && !d.resumes.created.value && !d.adoption.active.value;
}

/** Two strips of four: interviews, then students and resumes. Each number opens its records with the same filters. */
function KeyNumbers({ data, before, vsText, base, search, actions }: { data: AnalyticsOverviewDto; before?: AnalyticsOverviewDto | null; vsText?: string; base: string; search: string; actions?: React.ReactNode }) {
  const i = data.interviews;
  const b = before?.interviews;
  const d = (now: number | null | undefined, then: number | null | undefined, kind: "count" | "points" | "rate", higherIsBetter = true) => {
    if (!before) return null;
    const c = changeText(now, then, kind, higherIsBetter);
    return c ? { ...c, title: vsText } : null;
  };
  const completedHref = drillHref(base, i.completed, search);
  const interviews: Kpi[] = [
    { label: "Completed", value: numText(i.completed), delta: d(i.completed.value, b?.completed.value, "count"), definition: METRIC_DEFINITIONS.completed, href: completedHref },
    { label: "Started", value: numText(i.started), delta: d(i.started.value, b?.started.value, "count"), definition: METRIC_DEFINITIONS.started, href: drillHref(base, i.started, search), hint: i.selfPractice.value ? `${countText(i.selfPractice.value)} self-practice` : undefined },
    { label: "Average score", value: scoreText(i.averageScore), delta: d(i.averageScore, b?.averageScore, "points"), hint: "Out of 100, each attempt counted once", definition: "Mean score of completed interviews with a score.", href: completedHref },
    { label: "Median score", value: scoreText(i.medianScore), delta: d(i.medianScore, b?.medianScore, "points"), hint: "Half scored above this", definition: "The middle score of completed interviews with a score.", href: completedHref },
  ];
  const students: Kpi[] = [
    { label: "Participating", value: numText(i.participating), delta: d(i.participating.value, b?.participating.value, "count"), definition: METRIC_DEFINITIONS.participating_students, href: drillHref(base, i.participating, search), hint: `of ${countText(data.adoption.students)} students` },
    { label: "Active students", value: numText(data.adoption.active), delta: d(data.adoption.active.value, before?.adoption.active.value, "count"), definition: METRIC_DEFINITIONS.active_students, href: drillHref(base, data.adoption.active, search) },
    {
      label: "Completion rate",
      value: rateText(i.completionRate),
      delta: d(i.completionRate, b?.completionRate, "rate"),
      definition: "Scheduled interviews completed, out of those whose window closed in this period.",
      hint: i.missed.value != null ? `${countText(i.missed.value)} missed` : undefined,
    },
    { label: "Resumes created", value: numText(data.resumes.created), delta: d(data.resumes.created.value, before?.resumes.created.value, "count"), definition: METRIC_DEFINITIONS.resumes_created, href: drillHref(base, data.resumes.created, search) },
  ];
  const more = [
    { label: "See missed interviews", n: i.missed },
    { label: "See scheduled interviews", n: i.scheduled },
    { label: "See self-practice sessions", n: i.selfPractice },
    { label: "See students who joined", n: data.adoption.activated },
  ].flatMap((m) => (m.n.drill ? [{ label: m.label, count: m.n.value, href: recordsHref(base, m.n.drill.metric, search, m.n.drill.bucket) }] : []));
  return (
    <SectionCard eyebrow="Summary" title="Key numbers" description="Select a number to see the students or interviews behind it." actions={actions} bodyClassName="p-0 md:p-0 pt-0 md:pt-0">
      <KpiStrip kpis={interviews} className="border-t border-border" />
      <KpiStrip kpis={students} className="border-t border-border" />
      <ul aria-label="More lists" className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-border px-5 py-2.5 text-[12.5px] md:px-6">
        {more.map((m) => (
          <li key={m.label}>
            <Link href={m.href} className="inline-flex min-h-[24px] items-center py-1 font-medium text-primary underline-offset-2 hover:underline">
              {m.label} <span className="tabular-nums">({countText(m.count)})</span>
            </Link>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading analytics">
      <Skeleton className="h-[220px] w-full rounded-[18px]" />
      <div className="grid gap-5 lg:grid-cols-3">
        <Skeleton className="h-[340px] rounded-[18px] lg:col-span-2" />
        <Skeleton className="h-[340px] rounded-[18px]" />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Skeleton className="h-[300px] rounded-[18px]" />
        <Skeleton className="h-[300px] rounded-[18px]" />
      </div>
    </div>
  );
}
