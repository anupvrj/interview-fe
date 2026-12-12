"use client";

import { useParams } from "next/navigation";
import { B2BPage } from "@/components/b2b";
import { RubricList } from "@/components/b2b/rubrics/RubricList";
import { useRubricTypeLabels } from "@/components/b2b/rubrics/useRubricTypeLabels";
import { useScheduleCaps } from "@/components/b2b/schedule/ScheduleAccess";

/** Scoring rubrics the institute can attach to scheduled AI interviews. */
export default function InstituteRubricsPage() {
  const { institutionId } = useParams() as { institutionId: string };
  const { caps } = useScheduleCaps();
  const typeLabels = useRubricTypeLabels(institutionId);
  return (
    <B2BPage breadcrumb={[{ label: "Scheduled interviews", href: `/dashboard/institute/${institutionId}/schedules` }, { label: "Rubrics" }]}>
      <RubricList institutionId={institutionId} canManage={caps.manageRubrics} typeLabels={typeLabels} />
    </B2BPage>
  );
}
