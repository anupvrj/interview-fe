"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { B2BPage, DataTable, EmptyState, ErrorState, PageHero, SectionCard, Skeleton, StatusBadge, statusLabel, type Column, type Kpi } from "@/components/b2b";
import { useScheduleOptions } from "@/components/b2b/schedule/useScheduleOptions";
import { adminApi } from "@/lib/api";
import { apiErrorMessage } from "@/lib/api-errors";
import { rosterApi } from "@/lib/b2b/api";
import { formatInZone } from "@/lib/b2b/scheduleForm";

type RunDetail = Awaited<ReturnType<typeof adminApi.getBatchScheduleRunDetail>>;
type Participant = RunDetail["participants"][number];
type Performer = RunDetail["topPerformers"][number];

/** Old schedule statuses -> words staff use elsewhere in the portal. */
const PARTICIPANT_LABEL: Record<string, string> = { pending: "Not started", scheduled: "Not started", in_progress: "In progress", completed: "Completed", missed: "Missed", expired: "Missed", cancelled: "Cancelled" };

function participantBadge(status: string): { status: string; label: string } {
  const key = (status || "").toLowerCase();
  return { status: key, label: PARTICIPANT_LABEL[key] ?? statusLabel(key || "unknown") };
}

/** A round scheduled with the earlier batch tool: read-only, with each student's status and report. */
export default function BatchScheduleRunPage() {
  const params = useParams() as { institutionId: string; batchId: string; runId: string };
  const { institutionId, batchId } = params;
  const runId = decodeURIComponent(params.runId);
  const base = `/dashboard/institute/${institutionId}`;
  const batchHref = `${base}/batches/${batchId}`;
  const interviewsHref = `${batchHref}/rounds`;
  const { options, error: optionsError, retry: retryOptions } = useScheduleOptions(institutionId);
  const [batchName, setBatchName] = useState<string | null>(null);
  const [data, setData] = useState<RunDetail | null>(null);
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await adminApi.getBatchScheduleRunDetail(batchId, runId));
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      setError({ message: apiErrorMessage(e, "Couldn't load this round"), notFound: status === 404 });
    }
  }, [batchId, runId]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    // Only for the breadcrumb; without it the crumb just says "Batch".
    rosterApi
      .batch(institutionId, batchId)
      .then((b) => setBatchName(b.name))
      .catch(() => setBatchName(null));
  }, [institutionId, batchId]);

  const crumbs = [
    { label: "Batches", href: `${base}/batches` },
    { label: batchName ?? "Batch", href: batchHref },
    { label: "Interviews", href: interviewsHref },
    { label: data?.role || "Earlier round" },
  ];
  const backButton = (
    <Button asChild variant="outline">
      <Link href={interviewsHref}>
        <ArrowLeft className="mr-2 size-4" aria-hidden />
        Back to interviews
      </Link>
    </Button>
  );

  if (error || optionsError) {
    return (
      <B2BPage breadcrumb={crumbs}>
        <SectionCard>
          {error?.notFound ? (
            <EmptyState title="This round doesn't exist" description="It may have been removed, or it belongs to another batch." action={backButton} />
          ) : (
            <ErrorState message={error?.message ?? optionsError ?? undefined} onRetry={error ? () => void load() : retryOptions} />
          )}
        </SectionCard>
      </B2BPage>
    );
  }
  if (!data || !options) {
    return (
      <B2BPage breadcrumb={crumbs}>
        <Skeleton className="h-48 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </B2BPage>
    );
  }

  const tz = options.timezone;
  const n = (v: number) => v.toLocaleString("en-IN");
  const reportHref = (clerkId: string, interviewId: string) => `${base}/candidates/${encodeURIComponent(clerkId)}/reports/${encodeURIComponent(interviewId)}`;
  const graded = data.gradedWithThreshold > 0;

  const kpis: Kpi[] = [
    { label: "Students", value: n(data.totalScheduled), hint: "Scheduled in this round" },
    { label: "Started", value: n(data.interviewsStarted), hint: "Began the interview at least once" },
    { label: "Reports ready", value: n(data.reportsCompleted) },
    graded
      ? { label: "Passed / not passed", value: `${n(data.totalPassed)} / ${n(data.totalFailed)}`, hint: data.passingScore != null ? `Pass mark ${data.passingScore} / 100` : undefined }
      : { label: "Average score", value: data.averageScore != null ? `${data.averageScore.toFixed(1)} / 100` : "—", hint: data.highestScore != null ? `Highest ${data.highestScore} / 100` : undefined },
  ];

  const reportCell = (clerkId: string, interviewId: string | null, who: string) =>
    interviewId ? (
      <Link href={reportHref(clerkId, interviewId)} className="text-[13px] font-medium text-primary underline-offset-2 hover:underline" aria-label={`View report for ${who}`}>
        View report
      </Link>
    ) : (
      <span className="text-[13px] text-muted-foreground">No report yet</span>
    );

  const studentCell = (name: string | null, email: string | null, clerkId: string) => (
    <div className="min-w-0">
      <p className="break-words font-semibold text-foreground">{name || email || clerkId}</p>
      {name && email ? <p className="truncate text-[12.5px] text-muted-foreground">{email}</p> : null}
    </div>
  );

  const columns: Column<Participant>[] = [
    { key: "student", header: "Student", cell: (p) => studentCell(p.name, p.email, p.clerkId), sortValue: (p) => (p.name || p.email || "").toLowerCase() },
    {
      key: "status",
      header: "Status",
      cell: (p) => {
        const b = participantBadge(p.status);
        return <StatusBadge status={b.status} label={b.label} />;
      },
      sortValue: (p) => p.status,
    },
    { key: "score", header: "Score", align: "right", cell: (p) => <span className="tabular-nums">{p.overallScore != null ? `${p.overallScore} / 100` : "—"}</span>, sortValue: (p) => p.overallScore ?? -1 },
    ...(graded
      ? [
          {
            key: "passed",
            header: "Passed",
            cell: (p: Participant) => (p.passed === true ? <StatusBadge status="passed" label="Passed" /> : p.passed === false ? <StatusBadge status="failed" label="Not passed" /> : <span className="text-muted-foreground">—</span>),
          } satisfies Column<Participant>,
        ]
      : []),
    { key: "report", header: "Report", align: "right", cell: (p) => reportCell(p.clerkId, p.interviewId, p.name || p.email || "this student") },
  ];

  const topColumns: Column<Performer>[] = [
    { key: "rank", header: "#", cell: (r) => <span className="tabular-nums text-muted-foreground">{r.rank}</span>, hideOnMobile: true },
    { key: "student", header: "Student", cell: (r) => studentCell(r.name, r.email, r.clerkId) },
    { key: "score", header: "Score", align: "right", cell: (r) => <span className="font-semibold tabular-nums">{r.overallScore} / 100</span> },
    { key: "report", header: "Report", align: "right", cell: (r) => reportCell(r.clerkId, r.interviewId, r.name || r.email || "this student") },
  ];

  return (
    <B2BPage breadcrumb={crumbs}>
      <PageHero
        eyebrow="Earlier round"
        title={data.role || "Interview"}
        description={
          <>
            Scheduled for {formatInZone(data.scheduledAt, tz, true)}
            {data.passingScore != null ? ` · Pass mark ${data.passingScore} / 100` : ""}. Scheduled before the new interview scheduler and kept for your records.
          </>
        }
        actions={backButton}
        kpis={kpis}
      />

      {data.topPerformers.length ? (
        <SectionCard title="Top scores" bodyClassName="p-4 md:p-4">
          <DataTable rows={data.topPerformers} columns={topColumns} rowKey={(r) => `${r.interviewId}-${r.rank}`} caption="Top scores in this round" pageSize={10} />
        </SectionCard>
      ) : null}

      <SectionCard title="Everyone in this round" description="Scores appear once a student finishes and the report is ready." bodyClassName="p-4 md:p-4">
        <DataTable
          rows={data.participants}
          columns={columns}
          rowKey={(p) => p.scheduleId}
          caption="Students in this round"
          pageSize={25}
          empty={<EmptyState icon={Users} title="No students in this round" description="Nobody was scheduled in this round." />}
        />
      </SectionCard>
    </B2BPage>
  );
}
