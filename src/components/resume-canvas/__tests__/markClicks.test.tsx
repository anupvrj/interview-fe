// @vitest-environment jsdom
import React, { useRef, useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { CanvasInteractionLayer, type CanvasInteractionHandlers, type CanvasMark } from "../CanvasInteractionLayer";

vi.mock("@/lib/api", () => ({ resumeApi: {} }));

const rect = (top: number, height = 20) => ({ top, left: 0, right: 100, bottom: top + height, width: 100, height }) as DOMRect;
/** Where the marked line is in the window; the canvas shows 0–600. */
let lineTop = 100;
const scrollBy = vi.fn();

// jsdom lays nothing out.
beforeAll(() => {
  Element.prototype.getClientRects = function (this: Element) {
    return [rect(lineTop)] as never;
  };
  Range.prototype.getClientRects = () => [rect(lineTop)] as never;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    return this.classList.contains("rx-canvas-scroll") ? rect(0, 600) : rect(0);
  };
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.scrollBy = scrollBy as never;
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
});
beforeEach(() => {
  lineTop = 100;
  scrollBy.mockClear();
});
afterEach(cleanup);

const handlers = {
  canMoveSection: () => ({ up: true, down: true }),
  getDates: () => ({ startDate: "", endDate: "", current: false }),
  getTags: () => [],
} as unknown as CanvasInteractionHandlers;
const SECTIONS = [{ id: "experience", type: "experience", title: "Work" }];
const COUNTS = {};
const MARKS: CanvasMark[] = [{ id: "m1", text: "Sample bullet", tone: "error", label: "Replace the placeholder" }];

let pick: (ids: string[]) => void;
let setMarks: (marks: CanvasMark[]) => void;
const onMarkClick = vi.fn();
const onMarkOpen = vi.fn();

function Page() {
  const root = useRef<HTMLDivElement>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [marks, set] = useState(MARKS);
  pick = setIds;
  setMarks = set;
  return (
    <div className="rx-canvas-scroll">
      <div ref={root}>
        <div className="resume-page">
          <div data-section="experience">
            <p id="field" data-rx-path="experience.0.description" contentEditable tabIndex={0} suppressContentEditableWarning>
              Sample bullet
            </p>
          </div>
        </div>
        <CanvasInteractionLayer
          rootRef={root}
          sections={SECTIONS}
          entryCounts={COUNTS}
          marks={marks}
          activeMarkIds={ids}
          focus={null}
          onFocusChange={() => undefined}
          handlers={handlers}
          isMobile={false}
          revision={0}
          onMarkClick={onMarkClick}
          onMarkOpen={onMarkOpen}
        />
      </div>
    </div>
  );
}

const field = () => document.getElementById("field")!;
const hover = async (el: HTMLElement, y = lineTop + 5) => {
  el.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 5, clientY: y }));
  await flush(1);
};

describe("picking a finding", () => {
  it("leaves the page where it is when the line is already in view", async () => {
    render(<Page />);
    act(() => pick(["m1"]));
    await flush();
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("scrolls to a line that is out of view, once", async () => {
    lineTop = 900;
    render(<Page />);
    act(() => pick(["m1"]));
    await flush();
    expect(scrollBy).toHaveBeenCalledTimes(1);
    // The list is worked out again after every edit: that isn't a new pick.
    act(() => setMarks([...MARKS]));
    await flush();
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it("never moves the line being typed in, even half out of view", async () => {
    lineTop = 590;
    render(<Page />);
    act(() => field().focus());
    act(() => pick(["m1"]));
    await flush();
    expect(scrollBy).not.toHaveBeenCalled();
  });
});

describe("the tip on a marked line", () => {
  it("opens the fix from its own button", async () => {
    render(<Page />);
    window.dispatchEvent(new Event("resize")); // measure the marks
    await flush();
    await hover(field());
    expect(text()).toContain("Replace the placeholder");
    click(button("See the fix"));
    expect(onMarkOpen).toHaveBeenCalledWith("m1");
  });

  it("stays while the pointer crosses to it, and goes when it leaves", async () => {
    render(<Page />);
    window.dispatchEvent(new Event("resize")); // measure the marks
    await flush();
    await hover(field());
    await hover(field(), lineTop - 60);
    expect(text()).toContain("Replace the placeholder");
    await hover(button("See the fix"), lineTop - 10);
    await flush(400);
    expect(text()).toContain("Replace the placeholder");
    await hover(field(), lineTop - 60);
    await flush(400);
    expect(text()).not.toContain("Replace the placeholder");
  });

  it("is gone once the line is being edited", async () => {
    render(<Page />);
    window.dispatchEvent(new Event("resize")); // measure the marks
    await flush();
    await hover(field());
    act(() => field().focus());
    expect(text()).not.toContain("Replace the placeholder");
    await hover(field());
    expect(text()).not.toContain("Replace the placeholder");
  });
});
