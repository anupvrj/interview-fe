// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, text } from "@/test-utils/render";
import { act } from "@/test-utils/render";
import { ContractEditor, contractSummary } from "../ContractEditor";
import type { InstitutionContract, InterviewTypeCatalogItem } from "@/lib/b2b/api";

vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});

afterEach(cleanup);

const contract = (over: Partial<InstitutionContract["products"]> = {}): InstitutionContract => ({
  seats: 50,
  maxActiveBatches: null,
  products: {
    resume_builder: true,
    ai_interview: true,
    coding_practice: true,
    system_design: true,
    job_tracker: true,
    analytics: true,
    ix_report: true,
    api_connector: false,
    ...over,
  },
  resume: { mode: "unlimited", limit: null },
  resumeFeatures: { aiWriter: true, atsCheck: true, coverLetter: true, jobMatch: true },
  interviewTypes: {} as InstitutionContract["interviewTypes"],
  selfPracticeAllowed: true,
  portalTabs: { overview: true, students: true, batches: true, schedules: true, analytics: true, reports: true, settings: true },
  studentMenu: { peer_interviews: false, become_interviewer: false, affiliate: false, become_recruiter: false },
  maxScheduledPerMonth: null,
  startsAt: null,
  endsAt: null,
});

const catalogue: InterviewTypeCatalogItem[] = [];

/** The switch next to a labelled ToggleRow (label is linked to the button via htmlFor). */
function toggle(label: string): HTMLElement {
  const lbl = Array.from(document.querySelectorAll("label")).find((l) => l.textContent?.includes(label));
  if (!lbl) throw new Error(`No label matching "${label}"`);
  const id = lbl.getAttribute("for");
  const el = id ? document.getElementById(id) : null;
  if (!el) throw new Error(`No control for label "${label}"`);
  return el;
}

describe("ContractEditor — products for students", () => {
  it("lists AI connectors (default off) alongside iX Report", () => {
    const onChange = vi.fn();
    render(<ContractEditor value={contract()} onChange={onChange} catalogue={catalogue} sections={["products"]} />);
    expect(text()).toContain("AI connectors (ChatGPT/API)");
    expect(text()).toContain("iX Report");
    expect(toggle("AI connectors (ChatGPT/API)").getAttribute("aria-checked")).toBe("false");
    expect(toggle("iX Report").getAttribute("aria-checked")).toBe("true");
  });

  it("turning AI connectors on updates the contract products", () => {
    const onChange = vi.fn();
    render(<ContractEditor value={contract()} onChange={onChange} catalogue={catalogue} sections={["products"]} />);
    act(() => {
      toggle("AI connectors (ChatGPT/API)").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ products: expect.objectContaining({ api_connector: true }) }));
  });

  it("the review summary names AI connectors only when the contract grants them", () => {
    expect(contractSummary(contract({ api_connector: true }), catalogue).find((i) => i.label === "Products")?.value).toContain("AI connectors (ChatGPT/API)");
    expect(contractSummary(contract({ api_connector: false }), catalogue).find((i) => i.label === "Products")?.value).not.toContain("AI connectors");
  });
});

describe("ContractEditor — resume features", () => {
  it("offers Job match next to the AI writer and ATS check (the editor tabs they control)", () => {
    const onChange = vi.fn();
    render(<ContractEditor value={contract()} onChange={onChange} catalogue={catalogue} sections={["resumes"]} />);
    const label = "Job match (compare with a job post)";
    expect(toggle(label).getAttribute("aria-checked")).toBe("true");
    act(() => toggle(label).click());
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ resumeFeatures: expect.objectContaining({ jobMatch: false }) }));
  });
});
