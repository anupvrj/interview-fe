import type { InstituteWorkspace, ResolvedEntitlements } from "@/lib/api";

export const studentWorkspace: InstituteWorkspace = {
  context: "institute",
  role: "student",
  institution: { id: "i1", name: "Test College" },
  products: { aiMockInterview: true, codingRound: true, systemDesign: true },
  studentMenu: null,
};

export const staffWorkspace: InstituteWorkspace = {
  context: "institute",
  role: "staff",
  institution: { id: "i1", name: "Test College" },
  products: null,
  studentMenu: null,
};

/** Entitlements as the server sends them; `workspace` decides the context. */
export function entitlements(workspace: InstituteWorkspace | null, extra: Partial<ResolvedEntitlements> = {}): Partial<ResolvedEntitlements> {
  return {
    plan: "free",
    isFreeTier: true,
    canPurchaseTrial: !workspace,
    showTrialUpsell: !workspace,
    entitlements: { aiMockInterview: false, codingRound: false, systemDesign: false, ixScore: false } as unknown as ResolvedEntitlements["entitlements"],
    workspace,
    ...extra,
  };
}

/** Nothing that looks like a price, plan, trial or checkout. */
export const SALES_WORDS = /₹|trial|upgrade|pricing|compare plans|view plans|general pass|tech basic|tech pro|checkout|buy credits|credits/i;
