"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BlockedState, Skeleton } from "@/components/b2b/states";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { instituteCaps, type InstituteCaps } from "@/lib/b2b/caps";

/** The viewer's institute capabilities, and whether the profile has loaded yet. */
export function useScheduleCaps(): { caps: InstituteCaps; ready: boolean } {
  const role = useActiveRole();
  return { caps: instituteCaps(role?.profile), ready: !!role?.ready };
}

/** Renders children only for staff who may create and change schedules. */
export function ManageSchedulesGate({ institutionId, children }: { institutionId: string; children: React.ReactNode }) {
  const { caps, ready } = useScheduleCaps();
  if (!ready) return <Skeleton className="h-[480px] w-full rounded-[18px]" />;
  if (!caps.manageSchedules) {
    return (
      <BlockedState
        tone="neutral"
        title="You can view scheduled interviews, but not create or change them"
        who="Ask your institute admin or interview manager."
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/institute/${institutionId}/schedules`}>Back to schedules</Link>
          </Button>
        }
      />
    );
  }
  return <>{children}</>;
}
