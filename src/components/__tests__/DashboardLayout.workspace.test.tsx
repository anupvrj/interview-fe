// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, flush, render, text } from "@/test-utils/render";
import type { InstituteWorkspace } from "@/lib/api";

const studentWorkspace: InstituteWorkspace = {
  context: "institute",
  role: "student",
  institution: { id: "i1", name: "Test College" },
  products: { aiMockInterview: true, codingRound: true, systemDesign: true },
  studentMenu: null,
};

// Mutable mock state, flipped per test before render.
const roleState = vi.hoisted(() => ({
  ready: true as boolean,
  activeRole: "candidate" as string | null,
  availableRoles: ["candidate"] as string[],
  profile: { accessRole: "user" } as Record<string, unknown> | null,
}));
const entState = vi.hoisted(() => ({
  data: null as unknown,
  loading: false as boolean,
}));
const featState = vi.hoisted(() => ({ isLoading: false as boolean }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/dashboard",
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
    activeRole: roleState.activeRole,
    availableRoles: roleState.availableRoles,
    ready: roleState.ready,
    profile: roleState.profile,
    setActiveRole: vi.fn(),
    setActiveRoleSilent: vi.fn(),
  }),
}));
vi.mock("@/hooks/useEntitlements", () => ({
  useEntitlements: () => ({
    data: entState.data,
    loading: entState.loading,
    canUse: () => true,
    canUsePlatformFeature: () => true,
    refresh: vi.fn(),
  }),
}));
vi.mock("@/hooks/usePlatformFeatures", () => ({
  usePlatformFeatures: () => ({
    isLoading: featState.isLoading,
    isNavHrefVisible: () => true,
    matchPath: () => undefined,
    byKey: new Map(),
  }),
}));
vi.mock("@/components/upsell/useUpsellState", () => ({
  useUpsellState: () => ({
    shouldShowTrialPromo: () => false,
    markTrialPromoShown: vi.fn(),
    dismissTrialPromo: vi.fn(),
    refresh: vi.fn(),
    showTrialUpsell: false,
    hackathonTrialContext: null,
    data: null,
  }),
}));
vi.mock("@/lib/api", () => ({ interviewApi: { getInterview: vi.fn() } }));
const { Stub } = vi.hoisted(() => ({ Stub: () => null }));
vi.mock("@/components/b2b/ContextSwitch", () => ({ ContextSwitch: Stub }));
vi.mock("@/components/ThemeToggle", () => ({ ThemeToggle: Stub }));
vi.mock("@/components/app/ProfileMenu", () => ({ ProfileMenu: Stub }));
vi.mock("@/components/roles/RoleSwitcher", () => ({ RoleSwitcher: Stub }));
vi.mock("@/components/SubscriptionExpiredBanner", () => ({ SubscriptionExpiredBanner: Stub }));
vi.mock("@/components/SubscriptionPendingBanner", () => ({ SubscriptionPendingBanner: Stub }));
vi.mock("@/components/upsell/TrialUpsellDialog", () => ({ TrialUpsellDialog: Stub }));
vi.mock("@/components/features/FeatureRouteGuard", () => ({
  FeatureRouteGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/InterviewTrixLogo", () => ({ InterviewTrixLogo: () => <span>Interview Trix</span> }));

import { DashboardLayout } from "../DashboardLayout";

const planLinks = () =>
  Array.from(document.querySelectorAll('#app-sidebar nav a[href="/dashboard/plan"]'));
const navLinks = () => Array.from(document.querySelectorAll("#app-sidebar nav a[href]"));

beforeEach(() => {
  roleState.ready = true;
  roleState.activeRole = "candidate";
  roleState.availableRoles = ["candidate"];
  roleState.profile = { accessRole: "user" };
  entState.data = null;
  entState.loading = false;
  featState.isLoading = false;
});
afterEach(() => cleanup());

describe("Institute workspace badge", () => {
  it("shows the institute name in the workspace", async () => {
    entState.data = { workspace: studentWorkspace };
    render(<DashboardLayout>Body</DashboardLayout>);
    await flush();
    // Present in both the desktop and mobile headers, with an accessible prefix.
    expect(text()).toContain("Test College");
    expect(text()).toContain("Institute account:");
  });

  it("does not show in a personal account", async () => {
    entState.data = null;
    render(<DashboardLayout>Body</DashboardLayout>);
    await flush();
    expect(text()).not.toContain("Institute account:");
  });
});

describe("Subscription nav item", () => {
  it("is removed for a student in the institute workspace", async () => {
    entState.data = { workspace: studentWorkspace };
    render(<DashboardLayout>Body</DashboardLayout>);
    await flush();
    expect(planLinks()).toHaveLength(0);
  });

  it("is present for a personal user", async () => {
    entState.data = null;
    render(<DashboardLayout>Body</DashboardLayout>);
    await flush();
    expect(planLinks().length).toBeGreaterThan(0);
  });
});

describe("Sidebar load skeleton", () => {
  it("shows a skeleton (not the personal menu) before the role is ready", async () => {
    roleState.ready = false;
    render(<DashboardLayout>Body</DashboardLayout>);
    await flush();
    const nav = document.querySelector("#app-sidebar nav")!;
    expect(nav.getAttribute("aria-busy")).toBe("true");
    expect(navLinks()).toHaveLength(0);
    expect(nav.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
  });

  it("renders the real menu once the role is ready", async () => {
    roleState.ready = true;
    render(<DashboardLayout>Body</DashboardLayout>);
    await flush();
    const nav = document.querySelector("#app-sidebar nav")!;
    expect(nav.getAttribute("aria-busy")).toBe("false");
    expect(navLinks().length).toBeGreaterThan(0);
  });
});
