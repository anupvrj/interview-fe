"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarClock, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/b2b/DataTable";
import { controlClass } from "@/components/b2b/form";
import { Toolbar } from "@/components/b2b/layout";
import { EmptyState } from "@/components/b2b/states";
import { StatusBadge } from "@/components/b2b/StatusBadge";
import { B2BApiError, scheduleApi, type AssignmentListDto, type AssignmentListItem, type BatchDto, type ScheduleOptionsDto } from "@/lib/b2b/api";
import { dayBoundsIso, formatInZone } from "@/lib/b2b/scheduleForm";
import { cn } from "@/lib/utils";
import { STATUS_FILTER_OPTIONS, assignmentBadge, hasActiveFilters, progressParts, readAssignmentFilters, type AssignmentFilters } from "./display";

export const ASSIGNMENTS_PAGE_SIZE = 25;

/** API query for the list and its CSV export, from the URL filters. */
export function assignmentQuery(f: AssignmentFilters, timeZone: string) {
  const bounds = dayBoundsIso(f.from, f.to, timeZone);
  return { status: f.status, interviewType: f.type || undefined, batchId: f.batch || undefined, q: f.q || undefined, from: bounds.from, to: bounds.to };
}

/** Filters kept in the URL, so a filtered view survives reloads and can be shared. */
export function useAssignmentFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const filters = useMemo(() => readAssignmentFilters(params), [params]);
  const setFilter = useCallback(
    (patch: Partial<Record<keyof AssignmentFilters, string | number | null>>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === "" || (k === "status" && v === "all") || (k === "page" && v === 1)) next.delete(k);
        else next.set(k, String(v));
      }
      if (!("page" in patch)) next.delete("page");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );
  return { filters, setFilter };
}

type Props = {
  institutionId: string;
  options: ScheduleOptionsDto;
  batches: BatchDto[];
  canManage: boolean;
  onSummary: (summary: AssignmentListDto["summary"]) => void;
};

/** "Interviews" tab: every scheduled interview with filters, progress and status. */
export function AssignmentsTab({ institutionId, options, batches, canManage, onSummary }: Props) {
  const { filters, setFilter } = useAssignmentFilters();
  const tz = options.timezone;
  const base = `/dashboard/institute/${institutionId}/schedules`;
  const [data, setData] = useState<AssignmentListDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(filters.q);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await scheduleApi.list(institutionId, { ...assignmentQuery(filters, tz), page: filters.page, pageSize: ASSIGNMENTS_PAGE_SIZE });
      setData(res);
      onSummary(res.summary);
    } catch (e) {
      setError(e instanceof B2BApiError ? e.message : "Couldn't load scheduled interviews");
    } finally {
      setLoading(false);
    }
  }, [institutionId, filters, tz, onSummary]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => setSearch(filters.q), [filters.q]);
  // Search as you type (debounced).
  useEffect(() => {
    if (search.trim() === filters.q) return;
    const t = setTimeout(() => setFilter({ q: search.trim() || null }), 350);
    return () => clearTimeout(t);
  }, [search, filters.q, setFilter]);

  const columns: Column<AssignmentListItem>[] = [
    {
      key: "title",
      header: "Interview",
      cell: (a) => (
        <div className="min-w-0">
          <Link href={`${base}/${a.id}`} className="font-semibold text-foreground hover:text-primary hover:underline">
            {a.title}
          </Link>
          <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">
            {a.interviewTypeLabel} · {a.durationMinutes} min
          </p>
        </div>
      ),
      sortValue: (a) => a.title.toLowerCase(),
    },
    {
      key: "window",
      header: "Window",
      cell: (a) => (
        <span className="text-[13px] text-muted-foreground">
          {formatInZone(a.opensAt, tz)}
          <span className="block">to {formatInZone(a.closesAt, tz)}</span>
        </span>
      ),
      sortValue: (a) => a.opensAt,
    },
    {
      key: "audience",
      header: "Who",
      cell: (a) => (
        <span className="text-[13px]">
          <span className="block break-words text-foreground">{a.audienceSummary || "—"}</span>
          {a.status !== "draft" ? <span className="text-[12px] text-muted-foreground">{a.recipients.toLocaleString("en-IN")} students</span> : null}
        </span>
      ),
    },
    { key: "progress", header: "Progress", cell: (a) => (a.status === "draft" ? <span className="text-[13px] text-muted-foreground">Not published</span> : <Progress item={a} />) },
    {
      key: "status",
      header: "Status",
      cell: (a) => {
        const b = assignmentBadge(a);
        return <StatusBadge status={b.status} label={b.label} />;
      },
    },
  ];

  const filterSelect = (label: string, key: "status" | "type" | "batch", opts: { value: string; label: string }[], allLabel?: string) => (
    <label className="flex min-w-0 flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:w-44">
      {label}
      <select className={cn(controlClass, "h-10")} value={filters[key]} onChange={(e) => setFilter({ [key]: e.target.value || null })}>
        {allLabel ? <option value="">{allLabel}</option> : null}
        {opts.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
  const dateInput = (label: string, key: "from" | "to") => (
    <label className="flex min-w-0 flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:w-40">
      {label}
      <input type="date" value={filters[key]} onChange={(e) => setFilter({ [key]: e.target.value || null })} className={cn(controlClass, "h-10")} />
    </label>
  );

  const filtered = hasActiveFilters(filters);
  return (
    <div>
      <Toolbar className="flex-col items-stretch gap-3 border-b border-border p-4 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:min-w-[220px]">
          Search
          <span className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by title" className={cn(controlClass, "h-10 pl-9")} aria-label="Search scheduled interviews" />
          </span>
        </label>
        {filterSelect("Status", "status", STATUS_FILTER_OPTIONS)}
        {filterSelect("Type", "type", options.types.map((t) => ({ value: t.key, label: t.label })), "All types")}
        {filterSelect("Batch", "batch", batches.map((b) => ({ value: b.id, label: b.name })), "All batches")}
        <div className="grid grid-cols-2 gap-3 sm:contents">
          {dateInput("Opens from", "from")}
          {dateInput("Opens until", "to")}
        </div>
      </Toolbar>
      <DataTable
        rows={data?.items ?? []}
        columns={columns}
        rowKey={(a) => a.id}
        loading={loading && !data}
        error={error}
        onRetry={() => void load()}
        caption="Scheduled interviews"
        className="p-4"
        page={data ? { index: data.page - 1, total: data.total, size: ASSIGNMENTS_PAGE_SIZE, onChange: (i) => setFilter({ page: i + 1 }) } : undefined}
        empty={
          <EmptyState
            icon={CalendarClock}
            title={filtered ? "No interviews match these filters" : "No interviews scheduled yet"}
            description={canManage ? "Schedule an interview for a batch or a few students. They see it on their dashboard during the window." : "Your placement team hasn't scheduled interviews yet."}
            action={
              filtered ? (
                <Button variant="outline" onClick={() => setFilter({ status: null, type: null, batch: null, from: null, to: null, q: null })}>
                  Clear filters
                </Button>
              ) : canManage ? (
                <Button asChild>
                  <Link href={`${base}/new`}>Schedule interview</Link>
                </Button>
              ) : undefined
            }
          />
        }
      />
    </div>
  );
}

function Progress({ item }: { item: AssignmentListItem }) {
  const { done, total, percent } = progressParts(item.counts);
  const c = item.counts;
  return (
    <div className="min-w-[140px]">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="tabular-nums text-foreground">
          {done} / {total} done
        </span>
        <span className="text-[11.5px] tabular-nums text-muted-foreground">{percent}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={`${done} of ${total} completed`}>
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-1 text-[11.5px] text-muted-foreground">
        {c.inProgress} in progress · {c.missed} missed · {c.pending} not started
      </p>
    </div>
  );
}
