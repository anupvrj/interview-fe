import type { Resume } from "@/lib/api";
import { marksOf, withMarks } from "./aiFormat";

/**
 * Putting an AI / ATS suggestion into the resume, safely.
 *
 * - A suggestion is about ONE bullet (or line). It is found by location (field path +
 *   bullet index) when we know it, otherwise by its text — matched loosely, because the AI
 *   quotes bullets loosely ("…platform." for "…platform, enhancing …").
 * - A rewritten sentence replaces the whole bullet; a short phrase replaces just itself.
 * - It never replaces a whole multi-bullet field (that's how bullets were lost before).
 * - It says where it changed, so the page can scroll there and highlight it.
 */

export type SuggestionAt = {
  /** "@profileSummary" or a content path such as "experience.1.description". */
  path: string;
  /** Which bullet / line inside the field (null: the field is a single line). */
  index: number | null;
};

export type SuggestionResult = { resume: Resume; at: SuggestionAt };

/** Keys that hold ids/dates, never text a suggestion could be about. */
const SKIP_KEYS = new Set(["id", "_id", "startDate", "endDate", "date", "issueDate", "expiryDate", "profilePicture", "current", "link", "url"]);

/** Comparable form: lower-case words only (punctuation, quotes and spacing ignored). */
export function looseText(value: string): string {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}{}%+#]+/gu, " ")
    .trim();
}

const words = (value: string) => looseText(value).split(" ").filter(Boolean);

/** A full rewritten sentence (vs. a word or phrase to swap in place). */
function isSentence(text: string): boolean {
  const t = text.trim();
  return words(t).length >= 6 || /[.!?]$/.test(t);
}

/**
 * Does `quote` refer to this block? Exact (loose) containment, or the quote is the
 * beginning of the block (the AI often quotes just the first part of a bullet).
 */
function quoteMatches(blockText: string, quote: string): boolean {
  const block = looseText(blockText);
  const q = looseText(quote);
  if (!q || !block) return false;
  const qw = q.split(" ");
  // A word or two must be there whole ("led" isn't in "handled").
  if (qw.length < 3 ? ` ${block} `.includes(` ${q} `) : block.includes(q)) return true;
  if (qw.length < 5) return false;
  // Leading words agree (allows a paraphrased tail).
  const head = qw.slice(0, Math.min(qw.length, 8)).join(" ");
  return block.startsWith(head);
}

/** Where a phrase sits in a block's text, tolerant of punctuation/spacing: [start, end) or null. */
function phraseRange(text: string, quote: string): [number, number] | null {
  const parts = quote.trim().replace(/[.,;:!?]+$/, "").split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?<![\\p{L}\\p{N}])${parts.map(esc).join("[\\s\\u00A0,;:]+")}(?![\\p{L}\\p{N}])`, "iu").exec(text);
  return match ? [match.index, match.index + match[0].length] : null;
}

/** Stands in for a line break (Shift+Enter) inside a paragraph or bullet while it is edited. */
const BR = "\u2028";

/**
 * The sentence(s) of a paragraph a quote is about (or, split at `at`, the lines): [start, end)
 * or null. A summary is one block of several sentences, and a rewrite of one sentence replaced
 * all of it.
 */
function sentenceRange(text: string, quote: string, at: RegExp = /(?<=[.!?])\s+|\u2028/g): [number, number] | null {
  const spans: Array<[number, number]> = [];
  let start = 0;
  for (const boundary of text.matchAll(at)) {
    spans.push([start, boundary.index ?? start]);
    start = (boundary.index ?? start) + boundary[0].length;
  }
  spans.push([start, text.length]);
  const sentences = spans.filter(([a, b]) => text.slice(a, b).trim());
  // The fewest sentences that hold the quote (one, unless the quote runs across a full stop):
  // all of it, else (quoted loosely) its beginning.
  const holdsAll = (part: string) => looseText(part).includes(looseText(quote));
  for (const holds of [holdsAll, (part: string) => quoteMatches(part, quote)]) {
    for (let size = 1; size <= sentences.length; size++) {
      for (let i = 0; i + size <= sentences.length; i++) {
        const [from, to] = [sentences[i][0], sentences[i + size - 1][1]];
        if (holds(text.slice(from, to))) return [from, to];
      }
    }
  }
  return null;
}

/** Replace characters [start, end) of an element's text, keeping the formatting around them. */
function replaceTextRange(el: Element, start: number, end: number, improved: string): void {
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  let pos = 0;
  let inserted = false;
  for (const node of nodes) {
    const value = node.nodeValue ?? "";
    const from = pos;
    pos += value.length;
    if (pos <= start || from >= end) continue;
    const a = Math.max(start, from) - from;
    const b = Math.min(end, pos) - from;
    node.nodeValue = value.slice(0, a) + (inserted ? "" : improved) + value.slice(b);
    inserted = true;
  }
  if (!inserted) el.appendChild(doc.createTextNode(improved));
  // Formatting that only wrapped the replaced words (e.g. a bold number) is gone with them.
  el.querySelectorAll("b, strong, i, em, u, a, span").forEach((node) => {
    if (!node.textContent) node.remove();
  });
}

type Blocks = { doc: Document | null; els: Element[]; plain: string[] | null };

const BLOCK_TAGS = new Set(["P", "DIV", "UL", "OL", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE"]);

/**
 * A line typed outside any paragraph next to ones that are in paragraphs
 * ("<span>line 1</span><p>line 2</p>", as the editor sometimes saves it) becomes a paragraph
 * of its own, so it counts as a line: otherwise it was invisible to suggestions.
 */
function wrapLooseLines(doc: Document): void {
  const body = doc.body;
  const children = Array.from(body.childNodes);
  if (!children.some((n) => n.nodeType === 1 && BLOCK_TAGS.has((n as Element).tagName))) return;
  let run: ChildNode[] = [];
  const flush = (before: ChildNode | null) => {
    if (run.some((n) => (n.textContent ?? "").trim())) {
      const p = doc.createElement("p");
      body.insertBefore(p, before);
      run.forEach((n) => p.appendChild(n));
    }
    run = [];
  };
  for (const node of children) {
    if (node.nodeType === 1 && BLOCK_TAGS.has((node as Element).tagName)) flush(node);
    else run.push(node);
  }
  flush(null);
}

/** A field's HTML after `blocksOf`. */
const htmlOf = (doc: Document) => doc.body.innerHTML.replaceAll(BR, "<br>");

/** The bullets / lines of an HTML (or plain) field. */
function blocksOf(value: string): Blocks {
  if (value.includes("<") && typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(`<body>${value}</body>`, "text/html");
    doc.body.querySelectorAll("br").forEach((br) => br.replaceWith(BR));
    wrapLooseLines(doc);
    const lis = Array.from(doc.body.querySelectorAll("li"));
    const els = lis.length ? lis : Array.from(doc.body.querySelectorAll("p"));
    return { doc, els: els.length ? els : [doc.body], plain: null };
  }
  return { doc: null, els: [], plain: value.split(/\n/) };
}

/**
 * What to replace in one block's text: the whole block (a bullet), the sentence(s) the quote
 * is in (a one-block field such as the summary: never all of it), or just the phrase.
 */
function targetRange(text: string, quote: string, improved: string, wholeBlock: boolean, singleBlock: boolean): [number, number] | null {
  // A bullet broken into lines: just the line(s) the quote is in.
  const whole = () => (text.includes(BR) ? sentenceRange(text, quote, /\u2028/g) : ([0, text.length] as [number, number]));
  if (wholeBlock) return singleBlock ? sentenceRange(text, quote) : whole();
  const phrase = phraseRange(text, quote);
  if (phrase) return phrase;
  // The phrase moved or was reworded: a sentence still replaces the bullet (or its sentence).
  if (!isSentence(improved)) return null;
  return singleBlock ? sentenceRange(text, quote) : whole();
}

/** Replace inside one block of a field. Returns the new field value, or null. */
function replaceInBlock(value: string, index: number, quote: string, improved: string, wholeBlock: boolean): string | null {
  const { doc, els, plain } = blocksOf(value);
  const text = improved.trim();
  if (doc) {
    const el = els[index];
    if (!el) return null;
    const range = targetRange(el.textContent ?? "", quote, text, wholeBlock, els.length === 1);
    if (!range) return null;
    const full = el.textContent ?? "";
    if (range[0] === 0 && range[1] >= full.trimEnd().length && el !== doc.body) {
      // The whole line is new: bold / italic / links go back on the words that are still in it
      // (copying the first text node's formatting would make a line that began in bold all bold).
      el.innerHTML = withMarks(text, marksOf(el));
      return htmlOf(doc);
    }
    replaceTextRange(el, range[0], range[1], text);
    return htmlOf(doc);
  }
  const lines = plain ?? [];
  if (!lines[index] && lines.length > 1) return null;
  const line = lines[index] ?? value;
  const range = targetRange(line, quote, text, wholeBlock, lines.length <= 1);
  if (!range) return null;
  const out = [...lines];
  out[index] = line.slice(0, range[0]) + text + line.slice(range[1]);
  return out.join("\n");
}

function getAt(root: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((node, key) => (node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined), root);
}

function setAt<T>(root: T, path: string, value: unknown): T {
  const keys = path.split(".");
  const copy = (node: unknown): unknown => (Array.isArray(node) ? [...node] : { ...(node as Record<string, unknown>) });
  const out = copy(root) as Record<string, unknown>;
  let cur: Record<string, unknown> = out;
  keys.forEach((key, i) => {
    if (i === keys.length - 1) cur[key] = value;
    else {
      cur[key] = copy(cur[key]);
      cur = cur[key] as Record<string, unknown>;
    }
  });
  return out as T;
}

/**
 * Descriptions are also stored as string arrays (["<ul>…</ul>"], or one line each). The page
 * shows and edits them as one field (see descriptionToEditorHtml), so read them the same way;
 * writing back stores the HTML string, as typing on the page does.
 */
function fieldText(key: string, value: unknown): string | null {
  if (typeof value === "string") return value;
  if (key !== "description" || !Array.isArray(value) || !value.every((v) => typeof v === "string")) return null;
  const items = value.map((v) => v.trim()).filter(Boolean);
  if (items.length === 1 && /<(ul|ol)[\s>]/i.test(items[0])) return items[0];
  return items.map((item) => `<p>${item}</p>`).join("");
}

/** A custom section is "@custom:<id>" on the page and "customSections.<n>.content" in the resume. */
function storedPath(resume: Resume, path: string): string {
  if (!path.startsWith("@custom:")) return path;
  const id = path.slice("@custom:".length);
  return `customSections.${(resume.content.customSections ?? []).findIndex((s) => s.id === id)}.content`;
}

function readField(resume: Resume, pagePath: string): string | null {
  const path = storedPath(resume, pagePath);
  if (path === "@profileSummary") return typeof resume.profileSummary === "string" ? resume.profileSummary : null;
  return fieldText(path.split(".").pop() ?? "", getAt(resume.content, path));
}

function writeField(resume: Resume, pagePath: string, value: string): Resume {
  const path = storedPath(resume, pagePath);
  if (path === "@profileSummary") {
    const content = resume.content as Resume["content"] & { profileSummary?: string };
    return {
      ...resume,
      profileSummary: value,
      // Some resumes mirror the summary inside content; keep both in step.
      content: (typeof content.profileSummary === "string" ? { ...content, profileSummary: value } : resume.content) as Resume["content"],
    };
  }
  return { ...resume, content: setAt(resume.content, path, value) };
}

/** Every text field, summary first, in reading order: [path, value]. */
function textFields(resume: Resume): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  if (typeof resume.profileSummary === "string" && resume.profileSummary.trim()) out.push(["@profileSummary", resume.profileSummary]);
  const walk = (node: unknown, path: string) => {
    const asField = path ? fieldText(path.split(".").pop() ?? "", node) : null;
    if (asField !== null) {
      out.push([path, asField]);
    } else if (Array.isArray(node)) {
      node.forEach((child, i) => walk(child, path ? `${path}.${i}` : String(i)));
    } else if (node && typeof node === "object") {
      for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
        if (SKIP_KEYS.has(key)) continue;
        walk(child, path ? `${path}.${key}` : key);
      }
    }
  };
  walk(resume.content, "");
  return out;
}

/**
 * The whole bullet (or summary sentence) a quote comes from: findings often quote only part
 * of one, and a rewrite of just that part replaced the full bullet and lost the rest of it.
 * Null when the quote isn't on the resume.
 */
export function lineContaining(resume: Resume, quote: string): string | null {
  if (!looseText(quote)) return null;
  for (const [path, value] of textFields(resume)) {
    const { els, plain } = blocksOf(value);
    const texts = (els.length ? els.flatMap((el) => (el.textContent ?? "").split(BR)) : plain ?? []).map((t) => t.replace(/\s+/g, " ").trim());
    const hit = texts.find((text) => quoteMatches(text, quote));
    if (!hit) continue;
    if (path !== "@profileSummary") return hit;
    // The summary is one block of several sentences: just the sentence(s) the quote is in.
    const sentence = hit.split(/(?<=[.!?])\s+/).find((part) => quoteMatches(part, quote));
    return sentence ?? null;
  }
  return null;
}

/** The text at a spot now (one bullet, or the whole field), or null if it's gone. */
export function textAtLocation(resume: Resume, at: SuggestionAt): string | null {
  const value = readField(resume, at.path);
  if (value === null) return null;
  const { els, plain } = blocksOf(value);
  const raw = els.length ? (at.index === null ? els.map((el) => el.textContent ?? "").join(" ") : els[at.index]?.textContent) : plain?.[at.index ?? 0];
  const text = raw?.replace(/\s+/g, " ").trim();
  return text ? text : null;
}

/**
 * Put `improved` into the resume in place of `original`.
 * `at`: the bullet we already know it belongs to (AI Coach target, or the spot a previous
 * apply returned): only that field is touched, so repeats of the same sentence in other jobs are
 * left alone. The line is the one with `original`'s words, wherever it is in the field now.
 */
export function applySuggestion(
  resume: Resume,
  {
    original,
    improved,
    at,
    occurrence = 1,
  }: {
    original: string;
    improved: string;
    at?: SuggestionAt | null;
    /** Found by text and the sentence repeats (same bullet in two jobs): which copy, 1 = first. */
    occurrence?: number;
  },
): SuggestionResult | null {
  const replacement = improved.trim();
  if (!replacement || !original.trim()) return null;
  const wholeBlock = isSentence(replacement) && (isSentence(original) || words(original).length >= 4);
  const fields: Array<[string, string]> = at ? [[at.path, readField(resume, at.path) ?? ""]] : textFields(resume);
  // The quote is longer than any one line holds (it runs across lines): replace the run, not
  // just the first line it starts with.
  if (wholeBlock && !inOneLine(fields, original)) {
    const across = replaceAcrossLines(resume, fields, original, replacement);
    if (across) return across;
  }

  // Every copy in reading order; take the requested one (or the last, if there are fewer now).
  const matches: Array<{ path: string; value: string; index: number; many: boolean }> = [];
  for (const [path, value] of fields) {
    const { els, plain } = blocksOf(value);
    const texts = els.length ? els.map((el) => el.textContent ?? "") : plain ?? [];
    texts.forEach((text, index) => {
      if (quoteMatches(text, original)) matches.push({ path, value, index, many: texts.length > 1 });
    });
  }
  const known = at ? matches.findIndex((m) => m.index === (at.index ?? 0)) : -1;
  const wanted = known >= 0 ? known : Math.min(Math.max(1, occurrence), matches.length) - 1;
  for (const m of [matches[wanted], ...matches].filter(Boolean)) {
    const next = replaceInBlock(m.value, m.index, original, replacement, wholeBlock);
    if (next === null) continue;
    return { resume: writeField(resume, m.path, next), at: { path: m.path, index: m.many ? m.index : null } };
  }
  return null;
}

/**
 * Put `lines` in place of `was`: bullets (or paragraphs, or lines) that follow each other in one
 * field. Every other line stays exactly as it is. They are found by their words, nearest to
 * `from` first; null when they aren't there any more. Says where the first one is now.
 */
export function replaceLines(
  resume: Resume,
  { path, from }: { path: string; from: number },
  was: string[],
  lines: string[],
): { resume: Resume; from: number } | null {
  const value = readField(resume, path);
  const next = lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!value || !was.length || !next.length) return null;
  /** Where `was` is among these texts, as places in the list (empty lines don't count). */
  const find = (texts: string[]): { at: number; places: number[] } | null => {
    const filled = texts.flatMap((t, i) => (looseText(t) ? [i] : []));
    const starts = filled.map((_, i) => i).filter((i) => was.every((w, k) => i + k < filled.length && looseText(texts[filled[i + k]]) === looseText(w)));
    if (!starts.length) return null;
    const at = starts.reduce((best, i) => (Math.abs(i - from) < Math.abs(best - from) ? i : best));
    return { at, places: filled.slice(at, at + was.length) };
  };
  const { doc, els, plain } = blocksOf(value);
  if (!doc) {
    const texts = plain ?? [];
    const hit = find(texts);
    if (!hit) return null;
    const out = texts.flatMap((t, i) => (i === hit.places[0] ? next : hit.places.includes(i) ? [] : [t]));
    return { resume: writeField(resume, path, out.join("\n")), from: hit.at };
  }
  const hit = els[0] === doc.body ? null : find(els.map((el) => el.textContent ?? ""));
  if (hit) {
    const old = hit.places.map((i) => els[i]);
    // Line for line, each keeps its own bold and links; otherwise they can have moved between lines.
    const marks = old.map((el) => marksOf(el));
    const marksFor = (i: number) => (next.length === old.length ? marks[i] : marks.flat());
    let last = old[0];
    next.forEach((text, i) => {
      const el = old[i] ?? (last.cloneNode(false) as Element);
      if (!old[i]) last.after(el);
      el.innerHTML = withMarks(text, marksFor(i));
      last = el;
    });
    old.slice(next.length).forEach((el) => {
      const list = el.parentElement;
      el.remove();
      if (list && list !== doc.body && !list.children.length) list.remove();
    });
    return { resume: writeField(resume, path, htmlOf(doc)), from: hit.at };
  }
  // Lines inside one bullet or paragraph (Shift+Enter).
  for (const el of els) {
    const parts = el.innerHTML.split(BR);
    const inside = parts.length > 1 ? find((el.textContent ?? "").split(BR)) : null;
    if (!inside) continue;
    const marks = inside.places.map((i) => marksOf(parts[i]));
    const put = next.map((text, i) => withMarks(text, next.length === marks.length ? marks[i] : marks.flat()));
    el.innerHTML = parts.flatMap((t, i) => (i === inside.places[0] ? put : inside.places.includes(i) ? [] : [t])).join(BR);
    return { resume: writeField(resume, path, htmlOf(doc)), from: inside.at };
  }
  return null;
}

/** Some single line holds the whole quote (loosely, ignoring a trailing "…"). */
function inOneLine(fields: Array<[string, string]>, quote: string): boolean {
  const q = looseText(quote.replace(/(…|\.\.\.)\s*$/, ""));
  if (!q) return true;
  return fields.some(([, value]) => {
    const { els, plain } = blocksOf(value);
    const texts = els.length ? els.map((el) => el.textContent ?? "") : plain ?? [];
    return texts.some((t) => looseText(t).includes(q));
  });
}

/**
 * A quote that runs across lines in a row of one field (the AI read two bullets as one
 * sentence, e.g. two lines that say the same thing): the rewrite takes the first line's place
 * and the other lines go — it is one sentence meant to replace them all.
 */
function replaceAcrossLines(resume: Resume, fields: Array<[string, string]>, quote: string, improved: string): SuggestionResult | null {
  const quoted = words(quote).length;
  for (const [path, value] of fields) {
    const { doc, els, plain } = blocksOf(value);
    const texts = doc ? els.map((el) => el.textContent ?? "") : plain ?? [];
    if (texts.length < 2 || (doc && els[0] === doc.body)) continue;
    for (let size = 2; size <= texts.length; size++) {
      for (let i = 0; i + size <= texts.length; i++) {
        const run = texts.slice(i, i + size);
        // All of the quote, not just its first lines: those left out would stay on as duplicates.
        if (!looseText(run.join(" ")).includes(looseText(quote)) && words(run.join(" ")).length < quoted) continue;
        // Every line in the run is part of the quote, not just one long one.
        if (!quoteMatches(run.join(" "), quote) || !run.every((t) => looseText(quote).includes(looseText(t).split(" ").slice(0, 4).join(" ")))) continue;
        if (doc) {
          els[i].innerHTML = withMarks(improved, marksOf(els[i]));
          for (let j = i + 1; j < i + size; j++) els[j].remove();
          return { resume: writeField(resume, path, htmlOf(doc)), at: { path, index: i } };
        }
        const lines = [...texts];
        lines.splice(i, size, improved);
        return { resume: writeField(resume, path, lines.join("\n")), at: { path, index: i } };
      }
    }
  }
  return null;
}
