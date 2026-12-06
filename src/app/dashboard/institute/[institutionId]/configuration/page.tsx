"use client";

import { useParams } from "next/navigation";
import { B2BPage, PageHero } from "@/components/b2b";
import { ConfigurationForm } from "@/components/b2b/config/ConfigurationForm";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";

/** Configuration (was "Practice rules"): self-practice and limits inside the plan, resume builder, what students see. */
export default function InstituteConfigurationPage() {
  const { institutionId } = useParams() as { institutionId: string };
  const profile = useActiveRole()?.profile;
  const isHead = profile?.accessRole === "institution_admin" || profile?.accessRole === "super_admin";
  return (
    <B2BPage>
      <PageHero
        eyebrow="Manage"
        title="Configuration"
        accent="& limits"
        description="Choose what students can practise on their own, how often, and which tools they see. Your limits always stay inside the plan InterviewTrix set for you."
      />
      <ConfigurationForm institutionId={institutionId} canEdit={isHead} />
    </B2BPage>
  );
}
