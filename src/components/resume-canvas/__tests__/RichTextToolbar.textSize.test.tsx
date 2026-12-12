// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act } from "react-dom/test-utils";
import { createRef } from "react";
import { render } from "@/test-utils/render";
import { RichTextToolbar, TEXT_SIZE_MAX } from "../RichTextToolbar";

function setup(textSize: number) {
  const root = document.createElement("div");
  const field = document.createElement("div");
  field.setAttribute("data-rx-rich", "");
  field.contentEditable = "true";
  field.tabIndex = 0;
  field.textContent = "Built pipelines.";
  root.appendChild(field);
  document.body.appendChild(root);
  const rootRef = createRef<HTMLElement>() as { current: HTMLElement | null };
  rootRef.current = root;
  const onTextSize = vi.fn();
  const r = render(<RichTextToolbar rootRef={rootRef} textSize={textSize} onTextSize={onTextSize} />);
  act(() => field.focus());
  const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  return { r, onTextSize, button };
}

describe("RichTextToolbar text size", () => {
  it("shows the body size with A− / A+ that step it", () => {
    const { onTextSize, button } = setup(10.5);
    expect(document.body.textContent).toContain("10.5");
    act(() => button("Bigger text").click());
    act(() => button("Smaller text").click());
    expect(onTextSize.mock.calls).toEqual([[1], [-1]]);
  });

  it("A+ is off at the largest size", () => {
    const { button } = setup(TEXT_SIZE_MAX);
    expect(button("Bigger text").disabled).toBe(true);
    expect(button("Smaller text").disabled).toBe(false);
  });
});
