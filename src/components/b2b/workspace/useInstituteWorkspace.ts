"use client";

import { useEntitlements } from "@/hooks/useEntitlements";
import { useProfileQuery } from "@/hooks/queries/useProfileQuery";
import { writeContextCookie } from "@/lib/b2b/context";
import type { InstituteWorkspace } from "@/lib/api";

export {
  MANAGED_BY_INSTITUTE_CODE,
  isManagedByInstituteError,
  managedByInstituteErrorMessage,
  managedByInstituteMessage,
} from "@/lib/b2b/managedByInstitute";

export type InstituteWorkspaceState = {
  /** Set in the institute workspace (students and staff); null in personal context. */
  workspace: InstituteWorkspace | null;
  inWorkspace: boolean;
  institutionName: string | null;
  /** True while entitlements are loading for a signed-in user (we don't know the context yet). */
  loading: boolean;
};

/**
 * Whether the current request runs in the institute workspace. In the workspace the institute pays:
 * no trial, plans, prices, credits or checkout are shown (personal context is unchanged).
 */
export function useInstituteWorkspace(): InstituteWorkspaceState {
  const { data, loading } = useEntitlements();
  const workspace = data?.workspace ?? null;
  return {
    workspace,
    inWorkspace: Boolean(workspace),
    institutionName: workspace?.institution.name ?? null,
    loading: Boolean(loading),
  };
}

/**
 * Students in the workspace who also have their own personal account can switch to it to manage
 * their own plan (same rule as the top-bar ContextSwitch).
 */
export function useCanSwitchToPersonal(workspace: InstituteWorkspace | null): boolean {
  const isStudent = workspace?.role === "student";
  const { data: profile } = useProfileQuery(isStudent);
  const m = profile?.membership;
  return Boolean(isStudent && m && m.status === "active" && m.role === "student" && m.linkedExistingAccount);
}

/** Switch to the personal account and reload the same page there. */
export function switchToPersonalAccount(): void {
  writeContextCookie("personal");
  if (typeof window !== "undefined") window.location.assign(`${window.location.pathname}${window.location.search}`);
}
