"use client";

import { useParams } from "next/navigation";
import { StudentProfile } from "@/components/b2b/student-profile/StudentProfile";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { instituteCaps } from "@/lib/b2b/caps";

/** Staff page for one student: institute activity only. */
export default function StudentProfilePage() {
  const { institutionId, clerkId } = useParams() as { institutionId: string; clerkId: string };
  const caps = instituteCaps(useActiveRole()?.profile);
  return <StudentProfile institutionId={institutionId} clerkId={decodeURIComponent(clerkId)} canExport={caps.export} />;
}
