// @vitest-environment jsdom
/**
 * Review fixes: student-only suppression (`institute`), `ready`, intro copy, the ATS panel without
 * the AI writer, and plain refusals in the AI tools.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { button, cleanup, click, flush, render, text } from "@/test-utils/render";
import type { ResolvedEntitlements } from "@/lib/api";
import type { ResumePolicyDto } from "@/lib/b2b/api";
import type { ATSReportV3 } from "@/types/atsReport";

const getPolicy = vi.fn<() => Promise<ResumePolicyDto>>();
const aiRewrite = vi.fn();
let entitlements: Partial<ResolvedEntitlements> | undefined;
let entitlementsFetched = true;

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "user_1" }, isLoaded: true }) }));
vi.mock("sonner", () => ({ toast: vi.fn() }));
vi.mock("@/hooks/queries/useEntitlementsQuery", () => ({ useEntitlementsQuery: () => ({ data: entitlements, isFetched: entitlementsFetched }) }));
vi.mock("@/lib/b2b/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/b2b/api")>()),
  resumePolicyApi: { get: () => getPolicy() },
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  resumeApi: { aiRewrite: (b: unknown) => aiRewrite(b) },
}));

const guard = await import("../ResumePolicyGuard");
const { FixMistakesPanel } = await import("@/components/resume-canvas/FixMistakesPanel");

const student = { workspace: { context: "institute", role: "student", institution: { id: "i1", name: "ABC College" }, products: null, studentMenu: null } } as Partial<ResolvedEntitlements>;
function policy(over: Partial<ResumePolicyDto> = {}): ResumePolicyDto {
  return { context: "institute", institute: { id: "i1", name: "ABC College" }, enabled: true, limit: 3, used: 1, remaining: 2, features: { aiWriter: true, atsCheck: true, coverLetter: true }, ...over };
}
const setCookie = (v: string | null) => {
  // The remembered workspace counts only for the account that chose it (ix_ctx_u = that user).
  (window as unknown as { Clerk?: unknown }).Clerk = { user: { id: "user_test" } };
  document.cookie = v ? `ix_ctx=${v}; Path=/` : "ix_ctx=; Path=/; Max-Age=0";
  document.cookie = v ? "ix_ctx_u=user_test; Path=/" : "ix_ctx_u=; Path=/; Max-Age=0";
};

function withClient(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
}
type Guard = ReturnType<typeof guard.useResumePolicyGuard>;
function mountGuard() {
  const latest: { current: Guard | null } = { current: null };
  function Probe() {
    latest.current = guard.useResumePolicyGuard();
    return null;
  }
  render(withClient(<Probe />));
  return latest;
}

beforeEach(() => {
  entitlementsFetched = true;
  getPolicy.mockResolvedValue(policy());
});
afterEach(() => {
  cleanup();
  setCookie(null);
  vi.clearAllMocks();
});

describe("who counts as institute (suppression and wording)", () => {
  it("staff in the institute workspace keep the personal checks: institute is false", async () => {
    setCookie("institute");
    entitlements = { workspace: { ...student.workspace!, role: "staff" } };
    const latest = mountGuard();
    await flush();
    expect(latest.current).toMatchObject({ institute: false, policy: null, ready: true });
  });

  it("a student is institute at once, before the policy arrives", async () => {
    setCookie("institute");
    entitlements = student;
    let resolve: (p: ResumePolicyDto) => void = () => undefined;
    getPolicy.mockReturnValue(new Promise((r) => (resolve = r)));
    const latest = mountGuard();
    expect(latest.current).toMatchObject({ institute: true, policy: null, ready: false });
    resolve(policy());
    await flush();
    expect(latest.current!.ready).toBe(true);
    expect(latest.current!.policy).not.toBeNull();
  });
});

describe("ready", () => {
  it("personal context (cookie) is ready immediately, even before entitlements load", () => {
    setCookie("personal");
    entitlements = undefined;
    entitlementsFetched = false;
    expect(mountGuard().current!.ready).toBe(true);
    cleanup();
    setCookie(null);
    expect(mountGuard().current!.ready).toBe(true);
  });

  it("institute cookie waits for entitlements", () => {
    setCookie("institute");
    entitlements = undefined;
    entitlementsFetched = false;
    expect(mountGuard().current!.ready).toBe(false);
  });
});

describe("institute intro copy promises only what is on", () => {
  it.each([
    [{ aiWriter: false, atsCheck: false }, /tailored draft and an ATS score/],
    [{ aiWriter: false, atsCheck: true }, /draft tailored to that job\.$/],
    [{ aiWriter: true, atsCheck: false }, /^Pick a template and bring in an old CV; we fill the sections in\. Then check its ATS score/],
    [{ aiWriter: true, atsCheck: true }, /^Pick a template and bring in an old CV; we fill the sections in\.$/],
  ])("off=%o", (off, expected) => {
    const copy = guard.instituteResumeIntro(off);
    expect(copy).toMatch(expected);
    if (off.aiWriter) expect(copy).not.toMatch(/LinkedIn|tailored/);
    if (off.atsCheck) expect(copy).not.toMatch(/ATS/);
  });
});

describe("ATS panel (FixMistakesPanel)", () => {
  const report = {
    categories: {
      content: { checks: [{ id: "bulletsConsistency", status: "fail", score: 60, issues: [{ title: "Weak bullet", excerpt: "Built a small internal tool for the team", kind: "negative" }] }] },
    },
    issueCount: 1,
  } as unknown as ATSReportV3;
  const panel = (extra: Partial<React.ComponentProps<typeof FixMistakesPanel>>) => (
    <FixMistakesPanel
      report={report}
      score={60}
      checking={false}
      edited={false}
      resolved={new Set()}
      activeId={null}
      onLocate={vi.fn()}
      onApply={() => true}
      onIgnore={vi.fn()}
      onRecheck={vi.fn()}
      liveText="Built a small internal tool for the team"
      reportText="Built a small internal tool for the team"
      {...extra}
    />
  );

  it("with the AI writer: Rewrite with AI, Fix all and Job match are there (unchanged)", () => {
    render(panel({ onTailor: vi.fn(), onFixAll: vi.fn() }));
    expect(button("Rewrite with AI")).toBeTruthy();
    expect(button("Fix all with AI")).toBeTruthy();
    expect(button("Job match")).toBeTruthy();
  });

  it("aiOff (and the page leaving out onTailor/onFixAll): no AI actions", () => {
    render(panel({ aiOff: true }));
    expect(() => button("Rewrite with AI")).toThrow();
    expect(() => button("Fix all with AI")).toThrow();
    expect(() => button("Job match")).toThrow();
    expect(button("Run the check again")).toBeTruthy();
  });

  it("edited: keeps the last full-check score and asks to run the check again", () => {
    render(panel({ edited: true, score: 72 }));
    expect(text()).toMatch(/last full check/i);
    expect(text()).toMatch(/run the check again/i);
    expect(button("Run the check again")).toBeTruthy();
  });

  it("an AI refusal reads in plain words, not 'Couldn't reach AI'", async () => {
    aiRewrite.mockRejectedValue({ isAxiosError: true, response: { status: 403, data: { code: "RESUME_FEATURE_OFF", details: { feature: "aiWriter" } } } });
    render(panel({}));
    click(button("Rewrite with AI"));
    await flush();
    expect(text()).toContain("AI writing isn't part of your institute plan.");
    expect(text()).not.toContain("Couldn't reach AI");
  });
});

describe("ResumeFeatureGate still works with the staff fix", () => {
  it("staff never see the institute notice (policy is never fetched for them)", async () => {
    const { ResumeFeatureGate } = await import("../ResumePolicyNotice");
    entitlements = { workspace: { ...student.workspace!, role: "staff" } };
    const { container } = render(withClient(<ResumeFeatureGate feature="aiWriter"><p>TOOL</p></ResumeFeatureGate>));
    await flush();
    expect(container.textContent).toBe("TOOL");
    expect(getPolicy).not.toHaveBeenCalled();
  });
});
