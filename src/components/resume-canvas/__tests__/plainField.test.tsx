// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@/test-utils/render";
import { EdText } from "../Editable";

vi.mock("@/lib/api", () => ({ resumeApi: {} }));
afterEach(cleanup);

it("bold, italic and underline do nothing in a plain field (they couldn't be saved)", () => {
  const { container } = render(<EdText canvas={{ focus: null, commitField: () => {} } as never} path="experience.0.company" value="Acme" />);
  const field = container.querySelector("[data-rx-path]")!;
  const press = (init: KeyboardEventInit) => {
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    act(() => void field.dispatchEvent(event));
    return event.defaultPrevented;
  };
  for (const key of ["b", "i", "u", "B"]) {
    expect(press({ key, ctrlKey: true })).toBe(true);
    expect(press({ key, metaKey: true })).toBe(true);
  }
  expect(press({ key: "b" })).toBe(false);
  expect(press({ key: "z", metaKey: true })).toBe(false);
});
