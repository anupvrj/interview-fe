// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, text } from "@/test-utils/render";
import { POST_ONBOARDING_TRIAL_OFFER_KEY } from "@/lib/trialFeatures";

/** The trial offer that opens by itself: not while they make a resume or have it open. */

const { nav, profile } = vi.hoisted(() => ({ nav: { path: "/dashboard" }, profile: { accessRole: "user" } }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({
    isLoaded: true,
    user: { id: "u1", firstName: "Asha", lastName: "K", primaryEmailAddress: { emailAddress: "a@x.in" } },
  }),
  useClerk: () => ({ signOut: vi.fn() }),
}));
vi.mock("@/components/roles/ActiveRoleProvider", () => ({
  useActiveRole: () => ({
    activeRole: "candidate",
    availableRoles: ["candidate"],
    ready: true,
    profile: profile,
    setActiveRole: vi.fn(),
    setActiveRoleSilent: vi.fn(),
  }),
}));
vi.mock("@/hooks/useEntitlements", () => ({
  useEntitlements: () => ({
    data: null,
    loading: false,
    canUse: () => true,
    canUsePlatformFeature: () => true,
    refresh: vi.fn(),
  }),
}));
vi.mock("@/hooks/usePlatformFeatures", () => ({
  usePlatformFeatures: () => ({
    isLoading: false,
    isNavHrefVisible: () => true,
    matchPath: () => undefined,
    byKey: new Map(),
  }),
}));
vi.mock("@/components/upsell/useUpsellState", () => {
  const state = {
    shouldShowTrialPromo: () => true,
    markTrialPromoShown: () => undefined,
    dismissTrialPromo: vi.fn(),
    refresh: vi.fn(),
    showTrialUpsell: true,
    hackathonTrialContext: null,
    data: null,
  };
  return { useUpsellState: () => state };
});
vi.mock("@/lib/api", () => ({ interviewApi: { getInterview: vi.fn() } }));
const { Stub } = vi.hoisted(() => ({ Stub: () => null }));
vi.mock("@/components/b2b/ContextSwitch", () => ({ ContextSwitch: Stub }));
vi.mock("@/components/ThemeToggle", () => ({ ThemeToggle: Stub }));
vi.mock("@/components/app/ProfileMenu", () => ({ ProfileMenu: Stub }));
vi.mock("@/components/roles/RoleSwitcher", () => ({ RoleSwitcher: Stub }));
vi.mock("@/components/SubscriptionExpiredBanner", () => ({ SubscriptionExpiredBanner: Stub }));
vi.mock("@/components/SubscriptionPendingBanner", () => ({ SubscriptionPendingBanner: Stub }));
vi.mock("@/components/upsell/TrialUpsellDialog", () => ({ TrialUpsellDialog: ({ open }: { open: boolean }) => (open ? <p>trial offer</p> : null) }));
vi.mock("@/components/features/FeatureRouteGuard", () => ({
  FeatureRouteGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/InterviewTrixLogo", () => ({ InterviewTrixLogo: () => <span>Interview Trix</span> }));

import { DashboardLayout } from "../DashboardLayout";

const open = (path: string) => {
  nav.path = path;
  return render(<DashboardLayout>page</DashboardLayout>);
};
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the trial offer that opens by itself", () => {
  it("still opens after 30 seconds on the dashboard", () => {
    open("/dashboard");
    wait(29_000);
    expect(text()).not.toContain("trial offer");
    wait(2_000);
    expect(text()).toContain("trial offer");
  });

  it.each(["/dashboard/resumes/new", "/dashboard/resumes/res_1/edit"])("never opens on %s", (path) => {
    open(path);
    wait(10 * 60_000);
    expect(text()).not.toContain("trial offer");
  });

  it("the offer after sign-up waits for the next page too", () => {
    sessionStorage.setItem(POST_ONBOARDING_TRIAL_OFFER_KEY, "1");
    open("/dashboard/resumes/new");
    wait(60_000);
    expect(text()).not.toContain("trial offer");
    cleanup();
    open("/dashboard/resumes");
    expect(text()).toContain("trial offer");
  });
});
