"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CalendarClock, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { B2BPage, EmptyState, ErrorState, PageHero, SectionCard, Skeleton, StatusBadge } from "@/components/b2b";
import { AnalyticsDashboard } from "@/components/b2b/analytics/AnalyticsDashboard";
import { B2BApiError, rosterApi, type BatchDto } from "@/lib/b2b/api";

/** Batch analytics: the institute dashboard locked to one batch. */
export default function BatchAnalyticsPage() {
  const { institutionId, batchId } = useParams() as { institutionId: string; batchId: string };
  const base = `/dashboard/institute/${institutionId}`;
  const batchHref = `${base}/batches/${batchId}`;
  const [batch, setBatch] = useState<BatchDto | null>(null);
  const [error, setError] = useState<B2BApiError | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setBatch(await rosterApi.batch(institutionId, batchId));
    } catch (e) {
      setError(e instanceof B2BApiError ? e : new B2BApiError("Couldn't load the batch"));
    }
  }, [institutionId, batchId]);

  useEffect(() => {
    void load();
  }, [load]);

  const crumbs = [{ label: "Batches", href: `${base}/batches` }, { label: batch?.name ?? "Batch", href: batchHref }, { label: "Analytics" }];

  if (error) {
    return (
      <B2BPage breadcrumb={crumbs}>
        <SectionCard>
          {error.status === 404 ? (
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
            <ErrorState message={error.message} onRetry={() => void load()} />
          )}
        </SectionCard>
      </B2BPage>
    );
  }

  return (
    <B2BPage breadcrumb={crumbs}>
      {batch ? (
        <PageHero
          eyebrow={batch.code ? `Batch analytics · ${batch.code}` : "Batch analytics"}
          title={batch.name}
          description={
            <>
              Interviews, scores, resumes and toppers for students in this batch.
              {batch.status === "archived" ? (
                <span className="ml-2 align-middle">
                  <StatusBadge status="archived" />
                </span>
              ) : null}
            </>
          }
          actions={
            <>
              <Button asChild variant="outline">
                <Link href={batchHref}>
                  <Users className="mr-2 size-4" aria-hidden /> Students
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={`${batchHref}/rounds`}>
                  <CalendarClock className="mr-2 size-4" aria-hidden /> Interviews
                </Link>
              </Button>
            </>
          }
        />
      ) : (
        <Skeleton className="h-[200px] w-full rounded-[22px]" />
      )}
      <AnalyticsDashboard institutionId={institutionId} lockedBatchId={batchId} />
    </B2BPage>
  );
}
