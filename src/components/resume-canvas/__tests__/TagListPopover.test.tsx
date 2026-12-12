// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@/test-utils/render";
import { TagListPopover } from "../TagListPopover";

afterEach(cleanup);
Element.prototype.scrollIntoView = () => {};

function type(value: string) {
  const input = document.querySelector("input")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}

it("clicking away adds what was typed, once, whatever its capitals", () => {
  const onChange = vi.fn();
  render(<TagListPopover title="Skills" tags={["Go"]} onChange={onChange} onClose={() => {}} />);
  const input = type("Java, java, GO");
  act(() => input.blur());
  expect(onChange.mock.calls).toEqual([[["Go", "Java"]]]);
  act(() => {
    input.focus();
    input.blur();
  });
  expect(onChange).toHaveBeenCalledTimes(1);
});
