"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { EmptyState, ErrorState, ExportButton, KpiStrip, SectionCard, Skeleton, type Kpi } from "@/components/b2b";
import { useScheduleCaps } from "@/components/b2b/schedule/ScheduleAccess";
import { B2BApiError, resultsApi, type AssignmentResultsDto } from "@/lib/b2b/api";
import { CriteriaAverages } from "./CriteriaAverages";
import { MissedMost } from "./MissedMost";
import { ResultsTable } from "./ResultsTable";
import { scoreText } from "./display";

const n = (v: number) => v.toLocaleString("en-IN");

function resultKpis({ assignment, summary }: AssignmentResultsDto): Kpi[] {
  const rubric = !!assignment.rubric;
  return [
    { label: "Completed", value: `${n(summary.completed)} / ${n(summary.recipients)}`, definition: "Students who finished, out of everyone it was sent to." },
    { label: "Assessed", value: n(summary.assessed), definition: "Finished interviews whose institute assessment is ready." },
    rubric
      ? { label: "Average rubric score", value: scoreText(summary.averageOverall), definition: "Mean rubric score of assessed students, out of 100." }
      : { label: "Average score", value: scoreText(summary.averageReportScore), definition: "Mean report score of finished students, out of 100." },
    {
      label: "Pass rate",
      value: summary.passRate == null ? "—" : `${summary.passRate}%`,
      hint: assignment.passingScore == null ? "No passing score set" : `Passing score ${assignment.passingScore}`,
    },
  ];
}

/** Admin-only results of one published interview: scores, what was missed, and each student. */
export function AssignmentResults({ institutionId, assignmentId, title }: { institutionId: string; assignmentId: string; title: string }) {
  const { caps } = useScheduleCaps();
  const base = `/dashboard/institute/${institutionId}`;
  const [data, setData] = useState<AssignmentResultsDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await resultsApi.results(institutionId, assignmentId));
    } catch (e) {
      setError(e instanceof B2BApiError ? e.message : "Couldn't load the results");
    }
  }, [institutionId, assignmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  const exports = caps.export ? (
    <>
      <ExportButton label="Export results" run={() => resultsApi.exportResults(institutionId, assignmentId)} />
      <ExportButton label="Export coverage" run={() => resultsApi.exportCoverage(institutionId, assignmentId)} />
    </>
  ) : null;
  const card = (body: React.ReactNode, withExports = false) => (
    <SectionCard title="Results" description="Only staff see these. Students see their own report, not this assessment." actions={withExports ? exports : undefined} bodyClassName="space-y-6">
      {body}
    </SectionCard>
  );

  if (error) return card(<ErrorState message={error} onRetry={() => void load()} />);
  if (!data) {
    return card(
      <div aria-busy="true" aria-label="Loading results" className="space-y-3">
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>,
    );
  }
  if (!data.summary.completed) {
    return card(<EmptyState icon={ClipboardCheck} title="No one has finished this interview yet" description="Results show here as students complete it." />);
  }

  const { assignment, summary, rows } = data;
  const pending = rows.filter((r) => r.assessmentStatus === "pending").length;
  const failed = rows.filter((r) => r.assessmentStatus === "failed").length;
  return card(
    <>
      <KpiStrip kpis={resultKpis(data)} className="rounded-xl border border-border" />
      {!assignment.rubric ? <p className="-mt-3 text-[12.5px] text-muted-foreground">No rubric was set for this interview, so scores are the report score.</p> : null}
      {pending || failed ? (
        <p role="status" className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-[13px] text-muted-foreground">
          {pending ? `${n(pending)} ${pending === 1 ? "assessment is" : "assessments are"} still being prepared. Check back in a few minutes. ` : ""}
          {failed ? `${n(failed)} ${failed === 1 ? "assessment" : "assessments"} failed; open the student to try again.` : ""}
        </p>
      ) : null}
      {assignment.rubric ? <CriteriaAverages criteria={summary.criteria} /> : null}
      <MissedMost summary={summary} />
      <div className="min-w-0">
        <h3 className="mb-3 text-[15px] font-semibold text-foreground">Students</h3>
        <ResultsTable rows={rows} base={base} assignmentId={assignmentId} title={title} hasRubric={!!assignment.rubric} />
      </div>
    </>,
    true,
  );
}
