"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, AlertTriangle, Building2 } from "lucide-react";
import {
  B2BPage,
  DataTable,
  EmptyState,
  ExportButton,
  FreshnessNote,
  PageHero,
  SectionCard,
  StatusBadge,
  controlClass,
  useUrlFilters,
  type Column,
  type DatePreset,
  type Kpi,
} from "@/components/b2b";
import { platformUsageApi, type PlatformUsageDto } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";

export type UsageRow = PlatformUsageDto["institutes"][number];

/** The presets this page offers (a subset of the kit's DATE_PRESETS). */
export const USAGE_PRESETS = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "this_month", label: "This month" },
  { value: "custom", label: "Custom range" },
] as const satisfies readonly { value: DatePreset; label: string }[];
type UsagePreset = (typeof USAGE_PRESETS)[number]["value"];

const DAY_MS = 24 * 3600_000;
const MAX_DAYS = 366;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * The from/to days (UTC, like the API) for a preset. Custom ranges come from the URL and are
 * checked here so the page can explain a bad range instead of calling the API. Pure.
 */
export function usageRange(
  preset: string,
  custom: { from?: string; to?: string },
  now = new Date(),
): { from: string; to: string; error?: undefined } | { from?: undefined; to?: undefined; error: string } {
  const today = isoDay(now);
  const back = (days: number) => isoDay(new Date(new Date(`${today}T00:00:00Z`).getTime() - (days - 1) * DAY_MS));
  switch (preset as UsagePreset) {
    case "7d":
      return { from: back(7), to: today };
    case "90d":
      return { from: back(90), to: today };
    case "this_month":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "custom": {
      const { from, to } = custom;
      if (!from || !to) return { error: "Choose a start and an end date." };
      if (from > to) return { error: "The start date is after the end date." };
      const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
      if (days > MAX_DAYS) return { error: `Choose a range of at most ${MAX_DAYS} days.` };
      return { from, to };
    }
    default:
      return { from: back(30), to: today };
  }
}

/**
 * Totals for the KPI strip: plain sums of the institute rows. The average score is weighted by
 * each institute's scored attempts (Σ average × attempts ÷ Σ attempts), never an average of
 * averages; null when nothing was scored. Pure.
 */
export function usageTotals(rows: UsageRow[]) {
  const sum = (f: (r: UsageRow) => number) => rows.reduce((n, r) => n + f(r), 0);
  const scored = rows.filter((r) => r.averageScore != null && r.scoredAttempts > 0);
  const scoredAttempts = scored.reduce((n, r) => n + r.scoredAttempts, 0);
  const weighted = scored.reduce((n, r) => n + (r.averageScore as number) * r.scoredAttempts, 0);
  return {
    scoredAttempts,
    averageScore: scoredAttempts ? Math.round((weighted / scoredAttempts) * 10) / 10 : null,
    institutes: rows.length,
    activeInstitutes: rows.filter((r) => r.studentsActive > 0).length,
    studentsTotal: sum((r) => r.studentsTotal),
    studentsActive: sum((r) => r.studentsActive),
    interviewsCompleted: sum((r) => r.interviewsCompleted),
    practiceCompleted: sum((r) => r.practiceCompleted),
    scheduledRecipients: sum((r) => r.scheduledRecipients),
    resumesCreated: sum((r) => r.resumesCreated),
  };
}

const n = (v: number) => v.toLocaleString("en-IN");
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const lastActivity = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "None in this period";

const detailHref = (id: string) => `/super-admin/institutions/${id}`;

const COLUMNS: Column<UsageRow>[] = [
  {
    key: "name",
    header: "Institute",
    // Phone cards use mobileTitle (plain text inside the card's button), so no link nests in it.
    hideOnMobile: true,
    sortValue: (r) => r.name.toLowerCase(),
    cell: (r) => (
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        <Link href={detailHref(r.id)} onClick={(e) => e.stopPropagation()} className="truncate font-semibold text-foreground hover:text-primary hover:underline">
          {r.name}
        </Link>
        {r.accountStatus !== "active" ? <StatusBadge status={r.accountStatus} /> : null}
      </span>
    ),
  },
  {
    key: "students",
    header: "Students / seats",
    align: "right",
    sortValue: (r) => r.studentsTotal,
    cell: (r) => {
      const over = r.seats > 0 && r.studentsTotal > r.seats;
      return (
        <span className={cn("inline-flex flex-wrap items-center justify-end gap-x-1.5 tabular-nums", over && "font-semibold text-destructive")}>
          {over ? <AlertTriangle className="size-3.5 shrink-0" aria-hidden /> : null}
          <span>
            {n(r.studentsTotal)} / {r.seats ? n(r.seats) : "—"}
          </span>
          {over ? <span className="text-[12px]">over limit</span> : null}
        </span>
      );
    },
  },
  { key: "active", header: "Active students", align: "right", sortValue: (r) => r.studentsActive, cell: (r) => <span className="tabular-nums">{n(r.studentsActive)}</span> },
  { key: "completed", header: "Interviews completed", align: "right", sortValue: (r) => r.interviewsCompleted, cell: (r) => <span className="tabular-nums">{n(r.interviewsCompleted)}</span> },
  { key: "practice", header: "Practice completed", align: "right", sortValue: (r) => r.practiceCompleted, cell: (r) => <span className="tabular-nums">{n(r.practiceCompleted)}</span> },
  { key: "scheduled", header: "Scheduled", align: "right", sortValue: (r) => r.scheduledRecipients, cell: (r) => <span className="tabular-nums">{n(r.scheduledRecipients)}</span> },
  { key: "resumes", header: "Resumes created", align: "right", sortValue: (r) => r.resumesCreated, cell: (r) => <span className="tabular-nums">{n(r.resumesCreated)}</span> },
  {
    key: "score",
    header: "Average score",
    align: "right",
    sortValue: (r) => r.averageScore,
    cell: (r) => <span className="tabular-nums">{r.averageScore == null ? "—" : r.averageScore.toFixed(1)}</span>,
  },
  {
    key: "last",
    header: "Last activity",
    sortValue: (r) => r.lastActivityAt,
    cell: (r) => <span className={cn("whitespace-nowrap", !r.lastActivityAt && "text-muted-foreground")}>{lastActivity(r.lastActivityAt)}</span>,
  },
];

/** Super admin: institute activity across every institute for a date range, with CSV. */
export function InstituteUsage() {
  const router = useRouter();
  const { values, update } = useUrlFilters([], "30d");
  const preset: UsagePreset = USAGE_PRESETS.some((p) => p.value === values.range) ? (values.range as UsagePreset) : "30d";
  const range = useMemo(() => usageRange(preset, { from: values.from, to: values.to }), [preset, values.from, values.to]);

  const [data, setData] = useState<PlatformUsageDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Only the latest request may update the page: switching 7d → 90d quickly must not leave the
  // slower 7d answer on screen (also guards against updates after unmount).
  const requestId = useRef(0);
  useEffect(
    () => () => {
      requestId.current++;
    },
    [],
  );
  const load = useCallback(async () => {
    const id = ++requestId.current;
    if (!range.from) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = await platformUsageApi.get({ from: range.from, to: range.to });
      if (id === requestId.current) setData(next);
    } catch (e) {
      if (id === requestId.current) setError((e as Error).message || "Couldn't load usage. Please try again.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [range.from, range.to]);
  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => (range.from ? (data?.institutes ?? []) : []), [data, range.from]);
  const totals = useMemo(() => usageTotals(rows), [rows]);
  const ready = !loading && !error && !!range.from && !!data;
  const show = (v: number) => (ready ? n(v) : "—");

  const kpis: Kpi[] = [
    {
      label: "Active students",
      value: show(totals.studentsActive),
      hint: ready ? `of ${n(totals.studentsTotal)} students` : undefined,
      definition: "Students who started an institute interview or created a resume in this period",
    },
    {
      label: "Interviews completed",
      value: show(totals.interviewsCompleted),
      hint: ready ? `${n(totals.practiceCompleted)} from practice` : undefined,
      definition: "Institute interviews completed in this period, scheduled and practice",
    },
    {
      label: "Average score",
      value: ready && totals.averageScore != null ? totals.averageScore.toFixed(1) : "—",
      hint: ready ? `over ${n(totals.scoredAttempts)} scored ${totals.scoredAttempts === 1 ? "interview" : "interviews"}` : undefined,
      definition: "Mean score of every completed interview with a score in this period, across all institutes",
    },
    {
      label: "Scheduled invitations",
      value: show(totals.scheduledRecipients),
      hint: "one per student per interview",
      definition: "Scheduled interview invitations with a date in this period, one per student per interview (cancelled ones left out)",
    },
  ];

  const noActivity = ready && rows.length > 0 && totals.studentsActive === 0 && totals.interviewsCompleted === 0 && totals.scheduledRecipients === 0 && totals.resumesCreated === 0;

  return (
    <B2BPage breadcrumb={[{ label: "Institutes", href: "/super-admin/institutions" }, { label: "Usage" }]}>
      <PageHero
        eyebrow="Institutes"
        title="Usage across"
        accent="institutes"
        description="What each institute's students did in the institute workspace. Students' personal practice isn't counted. Dates are whole days in UTC."
        actions={
          <>
            <label className="contents">
              <span className="sr-only">Date range</span>
              <select aria-label="Date range" value={preset} onChange={(e) => update({ range: e.target.value as DatePreset })} className={cn(controlClass, "min-[420px]:w-auto min-[420px]:min-w-[170px]")}>
                {USAGE_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            {preset === "custom" ? (
              <>
                <input type="date" aria-label="From date" value={values.from ?? ""} max={values.to || undefined} onChange={(e) => update({ from: e.target.value || null })} className={cn(controlClass, "min-[420px]:w-auto")} />
                <input type="date" aria-label="To date" value={values.to ?? ""} min={values.from || undefined} onChange={(e) => update({ to: e.target.value || null })} className={cn(controlClass, "min-[420px]:w-auto")} />
              </>
            ) : null}
            <ExportButton className="h-11 rounded-xl" disabled={!range.from || loading || !!error} run={() => platformUsageApi.export({ from: range.from, to: range.to })} />
          </>
        }
        kpis={kpis}
      />

      <SectionCard
        title="By institute"
        description={range.from ? `${shortDate(range.from)} to ${shortDate(range.to)}${ready ? ` · ${n(totals.activeInstitutes)} of ${n(totals.institutes)} institutes active · ${n(totals.resumesCreated)} resumes created` : ""}` : undefined}
        actions={data && range.from ? <FreshnessNote generatedAt={data.generatedAt} tz="UTC" /> : undefined}
      >
        {range.error ? (
          <p role="alert" className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-[13.5px] text-foreground">
            {range.error}
          </p>
        ) : (
          <>
            {noActivity ? <p className="mb-3 text-[13px] text-muted-foreground">No activity in this period.</p> : null}
            <DataTable
              rows={rows}
              columns={COLUMNS}
              rowKey={(r) => r.id}
              loading={loading}
              error={error}
              onRetry={() => void load()}
              caption="Usage by institute"
              pageSize={25}
              onRowClick={(r) => router.push(detailHref(r.id))}
              mobileTitle={(r) => (
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="truncate">{r.name}</span>
                  {r.accountStatus !== "active" ? <StatusBadge status={r.accountStatus} /> : null}
                </span>
              )}
              empty={
                <EmptyState
                  icon={Building2}
                  title="No institutes yet"
                  description="Usage shows here once an institute is onboarded."
                  action={
                    <Link href="/super-admin/institutions/new" className="text-[13.5px] font-semibold text-primary hover:underline">
                      Onboard an institute
                    </Link>
                  }
                />
              }
            />
          </>
        )}
      </SectionCard>
    </B2BPage>
  );
}

/** Small link for the institutes page header. */
export function UsageLink() {
  return (
    <Link href="/super-admin/institutions/usage" className="inline-flex h-11 items-center justify-center rounded-xl border border-border bg-background px-5 text-[14px] font-medium text-foreground transition-colors hover:bg-muted/60">
      <Activity className="mr-2 size-4" aria-hidden /> Usage
    </Link>
  );
}
