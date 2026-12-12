"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { B2BPage, BlockedState, EmptyState, ErrorState, PageHero, SectionCard, Skeleton } from "@/components/b2b";
import { ManageSchedulesGate } from "@/components/b2b/schedule/ScheduleAccess";
import { ScheduleWizard } from "@/components/b2b/schedule/ScheduleWizard";
import { B2BApiError, scheduleApi, type AssignmentDto } from "@/lib/b2b/api";

/** Edit a draft. Published or cancelled interviews can't be edited here. */
export default function EditSchedulePage() {
  const { institutionId, assignmentId } = useParams() as { institutionId: string; assignmentId: string };
  const base = `/dashboard/institute/${institutionId}/schedules`;
  const [assignment, setAssignment] = useState<AssignmentDto | null>(null);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setAssignment(await scheduleApi.get(institutionId, assignmentId));
    } catch (e) {
      const b = e instanceof B2BApiError ? e : null;
      setError({ message: b?.message ?? "Couldn't load this interview", status: b?.status });
    }
  }, [institutionId, assignmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  const body = () => {
    if (error) {
      return (
        <SectionCard>
          {error.status === 404 ? (
            <EmptyState title="This interview doesn't exist" description="It may have been removed, or it belongs to another institute." action={<Button asChild><Link href={base}>Back to schedules</Link></Button>} />
          ) : (
            <ErrorState message={error.message} onRetry={() => void load()} />
          )}
        </SectionCard>
      );
    }
    if (!assignment) return <Skeleton className="h-[480px] w-full rounded-[18px]" />;
    if (assignment.status !== "draft") {
      return (
        <BlockedState
          tone="neutral"
          title={assignment.status === "published" ? "This interview is already published" : "This interview was cancelled"}
          description={assignment.status === "published" ? "What students get is fixed once published. You can still extend the closing time or cancel it." : "Cancelled interviews can't be changed."}
          action={
            <Button asChild variant="outline">
              <Link href={`${base}/${assignmentId}`}>Open details</Link>
            </Button>
          }
        />
      );
    }
    return <ScheduleWizard institutionId={institutionId} assignment={assignment} />;
  };

  return (
    <B2BPage
      breadcrumb={[
        { label: "Scheduled interviews", href: base },
        { label: assignment?.title || "Interview", href: `${base}/${assignmentId}` },
        { label: "Edit" },
      ]}
    >
      <PageHero eyebrow="Draft" title="Edit" accent={assignment?.title || "interview"} description="Nothing reaches students until you publish." />
      <ManageSchedulesGate institutionId={institutionId}>{body()}</ManageSchedulesGate>
    </B2BPage>
  );
}
