"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarPlus, FileText, Pencil, Send, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { B2BPage, ConfirmDialog, DataTable, EmptyState, ErrorState, ExportButton, PageHero, SectionCard, Skeleton, StatusBadge, type Column } from "@/components/b2b";
import { AssignmentResults } from "@/components/b2b/results/AssignmentResults";
import { ExtendCloseDialog } from "@/components/b2b/schedule/ExtendCloseDialog";
import { GuidanceSummary } from "@/components/b2b/schedule/GuidanceSummary";
import { useScheduleCaps } from "@/components/b2b/schedule/ScheduleAccess";
import { STUDENT_STATUS_ORDER, assignmentBadge, reportHref, studentBadge } from "@/components/b2b/schedule/display";
import { useScheduleOptions } from "@/components/b2b/schedule/useScheduleOptions";
import { B2BApiError, scheduleApi, type AssignmentDto, type AssignmentStudentRow, type ScheduleDisplayStatus } from "@/lib/b2b/api";
import { formatInZone, zoneLabel } from "@/lib/b2b/scheduleForm";
import { cn } from "@/lib/utils";

type StudentsState = { items: AssignmentStudentRow[]; counts: Record<ScheduleDisplayStatus, number> };

/** One scheduled interview: who has it, how far they got, and what they are asked. */
export default function AssignmentDetailPage() {
  const { institutionId, assignmentId } = useParams() as { institutionId: string; assignmentId: string };
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { caps } = useScheduleCaps();
  const base = `/dashboard/institute/${institutionId}`;
  const listHref = `${base}/schedules`;
  const statusFilter = (STUDENT_STATUS_ORDER as string[]).includes(params.get("status") ?? "") ? (params.get("status") as ScheduleDisplayStatus) : undefined;

  const [assignment, setAssignment] = useState<AssignmentDto | null>(null);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const { options, error: optionsError, retry: retryOptions } = useScheduleOptions(institutionId);
  const [students, setStudents] = useState<StudentsState | null>(null);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [extendOpen, setExtendOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const timeZone = options?.timezone ?? "";
  const zone = useMemo(() => (timeZone ? zoneLabel(timeZone) : ""), [timeZone]);

  const loadAssignment = useCallback(async () => {
    setError(null);
    try {
      setAssignment(await scheduleApi.get(institutionId, assignmentId));
    } catch (e) {
      const b = e instanceof B2BApiError ? e : null;
      setError({ message: b?.message ?? "Couldn't load this interview", status: b?.status });
    }
  }, [institutionId, assignmentId]);

  const published = !!assignment && assignment.status !== "draft";
  const loadStudents = useCallback(async () => {
    if (!published) return;
    setStudentsLoading(true);
    setStudentsError(null);
    try {
      setStudents(await scheduleApi.students(institutionId, assignmentId, statusFilter));
    } catch (e) {
      setStudentsError(e instanceof B2BApiError ? e.message : "Couldn't load students");
    } finally {
      setStudentsLoading(false);
    }
  }, [institutionId, assignmentId, statusFilter, published]);

  useEffect(() => {
    void loadAssignment();
  }, [loadAssignment]);
  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const setStatus = (s: ScheduleDisplayStatus | null) => {
    const next = new URLSearchParams(params.toString());
    if (s) next.set("status", s);
    else next.delete("status");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  if (error || optionsError) {
    return (
      <B2BPage breadcrumb={[{ label: "Scheduled interviews", href: listHref }, { label: "Interview" }]}>
        <SectionCard>
          {error?.status === 404 ? (
            <EmptyState title="This interview doesn't exist" description="It may have been removed, or it belongs to another institute." action={<Button asChild><Link href={listHref}>Back to schedules</Link></Button>} />
          ) : (
            <ErrorState
              message={error?.message ?? optionsError ?? ""}
              onRetry={() => {
                if (error) void loadAssignment();
                if (optionsError) retryOptions();
              }}
            />
          )}
        </SectionCard>
      </B2BPage>
    );
  }
  // Times are shown in the institute timezone, so wait for it rather than guess.
  if (!assignment || !options) {
    return (
      <B2BPage breadcrumb={[{ label: "Scheduled interviews", href: listHref }, { label: "…" }]}>
        <Skeleton className="h-48 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </B2BPage>
    );
  }

  const a = assignment;
  const badge = assignmentBadge(a);
  const draft = a.status === "draft";
  const canExtend = caps.manageSchedules && a.status === "published";
  const canCancel = caps.manageSchedules && a.status !== "cancelled";
  const counts = students?.counts;
  const total = counts ? Object.values(counts).reduce((s, v) => s + v, 0) : a.recipients;
  const notStarted = counts ? counts.available + counts.upcoming : a.counts.pending;
  const content = a.snapshot ?? a;

  const columns: Column<AssignmentStudentRow>[] = [
    {
      key: "name",
      header: "Student",
      cell: (s) => (
        <div className="min-w-0">
          <Link href={`${base}/candidates/${encodeURIComponent(s.clerkId)}/reports`} className="font-semibold text-foreground hover:text-primary hover:underline">
            {s.name || s.email || "Student"}
          </Link>
          {s.name && s.email ? <p className="truncate text-[12.5px] text-muted-foreground">{s.email}</p> : null}
        </div>
      ),
      sortValue: (s) => (s.name || s.email || "").toLowerCase(),
    },
    { key: "batch", header: "Batch", cell: (s) => <span className="text-[13px] text-muted-foreground">{s.batchName ?? "Picked one by one"}</span>, sortValue: (s) => s.batchName ?? "" },
    {
      key: "status",
      header: "Status",
      cell: (s) => {
        const b = studentBadge(s.displayStatus);
        return <StatusBadge status={b.status} label={b.label} />;
      },
      sortValue: (s) => STUDENT_STATUS_ORDER.indexOf(s.displayStatus),
    },
    { key: "started", header: "Started", cell: (s) => <span className="text-[13px] text-muted-foreground">{formatInZone(s.startedAt, timeZone)}</span>, sortValue: (s) => s.startedAt ?? "" },
    { key: "completed", header: "Completed", cell: (s) => <span className="text-[13px] text-muted-foreground">{formatInZone(s.completedAt, timeZone)}</span>, sortValue: (s) => s.completedAt ?? "" },
    { key: "score", header: "Score", align: "right", cell: (s) => <span className="tabular-nums">{s.score == null ? "—" : Math.round(s.score)}</span>, sortValue: (s) => s.score },
    {
      key: "report",
      header: "",
      align: "right",
      cell: (s) => {
        const href = reportHref(base, a.interviewType, s);
        return href ? (
          <Button asChild variant="ghost" size="sm" className="h-9 rounded-lg">
            <Link href={href} aria-label={`Open ${s.name || s.email || "student"}'s report`}>
              <FileText className="mr-1.5 size-4" aria-hidden />
              Report
            </Link>
          </Button>
        ) : null;
      },
    },
  ];

  return (
    <B2BPage breadcrumb={[{ label: "Scheduled interviews", href: listHref }, { label: a.title }]}>
      <PageHero
        eyebrow={`${a.interviewTypeLabel} · ${a.durationMinutes} min`}
        title={a.title}
        description={
          <>
            <span className="mr-2 align-middle">
              <StatusBadge status={badge.status} label={badge.label} />
            </span>
            Opens {formatInZone(a.opensAt, timeZone, true)}, closes {formatInZone(a.closesAt, timeZone, true)} ({zone}).
            {a.audienceSummary ? <span className="block">For {a.audienceSummary}.</span> : null}
          </>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {draft && caps.manageSchedules ? (
              <>
                <Button asChild>
                  <Link href={`${listHref}/${a.id}/edit?step=4`}>
                    <Send className="mr-2 size-4" aria-hidden />
                    Review and publish
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href={`${listHref}/${a.id}/edit`}>
                    <Pencil className="mr-2 size-4" aria-hidden />
                    Edit
                  </Link>
                </Button>
              </>
            ) : null}
            {canExtend ? (
              <Button variant="outline" onClick={() => setExtendOpen(true)}>
                <CalendarPlus className="mr-2 size-4" aria-hidden />
                Extend closing time
              </Button>
            ) : null}
            {caps.export && published ? <ExportButton label="Export attendance" run={() => scheduleApi.exportStudents(institutionId, a.id)} /> : null}
            {canCancel ? (
              <Button variant="outline" onClick={() => setCancelOpen(true)} className="text-destructive hover:text-destructive">
                <XCircle className="mr-2 size-4" aria-hidden />
                Cancel
              </Button>
            ) : null}
          </div>
        }
        kpis={
          published
            ? [
                { label: "Students", value: total.toLocaleString("en-IN"), hint: `${notStarted.toLocaleString("en-IN")} not started` },
                { label: "Completed", value: (counts?.completed ?? a.counts.completed).toLocaleString("en-IN") },
                { label: "In progress", value: (counts?.in_progress ?? a.counts.inProgress).toLocaleString("en-IN") },
                { label: "Missed", value: (counts?.missed ?? a.counts.missed).toLocaleString("en-IN"), definition: "The window closed before they started." },
              ]
            : undefined
        }
      />

      {a.status === "cancelled" ? (
        <p role="status" className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-[13.5px] text-muted-foreground">
          This interview was cancelled{a.cancelledAt ? ` on ${formatInZone(a.cancelledAt, timeZone, true)}` : ""}. Finished interviews and their reports are kept.
        </p>
      ) : null}

      {published ? (
        <SectionCard title="Students" bodyClassName="space-y-4">
          <StatusChips counts={counts} value={statusFilter} onChange={setStatus} />
          <DataTable
            rows={students?.items ?? []}
            columns={columns}
            rowKey={(s) => s.scheduleId}
            loading={studentsLoading && !students}
            error={studentsError}
            onRetry={() => void loadStudents()}
            caption={`Students for ${a.title}`}
            pageSize={25}
            empty={<EmptyState icon={Users} title={statusFilter ? "No students with this status" : "No students"} />}
          />
        </SectionCard>
      ) : (
        <SectionCard title="Who it's for" description="Not sent yet. The exact list is checked when you publish.">
          <DraftAudience assignment={a} />
        </SectionCard>
      )}

      {published ? <AssignmentResults institutionId={institutionId} assignmentId={a.id} title={a.title} /> : null}

      <SectionCard
        title="What students get"
        description={a.snapshot ? "Fixed when it was published." : "This draft can still change."}
      >
        <GuidanceSummary content={content} typeLabel={a.interviewTypeLabel} rubric={a.rubric} />
        {a.notes ? (
          <div className="mt-5 border-t border-border pt-4">
            <h3 className="text-[13px] font-semibold text-foreground">Staff notes</h3>
            <p className="mt-1 whitespace-pre-wrap text-[13px] text-muted-foreground">{a.notes}</p>
          </div>
        ) : null}
        <p className="mt-5 text-[12px] text-muted-foreground">
          Created by {a.createdBy.name || "a staff member"} on {formatInZone(a.createdAt, timeZone, true)}
          {a.publishedAt ? ` · published ${formatInZone(a.publishedAt, timeZone, true)}` : ""}.
        </p>
      </SectionCard>

      {canExtend ? (
        <ExtendCloseDialog open={extendOpen} onOpenChange={setExtendOpen} institutionId={institutionId} assignment={a} timeZone={timeZone} zone={zone} onSaved={setAssignment} />
      ) : null}
      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        cancelLabel="Keep it"
        title={draft ? "Cancel this draft?" : `Cancel ${a.title}?`}
        description={
          draft ? (
            "It was never sent to students. It stays in your list as cancelled."
          ) : (
            <>
              <p>Students who haven&apos;t started lose access, and it leaves their dashboard. Interviews already finished, and their reports, are kept.</p>
              <p className="mt-2">This can&apos;t be undone. To give the same interview again, schedule a new one.</p>
            </>
          )
        }
        confirmLabel="Yes, cancel it"
        destructive
        onConfirm={async () => {
          try {
            setAssignment(await scheduleApi.cancel(institutionId, a.id));
            toast.success("Interview cancelled");
            void loadStudents();
          } catch (e) {
            toast.error(e instanceof B2BApiError ? e.message : "Couldn't cancel the interview");
          }
        }}
      />
    </B2BPage>
  );
}

function StatusChips({ counts, value, onChange }: { counts?: Record<ScheduleDisplayStatus, number>; value?: ScheduleDisplayStatus; onChange: (s: ScheduleDisplayStatus | null) => void }) {
  const total = counts ? Object.values(counts).reduce((s, v) => s + v, 0) : undefined;
  const chip = (key: string, label: string, count: number | undefined, active: boolean, onClick: () => void) => (
    <button
      key={key}
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground",
      )}
    >
      {label}
      {count !== undefined ? <span className={cn("tabular-nums", active ? "text-primary-foreground" : "text-muted-foreground")}>{count}</span> : null}
    </button>
  );
  return (
    <div role="group" aria-label="Filter students by status" className="flex flex-wrap gap-1.5">
      {chip("all", "All", total, !value, () => onChange(null))}
      {STUDENT_STATUS_ORDER.filter((s) => !counts || counts[s] > 0 || s === value).map((s) => chip(s, studentBadge(s).label, counts?.[s], value === s, () => onChange(s)))}
    </div>
  );
}

function DraftAudience({ assignment }: { assignment: AssignmentDto }) {
  const { batches, students } = assignment.audience;
  if (!batches.length && !students.length) return <p className="text-[13.5px] text-muted-foreground">No batches or students chosen yet.</p>;
  return (
    <dl className="grid gap-x-8 gap-y-4 text-[13.5px] sm:grid-cols-2">
      <div className="min-w-0">
        <dt className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">Batches</dt>
        <dd className="mt-0.5 break-words text-foreground">{batches.map((b) => b.name).join(", ") || "—"}</dd>
      </div>
      <div className="min-w-0">
        <dt className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">Picked one by one</dt>
        <dd className="mt-0.5 break-words text-foreground">{students.map((s) => s.name || s.email).join(", ") || "—"}</dd>
      </div>
    </dl>
  );
}
