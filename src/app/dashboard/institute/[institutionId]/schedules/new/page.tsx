"use client";

import { useParams } from "next/navigation";
import { B2BPage, PageHero } from "@/components/b2b";
import { ManageSchedulesGate } from "@/components/b2b/schedule/ScheduleAccess";
import { ScheduleWizard } from "@/components/b2b/schedule/ScheduleWizard";

/** Schedule a new interview for batches or students. */
export default function NewSchedulePage() {
  const { institutionId } = useParams() as { institutionId: string };
  const base = `/dashboard/institute/${institutionId}/schedules`;
  return (
    <B2BPage breadcrumb={[{ label: "Scheduled interviews", href: base }, { label: "New" }]}>
      <PageHero
        eyebrow="Schedule"
        title="Schedule an"
        accent="interview"
        description="Pick the type and window, choose who gets it, and tell the interviewer what to cover. Save a draft any time; nothing reaches students until you publish."
      />
      <ManageSchedulesGate institutionId={institutionId}>
        <ScheduleWizard institutionId={institutionId} />
      </ManageSchedulesGate>
    </B2BPage>
  );
}
