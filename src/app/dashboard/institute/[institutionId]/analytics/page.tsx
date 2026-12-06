"use client";

import { useParams } from "next/navigation";
import { B2BPage, PageHero } from "@/components/b2b";
import { AnalyticsDashboard } from "@/components/b2b/analytics/AnalyticsDashboard";

/** Institute analytics: one set of filters for every number, chart, table, drill-down and export. */
export default function InstituteAnalyticsPage() {
  const { institutionId } = useParams() as { institutionId: string };
  return (
    <B2BPage>
      <PageHero
        eyebrow="Analytics"
        title="How your students"
        accent="are doing"
        description="Interviews, scores, resumes and toppers for your institute. Select any number to see the students or interviews behind it."
      />
      <AnalyticsDashboard institutionId={institutionId} />
    </B2BPage>
  );
}
