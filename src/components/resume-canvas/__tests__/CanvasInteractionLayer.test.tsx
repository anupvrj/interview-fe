// @vitest-environment jsdom
import React, { useRef, useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { CanvasInteractionLayer, type CanvasFocus, type CanvasInteractionHandlers } from "../CanvasInteractionLayer";

vi.mock("@/lib/api", () => ({ resumeApi: {} }));

// jsdom lays nothing out: everything gets one box.
beforeAll(() => {
  const box = { top: 0, left: 0, right: 10, bottom: 10, width: 10, height: 10 };
  Element.prototype.getClientRects = () => [box] as never;
  Element.prototype.scrollIntoView = () => {};
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
});
afterEach(cleanup);

const TAGS: Record<string, string[]> = { skills: ["Excel"], certificates: ["AWS"] };
const handlers = () =>
  ({
    canMoveSection: () => ({ up: true, down: true }),
    getDates: () => ({ startDate: "", endDate: "", current: false }),
    getTags: (type: string) => TAGS[type] ?? [],
    onSetTags: vi.fn(),
    onOpenDetails: vi.fn(),
  }) as unknown as CanvasInteractionHandlers;

const SECTIONS = ["personalInfo", "experience", "skills"].map((id) => ({ id, type: id, title: `My ${id}` }));
const NONE: never[] = [];
const COUNTS = {};

function Page({ on, start }: { on: CanvasInteractionHandlers; start: CanvasFocus | null }) {
  const root = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState(start);
  return (
    <div ref={root}>
      <div className="resume-page">
        <div data-section="personalInfo">Priya</div>
        <div data-section="experience">Work</div>
        <div data-section="skills">
          <span id="skills">Skills: Excel</span>
          <p data-rx-tags="certificates">
            <span id="certs">Certifications:</span> <span data-rx-path="certificates.0.title">AWS</span>
          </p>
        </div>
      </div>
      <CanvasInteractionLayer
        rootRef={root}
        sections={SECTIONS}
        entryCounts={COUNTS}
        marks={NONE}
        focus={focus}
        onFocusChange={setFocus}
        handlers={on}
        isMobile
        revision={0}
      />
    </div>
  );
}

describe("on a phone", () => {
  it("the toolbar and its menu count as bottom bars, so the setup chip sits above them", async () => {
    render(<Page on={handlers()} start={{ sectionId: "experience" } as CanvasFocus} />);
    expect(document.querySelector('[aria-label="Item actions"]')?.hasAttribute("data-editor-bottom-bar")).toBe(true);
    click(button("More actions"));
    await flush();
    expect(document.querySelector('[role="menu"]')?.hasAttribute("data-editor-bottom-bar")).toBe(true);
  });
});

describe("a line that lists another section's items", () => {
  it("opens those items, and the skills themselves open the skills", async () => {
    const on = handlers();
    render(<Page on={on} start={null} />);
    click(document.getElementById("certs")!);
    await flush();
    expect(Array.from(document.querySelectorAll("[data-tag]"), (el) => el.getAttribute("data-tag"))).toEqual(["aws"]);
    act(() => button("Remove AWS").click());
    expect(on.onSetTags).toHaveBeenCalledWith("certificates", []);

    click(document.getElementById("skills")!);
    await flush();
    expect(Array.from(document.querySelectorAll("[data-tag]"), (el) => el.getAttribute("data-tag"))).toEqual(["excel"]);
  });
});

describe("All fields…", () => {
  it("is in the header's menu only", async () => {
    const on = handlers();
    render(<Page on={on} start={{ sectionId: "personalInfo", index: null }} />);
    await flush();
    click(button("More actions"));
    click(button("All fields…"));
    expect(on.onOpenDetails).toHaveBeenCalledWith();
    cleanup();

    render(<Page on={on} start={{ sectionId: "experience", index: null }} />);
    await flush();
    click(button("More actions"));
    expect(text()).toContain("Hide section");
    expect(text()).not.toContain("All fields…");
  });
});

describe("shortcuts for the selected job", () => {
  it("work on the page, not while typing in any other box", async () => {
    const on = { ...handlers(), onAddEntry: vi.fn(), onMoveEntry: vi.fn() } as CanvasInteractionHandlers;
    render(
      <>
        <Page on={on} start={{ sectionId: "experience", index: 0 }} />
        <textarea id="other" />
      </>,
    );
    await flush();
    const press = (el: Element, init: KeyboardEventInit) => act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init })));
    const other = document.getElementById("other")!;
    press(other, { key: "Enter", ctrlKey: true });
    press(other, { key: "ArrowUp", altKey: true });
    expect(on.onAddEntry).not.toHaveBeenCalled();
    expect(on.onMoveEntry).not.toHaveBeenCalled();

    const field = document.querySelector("[data-rx-path]")!;
    press(field, { key: "Enter", metaKey: true });
    press(document.body, { key: "ArrowDown", altKey: true });
    expect(on.onAddEntry).toHaveBeenCalledWith("experience", 0);
    expect(on.onMoveEntry).toHaveBeenCalledWith("experience", 0, 1);
  });
});

describe("Write or rewrite with AI…", () => {
  it.each([
    ["experience", true],
    ["certificates", false],
  ])("is offered only where AI can write (%s)", async (id, offered) => {
    const on = { ...handlers(), onSectionAi: vi.fn() };
    const sections = [{ id, type: id, title: id }];
    function One() {
      const root = useRef<HTMLDivElement>(null);
      return (
        <div ref={root}>
          <div className="resume-page">
            <div data-section={id}>Text</div>
          </div>
          <CanvasInteractionLayer rootRef={root} sections={sections} entryCounts={COUNTS} marks={NONE} focus={{ sectionId: id, index: null }} onFocusChange={() => {}} handlers={on} isMobile revision={0} />
        </div>
      );
    }
    render(<One />);
    await flush();
    click(button("More actions"));
    expect(text().includes("Write or rewrite with AI…")).toBe(offered);
  });
});
