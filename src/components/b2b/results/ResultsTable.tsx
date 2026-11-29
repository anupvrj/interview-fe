import Link from "next/link";
import { Users } from "lucide-react";
import { DataTable, EmptyState, StatusBadge, type Column } from "@/components/b2b";
import { STUDENT_STATUS_ORDER, studentBadge } from "@/components/b2b/schedule/display";
import type { AssignmentResultsDto } from "@/lib/b2b/api";
import { assessmentBadge, passedBadge, scoreText, studentResultHref } from "./display";

type Row = AssignmentResultsDto["rows"][number];

/** One row per student with their scores; finished students link to their result page. */
export function ResultsTable({ rows, base, assignmentId, title, hasRubric }: { rows: Row[]; base: string; assignmentId: string; title: string; hasRubric: boolean }) {
  const columns: Column<Row>[] = [
    {
      key: "name",
      header: "Student",
      cell: (r) => {
        const name = r.name || r.email || "Student";
        return (
          <div className="min-w-0">
            {r.completedAt ? (
              <Link href={studentResultHref(base, assignmentId, r.clerkId)} className="font-semibold text-foreground hover:text-primary hover:underline">
                {name}
              </Link>
            ) : (
              <span className="font-semibold text-foreground">{name}</span>
            )}
            {r.name && r.email ? <p className="truncate text-[12.5px] text-muted-foreground">{r.email}</p> : null}
          </div>
        );
      },
      sortValue: (r) => (r.name || r.email || "").toLowerCase(),
    },
    { key: "batch", header: "Batch", cell: (r) => <span className="text-[13px] text-muted-foreground">{r.batchName ?? "Picked one by one"}</span>, sortValue: (r) => r.batchName ?? "" },
    {
      key: "status",
      header: "Status",
      cell: (r) => {
        const b = studentBadge(r.displayStatus);
        return <StatusBadge status={b.status} label={b.label} />;
      },
      sortValue: (r) => STUDENT_STATUS_ORDER.indexOf(r.displayStatus),
    },
    { key: "report", header: "Report score", align: "right", cell: (r) => <span className="tabular-nums">{scoreText(r.reportScore)}</span>, sortValue: (r) => r.reportScore },
    ...(hasRubric
      ? [{ key: "overall", header: "Rubric score", align: "right", cell: (r) => <span className="tabular-nums">{scoreText(r.overall)}</span>, sortValue: (r) => r.overall } satisfies Column<Row>]
      : []),
    {
      key: "passed",
      header: "Passed",
      cell: (r) => {
        const b = passedBadge(r.passed);
        return b ? <StatusBadge status={b.status} label={b.label} /> : <span className="text-muted-foreground">—</span>;
      },
      sortValue: (r) => (r.passed == null ? null : Number(r.passed)),
    },
    {
      key: "missed",
      header: "Missed items",
      align: "right",
      cell: (r) => <span className="tabular-nums">{r.assessmentStatus === "complete" ? r.missedCount : "—"}</span>,
      sortValue: (r) => (r.assessmentStatus === "complete" ? r.missedCount : null),
    },
    {
      key: "assessment",
      header: "Assessment",
      cell: (r) => {
        const b = assessmentBadge(r.assessmentStatus);
        return <StatusBadge status={b.status} label={b.label} />;
      },
      sortValue: (r) => r.assessmentStatus,
    },
  ];
  return (
    <DataTable
      rows={rows}
      columns={columns}
      rowKey={(r) => r.clerkId}
      caption={`Results for ${title}`}
      pageSize={25}
      empty={<EmptyState icon={Users} title="No students" />}
    />
  );
}
