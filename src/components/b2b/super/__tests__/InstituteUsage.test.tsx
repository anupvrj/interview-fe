// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { B2BApiError, type PlatformUsageDto } from "@/lib/b2b/api";

const nav = vi.hoisted(() => ({ search: "", push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => "/super-admin/institutions/usage",
}));
vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const api = vi.hoisted(() => ({ get: vi.fn(), export: vi.fn() }));
vi.mock("@/lib/b2b/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/b2b/api")>();
  return { ...real, platformUsageApi: { get: api.get, export: api.export } };
});

import SuperAdminInstituteUsagePage from "@/app/super-admin/institutions/usage/page";
import { usageRange, usageTotals } from "../InstituteUsage";

const row = (id: string, name: string, over: Partial<PlatformUsageDto["institutes"][number]> = {}): PlatformUsageDto["institutes"][number] => ({
  id,
  name,
  accountStatus: "active",
  seats: 100,
  studentsActive: 10,
  studentsTotal: 50,
  interviewsCompleted: 20,
  scheduledRecipients: 30,
  practiceCompleted: 5,
  resumesCreated: 7,
  scoredAttempts: 18,
  averageScore: 70,
  lastActivityAt: "2026-11-20T08:00:00.000Z",
  ...over,
});
const dto = (institutes: PlatformUsageDto["institutes"]): PlatformUsageDto => ({ generatedAt: "2026-11-29T10:00:00.000Z", from: "2026-10-31", to: "2026-11-29", institutes });

beforeEach(() => {
  nav.search = "";
  api.get.mockResolvedValue(
    dto([
      row("a", "Alpha College", { studentsActive: 12, interviewsCompleted: 40, practiceCompleted: 9, scoredAttempts: 30, averageScore: 81.5 }),
      row("b", "Beta Institute", { accountStatus: "suspended", studentsActive: 3, studentsTotal: 8, interviewsCompleted: 2, scheduledRecipients: 0, practiceCompleted: 1, resumesCreated: 0, scoredAttempts: 0, averageScore: null, lastActivityAt: null }),
    ]),
  );
  api.export.mockResolvedValue({ rows: 2, truncated: false });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const tableNames = () => Array.from(document.querySelectorAll("table tbody tr td:first-child a")).map((a) => a.textContent);

describe("usageRange", () => {
  const now = new Date("2026-11-29T22:30:00Z");
  it("gives UTC days for each preset", () => {
    expect(usageRange("7d", {}, now)).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(usageRange("30d", {}, now)).toEqual({ from: "2026-10-31", to: "2026-11-29" });
    expect(usageRange("90d", {}, now)).toEqual({ from: "2026-09-01", to: "2026-11-29" });
    expect(usageRange("this_month", {}, now)).toEqual({ from: "2026-11-01", to: "2026-11-29" });
    expect(usageRange("custom", { from: "2026-01-01", to: "2026-01-31" }, now)).toEqual({ from: "2026-01-01", to: "2026-01-31" });
  });
  it("explains a bad custom range", () => {
    expect(usageRange("custom", { from: "2026-01-01" }, now).error).toMatch(/start and an end/);
    expect(usageRange("custom", { from: "2026-02-01", to: "2026-01-01" }, now).error).toMatch(/after the end/);
    expect(usageRange("custom", { from: "2024-01-01", to: "2026-01-01" }, now).error).toMatch(/366 days/);
  });
});

describe("usageTotals", () => {
  it("weights the average score by scored attempts, never averaging averages", () => {
    const t = usageTotals([row("a", "A", { averageScore: 80, scoredAttempts: 3 }), row("b", "B", { averageScore: 40, scoredAttempts: 1 }), row("c", "C", { averageScore: null, scoredAttempts: 0 })]);
    expect(t.scoredAttempts).toBe(4);
    expect(t.averageScore).toBe(70); // (80×3 + 40×1) ÷ 4, not (80 + 40) ÷ 2 = 60
    expect(usageTotals([row("c", "C", { averageScore: null, scoredAttempts: 0 })]).averageScore).toBeNull();
    expect(usageTotals([]).averageScore).toBeNull();
  });

  it("sums the rows", () => {
    expect(usageTotals([row("a", "A"), row("b", "B", { studentsActive: 0 })])).toMatchObject({ institutes: 2, activeInstitutes: 1, studentsTotal: 100, studentsActive: 10, interviewsCompleted: 40, scheduledRecipients: 60, resumesCreated: 14 });
  });
});

describe("Usage across institutes page", () => {
  it("loads the last 30 days and shows the totals", async () => {
    render(<SuperAdminInstituteUsagePage />);
    await flush();
    expect(api.get).toHaveBeenCalledWith({ from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    const dl = document.querySelector("dl") as HTMLElement;
    expect(dl.textContent).toContain("Active students15"); // 12 + 3
    expect(dl.textContent).toContain("of 58 students");
    expect(dl.textContent).toContain("Interviews completed42");
    expect(dl.textContent).toContain("10 from practice");
    expect(dl.textContent).toContain("Scheduled invitations30");
    expect(dl.textContent).not.toContain("scheduled ·");
    expect(dl.textContent).toContain("Average score81.5"); // only Alpha has scored attempts
    expect(dl.textContent).toContain("over 30 scored interviews");
    expect(text()).toContain("2 of 2 institutes active · 7 resumes created");
    expect(text()).toContain("Dates are whole days in UTC");
    expect(text()).toContain("times in UTC");
  });

  it("one row per institute linking to its detail page, with status and empty values in plain words", async () => {
    render(<SuperAdminInstituteUsagePage />);
    await flush();
    expect(tableNames()).toEqual(["Alpha College", "Beta Institute"]);
    const hrefs = Array.from(document.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/super-admin/institutions/a");
    expect(hrefs).toContain("/super-admin/institutions/b");
    expect(text()).toContain("Suspended");
    expect(text()).toContain("None in this period");
    expect(text()).toContain("81.5");
    // phone cards render the same rows, one focus stop each: the card button, with no link nested in it
    const cards = document.querySelectorAll("ul[aria-label='Usage by institute'] > li");
    expect(cards).toHaveLength(2);
    expect(cards[1].querySelector("button")?.textContent).toContain("Beta Institute");
    expect(cards[1].querySelector("button")?.textContent).toContain("Suspended");
    expect(document.querySelectorAll("ul[aria-label='Usage by institute'] a")).toHaveLength(0);
    click(cards[1].querySelector("button") as HTMLElement);
    expect(nav.push).toHaveBeenCalledWith("/super-admin/institutions/b");
    click(document.querySelector("table tbody tr td:nth-child(2)") as HTMLElement);
    expect(nav.push).toHaveBeenCalledWith("/super-admin/institutions/a");
  });

  it("sorts by a column", async () => {
    render(<SuperAdminInstituteUsagePage />);
    await flush();
    const header = Array.from(document.querySelectorAll("th button")).find((b) => b.textContent?.includes("Interviews completed")) as HTMLElement;
    click(header);
    expect(tableNames()).toEqual(["Beta Institute", "Alpha College"]);
    click(header);
    expect(tableNames()).toEqual(["Alpha College", "Beta Institute"]);
  });

  it("exports the same range", async () => {
    render(<SuperAdminInstituteUsagePage />);
    await flush();
    click(button("Export CSV"));
    await flush();
    expect(api.export).toHaveBeenCalledWith(api.get.mock.calls[0][0]);
    expect(toast.success).toHaveBeenCalledWith("Exported 2 rows");
  });

  it("uses the preset from the URL and changes it there", async () => {
    nav.search = "range=this_month";
    render(<SuperAdminInstituteUsagePage />);
    await flush();
    const { from, to } = api.get.mock.calls[0][0];
    expect(from.slice(8)).toBe("01");
    expect(from.slice(0, 7)).toBe(to.slice(0, 7));
    const select = document.querySelector("select[aria-label='Date range']") as HTMLSelectElement;
    select.value = "7d";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(nav.replace).toHaveBeenCalledWith("/super-admin/institutions/usage?range=7d", { scroll: false });
  });

  it("explains an unfinished custom range without calling the API", async () => {
    nav.search = "range=custom&from=2026-11-10";
    render(<SuperAdminInstituteUsagePage />);
    await flush();
    expect(api.get).not.toHaveBeenCalled();
    expect(text()).toContain("Choose a start and an end date.");
    expect((button("Export CSV") as HTMLButtonElement).disabled).toBe(true);
  });

  it("empty: no institutes yet", async () => {
    api.get.mockResolvedValue(dto([]));
    render(<SuperAdminInstituteUsagePage />);
    await flush();
    expect(text()).toContain("No institutes yet");
  });

  it("no activity in the period", async () => {
    api.get.mockResolvedValue(dto([row("a", "Alpha College", { studentsActive: 0, interviewsCompleted: 0, scheduledRecipients: 0, practiceCompleted: 0, resumesCreated: 0, scoredAttempts: 0, averageScore: null })]));
    render(<SuperAdminInstituteUsagePage />);
    await flush();
    expect(text()).toContain("No activity in this period.");
    expect((document.querySelector("dl") as HTMLElement).textContent).toContain("Average score—");
  });

  it("error with retry", async () => {
    api.get.mockRejectedValueOnce(new B2BApiError("Couldn't reach the server."));
    render(<SuperAdminInstituteUsagePage />);
    await flush();
    expect(text()).toContain("Couldn't reach the server.");
    expect((document.querySelector("dl") as HTMLElement).textContent).toContain("—");
    click(button(/Try again|Retry/));
    await flush();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(tableNames()).toEqual(["Alpha College", "Beta Institute"]);
  });

  it("over the seat limit says so in words and an icon, not colour alone", async () => {
    api.get.mockResolvedValue(dto([row("a", "Alpha College", { seats: 40, studentsTotal: 45 })]));
    render(<SuperAdminInstituteUsagePage />);
    await flush();
    const cell = document.querySelector("table tbody tr td:nth-child(2)") as HTMLElement;
    expect(cell.textContent).toContain("45 / 40");
    expect(cell.textContent).toContain("over limit");
    expect(cell.querySelector("svg")).not.toBeNull();
  });

  it("a slower earlier answer never replaces the latest range", async () => {
    let resolveSlow: (v: PlatformUsageDto) => void = () => undefined;
    api.get.mockImplementationOnce(() => new Promise<PlatformUsageDto>((r) => (resolveSlow = r)));
    api.get.mockResolvedValueOnce(dto([row("n", "Ninety Days College")]));
    nav.search = "range=7d";
    const view = render(<SuperAdminInstituteUsagePage />);
    await flush();
    nav.search = "range=90d";
    view.rerender(<SuperAdminInstituteUsagePage />);
    await flush();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(tableNames()).toEqual(["Ninety Days College"]);
    resolveSlow(dto([row("s", "Seven Days College")]));
    await flush();
    expect(tableNames()).toEqual(["Ninety Days College"]);
  });
});
