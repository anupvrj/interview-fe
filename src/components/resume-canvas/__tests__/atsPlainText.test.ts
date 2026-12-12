// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { atsPlainText } from "../atsPlainText";

const textOf = (html: string) => {
  const page = document.createElement("div");
  page.innerHTML = html;
  document.body.appendChild(page);
  return atsPlainText([page]);
};

describe("resume as plain text", () => {
  // jsdom has no layout: everything counts as on the page.
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("keeps items that sit side by side apart", () => {
    expect(textOf('<div style="display:flex"><span>Java</span><span>SQL</span><span>Go</span></div>')).toBe("Java, SQL, Go");
    expect(textOf('<div style="display:flex"><a href="#">a@b.co</a><span>•</span><span>Kochi</span></div>')).toBe("a@b.co • Kochi");
    expect(textOf("<div><span>a@b.co</span><span>|</span><span>Kochi</span></div>")).toBe("a@b.co | Kochi");
    expect(textOf('<div style="display:flex"><span>Phone:</span><span>98765</span></div>')).toBe("Phone: 98765");
  });

  it("leaves words inside a line alone", () => {
    expect(textOf("<p>Ja<b>va</b> and <i>SQL</i></p>")).toBe("Java and SQL");
  });

  it("puts a bullet's dash on the bullet's line", () => {
    expect(textOf("<ul><li><p>One</p></li><li>Two</li><li><p></p></li></ul><p>Three</p>")).toBe("- One\n- Two\nThree");
  });
});
