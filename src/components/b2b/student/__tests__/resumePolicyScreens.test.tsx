// @vitest-environment jsdom
/**
 * The resume home and the cover letter dialog, in personal context and in the institute workspace.
 * Only the APIs and the browser-only pieces (motion, next/*, fonts, the Chrome extension) are mocked.
 */
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { button, cleanup, click, flush, render, text } from "@/test-utils/render";
import type { ResolvedEntitlements, Resume } from "@/lib/api";
import type { ResumePolicyDto } from "@/lib/b2b/api";

const push = vi.fn();
const getPolicy = vi.fn<() => Promise<ResumePolicyDto>>();
const checkResumeLimit = vi.fn(async () => ({ allowed: true }));
const aiCoverLetter = vi.fn();
let entitlements: ResolvedEntitlements;
let resumes: Resume[] = [];
let listFailed = false;
const refetch = vi.fn();

vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: { id: "user_1" }, isLoaded: true }) }));
vi.mock("sonner", () => ({ toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/dashboard/resumes" }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => createElement("a", { href, ...rest }, children) }));
vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => createElement("img", { alt }) }));
vi.mock("motion/react", () => {
  const passthrough = (tag: string) => ({ children, initial: _i, animate: _a, transition: _t, ...rest }: Record<string, unknown> & { children?: ReactNode }) =>
    createElement(tag, rest, children);
  return { motion: new Proxy({}, { get: (_, tag: string) => passthrough(tag) }), useReducedMotion: () => true };
});
vi.mock("@/components/dashboard-2026/ui", () => ({ dash2026Scope: "", EASE: [0, 0, 1, 1], Eyebrow: ({ children }: { children: ReactNode }) => createElement("p", null, children) }));
vi.mock("@/components/marketing-2026/primitives", () => ({ Mono: ({ children }: { children: ReactNode }) => createElement("span", null, children) }));
vi.mock("@/lib/resume-template-availability", () => ({
  useResumeTemplateAvailability: () => ({ disabledTemplateIds: [], templateOrder: [], overrides: {}, ready: true }),
  arrangeResumeTemplates: <T,>(t: T[]) => t,
  useTemplateDisplayName: () => (_id: string, fallback: string) => fallback,
}));
vi.mock("@/hooks/queries/useResumesQuery", () => ({ useResumesQuery: () => ({ data: listFailed ? undefined : resumes, isLoading: false, isLoadingError: listFailed, refetch }) }));
vi.mock("@/hooks/useDashboardInvalidation", () => ({ useDashboardInvalidation: () => ({ invalidate: vi.fn() }) }));
vi.mock("@/lib/extension-resume-sync", () => ({ ensureExtensionSession: vi.fn(), notifyExtensionResumeCompiled: vi.fn(), pingInterviewTrixExtension: vi.fn(), resolveExtensionJobLink: vi.fn() }));
vi.mock("@/components/chrome-extension/AddToChromeButton", () => ({ AddToChromeButton: () => null }));
vi.mock("@/components/chrome-extension/ExtensionSyncedDialog", () => ({ ExtensionSyncedDialog: () => null }));
vi.mock("@/components/chrome-extension/ChromeIcon", () => ({ ChromeIcon: () => null }));
vi.mock("@/components/dashboard/DashboardResumesList", () => ({ DashboardResumesList: () => null }));
vi.mock("@/components/resume-editor/PlaceholderDataDialog", () => ({ PlaceholderDataDialog: () => null }));
vi.mock("@/components/upsell/TrialUpsellDialog", () => ({ TrialUpsellDialog: ({ open }: { open: boolean }) => (open ? createElement("p", null, "TRIAL UPSELL") : null) }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  entitlementApi: { getEntitlements: async () => entitlements },
  resumeApi: { checkResumeLimit: () => checkResumeLimit(), aiCoverLetter: (b: unknown) => aiCoverLetter(b), duplicate: vi.fn(), delete: vi.fn(), downloadPDF: vi.fn() },
}));
vi.mock("@/lib/b2b/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/b2b/api")>()),
  resumePolicyApi: { get: () => getPolicy() },
}));

const { ResumesHome } = await import("@/components/dashboard-2026/ResumesHome");
const { CoverLetterDialog } = await import("@/components/resume-canvas/CoverLetterDialog");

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
function ents(workspace: boolean): ResolvedEntitlements {
  return {
    entitlements: { resumeDownload: true, oneClickResumeOptimizer: true },
    canPurchaseTrial: true,
    workspace: workspace
      ? { context: "institute", role: "student", institution: { id: "i1", name: "ABC College" }, products: null, studentMenu: null }
      : null,
  } as unknown as ResolvedEntitlements;
}
const resume = (id: string, title: string) => ({ resumeId: id, title, templateId: "t1", updatedAt: "2026-11-20T10:00:00.000Z", content: {} }) as unknown as Resume;

/** Mounts and waits for the entitlements and then the policy to load. */
async function mount(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  await flush();
  await flush();
}
const newResume = () => button("New resume") as HTMLButtonElement;

beforeEach(() => {
  listFailed = false;
  resumes = [resume("r1", "Backend resume"), resume("r2", "Data resume")];
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Resume home — personal context (unchanged)", () => {
  beforeEach(() => {
    entitlements = ents(false);
  });

  it("no allowance line, no institute copy, the usual create and ATS entry points", async () => {
    await mount(<ResumesHome />);
    expect(getPolicy).not.toHaveBeenCalled();
    expect(document.querySelector("[data-testid=resume-allowance]")).toBeNull();
    expect(text()).not.toMatch(/institute/i);
    expect(newResume().disabled).toBe(false);
    expect(newResume().hasAttribute("aria-describedby")).toBe(false);
    expect(button("Check an ATS score").getAttribute("href")).toBe("/dashboard/ats-checker");
    // The dashed "New resume" tile in the grid is still there.
    expect(text()).toContain("From a template, LinkedIn or an old CV");
  });

  it("a resume with no picture yet shows a blank page, not the design's sample person", async () => {
    resumes = [{ ...resume("r1", "Backend resume"), templateId: "classic" }, { ...resume("r2", "Data resume"), thumbnailUrl: "https://s3/x.png" } as Resume];
    await mount(<ResumesHome />);
    const alts = Array.from(document.querySelectorAll("img"), (i) => i.getAttribute("alt") ?? "");
    expect(alts.some((a) => a.includes("Backend resume"))).toBe(false);
    expect(alts).toContain("Data resume — page 1");
  });

  it("the list can't load: says so, with a way to try again", async () => {
    listFailed = true;
    await mount(<ResumesHome />);
    expect(text()).not.toContain("Nothing here yet");
    click(button("Try again"));
    expect(refetch).toHaveBeenCalled();
  });

  it("New resume still checks the personal plan limit first", async () => {
    await mount(<ResumesHome />);
    click(newResume());
    await flush();
    expect(checkResumeLimit).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/dashboard/resumes/new");
  });
});

describe("Resume home — institute workspace", () => {
  beforeEach(() => {
    entitlements = ents(true);
  });

  it("shows the allowance and creates without the personal plan check", async () => {
    getPolicy.mockResolvedValue(policy());
    await mount(<ResumesHome />);
    expect(document.querySelector("[data-testid=resume-allowance]")!.textContent).toBe("2 of 3 resumes used · set by ABC College");
    expect(newResume().disabled).toBe(false);
    click(newResume());
    await flush();
    expect(checkResumeLimit).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/dashboard/resumes/new");
  });

  it("unlimited: no allowance line (nothing to report)", async () => {
    getPolicy.mockResolvedValue(policy({ limit: null, used: 9, remaining: null }));
    await mount(<ResumesHome />);
    expect(document.querySelector("[data-testid=resume-allowance]")).toBeNull();
    expect(text()).not.toContain("Unlimited resumes");
    // Create still works for an unlimited student.
    expect(newResume().disabled).toBe(false);
  });

  it("at the limit: New resume is disabled and the reason is written next to it", async () => {
    getPolicy.mockResolvedValue(policy({ used: 3, remaining: 0 }));
    await mount(<ResumesHome />);
    const btn = newResume();
    expect(btn.disabled).toBe(true);
    const reason = document.getElementById(btn.getAttribute("aria-describedby")!)!;
    expect(reason.textContent).toContain("Your institute allows 3 resumes per student. Delete one to make a new one.");
    expect(text()).not.toContain("From a template, LinkedIn or an old CV"); // the grid's "New resume" tile is gone
    expect(text()).not.toMatch(/upgrade|trial|pricing/i);
    // Existing resumes still open.
    expect(button("Backend resume").getAttribute("href")).toBe("/dashboard/resumes/r1/edit");
  });

  it("builder off: calm notice, no create, existing resumes still open, no ATS entry", async () => {
    getPolicy.mockResolvedValue(policy({ enabled: false }));
    await mount(<ResumesHome />);
    expect(text()).toContain("Resume builder isn't part of your institute plan");
    expect(text()).toContain("Your existing resumes still open");
    expect(newResume().disabled).toBe(true);
    expect(() => button("Check an ATS score")).toThrow();
    expect(button("Data resume").getAttribute("href")).toBe("/dashboard/resumes/r2/edit");
    expect(text()).not.toMatch(/upgrade|trial|pricing/i);
  });

  it("ATS check off: the ATS entry point is hidden, creating still works", async () => {
    getPolicy.mockResolvedValue(policy({ features: { aiWriter: true, atsCheck: false, coverLetter: true } }));
    await mount(<ResumesHome />);
    expect(() => button("Check an ATS score")).toThrow();
    expect(newResume().disabled).toBe(false);
  });
});

describe("Resume home — review fixes", () => {
  it("personal hero copy is the original sentence", async () => {
    entitlements = ents(false);
    await mount(<ResumesHome />);
    expect(text()).toContain("You get a tailored draft and an ATS score to push past 80.");
  });

  it("institute without the AI writer: hero and tiles don't promise LinkedIn or tailoring", async () => {
    entitlements = ents(true);
    getPolicy.mockResolvedValue(policy({ features: { aiWriter: false, atsCheck: true, coverLetter: true } }));
    await mount(<ResumesHome />);
    expect(text()).toContain("Pick a template and bring in an old CV; we fill the sections in. Then check its ATS score");
    expect(text()).toContain("From a template or an old CV");
    expect(text()).not.toContain("LinkedIn");
  });

  it("staff in the institute workspace keep the personal plan check (server applies it to them)", async () => {
    entitlements = { ...ents(true), workspace: { ...ents(true).workspace!, role: "staff" } } as ResolvedEntitlements;
    await mount(<ResumesHome />);
    expect(getPolicy).not.toHaveBeenCalled();
    click(newResume());
    await flush();
    expect(checkResumeLimit).toHaveBeenCalledTimes(1);
  });
});

describe("Cover letter dialog", () => {
  const dialog = () => <CoverLetterDialog open onOpenChange={vi.fn()} resumeText="Built things" name="Asha" />;

  it("personal context: the writer is there", async () => {
    entitlements = ents(false);
    await mount(dialog());
    expect(button("Write my cover letter")).toBeTruthy();
  });

  it("institute, cover letter off: notice instead of the writer", async () => {
    entitlements = ents(true);
    getPolicy.mockResolvedValue(policy({ features: { aiWriter: true, atsCheck: true, coverLetter: false } }));
    await mount(dialog());
    expect(text()).toContain("Cover letters aren't part of your institute plan");
    expect(() => button("Write my cover letter")).toThrow();
  });

  it("a server refusal is shown in plain words", async () => {
    entitlements = ents(true);
    getPolicy.mockResolvedValue(policy());
    aiCoverLetter.mockRejectedValue({
      isAxiosError: true,
      response: { status: 403, data: { code: "RESUME_FEATURE_OFF", message: "Upgrade to unlock", details: { feature: "coverLetter" } } },
    });
    await mount(dialog());
    click(button("Write my cover letter"));
    await flush();
    expect(text()).toContain("Cover letters aren't part of your institute plan.");
    expect(text()).not.toContain("Upgrade to unlock");
  });
});
