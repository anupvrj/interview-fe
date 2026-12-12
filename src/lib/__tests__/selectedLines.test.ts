// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { Resume } from "@/lib/api";
import { selectedLines } from "../aiSelection";
import { applySuggestion, replaceLines } from "../suggestionApply";

const LIST =
  "<ul><li>Lead <strong>store</strong> operations for 14 outlets.</li><li>Cut order delays from 9 to 4 days.</li><li>Negotiated freight contracts in <strong>Excel</strong>.</li><li>Built a stock dashboard in Excel.</li></ul>";

afterEach(() => document.body.replaceChildren());

function field(html: string): HTMLElement {
  const el = document.createElement("div");
  el.innerHTML = html;
  document.body.append(el);
  return el;
}
/** A selection from the `a`th character of one element's text to the `b`th of another's. */
function drag(from: Node, a: number, to: Node, b: number): Range {
  const at = (node: Node, offset: number): [Node, number] => {
    if (node.nodeType === 3) return [node, offset];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let left = offset;
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const length = t.nodeValue!.length;
      if (left <= length) return [t, left];
      left -= length;
    }
    return [node, node.childNodes.length];
  };
  const range = document.createRange();
  range.setStart(...at(from, a));
  range.setEnd(...at(to, b));
  return range;
}

describe("which lines are selected", () => {
  it("all of them, from the first letter to the last", () => {
    const el = field(LIST);
    const li = el.querySelectorAll("li");
    const picked = selectedLines(el, drag(li[0], 0, li[3], 33));
    expect(picked?.lines).toHaveLength(4);
    expect(picked).toMatchObject({ from: 0, bullets: true });
    // ⌘A selects the field itself.
    const all = document.createRange();
    all.selectNodeContents(el);
    expect(selectedLines(el, all)?.lines).toEqual(picked?.lines);
  });

  it("some of them: a bullet that is only half selected counts whole", () => {
    const el = field(LIST);
    const li = el.querySelectorAll("li");
    expect(selectedLines(el, drag(li[1], 10, li[2], 5))).toEqual({
      from: 1,
      lines: ["Cut order delays from 9 to 4 days.", "Negotiated freight contracts in Excel."],
      bullets: true,
    });
  });

  it("the edge of a neighbour isn't selecting it", () => {
    const el = field(LIST);
    const li = el.querySelectorAll("li");
    expect(selectedLines(el, drag(li[0], 37, li[2], 0))).toMatchObject({ from: 1, lines: ["Cut order delays from 9 to 4 days."] });
  });

  it("a caret, or words inside one bullet: not a choice of lines", () => {
    const el = field(LIST);
    const li = el.querySelectorAll("li");
    expect(selectedLines(el, drag(li[1], 3, li[1], 3))).toBeNull();
    expect(selectedLines(el, drag(li[1], 0, li[1], 9))).toBeNull();
  });

  it("paragraphs, and lines broken with Shift+Enter", () => {
    const paras = field("<p>First thing done.</p><p><br></p><p>Second thing done.</p><p>Third thing done.</p>");
    const p = paras.querySelectorAll("p");
    expect(selectedLines(paras, drag(p[2], 0, p[3], 5))).toEqual({ from: 1, lines: ["Second thing done.", "Third thing done."], bullets: false });
    const broken = field("<ul><li>Line one here<br>Line two here<br>Line three here</li><li>Another</li></ul>");
    const [, two, three] = Array.from(broken.querySelector("li")!.childNodes).filter((n) => n.nodeType === 3);
    expect(selectedLines(broken, drag(two, 5, three, 4))).toEqual({ from: 1, lines: ["Line two here", "Line three here"], bullets: false });
  });
});

describe("putting the rewritten lines in", () => {
  const resume = (description: unknown) => ({ content: { experience: [{ description }] } }) as unknown as Resume;
  const textOf = (r: Resume | undefined) => (r?.content as unknown as { experience: Array<{ description: string }> }).experience[0].description;
  const at = { path: "experience.0.description", from: 1 };
  const WAS = ["Cut order delays from 9 to 4 days.", "Negotiated freight contracts in Excel."];
  const NOW = ["Reduced order delays from 9 days to 4.", "Agreed freight contracts in Excel."];

  it("only those change; the others keep every character, and bold stays with its own line", () => {
    const done = replaceLines(resume(LIST), at, WAS, NOW);
    expect(done?.from).toBe(1);
    expect(textOf(done?.resume)).toBe(
      "<ul><li>Lead <strong>store</strong> operations for 14 outlets.</li><li>Reduced order delays from 9 days to 4.</li><li>Agreed freight contracts in <strong>Excel</strong>.</li><li>Built a stock dashboard in Excel.</li></ul>",
    );
  });

  it("a second option replaces the first, and fewer or more lines fit too", () => {
    const first = replaceLines(resume(LIST), at, WAS, NOW)!;
    const merged = replaceLines(first.resume, at, NOW, ["One line for both of them."])!;
    expect(textOf(merged.resume).match(/<li>/g)).toHaveLength(3);
    const split = replaceLines(merged.resume, at, ["One line for both of them."], ["Part one.", "Part two.", "Part three."])!;
    expect(textOf(split.resume)).toContain("<li>Part one.</li><li>Part two.</li><li>Part three.</li><li>Built a stock dashboard in Excel.</li>");
  });

  it("found by their words when bullets above them went; refused when they were edited", () => {
    const moved = LIST.replace(/<li>Lead.*?<\/li>/, "");
    expect(replaceLines(resume(moved), at, WAS, NOW)?.from).toBe(0);
    expect(replaceLines(resume(LIST.replace("9 to 4", "8 to 4")), at, WAS, NOW)).toBeNull();
  });

  it("the same two lines twice in a job: the pair that was selected", () => {
    const twice = "<ul><li>Alpha line.</li><li>Beta line.</li><li>Alpha line.</li><li>Beta line.</li></ul>";
    const done = replaceLines(resume(twice), { ...at, from: 2 }, ["Alpha line.", "Beta line."], ["New alpha.", "New beta."]);
    expect(textOf(done?.resume)).toBe("<ul><li>Alpha line.</li><li>Beta line.</li><li>New alpha.</li><li>New beta.</li></ul>");
  });

  it("other ways a job's text is stored: a list of lines, plain text, Shift+Enter lines", () => {
    expect(textOf(replaceLines(resume(["One thing.", "Two thing.", "Three thing."]), at, ["Two thing.", "Three thing."], ["2.", "3."])?.resume)).toBe("<p>One thing.</p><p>2.</p><p>3.</p>");
    expect(textOf(replaceLines(resume("One thing.\n\nTwo thing.\nThree thing."), at, ["Two thing.", "Three thing."], ["2.", "3."])?.resume)).toBe("One thing.\n\n2.\n3.");
    expect(textOf(replaceLines(resume("<ul><li>One thing.<br><b>Two</b> thing.<br>Three thing.</li></ul>"), at, ["Two thing.", "Three thing."], ["Two new.", "3."])?.resume)).toBe(
      "<ul><li>One thing.<br><strong>Two</strong> new.<br>3.</li></ul>",
    );
  });

  it("a custom section: several lines, and one (Refine could never put it in)", () => {
    const r = { content: { customSections: [{ id: "a", title: "A", content: "<p>x</p>" }, { id: "c1", title: "Talks", content: LIST }] } } as unknown as Resume;
    const custom = (x?: Resume | null) => x?.content.customSections?.[1].content;
    expect(custom(replaceLines(r, { path: "@custom:c1", from: 1 }, WAS, NOW)?.resume)).toContain("<li>Reduced order delays from 9 days to 4.</li>");
    const one = applySuggestion(r, { original: WAS[0], improved: NOW[0], at: { path: "@custom:c1", index: 1 } });
    expect(custom(one?.resume)).toContain("<li>Reduced order delays from 9 days to 4.</li>");
    expect(replaceLines(r, { path: "@custom:gone", from: 0 }, WAS, NOW)).toBeNull();
  });
});
