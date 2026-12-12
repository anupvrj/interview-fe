"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { History } from "lucide-react";
import { DataTable, type Column } from "@/components/b2b/DataTable";
import { EmptyState } from "@/components/b2b/states";
import { adminApi } from "@/lib/api";
import { scheduleApi } from "@/lib/b2b/api";
import { apiErrorMessage } from "@/lib/api-errors";
import { instituteScheduleRoundLabel } from "@/lib/institute-schedule-round";
import { formatInZone } from "@/lib/b2b/scheduleForm";
import { withoutAssignmentRuns } from "./display";
import { fetchAllPages } from "./paging";

type Run = Awaited<ReturnType<typeof adminApi.listInstitutionBatchScheduleRuns>>["runs"][number];

/** "Earlier schedules" tab: batch runs made before scheduled interviews existed, read-only, linking to their run pages. */
export function EarlierSchedulesTab({ institutionId, timeZone }: { institutionId: string; timeZone: string }) {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = `/dashboard/institute/${institutionId}`;

  const load = useCallback(async () => {
    setError(null);
    try {
      // Rows made by scheduled interviews are listed on the Interviews tab, so leave them out here.
      const [{ runs: rows }, assignments] = await Promise.all([
        adminApi.listInstitutionBatchScheduleRuns(institutionId),
        fetchAllPages((page, pageSize) => scheduleApi.list(institutionId, { status: "all", page, pageSize })),
      ]);
      setRuns(withoutAssignmentRuns(Array.isArray(rows) ? rows : [], assignments.map((a) => a.id)));
    } catch (e) {
      setError(apiErrorMessage(e, "Couldn't load earlier schedules"));
    }
  }, [institutionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const href = (r: Run) => `${base}/batches/${r.batchId}/runs/${encodeURIComponent(r.runId)}`;
  const columns: Column<Run>[] = [
    {
      key: "role",
      header: "Interview",
      cell: (r) => (
        <div className="min-w-0">
          <Link href={href(r)} className="font-semibold text-foreground hover:text-primary hover:underline">
            {r.role || "Interview"}
          </Link>
          <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">{instituteScheduleRoundLabel(r.roundType)}</p>
        </div>
      ),
      sortValue: (r) => (r.role || "").toLowerCase(),
    },
    { key: "batch", header: "Batch", cell: (r) => <span className="text-[13px]">{r.batchName}</span>, sortValue: (r) => r.batchName },
    { key: "when", header: "Scheduled for", cell: (r) => <span className="text-[13px] text-muted-foreground">{formatInZone(r.scheduledAt, timeZone, true)}</span>, sortValue: (r) => r.scheduledAt },
    {
      key: "students",
      header: "Students",
      align: "right",
      cell: (r) => (
        <span className="tabular-nums">
          {r.candidateCount}
          {r.pendingCount ? <span className="block text-[11.5px] text-muted-foreground">{r.pendingCount} not started</span> : null}
        </span>
      ),
      sortValue: (r) => r.candidateCount,
    },
  ];

  return (
    <div className="p-4">
      <p className="mb-3 text-[13px] text-muted-foreground">Batch schedules made with the earlier tool. They keep working; open one to see its students.</p>
      <DataTable
        rows={runs ?? []}
        columns={columns}
        rowKey={(r) => `${r.batchId}:${r.runId}`}
        loading={!runs && !error}
        error={error}
        onRetry={() => void load()}
        caption="Earlier schedules"
        pageSize={25}
        empty={<EmptyState icon={History} title="No earlier schedules" description="Interviews you schedule now appear on the Interviews tab." />}
      />
    </div>
  );
}
