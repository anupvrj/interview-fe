"use client";

import { useQuery } from "@tanstack/react-query";
import { useUser } from "@clerk/nextjs";
import { resumePolicyApi } from "@/lib/b2b/api";
import { queryKeys } from "@/lib/query-keys";
import { useEntitlementsQuery } from "@/hooks/queries/useEntitlementsQuery";

/**
 * Kept under the resumes key on purpose: every create, duplicate or delete already invalidates
 * `queryKeys.resumes(userId)`, and that refreshes the allowance with it.
 */
export const resumePolicyQueryKey = (userId: string, institutionId: string) =>
  [...queryKeys.resumes(userId), "institute-policy", institutionId] as const;

/**
 * The institute's resume rules for a student in the institute workspace (contract phase 9 §2.4).
 * Off everywhere else: personal context and staff never fetch it.
 */
export function useResumePolicyQuery() {
  const { user } = useUser();
  const { data: entitlements } = useEntitlementsQuery();
  const workspace = entitlements?.workspace;
  const userId = user?.id ?? "";
  const institutionId = workspace?.role === "student" ? workspace.institution.id : "";
  return useQuery({
    queryKey: resumePolicyQueryKey(userId, institutionId),
    queryFn: resumePolicyApi.get,
    enabled: Boolean(userId && institutionId),
    // Counts change with every create/delete (here or in another tab): always re-read on mount and focus.
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}
