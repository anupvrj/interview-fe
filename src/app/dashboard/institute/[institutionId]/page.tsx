"use client";

import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { canAccessInstituteNav } from "@/lib/institute-access";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, BarChart3, CalendarCheck, FileText, Layers, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { B2BPage, ErrorState, FreshnessNote, KpiStrip, PageHero, SectionCard, Skeleton, type Kpi } from "@/components/b2b";
import { ActivityTrend, AverageScoreTrend } from "@/components/b2b/analytics/charts";
import { countText, drillHref, drillSearch, numText, rateText } from "@/components/b2b/analytics/display";
import { useLoad } from "@/components/b2b/analytics/useLoad";
import { InstituteAdminHubCards } from "@/components/institute/InstituteAdminHubCards";
import { NeedsAttention } from "@/components/b2b/NeedsAttention";
import { analyticsApi, instituteApi } from "@/lib/b2b/api";

/**
 * Institute home: who the institute is, shortcuts, and the last 30 days from the analytics engine
 * (the same numbers as the analytics page's default view; each opens its records).
 */
export default function InstituteOverviewPage() {
  const { institutionId } = useParams() as { institutionId: string };
  const base = `/dashboard/institute/${institutionId}`;
  const [identity, setIdentity] = useState<{ name: string; domain: string | null; contactEmail: string | null } | null>(null);
  const overview = useLoad(() => analyticsApi.overview(institutionId), institutionId);
  // Only link to pages this role can open (read-only faculty don't get Batches or Schedules).
  const role = useActiveRole();
  const canOpen = (segment: "batches" | "schedules") => canAccessInstituteNav(role?.profile?.accessRole, segment);
  const data = overview.data;

  // Name, domain and contact email come from the institute's own policy (the same endpoint the layout reads).
  useEffect(() => {
    let off = false;
    const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
    instituteApi
      .policy(institutionId)
      .then(({ institution: inst }) => {
        if (!off) setIdentity({ name: text(inst.name) ?? "Your institute", domain: text(inst.domain), contactEmail: text(inst.contactEmail) });
      })
      .catch(() => !off && setIdentity({ name: "Your institute", domain: null, contactEmail: null }));
    return () => {
      off = true;
    };
  }, [institutionId]);

  const analyticsLink = (
    <Button asChild>
      <Link href={`${base}/analytics`}>
        <BarChart3 className="mr-2 size-4" aria-hidden /> Open analytics
      </Link>
    </Button>
  );

  // Links pin the days the server used, so the records list counts exactly these 30 days.
  const search = data ? drillSearch("", data.filters) : "";
  const heroKpis: Kpi[] | undefined = data
    ? [
        { label: "Students", value: countText(data.adoption.students), hint: `${countText(data.adoption.seats.available)} seats free`, href: `${base}/candidates`, icon: Users, accent: "emerald" },
        { label: "Active batches", value: countText(data.adoption.activeBatches.count), hint: data.adoption.activeBatches.limit != null ? `of ${data.adoption.activeBatches.limit} allowed` : undefined, href: canOpen("batches") ? `${base}/batches` : undefined, icon: Layers, accent: "violet" },
        { label: "Interview Completed", value: numText(data.interviews.completed), hint: "Last 30 days", href: drillHref(base, data.interviews.completed, search), icon: CalendarCheck, accent: "sky" },
        // Average score lives on the batch view, where it's clear which cohort it's for; the
        // institute-wide average isn't meaningful here.
        { label: "Resumes created", value: numText(data.resumes.created), hint: "Last 30 days", href: drillHref(base, data.resumes.created, search), icon: FileText, accent: "amber" },
      ]
    : undefined;

  const scheduleKpis: Kpi[] = data
    ? [
        { label: "Scheduled", value: numText(data.interviews.scheduled), href: drillHref(base, data.interviews.scheduled, search) },
        { label: "Missed", value: numText(data.interviews.missed), href: drillHref(base, data.interviews.missed, search) },
        { label: "Completion rate", value: rateText(data.interviews.completionRate), hint: "Of windows that closed" },
        { label: "Self-practice", value: numText(data.interviews.selfPractice), href: drillHref(base, data.interviews.selfPractice, search) },
      ]
    : [];

  return (
    <B2BPage>
      {identity ? (
        <PageHero
          eyebrow="Institute"
          title={identity.name}
          description={
            <>
              {identity.domain || identity.contactEmail ? (
                <span className="mb-1 block text-foreground/80">{[identity.domain, identity.contactEmail].filter(Boolean).join(" · ")}</span>
              ) : null}
              Run your cohort from one place: add students, organise batches, schedule interviews and follow how everyone is doing.
            </>
          }
          actions={analyticsLink}
          kpis={heroKpis}
        />
      ) : (
        <Skeleton className="h-[260px] w-full rounded-[22px]" />
      )}

      <NeedsAttention
        institutionId={institutionId}
        data={data ?? null}
        isHead={role?.profile?.accessRole === "institution_admin" || role?.profile?.accessRole === "super_admin"}
        canSchedules={canOpen("schedules")}
      />

      <InstituteAdminHubCards institutionId={institutionId} />

      {overview.error ? (
        <SectionCard>
          <ErrorState message={overview.error.message} onRetry={overview.retry} />
        </SectionCard>
      ) : !data ? (
        <div className="space-y-5" aria-busy="true" aria-label="Loading activity">
          <Skeleton className="h-[160px] w-full rounded-[18px]" />
          <div className="grid gap-5 lg:grid-cols-3">
            <Skeleton className="h-[340px] rounded-[18px] lg:col-span-2" />
            <Skeleton className="h-[340px] rounded-[18px]" />
          </div>
        </div>
      ) : (
        <>
          <SectionCard
            eyebrow="Last 30 days"
            title="Scheduled interviews"
            actions={
              canOpen("schedules") ? (
                <Button asChild variant="outline">
                  <Link href={`${base}/schedules`}>
                    View all schedules <ArrowRight className="ml-1 size-4" aria-hidden />
                  </Link>
                </Button>
              ) : undefined
            }
            bodyClassName="p-0 md:p-0 pt-0 md:pt-0"
          >
            <KpiStrip kpis={scheduleKpis} className="border-t border-border" />
            <div className="border-t border-border px-5 py-3 md:px-6">
              <FreshnessNote generatedAt={data.generatedAt} tz={data.timezone} />
            </div>
          </SectionCard>
          <div className="grid gap-5 lg:grid-cols-3 lg:gap-6">
            <div className="min-w-0 lg:col-span-2">
              <ActivityTrend data={data} />
            </div>
            <AverageScoreTrend data={data} />
          </div>
        </>
      )}
    </B2BPage>
  );
}
