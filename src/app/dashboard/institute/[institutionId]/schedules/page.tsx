"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { B2BPage, ErrorState, ExportButton, PageHero, PageTabs, SectionCard, Skeleton, usePageTab } from "@/components/b2b";
import { AssignmentsTab, assignmentQuery, useAssignmentFilters } from "@/components/b2b/schedule/AssignmentsTab";
import { EarlierSchedulesTab } from "@/components/b2b/schedule/EarlierSchedulesTab";
import { fetchAllPages } from "@/components/b2b/schedule/paging";
import { useScheduleCaps } from "@/components/b2b/schedule/ScheduleAccess";
import { useScheduleOptions } from "@/components/b2b/schedule/useScheduleOptions";
import { rosterApi, scheduleApi, type AssignmentListDto, type BatchDto } from "@/lib/b2b/api";
import { monthlyQuota } from "@/lib/b2b/scheduleForm";

const TABS = ["interviews", "earlier"] as const;

/** Scheduled interviews: what the institute has assigned, with progress, plus earlier batch schedules. */
export default function InstituteSchedulesPage() {
  const { institutionId } = useParams() as { institutionId: string };
  const { caps } = useScheduleCaps();
  const [tab, setTab] = usePageTab(TABS, "interviews");
  const { filters } = useAssignmentFilters();
  const { options, error: optionsError, retry } = useScheduleOptions(institutionId);
  const [batches, setBatches] = useState<BatchDto[]>([]);
  const [summary, setSummary] = useState<AssignmentListDto["summary"] | null>(null);

  useEffect(() => {
    // Batch names for the filter only; without them the filter just lists no batches.
    fetchAllPages((page, pageSize) => rosterApi.batches(institutionId, { status: "all", page, pageSize }))
      .then(setBatches)
      .catch(() => setBatches([]));
  }, [institutionId]);

  // The Interviews tab keeps the summary fresh; on the other tab, read it once (it doesn't depend on filters).
  useEffect(() => {
    if (tab === "interviews" || summary) return;
    scheduleApi
      .list(institutionId, { pageSize: 1 })
      .then((r) => setSummary(r.summary))
      .catch(() => undefined);
  }, [tab, summary, institutionId]);

  const quota = options ? monthlyQuota(options) : null;
  const n = (v: number | undefined) => (v === undefined ? "—" : v.toLocaleString("en-IN"));

  return (
    <B2BPage>
      <PageHero
        eyebrow="Scheduled interviews"
        title="Interviews you"
        accent="schedule"
        description="Give a batch or a few students an interview to take within a window. Track who finished, who is in progress and who missed it."
        actions={
          <div className="flex flex-wrap gap-2">
            {caps.export && tab === "interviews" && options ? <ExportButton run={() => scheduleApi.exportList(institutionId, assignmentQuery(filters, options.timezone))} /> : null}
            {caps.manageSchedules ? (
              <Button asChild>
                <Link href={`/dashboard/institute/${institutionId}/schedules/new`}>
                  <Plus className="mr-2 size-4" aria-hidden />
                  Schedule interview
                </Link>
              </Button>
            ) : null}
          </div>
        }
        kpis={[
          { label: "Open now", value: n(summary?.open), definition: "Published interviews students can start right now." },
          { label: "Upcoming", value: n(summary?.upcoming), definition: "Published interviews whose window hasn't opened yet." },
          { label: "Drafts", value: n(summary?.drafts), hint: "Not sent to students" },
          {
            label: "Scheduled this month",
            value: quota ? (quota.limit == null ? n(quota.used) : `${n(quota.used)} / ${n(quota.limit)}`) : "—",
            hint: quota ? (quota.limit == null ? "No monthly limit" : `${n(quota.left ?? 0)} left`) : undefined,
            definition: "Students given a scheduled interview in this calendar month, counted in the month the window opens.",
          },
        ]}
      />
      <PageTabs
        tabs={[
          { key: "interviews", label: "Interviews" },
          { key: "earlier", label: "Earlier schedules" },
        ]}
        value={tab}
        onChange={setTab}
        label="Schedule sections"
      />
      <SectionCard bodyClassName="p-0">
        {optionsError ? (
          <div className="p-4">
            <ErrorState message={optionsError} onRetry={retry} />
          </div>
        ) : !options ? (
          <div className="p-4">
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        ) : tab === "interviews" ? (
          <AssignmentsTab institutionId={institutionId} options={options} batches={batches} canManage={caps.manageSchedules} onSummary={setSummary} />
        ) : (
          <EarlierSchedulesTab institutionId={institutionId} timeZone={options.timezone} />
        )}
      </SectionCard>
    </B2BPage>
  );
}
