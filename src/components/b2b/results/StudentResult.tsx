"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Clock, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { B2BPage, EmptyState, ErrorState, PageHero, SectionCard, Skeleton, StatusBadge, type Kpi } from "@/components/b2b";
import { useScheduleCaps } from "@/components/b2b/schedule/ScheduleAccess";
import { useScheduleOptions } from "@/components/b2b/schedule/useScheduleOptions";
import { B2BApiError, resultsApi, scheduleApi, type AssignmentDto, type InstitutionAssessment, type StudentAssessmentDto } from "@/lib/b2b/api";
import { formatInZone } from "@/lib/b2b/scheduleForm";
import { CoverageList, CriterionScores, StatusGuide, questionItems, topicItems } from "./AssessmentDetail";
import { RegenerateButton } from "./RegenerateButton";
import { NOT_ASSESSABLE_TEXT, passedBadge, scoreText } from "./display";

type Props = { institutionId: string; assignmentId: string; clerkId: string };

/** Whether the backend assesses this interview at all (a rubric, or at least one topic or question). Null while unknown. */
export function isAssessable(a: AssignmentDto | null): boolean | null {
  if (!a) return null;
  const content = a.snapshot ?? a;
  return !!a.rubric || !!content.topics?.length || !!content.questions?.length;
}

function studentKpis(d: StudentAssessmentDto, a: InstitutionAssessment | null): Kpi[] {
  const done = a?.status === "complete" ? a : null;
  return [
    { label: "Report score", value: scoreText(d.reportScore), definition: "The score on the student's own interview report." },
    { label: "Rubric score", value: done?.rubric ? scoreText(done.overall) : "—", definition: "Weighted mean of the scored rubric criteria, out of 100." },
    { label: "Passing score", value: done?.passingScore == null ? "—" : String(done.passingScore) },
    { label: "Missed items", value: done ? String(done.missed.requiredNotAsked + done.missed.notCovered) : "—", definition: "Required questions not asked plus topics and questions the student didn't cover." },
  ];
}

/** One student's admin-only assessment for a scheduled interview. */
export function StudentResult({ institutionId, assignmentId, clerkId }: Props) {
  const { caps } = useScheduleCaps();
  const assignmentHref = `/dashboard/institute/${institutionId}/schedules/${encodeURIComponent(assignmentId)}`;
  // Only for showing dates in the institute timezone; the browser's zone is used until (or unless) it loads.
  const { options } = useScheduleOptions(institutionId);
  const [data, setData] = useState<StudentAssessmentDto | null>(null);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [assignment, setAssignment] = useState<AssignmentDto | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await resultsApi.student(institutionId, assignmentId, clerkId));
    } catch (e) {
      const b = e instanceof B2BApiError ? e : null;
      setError({ message: b?.message ?? "Couldn't load this result", status: b?.status });
    }
  }, [institutionId, assignmentId, clerkId]);

  useEffect(() => {
    void load();
  }, [load]);
  // For the breadcrumb and whether an assessment exists at all; the page works without it.
  useEffect(() => {
    scheduleApi.get(institutionId, assignmentId).then(setAssignment, () => undefined);
  }, [institutionId, assignmentId]);

  const title = assignment?.title ?? null;
  const name = data ? data.student.name || data.student.email || "Student" : "…";
  const breadcrumb = [
    { label: "Scheduled interviews", href: `/dashboard/institute/${institutionId}/schedules` },
    { label: title ?? "Interview", href: assignmentHref },
    { label: name },
  ];
  const back = (
    <Button asChild variant="outline">
      <Link href={assignmentHref}>Back to the interview</Link>
    </Button>
  );

  if (error) {
    const missing = error.status === 404 || error.status === 403;
    return (
      <B2BPage breadcrumb={breadcrumb}>
        <SectionCard>
          {missing ? (
            <EmptyState icon={UserX} title="This result isn't available" description="The student may not be in this interview, or it belongs to another institute." action={back} />
          ) : (
            <ErrorState message={error.message} onRetry={() => void load()} />
          )}
        </SectionCard>
      </B2BPage>
    );
  }
  if (!data) {
    return (
      <B2BPage breadcrumb={breadcrumb}>
        <Skeleton className="h-48 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </B2BPage>
    );
  }

  const a = data.assessment;
  const passed = a?.status === "complete" ? passedBadge(a.passed) : null;
  const assessable = isAssessable(assignment);
  const canRegenerate = caps.manageSchedules && !!data.reportId && assessable !== false && (!a || a.status === "failed");
  const regenerate = canRegenerate ? <RegenerateButton institutionId={institutionId} assignmentId={assignmentId} clerkId={clerkId} onDone={() => void load()} /> : null;

  return (
    <B2BPage breadcrumb={breadcrumb}>
      <PageHero
        eyebrow={title ? `Result · ${title}` : "Result"}
        title={name}
        description={
          <>
            {passed ? (
              <span className="mr-2 align-middle">
                <StatusBadge status={passed.status} label={passed.label} />
              </span>
            ) : null}
            {data.completedAt ? `Completed ${formatInZone(data.completedAt, options?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone, true)}.` : "Not completed yet."}
            {data.student.name && data.student.email ? <span className="block">{data.student.email}</span> : null}
          </>
        }
        kpis={studentKpis(data, a)}
      />
      <AssessmentBody data={data} assessable={assessable} regenerate={regenerate} back={back} />
    </B2BPage>
  );
}

function AssessmentBody({ data, assessable, regenerate, back }: { data: StudentAssessmentDto; assessable: boolean | null; regenerate: React.ReactNode; back: React.ReactNode }) {
  const a = data.assessment;
  if (!data.reportId) {
    return (
      <SectionCard>
        <EmptyState icon={Clock} title="No report yet" description="The student hasn't finished this interview, or their report is still being written." action={back} />
      </SectionCard>
    );
  }
  if (!a && assessable === false) {
    return (
      <SectionCard title="No institute assessment">
        <p className="text-[13.5px] text-muted-foreground">{NOT_ASSESSABLE_TEXT}</p>
      </SectionCard>
    );
  }
  if (!a) {
    return (
      <SectionCard title="Assessment pending" description="The report is ready; the institute assessment hasn't been made yet. It usually appears within a few minutes.">
        {regenerate}
      </SectionCard>
    );
  }
  if (a.status === "failed") {
    return (
      <SectionCard title="The assessment failed">
        <p role="alert" className="text-[13.5px] text-muted-foreground">
          {a.error || "Something went wrong while assessing this interview."}
        </p>
        {regenerate ? <div className="mt-4">{regenerate}</div> : null}
      </SectionCard>
    );
  }
  return (
    <>
      {a.criteria.length ? (
        <SectionCard title="Rubric criteria" description={a.rubric ? `${a.rubric.name} (version ${a.rubric.version}). Scores are out of 100 and backed by quotes from the transcript.` : undefined}>
          <CriterionScores criteria={a.criteria} />
        </SectionCard>
      ) : (
        <p className="text-[12.5px] text-muted-foreground">No rubric was set for this interview, so the score shown is the report score.</p>
      )}
      {a.questions.length ? (
        <SectionCard title="Questions">
          <CoverageList items={questionItems(a.questions)} />
        </SectionCard>
      ) : null}
      {a.topics.length ? (
        <SectionCard title="Topics">
          <CoverageList items={topicItems(a.topics)} />
        </SectionCard>
      ) : null}
      <SectionCard title="What the statuses mean">
        <StatusGuide />
      </SectionCard>
    </>
  );
}
