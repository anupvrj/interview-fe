"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/nextjs";
import { practiceApi } from "@/lib/b2b/api";

export const PRACTICE_LIMITS_QUERY_KEY = ["b2b", "practice"] as const;

/**
 * Self-practice allowance for the current workspace. The workspace (personal or institute) is
 * sent by the API client from the ix_ctx cookie; in the personal workspace `types` is empty.
 */
export function usePracticeLimitsQuery() {
  const { user } = useUser();
  return useQuery({
    queryKey: PRACTICE_LIMITS_QUERY_KEY,
    queryFn: practiceApi.mine,
    enabled: Boolean(user?.id),
    staleTime: 30_000,
  });
}

/** Refetch the allowance, e.g. after a practice session starts or the server refuses one. */
export function useInvalidatePracticeLimits() {
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: PRACTICE_LIMITS_QUERY_KEY }), [queryClient]);
}
