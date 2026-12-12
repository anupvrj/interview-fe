// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { act, cleanup, render } from "@/test-utils/render";
import { RichTextToolbar } from "../RichTextToolbar";

afterEach(cleanup);

it("Remove link works with only the caret in the link", () => {
  const root = document.createElement("div");
  root.innerHTML = '<div data-rx-rich="" contenteditable="true" tabindex="0">See <a href="https://x.com">my site</a> now</div>';
  document.body.appendChild(root);
  const field = root.firstElementChild as HTMLElement;
  // What a browser does: unlinks what is selected, nothing for a bare caret.
  document.execCommand = ((cmd: string) => {
    const sel = window.getSelection()!;
    if (cmd === "unlink" && sel.toString() === "my site") field.querySelector("a")!.replaceWith("my site");
    return true;
  }) as typeof document.execCommand;
  render(<RichTextToolbar rootRef={{ current: root }} />);
  act(() => {
    field.focus();
    window.getSelection()!.collapse(field.querySelector("a")!.firstChild, 2);
    document.dispatchEvent(new Event("selectionchange"));
  });
  act(() => document.querySelector<HTMLButtonElement>('button[aria-label="More text options"]')!.click());
  act(() => Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Remove link")!.click());
  expect(field.innerHTML).toBe("See my site now");
  root.remove();
});
