"use client";

import { useParams } from "next/navigation";
import { B2BPage, BlockedState, PageHero } from "@/components/b2b";
import { TeamManager } from "@/components/b2b/team/TeamManager";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";

export default function InstituteTeamPage() {
  const { institutionId } = useParams() as { institutionId: string };
  const profile = useActiveRole()?.profile;
  const isHead = profile?.accessRole === "institution_admin" || profile?.accessRole === "super_admin";
  return (
    <B2BPage>
      <PageHero eyebrow="Manage" title="Your" accent="team" description="Invite placement staff, choose what each person can do, and limit coordinators to the batches they run." />
      {isHead ? (
        <TeamManager institutionId={institutionId} myClerkId={profile?.clerkId ?? null} />
      ) : (
        <BlockedState title="Only the placement head manages the team" who="Ask your placement head to add or remove staff." />
      )}
    </B2BPage>
  );
}
