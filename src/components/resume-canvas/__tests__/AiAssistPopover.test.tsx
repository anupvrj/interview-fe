// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, click, render, text } from "@/test-utils/render";
import { AiAssistPopover } from "../AiAssistPopover";
import type { AiAssistPanelProps } from "../AiAssistPanel";

afterEach(() => cleanup());

vi.mock("../AiAssistPanel", () => ({
  AiAssistPanel: (props: AiAssistPanelProps) => (
    <div data-testid="ai-assist-panel-stub" data-layout={props.layout}>
      {props.target?.text ?? props.block?.label ?? "empty"}
    </div>
  ),
}));

const panelProps = (over: Partial<AiAssistPanelProps> = {}): AiAssistPanelProps => ({
  target: {
    path: "experience.0.description",
    kind: "bullet",
    text: "Built payouts on Kafka",
    at: { path: "experience.0.description", index: 0 },
    requestId: 1,
  },
  onApply: () => null,
  ...over,
});

describe("AiAssistPopover", () => {
  it("renders nothing when closed", () => {
    const { container } = render(
      <AiAssistPopover open={false} onClose={() => undefined} anchor={null} isMobile={false} panelProps={panelProps()} />,
    );
    expect(container.querySelector("[data-testid=ai-assist-popover]")).toBeNull();
  });

  it("hosts a fixed bottom bar centered on the PDF page", () => {
    const page = document.createElement("div");
    page.className = "resume-page";
    Object.defineProperty(page, "getBoundingClientRect", {
      value: () => ({
        width: 794,
        height: 1123,
        top: 0,
        left: 220,
        right: 1014,
        bottom: 1123,
        x: 220,
        y: 0,
        toJSON: () => ({}),
      }),
    });
    document.body.appendChild(page);

    render(
      <AiAssistPopover
        open
        onClose={() => undefined}
        anchor={{ top: 100, left: 80, width: 200, height: 24 }}
        isMobile={false}
        panelProps={panelProps()}
      />,
    );
    const card = document.querySelector("[data-testid=ai-assist-popover]") as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.getAttribute("aria-label")).toBe("Refine");
    expect(card.className).toMatch(/bottom-/);
    expect(card.style.width).toBe("754px"); // 794 - 40 inset
    expect(card.style.left).toBe("617px"); // 220 + 794/2
    expect(card.style.transform).toBe("translateX(-50%)");
    expect(document.querySelector("[data-testid=ai-assist-panel-stub]")?.getAttribute("data-layout")).toBe("popover");
    expect(text()).toMatch(/Built payouts on Kafka/);

    page.remove();
  });

  it("has a close button of its own, not only the one in the More menu", () => {
    const onClose = vi.fn();
    render(<AiAssistPopover open onClose={onClose} isMobile={false} panelProps={panelProps()} />);
    click(document.querySelector('[aria-label="Close Refine"]')!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays open while another line is clicked on the page; a click elsewhere closes it", async () => {
    document.body.insertAdjacentHTML("beforeend", '<div id="area"><div class="resume-page"><p id="line">Another line</p></div></div>');
    const onClose = vi.fn();
    render(<AiAssistPopover open onClose={onClose} isMobile={false} panelProps={panelProps()} />);
    await new Promise((r) => setTimeout(r, 5));
    const press = (id: string) => document.getElementById(id)!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    press("line");
    expect(onClose).not.toHaveBeenCalled();
    press("area");
    expect(onClose).toHaveBeenCalledTimes(1);
    document.getElementById("area")!.remove();
  });
});
