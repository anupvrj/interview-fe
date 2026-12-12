// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, click, flush, render, text } from "@/test-utils/render";
import type { InstitutePolicyDto } from "@/lib/b2b/api";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ institutionId: "inst_1" }),
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => "/dashboard/institute/inst_1/configuration",
}));
vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/roles/ActiveRoleProvider", () => ({
  useActiveRole: () => ({ profile: { accessRole: "institution_admin" } }),
}));

const api = vi.hoisted(() => ({ policy: vi.fn(), updateSettings: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/b2b/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/b2b/api")>();
  return { ...real, instituteApi: { policy: api.policy, updateSettings: api.updateSettings, audit: api.audit } };
});

import InstituteSettingsPage from "@/app/dashboard/institute/[institutionId]/configuration/page";

const policyDto = (hiddenProducts: string[] = []): InstitutePolicyDto =>
  ({
    institution: { id: "inst_1", name: "Acme", mode: "live", accountStatus: "active" },
    contract: {
      seats: 50,
      maxActiveBatches: null,
      products: { resume_builder: true, ai_interview: true, coding_practice: true, system_design: true, job_tracker: true, analytics: true, ix_report: true, api_connector: true },
      resume: { mode: "unlimited", limit: null },
      resumeFeatures: { aiWriter: true, atsCheck: true, coverLetter: true },
      interviewTypes: {},
      selfPracticeAllowed: true,
      portalTabs: { overview: true, students: true, batches: true, schedules: true, analytics: true, reports: true, settings: true },
      studentMenu: { peer_interviews: false, become_interviewer: false, affiliate: false, become_recruiter: false },
      maxScheduledPerMonth: null,
      startsAt: null,
      endsAt: null,
    },
    settings: { timezone: "Asia/Kolkata", selfPracticeEnabled: true, interviewLimits: {}, hiddenProducts, resumeEnabled: true, resumeLimit: null },
    effective: { catalogue: [] },
    usage: { students: 0, invitedStudents: 0, staff: 0, activeBatches: 0, archivedBatches: 0 },
  }) as unknown as InstitutePolicyDto;

function toggle(label: string): HTMLElement {
  const lbl = Array.from(document.querySelectorAll("label")).find((l) => l.textContent?.includes(label));
  const id = lbl?.getAttribute("for");
  const el = id ? document.getElementById(id) : null;
  if (!el) throw new Error(`No control for label "${label}"`);
  return el;
}

describe("institute configuration — what students can see", () => {
  beforeEach(() => {
    api.policy.mockReset();
    api.updateSettings.mockReset();
    api.audit.mockReset();
  });
  afterEach(cleanup);

  it("shows a toggle for each contract-granted product, including AI connectors, on by default", async () => {
    api.policy.mockResolvedValue(policyDto());
    render(<InstituteSettingsPage />);
    await flush();
    expect(text()).toContain("AI connectors (ChatGPT/API)");
    expect(text()).toContain("iX Report");
    expect(toggle("AI connectors (ChatGPT/API)").getAttribute("aria-checked")).toBe("true");
  });

  it("hiding AI connectors saves it into hiddenProducts", async () => {
    api.policy.mockResolvedValue(policyDto());
    api.updateSettings.mockResolvedValue(policyDto(["api_connector"]));
    render(<InstituteSettingsPage />);
    await flush();

    click(toggle("AI connectors (ChatGPT/API)"));
    expect(toggle("AI connectors (ChatGPT/API)").getAttribute("aria-checked")).toBe("false");

    click(button("Save changes"));
    await flush();
    expect(api.updateSettings).toHaveBeenCalledWith(
      "inst_1",
      expect.objectContaining({ hiddenProducts: expect.arrayContaining(["api_connector"]) }),
    );
  });
});
