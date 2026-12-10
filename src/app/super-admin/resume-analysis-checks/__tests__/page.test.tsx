// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";
import type { AdminResumeAnalysisSettings, AnalysisItemStatus } from "@/lib/api";

function settings(over: { credibility?: AnalysisItemStatus; fixAll?: AnalysisItemStatus; testers?: string[] } = {}): AdminResumeAnalysisSettings {
  return {
    ats: [
      {
        id: "hrRedFlags",
        label: "HR Red Flags",
        weightStandalone: 22,
        weightWithJob: 14,
        checks: [
          { id: "credibility", label: "Credibility", status: over.credibility ?? "live", source: "ai", needsJobDescription: false },
          { id: "interviewRisks", label: "Interview Risks", status: "live", source: "ai", needsJobDescription: false },
        ],
      },
    ],
    jobMatch: [
      { id: "mustHaveSkillsMatch", label: "Must-Have Skills", status: "live", source: "rule", needsJobDescription: true, weight: 45 },
    ],
    features: [
      { id: "fixAllWithAi", tab: "ats", label: "Fix all with AI", description: "One click fixes", usesAi: true, status: over.fixAll ?? "live" },
      { id: "rewriteForJob", tab: "jobMatch", label: "Rewrite for this job", description: "Rewrites for the job", usesAi: true, status: "live" },
    ],
    testers: over.testers ?? [],
  };
}

const get = vi.fn(async () => settings());
const update = vi.fn();
vi.mock("@/lib/api", () => ({
  adminApi: { getResumeAnalysisSettings: () => get(), updateResumeAnalysisSettings: (p: unknown) => update(p) },
}));
vi.mock("@/components/blog-admin/useRequirePlatformAdmin", () => ({
  useRequirePlatformAdmin: () => ({ authorized: true, loading: false }),
}));
// The Radix select is replaced by a native one: same props, easy to drive in jsdom.
vi.mock("@/components/ui/app-select", () => ({
  AppSelect: (props: { id?: string; value: string; onChange: (v: string) => void; options: Array<{ value: string; label: string }>; disabled?: boolean }) => (
    <select id={props.id} value={props.value} disabled={props.disabled} onChange={(e) => props.onChange(e.target.value)}>
      {props.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { default: Page } = await import("../page");

const picker = (id: string) => document.querySelector<HTMLSelectElement>(`#status-${id}`)!;

function choose(id: string, status: AnalysisItemStatus) {
  const select = picker(id);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, status);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function open() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  );
  await flush();
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ATS & Job match checks page", () => {
  it("opens on the ATS score tab with tools, checks, weights and statuses", async () => {
    await open();
    expect(document.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain("ATS score");
    expect(text()).toContain("Fix all with AI");
    expect(text()).toContain("Credibility");
    expect(text()).toContain("22% of score");
    expect(picker("credibility").value).toBe("live");
    expect(text()).toContain("Beta (everyone, tagged)");
    expect(text()).not.toContain("Rewrite for this job");
  });

  it("counts what reaches every user (Live or Beta) per tab and category", async () => {
    get.mockResolvedValueOnce(settings({ credibility: "enabled", fixAll: "beta" }));
    await open();
    const tabs = Array.from(document.querySelectorAll('[role="tab"]')).map((t) => t.textContent);
    expect(tabs[0]).toContain("2/3 live");
    expect(tabs[1]).toContain("2/2 live");
    expect(text()).toContain("1/2 live");
  });

  it("saves a check's status", async () => {
    update.mockResolvedValueOnce(settings({ credibility: "beta" }));
    await open();
    choose("credibility", "beta");
    await flush();
    expect(update).toHaveBeenCalledWith({ kind: "atsCheck", id: "credibility", status: "beta" });
    expect(picker("credibility").value).toBe("beta");
    expect(toast.success).toHaveBeenCalledWith("Credibility: beta");
  });

  it("saves a tool's status", async () => {
    update.mockResolvedValueOnce(settings({ fixAll: "enabled" }));
    await open();
    choose("fixAllWithAi", "enabled");
    await flush();
    expect(update).toHaveBeenCalledWith({ kind: "feature", id: "fixAllWithAi", status: "enabled" });
    expect(picker("fixAllWithAi").value).toBe("enabled");
  });

  it("shows Job match parts and tools in their own tab", async () => {
    await open();
    click(button("Job match"));
    expect(text()).toContain("Rewrite for this job");
    expect(text()).toContain("45% of match");
    expect(picker("mustHaveSkillsMatch").value).toBe("live");
    expect(text()).not.toContain("Credibility");
  });

  it("saves the testers list", async () => {
    update.mockResolvedValueOnce(settings({ testers: ["qa@example.com", "user_1"] }));
    await open();
    const box = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Testers"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, "qa@example.com\nuser_1");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    click(button("Save testers"));
    await flush();
    expect(update).toHaveBeenCalledWith({ testers: ["qa@example.com", "user_1"] });
    expect(text()).toContain("2 testers");
  });

  it("keeps the old status and says why when the server refuses", async () => {
    update.mockRejectedValueOnce(new Error("At least one Job match part must stay Live or Beta."));
    await open();
    choose("credibility", "disabled");
    await flush();
    expect(picker("credibility").value).toBe("live");
    expect(toast.error).toHaveBeenCalled();
  });
});
