"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { B2BPage } from "@/components/b2b";
import { RubricDetail } from "@/components/b2b/rubrics/RubricDetail";
import { rubricsHref } from "@/components/b2b/rubrics/RubricNav";
import { useRubricTypeLabels } from "@/components/b2b/rubrics/useRubricTypeLabels";
import { useScheduleCaps } from "@/components/b2b/schedule/ScheduleAccess";

/** One rubric: edit (saves a new version), version history, or a read-only view. */
export default function RubricPage() {
  const { institutionId, familyId } = useParams() as { institutionId: string; familyId: string };
  const { caps, ready } = useScheduleCaps();
  const typeLabels = useRubricTypeLabels(institutionId);
  const [name, setName] = useState<string | null>(null);
  return (
    <B2BPage
      breadcrumb={[
        { label: "Scheduled interviews", href: `/dashboard/institute/${institutionId}/schedules` },
        { label: "Rubrics", href: rubricsHref(institutionId) },
        { label: name ?? "Rubric" },
      ]}
    >
      <RubricDetail institutionId={institutionId} familyId={familyId} canManage={ready && caps.manageRubrics} typeLabels={typeLabels} onLoaded={setName} />
    </B2BPage>
  );
}
