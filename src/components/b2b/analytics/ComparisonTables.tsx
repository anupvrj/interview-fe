"use client";

import Link from "next/link";
import { DataTable, EmptyState, SectionCard, StatusBadge, type Column } from "@/components/b2b";
import type { AnalyticsOverviewDto } from "@/lib/b2b/api";
import { countText, rateText, scoreText } from "./display";

type BatchRow = AnalyticsOverviewDto["batches"][number];
type DepartmentRow = AnalyticsOverviewDto["departments"][number];

const num = (n: number | null, text = countText) => <span className="tabular-nums">{text(n)}</span>;
const noActivity = <EmptyState title="No activity in this period" description="Try a longer date range or fewer filters." className="py-8" />;

/** One row per batch; the name opens that batch's dashboard with the same filters. */
export function BatchComparison({ rows, base, search, actions }: { rows: BatchRow[]; base: string; search: string; actions?: React.ReactNode }) {
  const columns: Column<BatchRow>[] = [
    {
      key: "name",
      header: "Batch",
      sortValue: (r) => r.name,
      cell: (r) => (
        <span className="inline-flex flex-wrap items-center gap-2">
          <Link href={`${base}/batches/${encodeURIComponent(r.batchId)}/report${batchSearch(search)}`} className="font-semibold text-foreground hover:text-primary hover:underline">
            {r.name}
          </Link>
          {r.status === "archived" ? <StatusBadge status="archived" /> : null}
        </span>
      ),
    },
    { key: "students", header: "Students", align: "right", sortValue: (r) => r.students, cell: (r) => num(r.students) },
    { key: "participating", header: "Completed one or more", align: "right", sortValue: (r) => r.participating, cell: (r) => num(r.participating) },
    { key: "completed", header: "Interviews completed", align: "right", sortValue: (r) => r.completed, cell: (r) => num(r.completed) },
    { key: "rate", header: "Completion rate", align: "right", sortValue: (r) => r.completionRate, cell: (r) => num(r.completionRate, rateText) },
    { key: "avg", header: "Average score", align: "right", sortValue: (r) => r.averageScore, cell: (r) => num(r.averageScore, scoreText) },
  ];
  return (
    <SectionCard eyebrow="Batches" title="Batch comparison" description="Completion rate counts scheduled interviews whose window has closed." actions={actions}>
      <DataTable rows={rows} columns={columns} rowKey={(r) => r.batchId} caption="Batch comparison" empty={noActivity} />
    </SectionCard>
  );
}

/** One row per department. */
export function DepartmentComparison({ rows, actions }: { rows: DepartmentRow[]; actions?: React.ReactNode }) {
  const columns: Column<DepartmentRow>[] = [
    { key: "department", header: "Department", sortValue: (r) => r.department, cell: (r) => <span className="font-semibold">{r.department}</span> },
    { key: "students", header: "Students", align: "right", sortValue: (r) => r.students, cell: (r) => num(r.students) },
    { key: "participating", header: "Completed one or more", align: "right", sortValue: (r) => r.participating, cell: (r) => num(r.participating) },
    { key: "completed", header: "Interviews completed", align: "right", sortValue: (r) => r.completed, cell: (r) => num(r.completed) },
    { key: "avg", header: "Average score", align: "right", sortValue: (r) => r.averageScore, cell: (r) => num(r.averageScore, scoreText) },
  ];
  return (
    <SectionCard eyebrow="Departments" title="Department comparison" actions={actions}>
      <DataTable rows={rows} columns={columns} rowKey={(r) => r.department} caption="Department comparison" empty={noActivity} />
    </SectionCard>
  );
}

/** The batch dashboard locks its batch itself, so a batch filter in the link would be redundant. */
function batchSearch(search: string): string {
  const q = new URLSearchParams(search);
  q.delete("batchId");
  const s = q.toString();
  return s ? `?${s}` : "";
}
