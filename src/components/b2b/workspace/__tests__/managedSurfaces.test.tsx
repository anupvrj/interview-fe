// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AxiosAdapter } from "axios";
import { cleanup, flush, render, text } from "@/test-utils/render";
import type { ResolvedEntitlements } from "@/lib/api";
import { entitlements, staffWorkspace, studentWorkspace } from "./fixtures";

const ent = vi.hoisted(() => ({ data: null as Partial<ResolvedEntitlements> | null }));
vi.mock("@/hooks/useEntitlements", () => ({
  useEntitlements: () => ({ data: ent.data, loading: false, refresh: async () => undefined, canUse: () => false, canUsePlatformFeature: () => false }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/skill-graph", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/usePlatformFeatures", () => ({
  usePlatformFeatures: () => ({
    isLoading: false,
    matchPath: () => ({ key: "skill_graph", name: "Skill Graph", builtIn: false, accessible: true, status: "live", category: "candidate" }),
  }),
}));
vi.mock("@/components/roles/ActiveRoleProvider", () => ({ useActiveRole: () => ({ activeRole: "candidate", profile: { accessRole: "user" } }) }));
vi.mock("@/lib/platform-features", () => ({ isFeatureAccessExemptPath: () => false, isFeatureAccessibleForActiveRole: () => true }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn(), info: vi.fn() } }));

import { PracticeReadyBadge } from "@/components/b2b/workspace/PracticeReadyBadge";
import { INSTITUTE_PLAN_NAV_LABEL, withInstitutePlanLabel } from "@/lib/dashboard-nav";
import { FeatureRouteGuard } from "@/components/features/FeatureRouteGuard";
import { apiClient } from "@/lib/api";
import { isManagedByInstituteError, managedByInstituteErrorMessage } from "@/lib/b2b/managedByInstitute";

beforeEach(() => {
  ent.data = entitlements(null);
  toastError.mockReset();
});
afterEach(() => cleanup());

describe("PracticeReadyBadge (interview and coding setup headers)", () => {
  it("personal: Ready · N credits", () => {
    render(<PracticeReadyBadge creditsAvailable={1250} />);
    expect(text()).toBe("Ready · 1,250 credits");
  });

  it.each([studentWorkspace, staffWorkspace])("workspace: Ready, no credit balance", (ws) => {
    ent.data = entitlements(ws);
    render(<PracticeReadyBadge creditsAvailable={1250} />);
    expect(text()).toBe("Ready");
  });
});

describe("Subscription nav item", () => {
  const sub = { title: "Subscription", href: "/dashboard/plan" };
  const other = { title: "My Profile", href: "/dashboard/profile" };

  it("personal: unchanged", () => {
    expect(withInstitutePlanLabel(sub, false)).toEqual(sub);
    expect(withInstitutePlanLabel(other, false)).toEqual(other);
  });

  it("workspace: same link, labelled as the institute's plan", () => {
    expect(withInstitutePlanLabel(sub, true)).toEqual({ title: INSTITUTE_PLAN_NAV_LABEL, href: "/dashboard/plan" });
    expect(INSTITUTE_PLAN_NAV_LABEL).toBe("Institute plan");
    expect(withInstitutePlanLabel(other, true)).toEqual(other);
  });
});

describe("FeatureRouteGuard plan-locked page", () => {
  it("personal: upgrade message as today", () => {
    render(<FeatureRouteGuard><p>FEATURE</p></FeatureRouteGuard>);
    expect(text()).toContain("Skill Graph is not in your plan");
    expect(text()).toContain("Upgrade your plan");
  });

  it("workspace: managed by the institute, no upgrade", () => {
    ent.data = entitlements(studentWorkspace);
    render(<FeatureRouteGuard><p>FEATURE</p></FeatureRouteGuard>);
    expect(text()).toContain("Skill Graph isn't part of your institute plan");
    expect(text()).toContain("managed by Test College");
    expect(text()).not.toMatch(/upgrade/i);
  });
});

describe("409 MANAGED_BY_INSTITUTE", () => {
  const refuse = (status: number, data: unknown): AxiosAdapter => (config) =>
    Promise.reject(Object.assign(new Error("refused"), { isAxiosError: true, config, response: { status, data, headers: {}, config, statusText: "" } }));

  it("recognises the refusal only by status and code", () => {
    expect(isManagedByInstituteError({ response: { status: 409, data: { code: "MANAGED_BY_INSTITUTE" } } })).toBe(true);
    expect(isManagedByInstituteError({ response: { status: 409, data: { code: "RESUME_CHANGED_ELSEWHERE" } } })).toBe(false);
    expect(isManagedByInstituteError({ response: { status: 403, data: { code: "MANAGED_BY_INSTITUTE" } } })).toBe(false);
    expect(managedByInstituteErrorMessage({ response: { data: {} } })).toBe(
      "Your plan is managed by your institute. Contact your placement office if you need more.",
    );
  });

  it("any payments/trial call shows one plain toast with the server's message", async () => {
    const message = "Your plan is managed by Test College. Contact your placement office.";
    await expect(
      apiClient.post("/payments/create-order", {}, { adapter: refuse(409, { code: "MANAGED_BY_INSTITUTE", message }) }),
    ).rejects.toBeTruthy();
    await flush();
    expect(toastError).toHaveBeenCalledWith(message, { id: "managed-by-institute" });
  });

  it("other errors: no managed toast", async () => {
    await expect(apiClient.post("/trial/start", {}, { adapter: refuse(400, { message: "Bad" }) })).rejects.toBeTruthy();
    await flush();
    expect(toastError).not.toHaveBeenCalled();
  });
});
