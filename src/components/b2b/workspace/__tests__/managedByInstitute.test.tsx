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
  useEntitlements: () => ({
    data: ent.data,
    loading: ent.loading,
    refresh: async () => undefined,
    canUse: () => false,
    canUsePlatformFeature: () => false,
  }),
}));
const prof = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("@/hooks/queries/useProfileQuery", () => ({ useProfileQuery: () => ({ data: prof.data }) }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "u1" }, isLoaded: true }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api", async (orig) => {
  const actual = await orig<typeof import("@/lib/api")>();
  return {
    ...actual,
    planApi: { ...actual.planApi, getAllPlans: vi.fn().mockResolvedValue([]) },
    paymentApi: { ...actual.paymentApi, getSubscription: vi.fn().mockResolvedValue({ plan: "trial", status: "expired", isExpired: true, expiredPlanId: "trial" }) },
  };
});

import {
  InstituteManagedGate,
  ManagedByInstitute,
  ManagedByInstituteDialog,
} from "@/components/b2b/workspace/ManagedByInstitute";
import { TrialUpsellDialog } from "@/components/upsell/TrialUpsellDialog";
import { UpgradeUpsellDialog } from "@/components/upsell/UpgradeUpsellDialog";
import { LockedFeatureOverlay } from "@/components/upsell/LockedFeatureOverlay";
import { IxReportLockedGate } from "@/components/ix-score/IxReportLockedGate";
import { SubscriptionExpiredBanner } from "@/components/SubscriptionExpiredBanner";
import { SubscriptionExpiredDialog } from "@/components/SubscriptionExpiredDialog";
import { useUpsellState } from "@/components/upsell/useUpsellState";

const linkedStudentProfile = {
  membership: { institutionId: "i1", role: "student", status: "active", batchIds: [], primaryBatchId: null, linkedExistingAccount: true },
};

const managedCard = () => document.querySelector("[data-testid='managed-by-institute']");
const salesLinks = () => document.querySelector("a[href*='checkout'], a[href*='pricing'], a[href*='purchase-credits']");

beforeEach(() => {
  ent.data = entitlements(null);
  ent.loading = false;
  prof.data = null;
});
afterEach(() => cleanup());

describe("ManagedByInstitute", () => {
  it("renders nothing in personal context", () => {
    render(<ManagedByInstitute />);
    expect(managedCard()).toBeNull();
    expect(text()).toBe("");
  });

  it("names the institute and the placement office for students", () => {
    ent.data = entitlements(studentWorkspace);
    render(<ManagedByInstitute />);
    const shown = text();
    expect(shown).toContain("Your plan is managed by Test College");
    expect(shown).toContain("Contact your placement office if you need more.");
    expect(shown).toContain("Back to dashboard");
    expect(shown).not.toMatch(SALES_WORDS);
    expect(salesLinks()).toBeNull();
    // Institute-only student: nothing to switch to.
    expect(shown).not.toContain("Switch to your personal account");
  });

  it("offers the personal account to students who also have one", () => {
    ent.data = entitlements(studentWorkspace);
    prof.data = linkedStudentProfile;
    render(<ManagedByInstitute />);
    expect(text()).toContain("Switch to your personal account to manage your own plan");
  });

  it("staff see the contract line, never the switch", () => {
    ent.data = entitlements(staffWorkspace);
    prof.data = linkedStudentProfile;
    render(<ManagedByInstitute />);
    const shown = text();
    expect(shown).toContain("Your plan is managed by Test College");
    expect(shown).toContain("covered by your institute's contract");
    expect(shown).not.toContain("Switch to your personal account");
    expect(shown).not.toMatch(SALES_WORDS);
  });

  it("dialog form says the same and has no checkout", () => {
    ent.data = entitlements(studentWorkspace);
    render(<ManagedByInstituteDialog open onOpenChange={() => undefined} />);
    expect(text()).toContain("Your plan is managed by Test College");
    expect(text()).not.toMatch(SALES_WORDS);
  });
});

describe("InstituteManagedGate", () => {
  const page = <p>PAGE CONTENT</p>;

  it("personal context: the page as today", () => {
    render(<InstituteManagedGate>{page}</InstituteManagedGate>);
    expect(text()).toBe("PAGE CONTENT");
  });

  it("workspace (student and staff): the managed card instead of the page", () => {
    for (const ws of [studentWorkspace, staffWorkspace]) {
      ent.data = entitlements(ws);
      render(<InstituteManagedGate>{page}</InstituteManagedGate>);
      expect(text()).not.toContain("PAGE CONTENT");
      expect(managedCard()).not.toBeNull();
      cleanup();
    }
  });

  it("holds the page while the context is unknown, unless told not to (public pages)", () => {
    ent.data = null;
    ent.loading = true;
    render(<InstituteManagedGate>{page}</InstituteManagedGate>);
    expect(text()).not.toContain("PAGE CONTENT");
    cleanup();
    render(<InstituteManagedGate waitForEntitlements={false}>{page}</InstituteManagedGate>);
    expect(text()).toBe("PAGE CONTENT");
  });
});

describe("TrialUpsellDialog", () => {
  it("personal: the trial offer as today", () => {
    render(<TrialUpsellDialog open onOpenChange={() => undefined} variant="feature_locked" />);
    expect(text()).toMatch(/free trial/i);
  });

  it("workspace: automatic promos never show", () => {
    ent.data = entitlements(studentWorkspace);
    for (const variant of ["dashboard_promo", "onboarding_complete"] as const) {
      render(<TrialUpsellDialog open onOpenChange={() => undefined} variant={variant} />);
      expect(text()).toBe("");
      cleanup();
    }
  });

  it("workspace: a locked feature shows the managed message, no trial", () => {
    ent.data = entitlements(studentWorkspace);
    render(<TrialUpsellDialog open onOpenChange={() => undefined} variant="practice_ai" />);
    expect(text()).toContain("Your plan is managed by Test College");
    expect(text()).not.toMatch(SALES_WORDS);
  });
});

describe("UpgradeUpsellDialog", () => {
  it("personal: plan, price and upgrade as today", async () => {
    render(<UpgradeUpsellDialog open onOpenChange={() => undefined} targetPlan="tech_basic" />);
    await flush();
    expect(text()).toContain("Upgrade to Tech Basic");
    expect(text()).toContain("₹");
  });

  it("workspace (student and staff): managed message only", async () => {
    for (const ws of [studentWorkspace, staffWorkspace]) {
      ent.data = entitlements(ws);
      render(<UpgradeUpsellDialog open onOpenChange={() => undefined} targetPlan="tech_basic" />);
      await flush();
      expect(text()).toContain("Your plan is managed by Test College");
      expect(text()).not.toMatch(SALES_WORDS);
      cleanup();
    }
  });
});

describe("LockedFeatureOverlay", () => {
  const overlay = (
    <LockedFeatureOverlay
      title="Detailed interview report"
      description="Unlock with General Pass or higher."
      badge="General Pass"
      ctaLabel="Upgrade to General Pass"
      ctaHref="/checkout?plan=general_pass"
    />
  );

  it("personal: badge and upgrade link as today", () => {
    render(overlay);
    expect(text()).toContain("General Pass required");
    expect(salesLinks()).not.toBeNull();
  });

  it("workspace: no badge, no upgrade link, the managed line", () => {
    ent.data = entitlements(studentWorkspace);
    render(overlay);
    expect(text()).toContain("Detailed interview report");
    expect(text()).toContain("Your plan is managed by Test College");
    expect(text()).not.toMatch(SALES_WORDS);
    expect(salesLinks()).toBeNull();
  });
});

describe("IxReportLockedGate", () => {
  it("personal: upgrade and compare plans as today", () => {
    render(<IxReportLockedGate />);
    expect(text()).toContain("Upgrade & unlock");
    expect(salesLinks()).not.toBeNull();
  });

  it("workspace: managed card, no plans", () => {
    ent.data = entitlements(studentWorkspace);
    render(<IxReportLockedGate />);
    expect(text()).toContain("The iX Report isn't part of your institute plan");
    expect(text()).not.toMatch(SALES_WORDS);
    expect(salesLinks()).toBeNull();
  });
});

describe("Subscription expired banner and dialog", () => {
  it("personal: the expired trial banner as today", async () => {
    render(<SubscriptionExpiredBanner />);
    await flush();
    expect(text()).toMatch(/Upgrade plan|Renew subscription/);
  });

  it("workspace: nothing", async () => {
    ent.data = entitlements(studentWorkspace);
    render(<SubscriptionExpiredBanner />);
    render(<SubscriptionExpiredDialog open onOpenChange={() => undefined} expiredPlanId="trial" />);
    await flush();
    expect(text()).toBe("");
  });

  it("personal: the expired dialog as today", () => {
    render(<SubscriptionExpiredDialog open onOpenChange={() => undefined} expiredPlanId="trial" />);
    expect(text()).toContain("Your trial ended");
  });
});

describe("useUpsellState", () => {
  function Probe() {
    const s = useUpsellState();
    return <p>{`trial:${String(s.showTrialUpsell)} promo:${String(s.shouldShowTrialPromo())}`}</p>;
  }

  it("personal free user: the trial promo can show", () => {
    render(<Probe />);
    expect(text()).toBe("trial:true promo:true");
  });

  it("workspace: never, even if the server flag were on", () => {
    ent.data = entitlements(studentWorkspace, { showTrialUpsell: true });
    render(<Probe />);
    expect(text()).toBe("trial:false promo:false");
  });
});
