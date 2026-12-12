/**
 * "Plain text" preview: the resume as plain text in reading order, the way a parser
 * reads our text-based PDF — headings, then lines, bullets as " - ". Columns come
 * out one after the other, which is also how most ATS read two-column layouts.
 */

const BLOCK = new Set([
  "DIV", "P", "LI", "UL", "OL", "H1", "H2", "H3", "H4", "H5", "H6", "SECTION", "HEADER", "TABLE", "TR", "BR",
]);

/** Section titles (the name is an H1 and stays a plain line). */
function isHeading(el: HTMLElement): boolean {
  return /^H[2-6]$/.test(el.tagName) || /section-header/.test(String(el.className));
}

/** Sits beside its neighbours with a gap between them (a tag, a contact detail), not in a line of text. */
function isSideBySide(el: HTMLElement): boolean {
  const { display } = getComputedStyle(el);
  if (display === "contents" || display === "none") return false;
  if (display !== "inline") return true;
  return !!el.parentElement && /flex|grid/.test(getComputedStyle(el.parentElement).display);
}

export function atsPlainText(pages: HTMLElement[]): string {
  const lines: string[] = [];
  let current = "";
  /** The next words are a new item on this line. */
  let newItem = false;
  const flush = () => {
    // (A divider between contact details may only have a margin around it.)
    const text = current.replace(/\s*([•|])\s*/g, " $1 ").replace(/\s+/g, " ").trim();
    // A bullet's dash waits for its words (they may be in a paragraph of their own).
    if (text === "-") return;
    if (text) lines.push(text);
    current = "";
    newItem = false;
  };

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      if (newItem && text.trim()) {
        const before = current.trimEnd();
        if (before) current = before + (/[:•·|,;–—-]$/.test(before) || /^\s*[:•·|,;–—-]/.test(text) ? " " : ", ");
        newItem = false;
      }
      current += text;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    // Hidden units (other pages' content, measuring copies) are not in the PDF.
    if (el.getClientRects().length === 0 && el.tagName !== "BR") return;
    if (el.tagName === "SVG" || el.tagName === "svg" || el.tagName === "IMG" || el.tagName === "STYLE") return;
    const block = BLOCK.has(el.tagName);
    const item = !block && isSideBySide(el);
    if (block) flush();
    if (item) newItem = true;
    if (el.tagName === "LI") current += " - ";
    if (isHeading(el)) {
      const title = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (title) {
        lines.push("", title, "=".repeat(Math.min(Math.max(title.length, 6), 40)));
      }
      return;
    }
    el.childNodes.forEach(walk);
    if (block) flush();
    if (el.tagName === "LI") current = "";
    if (item) newItem = true;
  };

  pages.forEach((page) => {
    page.childNodes.forEach(walk);
    flush();
  });

  // Collapse runs of blank lines.
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
