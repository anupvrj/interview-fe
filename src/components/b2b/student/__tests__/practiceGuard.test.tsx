// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { cleanup, render } from "@/test-utils/render";
import type { PracticeLimitsDto, PracticeTypeDto } from "@/lib/b2b/api";
import type { ExtraRoundCard } from "@/components/dashboard-2026/InterviewCategoryPicker";
import type { InterviewCategory } from "@/lib/interviewCategories";

type QueryState = { data: PracticeLimitsDto | undefined; dataUpdatedAt: number; isFetched: boolean; fetchStatus: "idle" | "fetching" };
let query: QueryState;
const refresh = vi.fn(async () => undefined);

vi.mock("@/hooks/queries/usePracticeLimitsQuery", () => ({
  usePracticeLimitsQuery: () => query,
  useInvalidatePracticeLimits: () => refresh,
}));
// The real grid needs the theme, the catalogue and voice queries; this stand-in shows what it was given.
vi.mock("@/components/dashboard-2026/InterviewCategoryPicker", () => ({
  InterviewCategoryPicker: ({ showAiRounds = true, extraRounds = [] }: { showAiRounds?: boolean; extraRounds?: ExtraRoundCard[] }) => (
    <ul data-ai-rounds={String(showAiRounds)}>
      {extraRounds.map((c) => <li key={c.key}>{`${c.title} | ${c.meta}`}</li>)}
    </ul>
  ),
}));

const { usePracticeGuard } = await import("../usePracticeGuard");
const { PracticeRoundPicker } = await import("../PracticeRoundPicker");

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function type(over: Partial<PracticeTypeDto> & Pick<PracticeTypeDto, "key">): PracticeTypeDto {
  return { label: "Technical Screening", enabled: true, allowed: true, window: "week", limit: 3, used: 1, remaining: 2, resetsAt: null, reason: null, ...over };
}
function institute(types: PracticeTypeDto[], selfPracticeEnabled = true): PracticeLimitsDto {
  return { context: "institute", institute: { id: "i1", name: "ABC College" }, timezone: "Asia/Kolkata", selfPracticeEnabled, types };
}
const limitError = {
  isAxiosError: true,
  response: { data: { code: "SELF_PRACTICE_LIMIT", details: { typeKey: "technical_screening", window: "week", limit: 3, used: 3, resetsAt: null } } },
};

type Guard = ReturnType<typeof usePracticeGuard>;
function mountGuard(typeKey: Parameters<typeof usePracticeGuard>[0]) {
  const latest: { current: Guard | null } = { current: null };
  function Probe({ k }: { k: typeof typeKey }) {
    latest.current = usePracticeGuard(k);
    return null;
  }
  const view = render(<Probe k={typeKey} />);
  return { latest, rerender: (k: typeof typeKey) => view.rerender(<Probe k={k} />) };
}

describe("usePracticeGuard", () => {
  it("shows the server's refusal and refetches the allowance", () => {
    query = { data: institute([type({ key: "technical_screening" })]), dataUpdatedAt: 1, isFetched: true, fetchStatus: "idle" };
    const { latest } = mountGuard("technical_screening");
    expect(latest.current!.notice).toBeNull();
    let handled = false;
    act(() => { handled = latest.current!.handleRefusal(limitError); });
    expect(handled).toBe(true);
    expect(latest.current!.notice).toMatchObject({ reason: "SELF_PRACTICE_LIMIT", used: 3, limit: 3 });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("ignores other errors and a refusal for another type", () => {
    query = { data: institute([type({ key: "technical_screening" }), type({ key: "managerial" })]), dataUpdatedAt: 1, isFetched: true, fetchStatus: "idle" };
    const { latest, rerender } = mountGuard("technical_screening");
    expect(latest.current!.handleRefusal(new Error("network"))).toBe(false);
    act(() => { latest.current!.handleRefusal(limitError); });
    rerender("managerial");
    expect(latest.current!.notice).toBeNull();
  });

  it("drops the refusal once fresh allowance data arrives", () => {
    query = { data: institute([type({ key: "technical_screening" })]), dataUpdatedAt: 1, isFetched: true, fetchStatus: "idle" };
    const { latest, rerender } = mountGuard("technical_screening");
    act(() => { latest.current!.handleRefusal(limitError); });
    expect(latest.current!.notice).not.toBeNull();
    // Staff raised the limit (or the window reset): the refetched allowance says it can start.
    query = { ...query, dataUpdatedAt: 2 };
    rerender("technical_screening");
    expect(latest.current!.notice).toBeNull();
  });

  it("is not loaded while the first fetch runs, and loaded when the query is off", () => {
    query = { data: undefined, dataUpdatedAt: 0, isFetched: false, fetchStatus: "fetching" };
    const { latest, rerender } = mountGuard("all_round");
    expect(latest.current!.loaded).toBe(false);
    query = { data: undefined, dataUpdatedAt: 0, isFetched: false, fetchStatus: "idle" };
    rerender("all_round");
    expect(latest.current!.loaded).toBe(true);
    expect(latest.current!.notice).toBeNull();
  });
});

describe("PracticeRoundPicker (setup page with no ?category)", () => {
  const category = (id: InterviewCategory["id"], name: string): InterviewCategory => ({
    id, name, shortDescription: "", emblem: "voice", order: 1, defaultDurationMinutes: 20, allowedDurations: [20], accessible: true,
  });
  const categories = [category("technical_screening", "Technical Screening"), category("managerial", "Managerial")];
  const fallback = <p>no rounds</p>;

  it("institute with the all-in-one round off: offers only the rounds in the plan, with the allowance", () => {
    const practice = institute([type({ key: "all_round", enabled: false }), type({ key: "technical_screening" }), type({ key: "managerial", enabled: false })]);
    const { container } = render(<PracticeRoundPicker categories={categories} practice={practice} onPick={vi.fn()} fallback={fallback} />);
    expect(container.querySelector("ul")!.getAttribute("data-ai-rounds")).toBe("false");
    expect([...container.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Technical Screening | 20 MIN · 2 OF 3 LEFT THIS WEEK"]);
  });

  it("institute with self-practice off: shows the fallback instead of an empty grid", () => {
    const practice = institute([type({ key: "technical_screening" })], false);
    const { container } = render(<PracticeRoundPicker categories={categories} practice={practice} onPick={vi.fn()} fallback={fallback} />);
    expect(container.textContent).toBe("no rounds");
  });

  it("personal workspace: the platform grid draws every round itself", () => {
    const { container } = render(<PracticeRoundPicker categories={categories} practice={undefined} onPick={vi.fn()} fallback={fallback} />);
    expect(container.querySelector("ul")!.getAttribute("data-ai-rounds")).toBe("true");
  });
});
