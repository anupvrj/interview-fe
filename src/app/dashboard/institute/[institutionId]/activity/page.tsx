"use client";

import { useParams } from "next/navigation";
import { B2BPage, BlockedState, PageHero } from "@/components/b2b";
import { ActivityLog } from "@/components/b2b/activity/ActivityLog";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";

export default function InstituteActivityPage() {
  const { institutionId } = useParams() as { institutionId: string };
  const profile = useActiveRole()?.profile;
  const isHead = profile?.accessRole === "institution_admin" || profile?.accessRole === "super_admin";
  return (
    <B2BPage>
      <PageHero eyebrow="Manage" title="Activity" accent="log" description="Every change your team makes — limits, invites, batches, schedules and exports — with who did it and what changed." />
      {isHead ? <ActivityLog institutionId={institutionId} /> : <BlockedState title="Only the placement head can see the activity log" who="Ask your placement head if you need to check a change." />}
    </B2BPage>
  );
}
