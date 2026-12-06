// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, text } from "@/test-utils/render";
import type { ResolvedEntitlements } from "@/lib/api";

vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});

const ent = vi.hoisted(() => ({ data: null as Partial<ResolvedEntitlements> | null }));
vi.mock("@/hooks/useEntitlements", () => ({ useEntitlements: () => ({ data: ent.data }) }));

import { PracticeLockedGate } from "@/components/upsell/PracticeLockedGate";

describe("PracticeLockedGate", () => {
  afterEach(() => cleanup());

  it("personal context shows the trial offer", async () => {
    ent.data = { workspace: null };
    render(<PracticeLockedGate type="ai" showTrialUpsell />);
    expect(text()).toContain("Start free trial");
    expect(text()).toContain("Compare plans");
  });

  it("the institute workspace never shows plans, prices or a trial", async () => {
    ent.data = {
      workspace: { context: "institute", role: "student", institution: { id: "i1", name: "Test College" }, products: { aiMockInterview: false, codingRound: false, systemDesign: false }, studentMenu: null },
    };
    render(<PracticeLockedGate type="coding" showTrialUpsell />);
    const shown = text();
    expect(shown).toContain("Coding round practice isn't part of your institute plan");
    expect(shown).toContain("managed by Test College");
    expect(shown).not.toMatch(/trial|upgrade|plans|pricing/i);
    expect(document.querySelector("a[href*='checkout'], a[href*='pricing']")).toBeNull();
  });
});
