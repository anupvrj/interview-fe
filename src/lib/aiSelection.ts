/**
 * "AI" on part of a bullet: which span of the line was selected, and how to put a reworded
 * span back. Offsets are in the line's normalised text (spaces collapsed, trimmed), the same
 * form the AI Coach shows and textAtLocation returns.
 */

export type AiSelection = {
  /** The selected words (normalised). */
  text: string;
  /** Where they start in the normalised line. */
  start: number;
};

export function normaliseSpaces(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** The text under `root`, split where the page breaks a line (Shift+Enter, a new paragraph or bullet). */
export function linesOf(root: Element | DocumentFragment): string[] {
  const copy = root.cloneNode(true) as Element | DocumentFragment;
  copy.querySelectorAll("br, p, div, li").forEach((el) => el.before("\u2028"));
  return (copy.textContent ?? "").split("\u2028");
}

/** The raw text of `scope` before a point in it, split the same way: the last one is the caret's line so far. */
export function linesBefore(scope: Element, node: Node, offset: number): string[] {
  const range = document.createRange();
  range.selectNodeContents(scope);
  range.setEnd(node, offset);
  return linesOf(range.cloneContents());
}

/** Whole lines picked by a selection that runs over more than one of them. */
export type SelectedLines = {
  /** Place of the first one among the field's written lines. */
  from: number;
  /** The full text of each, also when only part of it is selected. */
  lines: string[];
  /** They are bullets (not paragraphs or lines). */
  bullets: boolean;
};

/** The part of `range` inside `el` (collapsed: none of it). */
function rangeWithin(range: Range, el: Element): Range {
  const part = document.createRange();
  part.selectNodeContents(el);
  if (el.contains(range.startContainer)) part.setStart(range.startContainer, range.startOffset);
  if (el.contains(range.endContainer)) part.setEnd(range.endContainer, range.endOffset);
  return part;
}

/**
 * The bullets (or paragraphs, or lines) a selection covers, when it runs past the end of one:
 * rewriting works on exactly these. Null when it stays inside a single line.
 */
export function selectedLines(field: Element, range: Range): SelectedLines | null {
  if (range.collapsed || !field.contains(range.startContainer) || !field.contains(range.endContainer)) return null;
  const lis = Array.from(field.querySelectorAll("li"));
  const found = lis.length ? lis : Array.from(field.querySelectorAll("p"));
  const blocks = (found.length ? found : [field]).filter((el) => normaliseSpaces(el.textContent ?? ""));
  // (Next to a bullet without being in it: nothing of it is selected.)
  const hit = blocks.filter((el) => range.intersectsNode(el) && normaliseSpaces(rangeWithin(range, el).toString()));
  if (!hit.length || hit.some((el) => el.querySelector("li"))) return null;
  const bullets = lis.length > 0;
  const [first] = hit;
  if (hit.length > 1 || !first.contains(range.startContainer) || !first.contains(range.endContainer)) {
    return { from: blocks.indexOf(first), lines: hit.map((el) => normaliseSpaces(linesOf(el).join(" "))), bullets };
  }
  // Inside one bullet that is broken with Shift+Enter: the lines of it.
  const all = linesOf(first).map(normaliseSpaces);
  const start = linesBefore(first, range.startContainer, range.startOffset).length - 1;
  const picked = linesOf(range.cloneContents()).flatMap((text, i) => (normaliseSpaces(text) && all[start + i] ? [start + i] : []));
  if (picked.length < 2) return null;
  return { from: all.slice(0, picked[0]).filter(Boolean).length, lines: picked.map((i) => all[i]), bullets: false };
}

/**
 * The selected span of `line`, given the raw text before the selection and the raw selected
 * text. Null when nothing (or the whole line) is selected: then the whole line is the target.
 */
export function selectionInLine(line: string, rawBefore: string, rawSelected: string): AiSelection | null {
  const full = normaliseSpaces(line);
  const text = normaliseSpaces(rawSelected);
  if (text.length < 2 || text === full) return null;
  // The prefix as it reads in the normalised line ("  Led   12" → "Led 12").
  const prefix = rawBefore.replace(/\s+/g, " ").replace(/^ /, "");
  const guess = Math.min(prefix.length, full.length);
  const start = nearestIndex(full, text, guess);
  return start < 0 ? null : { text, start };
}

/** Index of `needle` in `hay` closest to `near` (-1: not there). */
function nearestIndex(hay: string, needle: string, near: number): number {
  let best = -1;
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) {
    if (best < 0 || Math.abs(i - near) < Math.abs(best - near)) best = i;
  }
  return best;
}

/**
 * `line` with the selected span replaced by `replacement`. A model often answers a phrase as
 * a sentence ("Grew leads 38%."): the full stop goes when the span had none, and a capital
 * goes mid-sentence. Null when the span is no longer in the line.
 */
export function spliceSelection(line: string, sel: AiSelection, replacement: string): { text: string; selection: AiSelection } | null {
  const full = normaliseSpaces(line);
  const start = nearestIndex(full, sel.text, sel.start);
  if (start < 0) return null;
  let next = normaliseSpaces(replacement);
  if (!next) return null;
  if (!/[.!?]$/.test(sel.text)) next = next.replace(/[.!?]+$/, "");
  const midSentence = start > 0 && !/[.!?]\s*$/.test(full.slice(0, start));
  if (midSentence && /^[a-z]/.test(sel.text) && /^[A-Z][a-z]+(?=[\s,;:)-]|$)/.test(next)) next = next[0].toLowerCase() + next.slice(1);
  const text = normaliseSpaces(full.slice(0, start) + next + full.slice(start + sel.text.length));
  return { text, selection: { text: next, start: Math.min(start, text.length) } };
}
