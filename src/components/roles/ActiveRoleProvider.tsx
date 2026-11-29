"use client";

import { isGuestATSFlowPath } from "@/lib/atsCheckFlow";
import { GUEST_CHECK_CLAIM_PATH, hasUnclaimedGuestCheck } from "@/lib/atsGuestState";
import { PROFILE_UPDATED_EVENT, builderFlowSkipsOnboarding } from "@/lib/resumeBuilderFlow";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter, usePathname } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { readContextCookie, writeContextCookie } from "@/lib/b2b/context";
import { ensureUserProfile } from "@/lib/ensure-user-profile";
import { resumeApi, type User } from "@/lib/api";
import { getQueryClient } from "@/lib/query-client";
import { queryKeys } from "@/lib/query-keys";
import {
  deriveAvailableRoles,
  readStoredRole,
  resolveInitialActiveRole,
  resolvePathScopedActiveRole,
  roleHome,
  writeStoredRole,
  type ActiveRole,
} from "@/lib/roles";

type ActiveRoleContextValue = {
  profile: User | null;
  availableRoles: ActiveRole[];
  activeRole: ActiveRole | null;
  setActiveRole: (role: ActiveRole) => void;
  setActiveRoleSilent: (role: ActiveRole) => void;
  ready: boolean;
};

const ActiveRoleContext = createContext<ActiveRoleContextValue | null>(null);

/** Staff: the institute workspace is the institute context; their candidate side is personal. */
function rememberContextForRole(role: ActiveRole, profile: User | null) {
  if (role === "institution_admin") writeContextCookie("institute");
  else if (role === "candidate" && profile && profile.accessRole && profile.accessRole !== "user" && profile.accessRole !== "super_admin") writeContextCookie("personal");
}

export function ActiveRoleProvider({ children }: Readonly<{ children: ReactNode }>) {
  const { user, isLoaded } = useUser();
  const router = useRouter();
  const pathname = usePathname();
  const [profile, setProfile] = useState<User | null>(null);
  const [currentRole, setCurrentRole] = useState<ActiveRole | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isLoaded) return;
    if (!user) {
      setProfile(null);
      setCurrentRole(null);
      setReady(true);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const p = await ensureUserProfile(user);
        if (cancelled) return;
        const queryClient = getQueryClient();
        queryClient.setQueryData(queryKeys.profile(user.id), p);
        if (p.defaultDesignedResume !== undefined) {
          queryClient.setQueryData(
            queryKeys.defaultResume(user.id),
            p.defaultDesignedResume,
          );
        } else {
          void queryClient.prefetchQuery({
            queryKey: queryKeys.defaultResume(user.id),
            queryFn: () => resumeApi.getDefault(user.id),
          });
        }
        setProfile(p);
        setCurrentRole(resolveInitialActiveRole(p, user.id));
      } catch {
        if (cancelled) return;
        setProfile(null);
        setCurrentRole(readStoredRole(user.id));
      } finally {
        if (!cancelled) setReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoaded, user]);

  useEffect(() => {
    if (!user?.id) return;
    const queryClient = getQueryClient();
    if (queryClient.getQueryData(queryKeys.defaultResume(user.id)) !== undefined) {
      return;
    }
    if (profile?.defaultDesignedResume !== undefined) {
      queryClient.setQueryData(
        queryKeys.defaultResume(user.id),
        profile.defaultDesignedResume,
      );
      return;
    }
    void queryClient.prefetchQuery({
      queryKey: queryKeys.defaultResume(user.id),
      queryFn: () => resumeApi.getDefault(user.id),
    });
  }, [user?.id, profile]);

  // Onboarding finished elsewhere (the resume builder does it for new candidates): use the new profile.
  useEffect(() => {
    const onUpdated = (event: Event) => {
      const next = (event as CustomEvent<User>).detail;
      if (!next || !user?.id) return;
      setProfile(next);
      getQueryClient().setQueryData(queryKeys.profile(user.id), next);
    };
    window.addEventListener(PROFILE_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(PROFILE_UPDATED_EVENT, onUpdated);
  }, [user?.id]);

  useEffect(() => {
    if (!profile || profile.onboardingCompleted || pathname.startsWith("/onboarding")) {
      return;
    }
    // A temporary password must be changed first (the gate below sends them to /change-password);
    // onboarding comes after, once mustChangePassword clears. Guards against a redirect tug-of-war
    // for institute-provisioned students who onboard but still need a password change.
    if (profile.mustChangePassword) return;
    // InterviewTrix admins and institute staff are given their role when their account is set
    // up; the candidate / interviewer / recruiter chooser isn't for them.
    if (
      profile.accessRole === "super_admin" ||
      profile.accessRole === "institution_admin" ||
      profile.accessRole === "institution_interview_manager" ||
      profile.accessRole === "institution_moderator"
    ) {
      return;
    }
    if (isGuestATSFlowPath(pathname) || hasUnclaimedGuestCheck()) return;
    // Signed up from the resume builder: they finish their resume first, onboarding later.
    if (builderFlowSkipsOnboarding(pathname)) return;
    router.replace("/onboarding");
  }, [profile, pathname, router]);

  // Signed in with a free ATS check still waiting (from the nav, another tab, a bookmark):
  // collect it before anything else, wherever they landed.
  useEffect(() => {
    if (!user || !hasUnclaimedGuestCheck()) return;
    if (pathname.startsWith(GUEST_CHECK_CLAIM_PATH) || pathname.startsWith("/dashboard/resumes/")) return;
    router.replace(GUEST_CHECK_CLAIM_PATH);
  }, [user, pathname, router]);

  useEffect(() => {
    if (!user || !profile) return;

    const pathRole = resolvePathScopedActiveRole(pathname, profile);
    if (pathRole) {
      setCurrentRole((prev) => {
        if (prev === pathRole) return prev;
        writeStoredRole(user.id, pathRole);
        return pathRole;
      });
      return;
    }

    setCurrentRole((prev) => {
      if (prev) return prev;
      const stored = readStoredRole(user.id);
      const roles = deriveAvailableRoles(profile);
      if (stored && roles.includes(stored)) return stored;
      return prev;
    });
  }, [pathname, profile, user]);

  const availableRoles = useMemo(
    () => (profile ? deriveAvailableRoles(profile) : []),
    [profile],
  );

  const setActiveRole = useCallback(
    (role: ActiveRole) => {
      setCurrentRole(role);
      writeStoredRole(user?.id, role);
      rememberContextForRole(role, profile);
      router.push(roleHome(role, profile));
    },
    [user?.id, profile, router],
  );

  const setActiveRoleSilent = useCallback(
    (role: ActiveRole) => {
      setCurrentRole(role);
      writeStoredRole(user?.id, role);
      rememberContextForRole(role, profile);
    },
    [user?.id, profile],
  );

  // B2B gates: a temporary password must be changed first; people with both a personal account
  // and an institute pick a workspace once (remembered in the ix_ctx cookie).
  useEffect(() => {
    if (!profile) return;
    if (["/change-password", "/invite", "/choose-context", "/sign-in", "/sign-up"].some((p) => pathname.startsWith(p))) return;
    if (profile.mustChangePassword) {
      router.replace("/change-password");
      return;
    }
    if (profile.needsContextChoice && !readContextCookie()) {
      router.replace(`/choose-context?next=${encodeURIComponent(pathname)}`);
    }
  }, [profile, pathname, router]);

  const value = useMemo<ActiveRoleContextValue>(
    () => ({
      profile,
      availableRoles,
      activeRole: currentRole,
      setActiveRole,
      setActiveRoleSilent,
      ready,
    }),
    [profile, availableRoles, currentRole, setActiveRole, setActiveRoleSilent, ready],
  );

  return (
    <ActiveRoleContext.Provider value={value}>
      {children}
    </ActiveRoleContext.Provider>
  );
}

export function useActiveRole(): ActiveRoleContextValue | null {
  return useContext(ActiveRoleContext);
}
