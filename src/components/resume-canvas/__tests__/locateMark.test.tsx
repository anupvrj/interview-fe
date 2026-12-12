// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { locateMark, type CanvasMark } from "../CanvasInteractionLayer";

vi.mock("@/lib/api", () => ({ resumeApi: {} }));

// jsdom lays nothing out: every piece of text gets one box.
beforeAll(() => {
  const box = { top: 0, left: 0, right: 10, bottom: 10, width: 10, height: 10 };
  Element.prototype.getClientRects = () => [box] as never;
  Range.prototype.getClientRects = () => [box] as never;
});
afterEach(() => (document.body.innerHTML = ""));

const mark = (text: string, extra: Partial<CanvasMark> = {}): CanvasMark => ({ id: "x", text, tone: "weak", wholeWord: true, ...extra });

function page(html: string) {
  document.body.innerHTML = `<div id="root"><div class="resume-page">${html}</div></div>`;
  return document.getElementById("root")!;
}
/** The fields (or tags) the word is marked in. */
const where = (root: HTMLElement, m: CanvasMark, max = 1) =>
  locateMark(root, m, max).map((h) => h.field?.getAttribute("data-rx-path") ?? h.element?.tagName ?? "");

const RESUME = `
  <span data-rx-path="experience.0.position">WAREHOUSE LEAD</span>
  <div data-rx-path="experience.0.description"><ul><li>Counted stock</li><li>Lead a team of 12</li></ul></div>
  <div data-rx-path="experience.1.description"><ul><li>Took the lead on audits</li></ul></div>`;

describe("a finding about one word", () => {
  it("marks the one in the bullet, not the job title", () => {
    expect(where(page(RESUME), mark("Lead"))).toEqual(["experience.0.description"]);
  });

  it("marks the one in the phrase it quotes", () => {
    expect(where(page(RESUME), mark("lead", { phrase: "Took the lead on audits" }))).toEqual(["experience.1.description"]);
  });

  it("only in a title: marks that", () => {
    expect(where(page(`<span data-rx-path="experience.0.position">Warehouse Laed</span>`), mark("Laed"))).toEqual(["experience.0.position"]);
  });

  it("on the report page (not editable): the bullet too", () => {
    expect(where(page(`<p>WAREHOUSE LEAD</p><ul><li>Lead a team of 12</li></ul>`), mark("Lead"), 4)).toEqual(["LI"]);
  });

  it("a job keyword is still marked everywhere", () => {
    expect(where(page(RESUME), mark("lead", { tone: "keyword" }), 6)).toHaveLength(3);
  });
});
