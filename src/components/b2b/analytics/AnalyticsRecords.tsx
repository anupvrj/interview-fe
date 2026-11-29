"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { B2BPage, DataTable, EmptyState, ErrorState, ExportButton, FreshnessNote, PageHero, SectionCard, StatusBadge, type Column } from "@/components/b2b";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { formatDate } from "@/components/b2b/student-profile/display";
import { DRILL_METRICS, SCORE_BUCKETS, analyticsApi, type AnalyticsFilterOptionsDto, type AnalyticsRecordsDto, type DrillMetric, type ScoreBucketKey } from "@/lib/b2b/api";
import { instituteCaps } from "@/lib/b2b/caps";
import { METRIC_DEFINITIONS, countText, filterSummary, metricTitle, scoreText } from "./display";
import { profileHref, recordLink, type RecordRow } from "./recordLinks";
import { useAnalyticsFilters } from "./useAnalyticsFilters";
import { InvalidFiltersNotice } from "./AnalyticsFilters";
import { useFilterOptions, useInstituteTimezone, useLoad } from "./useLoad";

export const RECORDS_PAGE_SIZE = 50;
type Kind = AnalyticsRecordsDto["kind"];

/** The list behind a number: same filters as the dashboard, the metric's own condition, server paging and CSV. */
export function AnalyticsRecords({ institutionId }: { institutionId: string }) {
  const params = useSearchParams();
  const rawMetric = params.get("metric");
  const rawBucket = params.get("bucket");
  const metric = (DRILL_METRICS as readonly string[]).includes(rawMetric ?? "") ? (rawMetric as DrillMetric) : null;
  const bucket = (SCORE_BUCKETS as readonly string[]).includes(rawBucket ?? "") ? (rawBucket as ScoreBucketKey) : undefined;
  const base = `/dashboard/institute/${institutionId}`;
  // From the batch dashboard the link carries its way back; only same-institute batch pages are trusted.
  const rawReturn = params.get("return");
  const returnTo = rawReturn && rawReturn.startsWith(`${base}/batches/`) && !rawReturn.includes("//") ? rawReturn : null;
  const title = metric ? metricTitle(metric, bucket) : "Records";
  const crumbs = returnTo
    ? [{ label: "Batches", href: `${base}/batches` }, { label: "Batch analytics", href: returnTo }, { label: title }]
    : [{ label: "Analytics", href: `${base}/analytics` }, { label: title }];

  if (!metric || (metric === "score_bucket" && !bucket)) {
    return (
      <B2BPage breadcrumb={crumbs}>
        <SectionCard>
          <EmptyState
            title="We don't know this list"
            description="The link is missing what to show. Open a number on the analytics page to see its records."
            action={
              <Button asChild>
                <Link href={`${base}/analytics`}>Go to analytics</Link>
              </Button>
            }
          />
        </SectionCard>
      </B2BPage>
    );
  }
  return <RecordsView institutionId={institutionId} metric={metric} bucket={bucket} base={base} crumbs={crumbs} returnTo={returnTo} />;
}

function RecordsView({
  institutionId,
  metric,
  bucket,
  base,
  crumbs,
  returnTo,
}: {
  institutionId: string;
  metric: DrillMetric;
  bucket?: ScoreBucketKey;
  base: string;
  crumbs: { label: string; href?: string }[];
  returnTo: string | null;
}) {
  const caps = instituteCaps(useActiveRole()?.profile);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const f = useAnalyticsFilters({ timeZone: useInstituteTimezone(institutionId) });
  const options = useFilterOptions(institutionId);
  const page = Math.max(1, Number(params.get("page")) || 1);
  const query = { ...f.api, metric, ...(bucket && { bucket }) };
  const records = useLoad(() => analyticsApi.records(institutionId, { ...query, page, pageSize: RECORDS_PAGE_SIZE }), JSON.stringify([institutionId, query, page]), f.ready);
  const data = records.data;

  const goPage = (index: number) => {
    const next = new URLSearchParams(params.toString());
    if (index === 0) next.delete("page");
    else next.set("page", String(index + 1));
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };
  const summary = filterSummary(f.state, options.data, data?.filters);
  // Back to the dashboard with its filters; pinned days are dropped unless the range was custom, so the preset stays live.
  const back = returnTo ?? `${base}/analytics${backQuery(f.search, f.state.range === "custom")}`;

  return (
    <B2BPage breadcrumb={crumbs}>
      <PageHero
        eyebrow="Analytics records"
        title={metricTitle(metric, bucket)}
        description={
          <>
            <span className="block">{METRIC_DEFINITIONS[metric]}</span>
            <span className="mt-2 flex flex-wrap gap-1.5" aria-label="Filters applied">
              {summary.map((s) => (
                <span key={s} className="rounded-full border border-border bg-background/70 px-2.5 py-0.5 text-[12px] text-foreground">
                  {s}
                </span>
              ))}
            </span>
          </>
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={back}>
                <ArrowLeft className="mr-2 size-4" aria-hidden /> {returnTo ? "Back to batch analytics" : "Back to analytics"}
              </Link>
            </Button>
            {caps.export ? <ExportButton disabled={!data?.total} run={() => analyticsApi.exportDataset(institutionId, "records", query)} /> : null}
          </>
        }
        kpis={data ? [{ label: "Total", value: countText(data.total) }] : undefined}
      />
      <SectionCard bodyClassName="space-y-3">
        {f.invalid.length ? <InvalidFiltersNotice /> : null}
        {data ? <FreshnessNote generatedAt={data.generatedAt} tz={data.timezone} /> : null}
        {records.error?.code === "ANALYTICS_INVALID" ? (
          <EmptyState title="These filters can't be used" description={records.error.message} action={<Button variant="outline" onClick={f.clear}>Clear filters</Button>} />
        ) : (
          <DataTable
            rows={data?.rows ?? []}
            columns={data ? recordColumns(data.kind, metric, base, data.timezone, options.data) : []}
            rowKey={(r) => `${r.clerkId}:${r.interviewId ?? ""}:${r.assignmentId ?? ""}:${r.resumeId ?? ""}:${r.at ?? ""}`}
            loading={records.loading && !data}
            error={records.error ? records.error.message : null}
            onRetry={records.retry}
            caption={metricTitle(metric, bucket)}
            empty={<EmptyState title="No activity in this period" description="Nothing matches these filters. Try a longer date range." />}
            page={data ? { index: data.page - 1, total: data.total, size: data.pageSize, onChange: goPage } : undefined}
          />
        )}
      </SectionCard>
    </B2BPage>
  );
}

function backQuery(search: string, keepDays: boolean): string {
  const q = new URLSearchParams(search);
  if (!keepDays) {
    q.delete("from");
    q.delete("to");
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

const DATE_HEADER: Partial<Record<DrillMetric, string>> = {
  active_students: "Last active",
  activated_students: "Joined",
  participating_students: "Last completed",
  scheduled: "Scheduled for",
  started: "Started",
  completed: "Completed",
  missed: "Window closed",
  self_practice: "Started",
  resumes_created: "Created",
  score_bucket: "Completed",
};

/** Columns for each kind of record: who, then what the metric counts, then where to go. */
export function recordColumns(kind: Kind, metric: DrillMetric, base: string, timeZone: string, options: AnalyticsFilterOptionsDto | null): Column<RecordRow>[] {
  const typeLabel = (r: RecordRow) => (r.interviewType ? options?.interviewTypes.find((t) => t.key === r.interviewType)?.label ?? r.interviewType.replace(/_/g, " ") : "—");
  const student: Column<RecordRow> = {
    key: "student",
    header: "Student",
    cell: (r) => (
      <span className="block min-w-0">
        <Link href={profileHref(base, r.clerkId)} className="font-semibold text-foreground hover:text-primary hover:underline">
          {r.name}
        </Link>
        <span className="block truncate text-[12px] text-muted-foreground">{r.email}</span>
      </span>
    ),
  };
  const batch: Column<RecordRow> = { key: "batch", header: "Batch", cell: (r) => r.batchName ?? "—" };
  const date: Column<RecordRow> = { key: "at", header: DATE_HEADER[metric] ?? "Date", cell: (r) => <span className="whitespace-nowrap">{formatDate(r.at, timeZone)}</span> };
  const open: Column<RecordRow> = {
    key: "open",
    header: "Open",
    align: "right",
    cell: (r) => {
      const link = recordLink(r, kind, base);
      return link ? (
        <Link href={link.href} className="whitespace-nowrap font-medium text-primary hover:underline">
          {link.label}
        </Link>
      ) : (
        <span className="text-muted-foreground">—</span>
      );
    },
  };
  const status: Column<RecordRow> = { key: "status", header: "Status", cell: (r) => (r.status ? <StatusBadge status={r.status} /> : "—") };
  const score: Column<RecordRow> = { key: "score", header: "Score", align: "right", cell: (r) => <span className="tabular-nums">{scoreText(r.score)}</span> };
  const title: Column<RecordRow> = {
    key: "title",
    header: "Interview",
    cell: (r) => (
      <span className="block min-w-0">
        <span className="block break-words">{r.title ?? typeLabel(r)}</span>
        {r.title ? <span className="block text-[12px] text-muted-foreground">{typeLabel(r)}</span> : null}
      </span>
    ),
  };

  switch (kind) {
    case "students":
      return [student, batch, date];
    case "resumes":
      return [student, batch, { key: "resume", header: "Resume", cell: (r) => r.resumeTitle ?? "Untitled resume" }, date, open];
    case "schedules":
      return [student, batch, title, status, date, score, open];
    default:
      return [student, batch, title, { key: "source", header: "Source", cell: (r) => (r.source === "scheduled" ? "Scheduled" : r.source === "practice" ? "Self-practice" : "—") }, status, date, score, open];
  }
}
