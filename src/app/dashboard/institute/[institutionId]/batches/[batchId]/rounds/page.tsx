"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { BarChart3, CalendarClock, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { B2BPage, DataTable, EmptyState, ErrorState, ExportButton, PageHero, SectionCard, Skeleton, StatusBadge, type Column } from "@/components/b2b";
import { assignmentBadge, withoutAssignmentRuns } from "@/components/b2b/schedule/display";
import { fetchAllPages } from "@/components/b2b/schedule/paging";
import { useScheduleCaps } from "@/components/b2b/schedule/ScheduleAccess";
import { useScheduleOptions } from "@/components/b2b/schedule/useScheduleOptions";
import { adminApi } from "@/lib/api";
import { apiErrorMessage } from "@/lib/api-errors";
import { B2BApiError, rosterApi, scheduleApi, type AssignmentListDto, type AssignmentListItem, type BatchDto } from "@/lib/b2b/api";
import { formatInZone } from "@/lib/b2b/scheduleForm";
import { instituteScheduleRoundLabel } from "@/lib/institute-schedule-round";

const BATCH_INTERVIEWS_PAGE_SIZE = 25;

type Run = Awaited<ReturnType<typeof adminApi.listBatchScheduleRuns>>["runs"][number];

/**
 * Interviews for one batch: what has been scheduled for it (new scheduler) and, for older batches,
 * the read-only rounds made with the earlier tool. Students and batch details live on the batch page.
 */
export default function BatchInterviewsPage() {
  const { institutionId, batchId } = useParams() as { institutionId: string; batchId: string };
  const { caps } = useScheduleCaps();
  const { options, error: optionsError, retry: retryOptions } = useScheduleOptions(institutionId);
  const base = `/dashboard/institute/${institutionId}`;
  const batchHref = `${base}/batches/${batchId}`;
  const scheduleHref = `${base}/schedules/new?batch=${encodeURIComponent(batchId)}`;

  const [batch, setBatch] = useState<BatchDto | null>(null);
  const [batchError, setBatchError] = useState<{ message: string; status?: number } | null>(null);

  const [page, setPage] = useState(1);
  const [list, setList] = useState<AssignmentListDto | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [runs, setRuns] = useState<Run[] | null>(null);
  const [runsError, setRunsError] = useState<string | null>(null);

  const loadBatch = useCallback(async () => {
    setBatchError(null);
    try {
      setBatch(await rosterApi.batch(institutionId, batchId));
    } catch (e) {
      const b = e instanceof B2BApiError ? e : null;
      setBatchError({ message: b?.message ?? "Couldn't load the batch", status: b?.status });
    }
  }, [institutionId, batchId]);

  const loadList = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      setList(await scheduleApi.list(institutionId, { batchId, status: "all", page, pageSize: BATCH_INTERVIEWS_PAGE_SIZE }));
    } catch (e) {
      setListError(e instanceof B2BApiError ? e.message : "Couldn't load this batch's interviews");
    } finally {
      setListLoading(false);
    }
  }, [institutionId, batchId, page]);

  const loadRuns = useCallback(async () => {
    setRunsError(null);
    try {
      const { runs: rows } = await adminApi.listBatchScheduleRuns(batchId);
      const all = Array.isArray(rows) ? rows : [];
      if (!all.length) {
        setRuns([]);
        return;
      }
      // Rounds created by the new scheduler are grouped under their interview's id; they are listed above.
      const assignments = await fetchAllPages((p, pageSize) => scheduleApi.list(institutionId, { status: "all", page: p, pageSize }));
      setRuns(withoutAssignmentRuns(all, assignments.map((a) => a.id)));
    } catch (e) {
      setRunsError(apiErrorMessage(e, "Couldn't load earlier rounds"));
    }
  }, [institutionId, batchId]);

  useEffect(() => {
    void loadBatch();
  }, [loadBatch]);
  useEffect(() => {
    void loadList();
  }, [loadList]);
  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  if (batchError) {
    return (
      <B2BPage breadcrumb={[{ label: "Batches", href: `${base}/batches` }, { label: "Batch" }, { label: "Interviews" }]}>
        <SectionCard>
          {batchError.status === 404 ? (
            <EmptyState
              title="This batch doesn't exist"
              description="It may have been deleted, or it belongs to another institute."
              action={
                <Button asChild>
                  <Link href={`${base}/batches`}>Back to batches</Link>
                </Button>
              }
            />
          ) : (
            <ErrorState message={batchError.message} onRetry={() => void loadBatch()} />
          )}
        </SectionCard>
      </B2BPage>
    );
  }
  if (!batch) {
    return (
      <B2BPage breadcrumb={[{ label: "Batches", href: `${base}/batches` }, { label: "…" }, { label: "Interviews" }]}>
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </B2BPage>
    );
  }

  const archived = batch.status === "archived";
  const canSchedule = caps.manageSchedules && !archived;
  const tz = options?.timezone;
  const n = (v: number) => v.toLocaleString("en-IN");

  const columns: Column<AssignmentListItem>[] = [
    {
      key: "title",
      header: "Interview",
      cell: (a) => (
        <div className="min-w-0">
          <Link href={`${base}/schedules/${a.id}`} className="break-words font-semibold text-foreground hover:text-primary hover:underline">
            {a.title}
          </Link>
          <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">
            {a.interviewTypeLabel} · {a.durationMinutes} min
          </p>
        </div>
      ),
    },
    {
      key: "window",
      header: "Window",
      cell: (a) =>
        tz ? (
          <span className="text-[13px] text-muted-foreground">
            {formatInZone(a.opensAt, tz)}
            <span className="block">to {formatInZone(a.closesAt, tz)}</span>
          </span>
        ) : null,
    },
    {
      key: "status",
      header: "Status",
      cell: (a) => {
        const b = assignmentBadge(a);
        return <StatusBadge status={b.status} label={b.label} />;
      },
    },
    {
      key: "done",
      header: "Completed",
      align: "right",
      cell: (a) =>
        a.status === "draft" ? (
          <span className="text-[13px] text-muted-foreground">Not published</span>
        ) : (
          <span className="tabular-nums text-[13px] text-foreground">
            {n(a.counts.completed)} / {n(a.recipients)}
            <span className="block text-[11.5px] text-muted-foreground">students done</span>
          </span>
        ),
    },
  ];

  const runHref = (r: Run) => `${batchHref}/runs/${encodeURIComponent(r.runId)}`;
  const runColumns: Column<Run>[] = [
    {
      key: "role",
      header: "Round",
      cell: (r) => (
        <div className="min-w-0">
          <Link href={runHref(r)} className="break-words font-semibold text-foreground hover:text-primary hover:underline">
            {r.role || "Interview"}
          </Link>
          <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">{instituteScheduleRoundLabel(r.roundType)}</p>
        </div>
      ),
      sortValue: (r) => (r.role || "").toLowerCase(),
    },
    { key: "when", header: "Scheduled for", cell: (r) => <span className="text-[13px] text-muted-foreground">{tz ? formatInZone(r.scheduledAt, tz, true) : null}</span>, sortValue: (r) => r.scheduledAt },
    { key: "students", header: "Students", align: "right", cell: (r) => <span className="tabular-nums">{n(r.candidateCount)}</span>, sortValue: (r) => r.candidateCount },
    { key: "pass", header: "Pass mark", align: "right", hideOnMobile: true, cell: (r) => <span className="tabular-nums text-muted-foreground">{r.passingScore != null ? `${r.passingScore} / 100` : "—"}</span> },
  ];

  const scheduleButton = (
    <Button asChild>
      <Link href={scheduleHref}>
        <Plus className="mr-2 size-4" aria-hidden />
        Schedule interview for this batch
      </Link>
    </Button>
  );

  return (
    <B2BPage breadcrumb={[{ label: "Batches", href: `${base}/batches` }, { label: batch.name, href: batchHref }, { label: "Interviews" }]}>
      <PageHero
        eyebrow={batch.code ? `Batch · ${batch.code}` : "Batch"}
        title="Interviews for"
        accent={batch.name}
        description={
          <>
            Interviews scheduled for students in this batch, with how many have finished.{" "}
            <Link href={batchHref} className="font-medium text-primary underline-offset-2 hover:underline">
              Students and batch details
            </Link>{" "}
            are on the batch page.
            {archived ? (
              <span className="ml-2 align-middle">
                <StatusBadge status="archived" />
              </span>
            ) : null}
          </>
        }
        actions={
          <>
            {canSchedule ? scheduleButton : null}
            <Button asChild variant="outline">
              <Link href={batchHref}>
                <Users className="mr-2 size-4" aria-hidden />
                Back to batch
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`${batchHref}/report`}>
                <BarChart3 className="mr-2 size-4" aria-hidden />
                Batch analytics
              </Link>
            </Button>
          </>
        }
      />
      {archived ? (
        <p role="status" className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-[13.5px] text-muted-foreground">
          This batch is archived. Its interviews and reports stay available; restore it on the batch page to schedule new ones.
        </p>
      ) : null}

      <SectionCard
        title="Scheduled interviews"
        description={tz ? `Times in ${tz.replace("Asia/Kolkata", "IST")}.` : undefined}
        actions={caps.export && list?.total ? <ExportButton run={() => scheduleApi.exportList(institutionId, { batchId, status: "all" })} /> : undefined}
        bodyClassName="p-4 md:p-4"
      >
        {optionsError ? (
          <ErrorState message={optionsError} onRetry={retryOptions} />
        ) : (
          <DataTable
            rows={list?.items ?? []}
            columns={columns}
            rowKey={(a) => a.id}
            loading={!options || (listLoading && !list)}
            error={listError}
            onRetry={() => void loadList()}
            caption={`Interviews scheduled for ${batch.name}`}
            page={list ? { index: list.page - 1, total: list.total, size: BATCH_INTERVIEWS_PAGE_SIZE, onChange: (i) => setPage(i + 1) } : undefined}
            empty={
              <EmptyState
                icon={CalendarClock}
                title="No interviews scheduled for this batch yet"
                description={
                  canSchedule
                    ? "Schedule an interview and everyone active in this batch gets it on their dashboard during the window."
                    : archived
                      ? "This batch is archived, so new interviews can't be scheduled for it."
                      : "Your placement team hasn't scheduled interviews for this batch yet."
                }
                action={canSchedule ? scheduleButton : undefined}
              />
            }
          />
        )}
      </SectionCard>

      {runsError ? (
        <SectionCard title="Earlier rounds">
          <ErrorState message={runsError} onRetry={() => void loadRuns()} />
        </SectionCard>
      ) : runs?.length && options ? (
        <SectionCard title="Earlier rounds" description="Scheduled before the new interview scheduler. Kept for your records." bodyClassName="p-4 md:p-4">
          <DataTable rows={runs} columns={runColumns} rowKey={(r) => r.runId} caption={`Earlier rounds for ${batch.name}`} pageSize={25} />
        </SectionCard>
      ) : null}
    </B2BPage>
  );
}
