// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, flush, render, text } from "@/test-utils/render";
import type { ResolvedEntitlements } from "@/lib/api";
import { SALES_WORDS, entitlements, staffWorkspace, studentWorkspace } from "./fixtures";

vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});

const ent = vi.hoisted(() => ({ data: null as Partial<ResolvedEntitlements> | null, loading: false }));
vi.mock("@/hooks/useEntitlements", () => ({
  useEntitlements: () => ({ data: ent.data, loading: ent.loading, refresh: async () => undefined, canUse: () => false, canUsePlatformFeature: () => false }),
}));
vi.mock("@/hooks/queries/useProfileQuery", () => ({ useProfileQuery: () => ({ data: null }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "u1", fullName: "Test" }, isLoaded: true }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/dashboard/plan",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/script", () => ({ default: () => null }));

const api = vi.hoisted(() => ({
  getCreditBalance: vi.fn(),
  getAllPlans: vi.fn(),
  getSubscription: vi.fn(),
  getEntitlements: vi.fn(),
}));
vi.mock("@/lib/api", async (orig) => {
  const actual = await orig<typeof import("@/lib/api")>();
  return {
    ...actual,
    planApi: { ...actual.planApi, getAllPlans: api.getAllPlans },
    paymentApi: { ...actual.paymentApi, getCreditBalance: api.getCreditBalance, getSubscription: api.getSubscription },
    entitlementApi: { getEntitlements: api.getEntitlements },
  };
});
vi.mock("@/hooks/usePendingSubscriptionPolling", () => ({
  usePendingSubscriptionPolling: () => ({
    subscription: { plan: "free", status: "active", creditsAvailable: 40 },
    activationState: "active",
    isPolling: false,
    pollTimedOut: false,
    refresh: async () => undefined,
  }),
}));
// Public pricing page: the marketing content itself is not under test here.
vi.mock("@/components/marketing-2026/flag", () => ({ isMarketing2026Enabled: () => true }));
vi.mock("@/components/marketing-2026/pages/PricingPage", () => ({ PricingPage: () => <p>PRICING PAGE ₹699</p>, PRICING_FAQ_ITEMS: [] }));
vi.mock("@/components/marketing-2026/faq-jsonld", () => ({ faqPageJsonLd: () => ({}) }));
vi.mock("@/app/pricing/legacy-page", () => ({ default: () => <p>LEGACY PRICING</p> }));
vi.mock("@/components/marketing-2026/Marketing2026Shell", () => ({ Marketing2026Shell: ({ children }: { children: React.ReactNode }) => <div>CHECKOUT SHELL{children}</div> }));
vi.mock("@/components/marketing-2026/nav", () => ({ Nav: () => null }));
vi.mock("@/components/marketing-2026/closing", () => ({ Footer: () => null }));

import PlanPage from "@/app/dashboard/plan/page";
import PricingRoute from "@/app/pricing/page";
import CheckoutPage from "@/app/checkout/page";
import PurchaseCreditsPage from "@/app/purchase-credits/page";
import TrialOfferPage from "@/app/onboarding/trial-offer/page";

const managedCard = () => document.querySelector("[data-testid='managed-by-institute']");

function expectManaged() {
  expect(managedCard()).not.toBeNull();
  expect(text()).toContain("Your plan is managed by Test College");
  expect(text()).not.toMatch(SALES_WORDS);
  expect(document.querySelector("a[href*='checkout'], a[href*='pricing'], a[href*='purchase-credits']")).toBeNull();
}

beforeEach(() => {
  ent.data = entitlements(null);
  ent.loading = false;
  api.getCreditBalance.mockReset().mockResolvedValue({ available: 40, used: 10, total: 50 });
  api.getAllPlans.mockReset().mockResolvedValue([]);
  api.getSubscription.mockReset().mockResolvedValue({ plan: "free", status: "active" });
  api.getEntitlements.mockReset().mockResolvedValue({ canPurchaseTrial: true });
});
afterEach(() => cleanup());

const workspaces = [
  ["student", studentWorkspace],
  ["staff", staffWorkspace],
] as const;

describe("/dashboard/plan", () => {
  it("personal: plan, credits and top-up as today", async () => {
    render(<PlanPage />);
    await flush();
    expect(managedCard()).toBeNull();
    expect(text()).toContain("PLAN & BILLING");
    expect(text()).toContain("Buy credits");
    expect(api.getCreditBalance).toHaveBeenCalled();
  });

  it.each(workspaces)("workspace (%s): managed card, no billing calls", async (_role, ws) => {
    ent.data = entitlements(ws);
    render(<PlanPage />);
    await flush();
    expectManaged();
    expect(api.getCreditBalance).not.toHaveBeenCalled();
    expect(api.getAllPlans).not.toHaveBeenCalled();
  });
});

describe("/pricing", () => {
  it("signed out or personal: the public page", () => {
    ent.data = null;
    render(<PricingRoute />);
    expect(text()).toContain("PRICING PAGE");
    cleanup();
    ent.data = entitlements(null);
    render(<PricingRoute />);
    expect(text()).toContain("PRICING PAGE");
  });

  it.each(workspaces)("workspace (%s): managed card, no prices", (_role, ws) => {
    ent.data = entitlements(ws);
    render(<PricingRoute />);
    expect(text()).not.toContain("PRICING PAGE");
    expectManaged();
  });
});

describe("/checkout", () => {
  it("personal: the checkout page as today", async () => {
    render(<CheckoutPage />);
    await flush();
    expect(managedCard()).toBeNull();
    expect(text()).toContain("CHECKOUT SHELL");
  });

  it.each(workspaces)("workspace (%s): managed card, checkout never loads", async (_role, ws) => {
    ent.data = entitlements(ws);
    render(<CheckoutPage />);
    await flush();
    expect(text()).not.toContain("CHECKOUT SHELL");
    expectManaged();
    expect(api.getAllPlans).not.toHaveBeenCalled();
  });
});

describe("/purchase-credits", () => {
  it("personal: credit packs as today", async () => {
    render(<PurchaseCreditsPage />);
    await flush();
    expect(managedCard()).toBeNull();
    expect(text()).toContain("500 credits");
  });

  it.each(workspaces)("workspace (%s): managed card, no packs", async (_role, ws) => {
    ent.data = entitlements(ws);
    render(<PurchaseCreditsPage />);
    await flush();
    expectManaged();
  });
});

describe("/onboarding/trial-offer", () => {
  it("personal: the trial offer as today", async () => {
    render(<TrialOfferPage />);
    await flush();
    expect(text()).toContain("Start your free trial");
  });

  it("workspace: managed card, no trial", async () => {
    ent.data = entitlements(studentWorkspace);
    render(<TrialOfferPage />);
    await flush();
    expectManaged();
    expect(api.getEntitlements).not.toHaveBeenCalled();
  });
});
