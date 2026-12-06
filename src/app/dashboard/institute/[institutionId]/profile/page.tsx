"use client";

import { useParams } from "next/navigation";
import { B2BPage, PageHero } from "@/components/b2b";
import { AdminProfile } from "@/components/b2b/profile/AdminProfile";

/** Staff profile (not the candidate profile): photo, name, job title, read-only email and role, sign-in. */
export default function InstituteStaffProfilePage() {
  const { institutionId } = useParams() as { institutionId: string };
  return (
    <B2BPage>
      <PageHero eyebrow="Your account" title="Your" accent="profile" description="How you appear to students and your team. This is your staff profile — student tools like resumes and skills are not shown here." />
      <AdminProfile institutionId={institutionId} />
    </B2BPage>
  );
}
