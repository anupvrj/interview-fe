// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, flush, render } from "@/test-utils/render";
import { CommandPalette } from "../CommandPalette";

Element.prototype.scrollIntoView = () => undefined;
beforeEach(() => {
  document.body.insertAdjacentHTML("beforeend", '<div id="field" data-rx-path="experience.0.description" contenteditable="true" tabindex="0"><ul><li>First line</li><li>Second line</li></ul></div>');
});
afterEach(() => {
  cleanup();
  document.getElementById("field")?.remove();
});

it("closing it puts the cursor back on the line it was in", async () => {
  const run = vi.fn();
  render(<CommandPalette actions={[{ id: "refine", label: "Refine a line", run }]} />);
  const field = document.getElementById("field")!;
  const second = field.querySelectorAll("li")[1].firstChild!;
  act(() => field.focus());
  window.getSelection()!.collapse(second, 3);
  act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, cancelable: true })));
  await flush();
  // The search box takes the focus; the browser drops the page's cursor.
  window.getSelection()!.collapse(field, 0);
  const option = [...document.querySelectorAll("button")].find((b) => b.textContent === "Refine a line")!;
  act(() => option.click());
  await flush();
  expect(run).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(field);
  expect([window.getSelection()!.anchorNode, window.getSelection()!.anchorOffset]).toEqual([second, 3]);
});
