// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, flush, render } from "@/test-utils/render";
import type { ResolvedEntitlements } from "@/lib/api";
import type { ResumePolicyDto } from "@/lib/b2b/api";

const getPolicy = vi.fn<() => Promise<ResumePolicyDto>>();
const toastFn = vi.fn();
let entitlements: Partial<ResolvedEntitlements> | undefined;

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "user_1" }, isLoaded: true }) }));
vi.mock("sonner", () => ({ toast: (...a: unknown[]) => toastFn(...a) }));
vi.mock("@/hooks/queries/useEntitlementsQuery", () => ({ useEntitlementsQuery: () => ({ data: entitlements }) }));
vi.mock("@/lib/b2b/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/b2b/api")>()),
  resumePolicyApi: { get: () => getPolicy() },
}));

const { B2BApiError } = await import("@/lib/b2b/api");
const guard = await import("../ResumePolicyGuard");
const { ResumeFeatureGate, ResumeAllowance } = await import("../ResumePolicyNotice");

function policy(over: Partial<ResumePolicyDto> = {}): ResumePolicyDto {
  return {
    context: "institute",
    institute: { id: "i1", name: "ABC College" },
    enabled: true,
    limit: 3,
    used: 2,
    remaining: 1,
    features: { aiWriter: true, atsCheck: true, coverLetter: true },
    ...over,
  };
}
const studentWorkspace = { workspace: { context: "institute", role: "student", institution: { id: "i1", name: "ABC College" }, products: null, studentMenu: null } } as Partial<ResolvedEntitlements>;
const refusal = (code: string, details?: object) => ({ isAxiosError: true, response: { status: 403, data: { code, message: "server text", details } } });

beforeEach(() => {
  getPolicy.mockResolvedValue(policy());
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("resume policy rules (pure)", () => {
  it("allowance line: N of M, singular, unlimited", () => {
    expect(guard.resumeAllowanceText({ limit: 3, used: 2 })).toBe("2 of 3 resumes used");
    expect(guard.resumeAllowanceText({ limit: 1, used: 0 })).toBe("0 of 1 resume used");
    expect(guard.resumeAllowanceText({ limit: null, used: 7 })).toBe("Unlimited resumes");
  });

  it("create block: at/over the limit, builder off, otherwise none", () => {
    expect(guard.resumeCreateBlock(policy())).toBeNull();
    expect(guard.resumeCreateBlock(policy({ limit: null, used: 40 }))).toBeNull();
    expect(guard.resumeCreateBlock(policy({ used: 3 }))).toMatchObject({
      code: "RESUME_LIMIT",
      message: "Your institute allows 3 resumes per student. Delete one to make a new one.",
    });
    expect(guard.resumeCreateBlock(policy({ used: 5 }))?.code).toBe("RESUME_LIMIT");
    expect(guard.resumeCreateBlock(policy({ enabled: false }))).toMatchObject({ code: "RESUME_OFF", title: "Resume builder isn't part of your institute plan" });
    expect(guard.resumeCreateBlock(null)).toBeNull();
    expect(guard.resumeCreateBlock(policy({ context: "personal", institute: null, enabled: false }))).toBeNull();
  });

  it("feature off: each flag on its own, and all of them when the builder is off", () => {
    const p = policy({ features: { aiWriter: false, atsCheck: true, coverLetter: false } });
    expect(guard.resumeFeatureOff(p, "aiWriter")).toBe(true);
    expect(guard.resumeFeatureOff(p, "atsCheck")).toBe(false);
    expect(guard.resumeFeatureOff(p, "coverLetter")).toBe(true);
    const off = policy({ enabled: false });
    expect(["aiWriter", "atsCheck", "coverLetter"].every((f) => guard.resumeFeatureOff(off, f as "aiWriter"))).toBe(true);
    expect(guard.resumeFeatureOff(null, "aiWriter")).toBe(false);
  });

  it("maps each RESUME_* refusal to plain copy (never the server's or an upgrade message)", () => {
    expect(guard.resumeRefusalFrom(refusal("RESUME_LIMIT", { limit: 3, used: 3 }))?.message).toBe(
      "Your institute allows 3 resumes per student. Delete one to make a new one.",
    );
    expect(guard.resumeRefusalFrom(refusal("RESUME_LIMIT"))?.message).toBe("You've reached your institute's resume limit. Delete one to make a new one.");
    expect(guard.resumeRefusalFrom(refusal("RESUME_OFF"))?.message).toBe("Resume builder isn't part of your institute plan.");
    expect(guard.resumeRefusalFrom(refusal("RESUME_FEATURE_OFF", { feature: "aiWriter" }))?.message).toBe("AI writing isn't part of your institute plan.");
    expect(guard.resumeRefusalFrom(refusal("RESUME_FEATURE_OFF", { feature: "atsCheck" }))?.message).toBe("ATS check isn't part of your institute plan.");
    expect(guard.resumeRefusalFrom(refusal("RESUME_FEATURE_OFF", { feature: "coverLetter" }))?.message).toBe("Cover letters aren't part of your institute plan.");
    expect(guard.resumeRefusalFrom(refusal("RESUME_FEATURE_OFF"))?.message).toBe("This isn't part of your institute plan.");
    // Already converted by the B2B client.
    expect(guard.resumeRefusalFrom(new B2BApiError("x", "RESUME_OFF", undefined, 403))?.code).toBe("RESUME_OFF");
    for (const r of ["RESUME_LIMIT", "RESUME_OFF", "RESUME_FEATURE_OFF"]) {
      expect(guard.resumeRefusalFrom(refusal(r))?.message).not.toMatch(/upgrade|plan\b.*price|trial/i);
    }
  });

  it("ignores everything else (personal plan gates, network errors)", () => {
    expect(guard.resumeRefusalFrom(refusal("SELF_PRACTICE_LIMIT"))).toBeNull();
    expect(guard.resumeRefusalFrom({ isAxiosError: true, response: { status: 403, data: { gate: "resume_download", upgradePlan: "general_pass" } } })).toBeNull();
    expect(guard.resumeRefusalFrom(new Error("Network Error"))).toBeNull();
    expect(guard.resumeRefusalFrom(undefined)).toBeNull();
  });
});

type Guard = ReturnType<typeof guard.useResumePolicyGuard>;
function mountGuard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const latest: { current: Guard | null } = { current: null };
  function Probe() {
    latest.current = guard.useResumePolicyGuard();
    return null;
  }
  render(
    <QueryClientProvider client={client}>
      <Probe />
    </QueryClientProvider>,
  );
  return latest;
}

describe("useResumePolicyGuard", () => {

  it("personal context: never fetches the policy and changes nothing", async () => {
    entitlements = { workspace: null };
    const latest = mountGuard();
    await flush();
    expect(getPolicy).not.toHaveBeenCalled();
    expect(latest.current).toMatchObject({ institute: false, policy: null, createBlock: null, featureOff: { aiWriter: false, atsCheck: false, coverLetter: false } });
  });

  it("staff in the institute workspace: personal plan checks stay (server applies them), no policy fetch", async () => {
    entitlements = { workspace: { ...studentWorkspace.workspace!, role: "staff" } };
    const latest = mountGuard();
    await flush();
    expect(getPolicy).not.toHaveBeenCalled();
    expect(latest.current).toMatchObject({ institute: false, policy: null, createBlock: null });
  });

  it("student in the institute workspace: loads the policy and exposes the limit and features", async () => {
    entitlements = studentWorkspace;
    getPolicy.mockResolvedValue(policy({ used: 3, features: { aiWriter: false, atsCheck: true, coverLetter: false } }));
    const latest = mountGuard();
    await flush();
    expect(getPolicy).toHaveBeenCalledTimes(1);
    expect(latest.current!.createBlock?.code).toBe("RESUME_LIMIT");
    expect(latest.current!.featureOff).toEqual({ aiWriter: true, atsCheck: false, coverLetter: true, jobMatch: false });
  });

  it("handleRefusal: plain toast + refetch for RESUME_*, false for other errors", async () => {
    entitlements = studentWorkspace;
    const latest = mountGuard();
    await flush();
    let handled = false;
    await act(async () => {
      handled = latest.current!.handleRefusal(refusal("RESUME_LIMIT", { limit: 3, used: 3 }));
    });
    expect(handled).toBe(true);
    expect(toastFn).toHaveBeenCalledWith("Your institute allows 3 resumes per student. Delete one to make a new one.", { id: "resume-policy:RESUME_LIMIT" });
    await flush();
    expect(getPolicy).toHaveBeenCalledTimes(2);
    expect(latest.current!.handleRefusal(new Error("boom"))).toBe(false);
    expect(toastFn).toHaveBeenCalledTimes(1);
  });
});

describe("ResumeFeatureGate and ResumeAllowance", () => {
  function gate(feature: "aiWriter" | "atsCheck" | "coverLetter") {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <ResumeFeatureGate feature={feature}>
          <p>THE TOOL</p>
        </ResumeFeatureGate>
      </QueryClientProvider>,
    );
  }

  it.each([
    ["aiWriter", "AI writing isn't part of your institute plan"],
    ["atsCheck", "ATS check isn't part of your institute plan"],
    ["coverLetter", "Cover letters aren't part of your institute plan"],
  ] as const)("%s off: the tool is replaced by a calm notice", async (feature, title) => {
    entitlements = studentWorkspace;
    getPolicy.mockResolvedValue(policy({ features: { aiWriter: true, atsCheck: true, coverLetter: true, [feature]: false } }));
    const { container } = gate(feature);
    await flush();
    expect(container.textContent).toContain(title);
    expect(container.textContent).toContain("Ask your placement office if you need it.");
    expect(container.textContent).not.toContain("THE TOOL");
    expect(container.textContent).not.toMatch(/upgrade|trial|pricing/i);
  });

  it("feature on, or personal context: the tool shows as before", async () => {
    entitlements = studentWorkspace;
    const on = gate("aiWriter");
    await flush();
    expect(on.container.textContent).toBe("THE TOOL");
    cleanup();
    entitlements = { workspace: null };
    const personal = gate("aiWriter");
    await flush();
    expect(personal.container.textContent).toBe("THE TOOL");
  });

  it("allowance line names the institute", () => {
    const { container } = render(<ResumeAllowance policy={policy()} />);
    expect(container.textContent).toBe("2 of 3 resumes used · set by ABC College");
  });

  it("allowance line is hidden when unlimited", () => {
    const { container } = render(<ResumeAllowance policy={policy({ limit: null, used: 7 })} />);
    expect(container.textContent).toBe("");
    expect(container.querySelector('[data-testid="resume-allowance"]')).toBeNull();
  });

  it("allowance line still shows for a real numeric limit", () => {
    const { container } = render(<ResumeAllowance policy={policy({ limit: 1, used: 0 })} />);
    expect(container.textContent).toBe("0 of 1 resume used · set by ABC College");
  });
});
