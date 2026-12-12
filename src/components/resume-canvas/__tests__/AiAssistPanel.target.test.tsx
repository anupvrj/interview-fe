// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, click, flush, render } from "@/test-utils/render";
import { AiAssistPanel } from "../AiAssistPanel";
import { SuggestionPicker } from "../SuggestionPicker";

const REWRITE = "Closed the books for four entities in five working days.";
const aiSection = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ resumeApi: { aiRewrite: async () => ["Closed the books for four entities in five working days."], aiSection } }));
vi.mock("@/lib/analytics/productEvents", () => ({ track: () => undefined }));
vi.mock("@/components/b2b/student/ResumePolicyGuard", () => ({ resumeRefusalFrom: () => null }));
vi.mock("../SuggestionPicker", () => ({
  SuggestionPicker: ({ onApply }: Parameters<typeof SuggestionPicker>[0]) => <button onClick={() => onApply(REWRITE)}>use it</button>,
}));

Element.prototype.scrollTo ??= () => undefined;
afterEach(() => cleanup());

describe("AI Refine on one bullet", () => {
  const LINE = "Closed books for four entities every month";
  const at = { path: "experience.0.description", index: 1 };

  async function openWith(textAt: () => string) {
    const onApply = vi.fn(() => at);
    const target = { path: at.path, kind: "bullet" as const, text: LINE, at, requestId: 1 };
    const ui = (textAt: () => string) => <AiAssistPanel target={target} onApply={onApply} textAt={textAt} />;
    const { rerender } = render(ui(() => LINE));
    click(button("Rephrase"));
    await flush();
    rerender(ui(textAt));
    click(button("use it"));
    return onApply;
  }

  it("another bullet has taken its place since: it isn't the one that gets replaced", async () => {
    const onApply = await openWith(() => "Managed a team of nine accountants");
    expect(onApply).toHaveBeenCalledWith(REWRITE, at, LINE);
  });

  it("options open at the first one", async () => {
    Object.defineProperty(Element.prototype, "scrollHeight", { configurable: true, get: () => 900 });
    const target = { path: at.path, kind: "bullet" as const, text: LINE, at, requestId: 1, selection: { text: "four entities", start: 17 } };
    const { container } = render(<AiAssistPanel target={target} onApply={() => at} textAt={() => LINE} />);
    const box = container.querySelector<HTMLElement>(".overflow-y-auto")!;
    click(button("Rephrase"));
    await flush();
    expect(button("use it")).toBeTruthy();
    expect(box.scrollTop).toBe(0);
    delete (Element.prototype as { scrollHeight?: number }).scrollHeight;
  });

  it("options that come back after another line was clicked are dropped", async () => {
    const target = { path: at.path, kind: "bullet" as const, text: LINE, at, requestId: 1 };
    const other = { ...target, text: "Managed a team of nine accountants", at: { ...at, index: 2 } };
    const { rerender } = render(<AiAssistPanel target={target} onApply={() => at} textAt={() => LINE} />);
    click(button("Rephrase"));
    rerender(<AiAssistPanel target={other} onApply={() => at} textAt={() => other.text} />);
    await flush();
    expect(Array.from(document.querySelectorAll("button"), (b) => b.textContent)).not.toContain("use it");
  });

  it("the same bullet: replaced", async () => {
    const onApply = await openWith(() => `${LINE}.`);
    expect(onApply).toHaveBeenCalledWith(REWRITE, at, `${LINE}.`);
  });
});

describe("AI Refine on several selected bullets", () => {
  const LINES = ["Lead store operations for 14 outlets.", "Cut order delays from 9 to 4 days.", "Managed 12 supervisors and 80 staff."];
  const path = "experience.0.description";
  const target = { path, kind: "bullet" as const, text: LINES[2], at: { path, index: 2 }, requestId: 1 };
  const block = {
    sectionId: "s1",
    sectionType: "experience",
    sectionTitle: "Experience",
    label: "Operations Manager at Northwind Retail",
    entries: [{ index: 0, title: "Operations Manager at Northwind Retail", lines: LINES }],
    context: {},
    resumeText: "",
    requestId: 1,
    part: { path, from: 0, lines: LINES, bullets: true },
  };
  const evidence = [{ path: `${path}.2`, text: LINES[2], sources: [LINES[2]] }];
  const workingOn = () => document.querySelector('[data-testid="ai-working-on"]')?.textContent;

  it("says how many, sends them all, and puts them all in", async () => {
    const NEW = LINES.map((l) => `New ${l}`);
    aiSection.mockResolvedValue({ entries: [], dropped: 0, options: [{ entries: [{ index: 0, lines: NEW }], dropped: 0 }] });
    const onApplyBlock = vi.fn(() => true);
    render(<AiAssistPanel target={target} block={block} scope="block" evidence={evidence} onApply={() => null} onApplyBlock={onApplyBlock} />);
    expect(workingOn()).toBe("Rewriting 3 selected bullets");
    // "Based on your resume (1)" is about one line: it read as if only that one would change.
    expect(document.body.textContent).not.toContain("Based on your resume");
    click(button("Rephrase"));
    await flush();
    expect(aiSection.mock.calls[0][0]).toMatchObject({ entries: [{ lines: LINES }], keepLines: true });
    click(button("Use this"));
    expect(onApplyBlock).toHaveBeenCalledWith(block, [{ index: 0, lines: NEW }]);
  });

  it("one bullet, words in it, and a whole job say so", () => {
    const { rerender } = render(<AiAssistPanel target={target} block={{ ...block, part: undefined }} evidence={evidence} onApply={() => null} />);
    expect(workingOn()).toBe("Rewriting this line");
    expect(document.body.textContent).toContain("Based on your resume (1)");
    rerender(<AiAssistPanel target={{ ...target, requestId: 2, selection: { text: "12 supervisors", start: 8 } }} block={block} onApply={() => null} />);
    expect(workingOn()).toBe("Rewriting selected words");
    rerender(<AiAssistPanel target={target} block={{ ...block, part: undefined }} scope="block" onApply={() => null} />);
    expect(workingOn()).toBe("Rewriting all of Operations Manager at Northwind Retail");
  });
});
