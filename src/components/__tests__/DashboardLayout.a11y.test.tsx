// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, click, flush, render } from "@/test-utils/render";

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
  useUser: () => ({ isLoaded: true, user: { id: "u1", firstName: "Asha", lastName: "K", primaryEmailAddress: { emailAddress: "a@x.in" } } }),
  useClerk: () => ({ signOut: vi.fn() }),
}));
vi.mock("@/components/roles/ActiveRoleProvider", () => ({
  useActiveRole: () => ({ activeRole: "candidate", availableRoles: ["candidate"], ready: true, profile: { accessRole: "user" }, setActiveRole: vi.fn() }),
}));
vi.mock("@/hooks/useEntitlements", () => ({
  useEntitlements: () => ({ data: null, canUse: () => true, canUsePlatformFeature: () => true, refresh: vi.fn() }),
}));
vi.mock("@/hooks/usePlatformFeatures", () => ({
  usePlatformFeatures: () => ({ isNavHrefVisible: () => true, matchPath: () => undefined, byKey: new Map() }),
}));
vi.mock("@/components/upsell/useUpsellState", () => ({
  useUpsellState: () => ({ shouldShowTrialPromo: () => false, markTrialPromoShown: vi.fn(), dismissTrialPromo: vi.fn(), refresh: vi.fn(), showTrialUpsell: false, hackathonTrialContext: null, data: null }),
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
vi.mock("@/components/features/FeatureRouteGuard", () => ({ FeatureRouteGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/InterviewTrixLogo", () => ({ InterviewTrixLogo: () => <span>Interview Trix</span> }));

import { DashboardLayout } from "../DashboardLayout";

afterEach(() => cleanup());

const q = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel) as T;

function keydown(key: string, shiftKey = false) {
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true }));
  });
}

describe("DashboardLayout accessibility", () => {
  it("has a skip link, banner/main landmarks and a named, stateful sidebar toggle", async () => {
    render(<DashboardLayout>Page body</DashboardLayout>);
    await flush();
    const skip = q<HTMLAnchorElement>('a[href="#main-content"]');
    expect(skip.textContent).toBe("Skip to content");
    expect(q("main#main-content").textContent).toContain("Page body");
    // The desktop top bar is outside <main>, so it is a banner landmark.
    const toggle = Array.from(document.querySelectorAll("button")).find((b) => b.getAttribute("aria-label") === "Collapse sidebar")!;
    expect(toggle.closest("main")).toBeNull();
    expect(toggle.closest("header")).not.toBeNull();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    click(toggle);
    expect(toggle.getAttribute("aria-label")).toBe("Expand sidebar");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    // Collapsed rail: icon-only links keep their names.
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>("#app-sidebar nav a"));
    expect(links.length).toBeGreaterThan(0);
    for (const a of links) expect(a.getAttribute("aria-label")).toBeTruthy();
    for (const svg of Array.from(document.querySelectorAll("#app-sidebar nav svg"))) expect(svg.getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps the closed mobile drawer out of the Tab order; the open drawer takes focus, traps Tab and closes on Escape", async () => {
    // jsdom has no matchMedia, so the layout is in its below-lg (phone) mode.
    render(<DashboardLayout>Page body</DashboardLayout>);
    await flush();
    const drawer = q("#app-sidebar");
    expect(drawer.hasAttribute("inert")).toBe(true);
    expect(drawer.getAttribute("aria-hidden")).toBe("true");

    const open = Array.from(document.querySelectorAll("button")).find((b) => b.getAttribute("aria-label") === "Open menu")!;
    open.focus();
    click(open);
    await flush();
    expect(drawer.hasAttribute("inert")).toBe(false);
    expect(open.getAttribute("aria-expanded")).toBe("true");
    expect(open.getAttribute("aria-label")).toBe("Close menu");
    const links = Array.from(drawer.querySelectorAll<HTMLElement>("a[href]"));
    expect(document.activeElement).toBe(links[0]);

    // Tab from the last item wraps to the toggle; Shift+Tab from the toggle wraps to the last item.
    const focusables = Array.from(drawer.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"));
    focusables[focusables.length - 1].focus();
    keydown("Tab");
    expect(document.activeElement).toBe(open);
    keydown("Tab", true);
    expect(document.activeElement).toBe(focusables[focusables.length - 1]);

    keydown("Escape");
    await flush();
    expect(drawer.hasAttribute("inert")).toBe(true);
    expect(document.activeElement).toBe(open);
  });
});
