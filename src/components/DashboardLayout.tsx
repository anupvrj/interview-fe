"use client";

import { ContextSwitch } from "@/components/b2b/ContextSwitch";
import { Fragment, ReactNode, useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { InterviewTrixLogo } from "@/components/InterviewTrixLogo";
import { usePathname, useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import { Menu, X, Lock, Bell, LayoutGrid } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDocumentTitle, TITLE_PRIORITY } from "@/lib/a11y/useDocumentTitle";
import { useMediaQuery } from "@/lib/a11y/useMediaQuery";
import { RESUME_BUILDER_FLOW_PATH } from "@/lib/resumeBuilderFlow";
import { getFocusable, inertProps } from "@/lib/a11y/focusable";
import { interviewApi, type AccessRole } from "@/lib/api";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ProfileMenu } from "@/components/app/ProfileMenu";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { RoleSwitcher } from "@/components/roles/RoleSwitcher";
import { isPathAllowedForRole, roleHome, roleRequiredForPath, type ActiveRole } from "@/lib/roles";
import {
  appNavIconWrap,
  appNavItemActive,
  appNavItemInactive,
  appSidebar,
  appTopBar,
} from "@/lib/app-theme";
import {
  filterNavByActiveRole,
  filterNavByFeatures,
  getDashboardNavItems,
  withoutInstitutePlanForStudent,
  withPeerNavItems,
  withRecruiterNavItems,
  type DashboardNavItem,
} from "@/lib/dashboard-nav";
import { InstituteWorkspaceBadge } from "@/components/InstituteWorkspaceBadge";
import { SubscriptionExpiredBanner } from "@/components/SubscriptionExpiredBanner";
import { SubscriptionPendingBanner } from "@/components/SubscriptionPendingBanner";
import { TrialUpsellDialog, type TrialUpsellVariant } from "@/components/upsell/TrialUpsellDialog";
import { useUpsellState } from "@/components/upsell/useUpsellState";
import { useEntitlements } from "@/hooks/useEntitlements";
import { studentMenuAllows } from "@/lib/b2b/studentMenu";
import { usePlatformFeatures } from "@/hooks/usePlatformFeatures";
import { FeatureRouteGuard } from "@/components/features/FeatureRouteGuard";
import { LiveChip } from "@/components/LiveChip";
import { POST_ONBOARDING_TRIAL_OFFER_KEY } from "@/lib/trialFeatures";
import { isFeatureVisibleForActiveRole } from "@/lib/platform-features";
import {
  biometricEnrollmentState,
  isIdentitySurfaceEnabled,
  isInstitutionProductEnabled,
} from "@/lib/institution-flags";

interface DashboardLayoutProps {
  children: ReactNode;
}

/**
 * Shimmer placeholder shown in place of the sidebar nav until the role/entitlements
 * that decide which items appear have settled, so the menu doesn't flash the personal
 * list and then swap. Rows match the real item height to avoid layout shift.
 */
function NavSkeleton({ showLabels }: { showLabels: boolean }) {
  return (
    <div className="flex flex-col gap-0.5" aria-hidden>
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className={cn(
            "flex items-center gap-2 rounded-[0.625rem] px-2.5 py-2 lg:py-1.5",
            showLabels ? "justify-start" : "justify-center px-2",
          )}
        >
          <span className="h-8 w-8 shrink-0 animate-pulse rounded-lg bg-muted/60" />
          {showLabels ? (
            <span className="h-3.5 flex-1 animate-pulse rounded bg-muted/60" />
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** Pages that take over the whole screen (no app sidebar / top bar). */
function isImmersiveToolPath(pathname: string | null): boolean {
  return /^\/dashboard\/resumes\/[^/]+\/edit\/?$/.test(pathname ?? "");
}

function isPublicPeerInterviewerProfilePath(pathname: string): boolean {
  const hub = "/dashboard/peer-interviews/interviewer";
  if (!pathname.startsWith(`${hub}/`)) return false;
  const segment = pathname.slice(`${hub}/`.length).split("/")[0];
  return /^[a-f0-9]{24}$/i.test(segment);
}

function isInterviewerBookingsNavPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname === "/dashboard/peer-interviews/interviewer/bookings" ||
    pathname.startsWith("/dashboard/peer-interviews/interviewer/bookings/")
  );
}

function isInterviewerHubNavPath(pathname: string | null): boolean {
  if (!pathname) return false;
  if (pathname === "/dashboard/peer-interviews/interviewer/apply") return false;
  if (pathname === "/dashboard/peer-interviews/interviewer/earnings")
    return false;
  if (pathname.startsWith("/dashboard/peer-interviews/interviewer/earnings/")) {
    return false;
  }
  if (isInterviewerBookingsNavPath(pathname)) return false;
  if (pathname === "/dashboard/peer-interviews/interviewer") return true;
  return pathname.startsWith("/dashboard/peer-interviews/interviewer/slots");
}

function isPeerInterviewsNavPath(pathname: string | null): boolean {
  if (!pathname?.startsWith("/dashboard/peer-interviews")) return false;
  if (pathname === "/dashboard/peer-interviews/interviewer/apply") return false;
  if (pathname === "/dashboard/peer-interviews/interviewer/earnings")
    return false;
  if (pathname.startsWith("/dashboard/peer-interviews/interviewer/earnings/")) {
    return false;
  }
  if (isInterviewerBookingsNavPath(pathname)) return false;
  if (isInterviewerHubNavPath(pathname)) return false;
  if (
    pathname.startsWith("/dashboard/peer-interviews/interviewer/") &&
    !isPublicPeerInterviewerProfilePath(pathname)
  ) {
    return false;
  }
  return true;
}

function isRecruiterDashboardNavPath(pathname: string | null): boolean {
  return pathname === "/dashboard/ix-recruiter";
}

function isHireTalentNavPath(pathname: string | null): boolean {
  return pathname?.startsWith("/dashboard/ix-recruiter/candidates") ?? false;
}

function isShortlistedTalentsNavPath(pathname: string | null): boolean {
  return pathname?.startsWith("/dashboard/ix-recruiter/shortlisted") ?? false;
}

function isRecruiterApplyNavPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname === "/dashboard/ix-recruiter/apply" ||
    pathname.startsWith("/dashboard/ix-recruiter/apply/")
  );
}

function resolveNavActive(
  item: DashboardNavItem,
  pathname: string | null,
  institutionBase: string | null,
  isDashboardInterviewsDetailPath: boolean,
  interviewsSubpathKind: "general" | "coding_practice" | null,
  activeRole: ActiveRole | null,
): boolean {
  const baseActive =
    pathname === item.href ||
    (institutionBase && item.href === institutionBase
      ? false
      : item.href !== "/dashboard" &&
        (pathname?.startsWith(`${item.href}/`) ?? false));

  const codingRoundSidebar =
    isDashboardInterviewsDetailPath &&
    interviewsSubpathKind === "coding_practice";

  let isActive = baseActive;
  if (item.href === "/dashboard/interviews") {
    if (codingRoundSidebar) isActive = false;
    if (isDashboardInterviewsDetailPath && interviewsSubpathKind === null) {
      isActive = false;
    }
  }
  if (item.href === "/dashboard/coding-interviews") {
    if (codingRoundSidebar) isActive = true;
    if (isDashboardInterviewsDetailPath && interviewsSubpathKind === null) {
      isActive = false;
    }
  }
  if (item.href === "/dashboard/peer-interviews") {
    isActive = isPeerInterviewsNavPath(pathname);
  }
  if (item.href === "/dashboard/peer-interviews/interviewer") {
    isActive = isInterviewerHubNavPath(pathname);
  }
  if (item.href === "/dashboard/peer-interviews/interviewer/apply") {
    isActive = pathname === "/dashboard/peer-interviews/interviewer/apply";
  }
  if (item.href === "/dashboard/peer-interviews/interviewer/earnings") {
    isActive =
      pathname === "/dashboard/peer-interviews/interviewer/earnings" ||
      (pathname?.startsWith(
        "/dashboard/peer-interviews/interviewer/earnings/",
      ) ??
        false);
  }
  if (item.href === "/dashboard/peer-interviews/interviewer/bookings") {
    isActive =
      isInterviewerBookingsNavPath(pathname) ||
      (activeRole === "interviewer" &&
        (pathname?.startsWith("/dashboard/peer-interviews/bookings/") ??
          false));
  }
  if (item.href === "/dashboard/ix-recruiter") {
    isActive = isRecruiterDashboardNavPath(pathname);
  }
  if (item.href === "/dashboard/ix-recruiter/candidates") {
    isActive = isHireTalentNavPath(pathname);
  }
  if (item.href === "/dashboard/ix-recruiter/shortlisted") {
    isActive = isShortlistedTalentsNavPath(pathname);
  }
  if (item.href === "/dashboard/ix-recruiter/apply") {
    isActive = isRecruiterApplyNavPath(pathname);
  }
  if (item.href === "/dashboard/profile") {
    isActive =
      pathname === "/dashboard/profile" ||
      (Boolean(pathname?.startsWith("/dashboard/profile/")) &&
        !pathname?.startsWith("/dashboard/profile/connectors"));
  }
  if (item.href === "/dashboard/profile/connectors") {
    isActive =
      pathname === "/dashboard/profile/connectors" ||
      Boolean(pathname?.startsWith("/dashboard/profile/connectors/"));
  }
  return isActive;
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const pathname = usePathname();
  const immersive = isImmersiveToolPath(pathname);
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const roleCtx = useActiveRole();
  const profile = roleCtx?.profile ?? null;
  const accessRole: AccessRole | null = profile?.accessRole ?? null;
  const institutionId = profile?.institutionId
    ? String(profile.institutionId)
    : null;
  const peerNav = profile?.peer ?? null;
  const recruiterNav = profile?.recruiter ?? null;
  const activeRole = roleCtx?.activeRole ?? null;
  const availableRoles = roleCtx?.availableRoles ?? [];
  const roleReady = roleCtx?.ready ?? false;
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const mobileToggleRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  /** Below lg the closed drawer is off-screen: keep it out of the Tab order and the a11y tree. */
  const drawerHidden = !isDesktop && !mobileMenuOpen;
  const [interviewsSubpathKind, setInterviewsSubpathKind] = useState<
    "general" | "coding_practice" | null
  >(null);
  const [trialPromoOpen, setTrialPromoOpen] = useState(false);
  const [trialPromoVariant, setTrialPromoVariant] =
    useState<TrialUpsellVariant>("dashboard_promo");
  const [skipDelayedTrialPromo, setSkipDelayedTrialPromo] = useState(false);
  const {
    data: entitlementsData,
    loading: entitlementsLoading,
    canUse,
    canUsePlatformFeature,
    refresh: refreshEntitlements,
  } = useEntitlements();
  // Institute workspace (students): personal-account items the institute hasn't switched on.
  const workspace = entitlementsData?.workspace ?? null;
  const studentMenu = workspace?.studentMenu ?? null;
  const instituteName = workspace?.institution?.name ?? null;
  const isWorkspaceStudent = workspace?.role === "student";
  const {
    isNavHrefVisible,
    matchPath,
    byKey,
    isLoading: platformFeaturesLoading,
  } = usePlatformFeatures();
  const {
    shouldShowTrialPromo,
    markTrialPromoShown,
    dismissTrialPromo,
    refresh: refreshUpsell,
    showTrialUpsell,
    hackathonTrialContext,
    data: upsellData,
  } = useUpsellState();

  const interviewsDetailMatch =
    /^\/dashboard\/interviews\/([^/]+)(?:\/|$)/.exec(pathname ?? "") ??
    undefined;
  const interviewsPathSegment = interviewsDetailMatch?.[1];
  const isDashboardInterviewsDetailPath = Boolean(
    interviewsPathSegment &&
    interviewsPathSegment !== "new" &&
    pathname !== "/dashboard/interviews",
  );

  useEffect(() => {
    if (!isDashboardInterviewsDetailPath || !interviewsPathSegment || !user) {
      setInterviewsSubpathKind(null);
      return;
    }
    let cancelled = false;
    interviewApi
      .getInterview(interviewsPathSegment)
      .then((inv) => {
        if (cancelled) return;
        setInterviewsSubpathKind(
          inv.metadata?.interviewKind === "coding_practice"
            ? "coding_practice"
            : "general",
        );
      })
      .catch(() => {
        if (!cancelled) setInterviewsSubpathKind(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isDashboardInterviewsDetailPath, interviewsPathSegment, user]);

  // No trial offer by itself while they make a resume or have it open: it waits for the next page.
  const makingResume = pathname === RESUME_BUILDER_FLOW_PATH || immersive;

  useEffect(() => {
    if (!roleReady || !showTrialUpsell || hackathonTrialContext || makingResume) return;
    if (typeof window === "undefined") return;

    const postOnboarding =
      sessionStorage.getItem(POST_ONBOARDING_TRIAL_OFFER_KEY) === "1";
    const queryOffer =
      new URLSearchParams(window.location.search).get("trial_offer") === "1";

    if (!postOnboarding && !queryOffer) return;

    sessionStorage.removeItem(POST_ONBOARDING_TRIAL_OFFER_KEY);
    if (queryOffer && pathname) {
      router.replace(pathname);
    }

    setTrialPromoVariant("onboarding_complete");
    setTrialPromoOpen(true);
    setSkipDelayedTrialPromo(true);
    markTrialPromoShown();
  }, [
    roleReady,
    showTrialUpsell,
    hackathonTrialContext,
    makingResume,
    pathname,
    router,
    markTrialPromoShown,
  ]);

  useEffect(() => {
    if (!roleReady || skipDelayedTrialPromo || hackathonTrialContext || makingResume) return;
    if (!shouldShowTrialPromo()) return;

    const timer = window.setTimeout(() => {
      if (shouldShowTrialPromo()) {
        markTrialPromoShown();
        setTrialPromoVariant("dashboard_promo");
        setTrialPromoOpen(true);
      }
    }, 30_000);

    return () => window.clearTimeout(timer);
  }, [
    roleReady,
    skipDelayedTrialPromo,
    hackathonTrialContext,
    makingResume,
    shouldShowTrialPromo,
    markTrialPromoShown,
  ]);

  const isInstitutionView = activeRole === "institution_admin";

  // Align active role with the current path before any select-role redirect.
  useEffect(() => {
    if (!roleReady || !profile) return;

    const requiredRole = pathname?.startsWith("/dashboard")
      ? roleRequiredForPath(pathname, profile)
      : null;

    if (
      requiredRole &&
      activeRole !== requiredRole &&
      availableRoles.includes(requiredRole) &&
      roleCtx?.setActiveRoleSilent
    ) {
      roleCtx.setActiveRoleSilent(requiredRole);
      return;
    }

    if (!activeRole && availableRoles.length > 1) {
      if (requiredRole && availableRoles.includes(requiredRole)) {
        return;
      }
      // Keep the page they were opening; the role picker sends them back to it.
      const here = `${pathname}${typeof window !== "undefined" ? window.location.search : ""}`;
      router.replace(`/select-role?next=${encodeURIComponent(here)}`);
      return;
    }

    if (
      activeRole === "super_admin" &&
      pathname?.startsWith("/dashboard") &&
      !pathname.startsWith("/dashboard/institute") &&
      !pathname.startsWith("/dashboard/profile") &&
      pathname !== "/dashboard/identity-verification"
    ) {
      router.replace("/super-admin");
      return;
    }

    if (!activeRole || !pathname?.startsWith("/dashboard")) return;

    if (!isPathAllowedForRole(activeRole, pathname, profile)) {
      router.replace(roleHome(activeRole, profile));
      return;
    }

    if (!studentMenuAllows(studentMenu, pathname)) {
      router.replace("/dashboard");
    }
  }, [
    roleReady,
    activeRole,
    pathname,
    profile,
    router,
    availableRoles,
    roleCtx,
    studentMenu,
  ]);

  const menuItems = useMemo(() => {
    const items = filterNavByFeatures(
      filterNavByActiveRole(
        withRecruiterNavItems(
          withPeerNavItems(
            getDashboardNavItems(accessRole, institutionId, activeRole),
            peerNav,
          ),
          recruiterNav,
        ),
        activeRole,
        profile,
      ),
      (href, featureKey) => {
        const matched =
          matchPath(href) ?? (featureKey ? byKey.get(featureKey) : undefined);
        let visible = isNavHrefVisible(href, featureKey);
        if (activeRole && activeRole !== "super_admin" && matched) {
          visible = isFeatureVisibleForActiveRole(
            matched.status,
            matched.category,
            activeRole,
          );
        }
        if (
          visible &&
          matched &&
          matched.builtIn === false &&
          activeRole !== "super_admin"
        ) {
          return canUsePlatformFeature(matched.key);
        }
        return visible;
      },
    );

    const withInstitutePacks = items.filter((item) => {
      if (item.href === "/dashboard/identity-verification") {
        return isIdentitySurfaceEnabled(profile);
      }
      if (!studentMenuAllows(studentMenu, item.href)) return false;
      if (
        profile?.institutionId &&
        profile.accessRole === "user" &&
        item.featureKey &&
        !isInstitutionProductEnabled(
          profile.institutionFlags?.products,
          item.featureKey,
        )
      ) {
        return false;
      }
      return true;
    });

    // Institute workspace students have no personal subscription — drop the Subscription item.
    const scoped = withoutInstitutePlanForStudent(
      withInstitutePacks,
      isWorkspaceStudent,
    );

    return scoped.map((item) => {
      if (item.href === "/dashboard/interviews") {
        return { ...item, locked: !canUse("aiMockInterview") };
      }
      if (item.href === "/dashboard/coding-interviews") {
        return { ...item, locked: !canUse("codingRound") };
      }
      if (item.href === "/dashboard/system-design") {
        return { ...item, locked: !canUse("systemDesign") };
      }
      if (item.href === "/dashboard/ix-report") {
        return { ...item, locked: !canUse("ixScore") };
      }
      if (item.href === "/dashboard/identity-verification") {
        const state = biometricEnrollmentState(profile?.biometricStatus);
        if (state === "missing") {
          return { ...item, badge: "Not done" };
        }
        if (state === "pending") {
          return { ...item, badge: "Pending" };
        }
      }
      return item;
    });
  }, [
    accessRole,
    institutionId,
    peerNav,
    recruiterNav,
    activeRole,
    profile,
    canUse,
    studentMenu,
    isWorkspaceStudent,
    canUsePlatformFeature,
    isNavHrefVisible,
    matchPath,
    byKey,
  ]);

  // Mobile drawer: focus its first link on open, keep Tab inside (toggle + drawer), Escape closes
  // and returns focus to the toggle (WCAG 2.1.2 / 2.4.3).
  useEffect(() => {
    if (isDesktop || !mobileMenuOpen) return;
    const drawer = sidebarRef.current;
    const toggle = mobileToggleRef.current;
    getFocusable(drawer)[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setMobileMenuOpen(false);
        toggle?.focus();
        return;
      }
      if (e.key !== "Tab") return;
      const items = [toggle, ...getFocusable(drawer)].filter(Boolean) as HTMLElement[];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = !!active && items.includes(active);
      if (e.shiftKey && (active === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isDesktop, mobileMenuOpen]);

  // Route-level fallback title from the active menu item; pages can set a more specific one.
  const activeNavTitle = useMemo(() => {
    const base = isInstitutionView && institutionId ? `/dashboard/institute/${institutionId}` : null;
    return menuItems.find((item) => resolveNavActive(item, pathname, base, isDashboardInterviewsDetailPath, interviewsSubpathKind, activeRole))?.title ?? null;
  }, [menuItems, pathname, isInstitutionView, institutionId, isDashboardInterviewsDetailPath, interviewsSubpathKind, activeRole]);
  useDocumentTitle(activeNavTitle, TITLE_PRIORITY.layout);

  const institutionBase =
    isInstitutionView && institutionId
      ? `/dashboard/institute/${institutionId}`
      : null;

  // Hold the nav until the role, entitlements and feature visibility that decide which items
  // appear have all settled — otherwise the sidebar flashes the personal menu then swaps.
  const navReady =
    roleReady && !entitlementsLoading && !platformFeaturesLoading;

  if (!isLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  const renderNavItem = (item: DashboardNavItem) => {
    const Icon = item.icon;
    const showNavLabels = sidebarOpen || mobileMenuOpen;
    const isActive = resolveNavActive(
      item,
      pathname,
      institutionBase,
      isDashboardInterviewsDetailPath,
      interviewsSubpathKind,
      activeRole,
    );

    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileMenuOpen(false)}
        aria-label={!showNavLabels ? (item.badge ? `${item.title} (${item.badge})` : item.title) : undefined}
        aria-current={isActive ? "page" : undefined}
        title={
          !showNavLabels
            ? item.badge
              ? `${item.title} — ${item.badge}`
              : item.title
            : undefined
        }
        className={cn(
          "group relative flex items-center gap-2 rounded-[0.625rem] px-2.5 py-2 text-sm font-medium leading-tight transition-all duration-200 lg:py-1.5",
          showNavLabels ? "justify-start" : "justify-center px-2",
          isActive ? appNavItemActive : appNavItemInactive,
        )}
      >
        <span
          className={cn(
            appNavIconWrap,
            "h-8 w-8",
            isActive
              ? item.accent.activeIconBg
              : cn(item.accent.iconBg, item.accent.iconText),
          )}
        >
          <Icon
            className={cn("h-4 w-4", isActive && "text-white")}
            strokeWidth={2}
            aria-hidden
          />
        </span>
        {showNavLabels ? (
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="truncate">{item.title}</span>
            {item.locked ? (
              <Lock
                className={cn(
                  "h-3.5 w-3.5 shrink-0 opacity-70",
                  isActive ? "text-white/90" : "text-muted-foreground",
                )}
                strokeWidth={2.25}
                aria-hidden
              />
            ) : null}
            {item.badgeTone === "live" ? (
              <LiveChip className="ml-auto" />
            ) : item.badge ? (
              <span
                className={cn(
                  "ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none",
                  isActive
                    ? "bg-white/20 text-white"
                    : "bg-amber-500/15 text-amber-800 dark:text-amber-300",
                )}
              >
                {item.badge}
              </span>
            ) : null}
          </span>
        ) : item.locked ? (
          <Lock
            className={cn(
              "pointer-events-none absolute bottom-1 right-1 h-3 w-3",
              isActive ? "text-white" : "text-muted-foreground",
            )}
            strokeWidth={2.5}
            aria-hidden
          />
        ) : item.badgeTone === "live" ? (
          <span
            className="pointer-events-none absolute right-1.5 top-1.5 flex h-2 w-2"
            aria-hidden
          >
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500" />
          </span>
        ) : item.badge ? (
          <span
            className="pointer-events-none absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-500"
            aria-hidden
          />
        ) : null}
      </Link>
    );
  };

  if (immersive) {
    // Full-screen tools (resume editor): no app sidebar or top bar, the page brings its own.
    return (
      <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
        <SubscriptionPendingBanner />
        <SubscriptionExpiredBanner />
        {/* The height left under a banner, so the editor's bottom stays on screen. */}
        <div className="min-h-0 flex-1">
          <FeatureRouteGuard>{children}</FeatureRouteGuard>
        </div>
        <TrialUpsellDialog
          open={trialPromoOpen}
          onOpenChange={setTrialPromoOpen}
          variant={trialPromoVariant}
          onDismiss={dismissTrialPromo}
          onTrialStarted={() => {
            void refreshEntitlements();
            void refreshUpsell();
          }}
          hasPurchasedTrial={upsellData ? !upsellData.canPurchaseTrial : false}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-foreground focus:shadow-header focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>
      {/* Mobile header */}
      <header className="sticky top-0 z-50 border-b border-border/80 bg-header shadow-header lg:hidden">
        {/* Side · logo · side: the sides share what's left, so they never run under the logo. */}
        <div className="grid h-14 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 sm:h-16">
          <div className="flex min-w-0 items-center gap-2 justify-self-start">
            <Button
              ref={mobileToggleRef}
              variant="ghost"
              size="icon"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="h-9 w-9 shrink-0"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="app-sidebar"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden />
              ) : (
                <Menu className="h-5 w-5" aria-hidden />
              )}
            </Button>
            {instituteName ? (
              <InstituteWorkspaceBadge
                name={instituteName}
                iconOnlyOnPhone
                className="max-w-full max-sm:px-1.5"
              />
            ) : null}
          </div>
          <Link
            href="/"
            className="justify-self-center transition-opacity hover:opacity-80"
          >
            <InterviewTrixLogo
              variant="onLightBg"
              className="h-7 w-auto dark:hidden"
            />
            <InterviewTrixLogo
              variant="white"
              className="hidden h-7 w-auto dark:block"
            />
          </Link>
          <div className="flex items-center gap-1.5 justify-self-end">
            <ProfileMenu placement="bottom-end" />
          </div>
        </div>
      </header>

      <div className="flex">
        {/* Sidebar — full-height drawer on mobile, fixed rail on desktop */}
        <aside
          ref={sidebarRef}
          id="app-sidebar"
          aria-label="Main menu"
          {...inertProps(drawerHidden)}
          className={cn(
            appSidebar,
            "z-40 shrink-0 overflow-hidden",
            // Mobile drawer only
            "max-lg:fixed max-lg:left-0 max-lg:top-0 max-lg:h-dvh max-lg:w-[260px]",
            "max-lg:transition-transform max-lg:duration-300 max-lg:ease-in-out",
            mobileMenuOpen
              ? "max-lg:translate-x-0"
              : "max-lg:-translate-x-full",
            // Desktop — fixed to viewport; main content offset separately
            "lg:fixed lg:inset-y-0 lg:left-0 lg:translate-x-0 lg:transition-[width] lg:duration-300",
            sidebarOpen ? "lg:w-[260px]" : "lg:w-[78px]",
          )}
        >
          <div className="flex h-full max-lg:h-full lg:h-screen flex-col">
            <div className="hidden shrink-0 border-b border-sidebar-border/80 px-4 py-5 lg:block">
              <Link
                href="/"
                className={cn(
                  "flex items-center transition-opacity hover:opacity-80",
                  sidebarOpen ? "justify-start" : "justify-center",
                )}
              >
                <InterviewTrixLogo
                  className={cn(
                    "w-auto object-contain object-left dark:hidden",
                    sidebarOpen ? "h-8 max-w-[11rem]" : "h-7 max-w-[2.75rem]",
                  )}
                />
                <InterviewTrixLogo
                  variant="white"
                  className={cn(
                    "hidden w-auto object-contain object-left dark:block",
                    sidebarOpen ? "h-8 max-w-[11rem]" : "h-7 max-w-[2.75rem]",
                  )}
                />
              </Link>
            </div>

            <nav
              aria-label="Main"
              aria-busy={!navReady}
              className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-y-contain px-2.5 py-3 max-lg:pt-16"
            >
              {navReady ? (
                <>
                  {menuItems
                    .filter((item) => !item.pinBottom)
                    .map((item) => (
                      <Fragment key={item.href}>
                        {item.sectionLabel ? (
                          sidebarOpen || mobileMenuOpen ? (
                            <p className="px-3 pb-1.5 pt-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                              {item.sectionLabel}
                            </p>
                          ) : (
                            <div className="mx-3 my-2 border-t border-sidebar-border/80" aria-hidden />
                          )
                        ) : null}
                        {renderNavItem(item)}
                      </Fragment>
                    ))}
                  {menuItems.some((item) => item.pinBottom) ? (
                    <div className="mt-auto pt-3">
                      {menuItems.filter((item) => item.pinBottom).map((item) => renderNavItem(item))}
                    </div>
                  ) : null}
                </>
              ) : (
                <NavSkeleton showLabels={sidebarOpen || mobileMenuOpen} />
              )}
            </nav>

            <div className="hidden shrink-0 border-t border-sidebar-border/80 p-4 lg:block">
              <div
                className={cn(
                  "flex items-center gap-3",
                  sidebarOpen ? "px-1" : "justify-center",
                )}
              >
                <ProfileMenu placement="top-start" />
                {sidebarOpen && user ? (
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {user.firstName} {user.lastName}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {user.primaryEmailAddress?.emailAddress}
                    </p>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </aside>

        {mobileMenuOpen ? (
          <div
            className="fixed inset-0 z-30 bg-black/50 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        ) : null}

        {/* Main column: desktop top bar (banner landmark) + the page (main landmark). */}
        <div
          className={cn(
            "min-w-0 flex-1 overflow-x-clip bg-background",
            "lg:transition-[margin-left] lg:duration-300",
            sidebarOpen ? "lg:ml-[260px]" : "lg:ml-[78px]",
          )}
        >
          <div className="hidden px-6 pt-6 lg:block">
            <header
              className={cn(
                appTopBar,
                "flex items-center justify-between gap-4",
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setSidebarOpen(!sidebarOpen)}
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                  aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
                  aria-expanded={sidebarOpen}
                  aria-controls="app-sidebar"
                >
                  <Menu className="h-5 w-5" aria-hidden />
                </Button>
                {instituteName ? (
                  <InstituteWorkspaceBadge
                    name={instituteName}
                    className="max-w-[16rem]"
                  />
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <ContextSwitch />
                <RoleSwitcher />
                <ThemeToggle />
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden text-muted-foreground hover:text-foreground sm:inline-flex"
                  aria-label="Apps"
                >
                  <LayoutGrid className="h-[1.125rem] w-[1.125rem]" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative text-muted-foreground hover:text-foreground"
                  aria-label="Notifications"
                >
                  <Bell className="h-[1.125rem] w-[1.125rem]" aria-hidden />
                  <span aria-hidden className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#ea5455] ring-2 ring-header" />
                </Button>
                <ProfileMenu placement="bottom-end" />
              </div>
            </header>
          </div>

          <main id="main-content" tabIndex={-1} className="p-4 outline-none sm:p-5 lg:px-6 lg:pb-8 lg:pt-5">
            <SubscriptionPendingBanner />
            <SubscriptionExpiredBanner />
            <FeatureRouteGuard>{children}</FeatureRouteGuard>
          </main>
        </div>
      </div>

      <TrialUpsellDialog
        open={trialPromoOpen}
        onOpenChange={setTrialPromoOpen}
        variant={trialPromoVariant}
        onDismiss={dismissTrialPromo}
        onTrialStarted={() => {
          void refreshEntitlements();
          void refreshUpsell();
        }}
        hasPurchasedTrial={upsellData ? !upsellData.canPurchaseTrial : false}
      />
    </div>
  );
}
