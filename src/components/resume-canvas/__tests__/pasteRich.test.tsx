// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@/test-utils/render";
import { richEditProps } from "../Editable";

vi.mock("@/lib/api", () => ({ resumeApi: {} }));
afterEach(cleanup);

// jsdom has no execCommand: the two commands paste uses, done the way browsers do.
beforeEach(() => {
  document.execCommand = ((command: string, _ui: boolean, value = "") => {
    const range = window.getSelection()!.getRangeAt(0);
    range.deleteContents();
    if (command === "delete") return true;
    const fragment = range.createContextualFragment(command === "insertHTML" ? value : value.replace(/</g, "&lt;"));
    range.insertNode(fragment);
    range.collapse(false);
    return true;
  }) as typeof document.execCommand;
});

const canvas = { focus: null, commitField: () => {} } as never;

/** A field with this HTML; paste `html` over the selection `select` makes. */
function pasteInto(fieldHtml: string, select: (field: HTMLElement, range: Range) => void, html: string, text = ""): string {
  const { container } = render(<div {...richEditProps(canvas, "experience.0.description")} dangerouslySetInnerHTML={{ __html: fieldHtml }} />);
  const field = container.querySelector<HTMLElement>("[data-rx-path]")!;
  const range = document.createRange();
  select(field, range);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(event, { clipboardData: { getData: (type: string) => (type === "text/html" ? html : text) } });
  act(() => void field.dispatchEvent(event));
  return Array.from(field.querySelectorAll("li")).map((li) => li.textContent).join(" | ");
}
const items = (...lines: string[]) => `<ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul>`;

describe("pasting into a bullet list", () => {
  it("replaces the selected text", () => {
    const li = (field: HTMLElement, i: number) => field.querySelectorAll("li")[i];
    expect(pasteInto(items("Old one", "Two"), (f, r) => r.selectNodeContents(li(f, 0)), items("New one", "New two"))).toBe("New one | New two | Two");
  });

  it("at the end of a line starts new bullets, and keeps that line", () => {
    const end = (f: HTMLElement, r: Range) => {
      r.selectNodeContents(f.querySelector("li")!);
      r.collapse(false);
    };
    expect(pasteInto(items("One", "Two"), end, items("New one", "New two"))).toBe("One | New one | New two | Two");
  });

  it("keeps the bullet above nested ones", () => {
    const end = (f: HTMLElement, r: Range) => {
      r.selectNodeContents(f.querySelector("li")!);
      r.collapse(false);
    };
    expect(pasteInto(items("One"), end, "<ul><li>Led a team<ul><li>Hired 3</li><li>Trained 2</li></ul></li><li>Shipped</li></ul>")).toBe(
      "One | Led a team | Hired 3 | Trained 2 | Shipped",
    );
  });
});
