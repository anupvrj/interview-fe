// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@/test-utils/render";
import type { ATSReportV3 } from "@/types/atsReport";

vi.mock("sonner", () => ({ toast: vi.fn() }));
vi.mock("@/lib/api", () => ({ resumeApi: {} }));
const { FixMistakesPanel } = await import("../FixMistakesPanel");

afterEach(cleanup);

it("Return opens the card it is pressed on, not from a button or text box inside it", () => {
  const report = {
    categories: {
      content: { checks: [{ id: "bulletsConsistency", status: "fail", score: 60, issues: [{ title: "Weak bullet", excerpt: "Built a tool", kind: "negative" }] }] },
    },
    issueCount: 1,
  } as unknown as ATSReportV3;
  const onLocate = vi.fn();
  render(
    <FixMistakesPanel report={report} score={60} checking={false} edited={false} resolved={new Set()} activeId={null} onLocate={onLocate} onApply={() => true} onIgnore={vi.fn()} onRecheck={vi.fn()} liveText="Built a tool" reportText="Built a tool" />,
  );
  const card = document.querySelector<HTMLElement>('[data-guide="ats-finding"]')!;
  const enter = (el: Element) => act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  enter(card.querySelector("button")!);
  expect(onLocate).not.toHaveBeenCalled();
  enter(card);
  expect(onLocate).toHaveBeenCalledTimes(1);
});
