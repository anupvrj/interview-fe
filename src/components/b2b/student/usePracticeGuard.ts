"use client";

import { useCallback, useState } from "react";
import { practiceBlockFrom, type InterviewTypeKey } from "@/lib/b2b/api";
import { useInvalidatePracticeLimits, usePracticeLimitsQuery } from "@/hooks/queries/usePracticeLimitsQuery";
import { practiceNoticeForType, practiceNoticeFromRefusal, type PracticeNotice } from "./practiceDisplay";

/** A 403 refusal, kept only until the allowance is fetched again (`seenAt` = the data it was judged against). */
type Refusal = { key: InterviewTypeKey; notice: PracticeNotice; seenAt: number };

/**
 * Self-practice check for a start page. `notice` is set when the institute workspace blocks this type
 * (from the allowance, or from a 403 the server sent since the allowance was last fetched). Always
 * null in the personal workspace. `loaded` is false while the first fetch of the allowance is running.
 */
export function usePracticeGuard(typeKey: InterviewTypeKey) {
  const { data, dataUpdatedAt, isFetched, fetchStatus } = usePracticeLimitsQuery();
  const refreshAllowance = useInvalidatePracticeLimits();
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const liveRefusal = refusal && refusal.key === typeKey && refusal.seenAt === dataUpdatedAt ? refusal.notice : null;
  const notice = liveRefusal ?? practiceNoticeForType(data, typeKey);

  /** Shows the notice when `err` is a self-practice refusal. Returns true when it was one. */
  const handleRefusal = useCallback(
    (err: unknown): boolean => {
      const block = practiceBlockFrom(err);
      if (!block) return false;
      setRefusal({ key: typeKey, notice: practiceNoticeFromRefusal(block, typeKey, data), seenAt: dataUpdatedAt });
      void refreshAllowance();
      return true;
    },
    [typeKey, data, dataUpdatedAt, refreshAllowance],
  );

  return { notice, loaded: isFetched || fetchStatus === "idle", data, timeZone: data?.timezone, handleRefusal, refreshAllowance };
}
