import type { Resume } from "@/lib/api";
import { overlap } from "@/lib/aiChangeReasons";

/** The words an AI rewrite can change. */
export type ResumeWords = Pick<Resume, "content" | "profileSummary">;

type Entry = Record<string, unknown> & { id: string };
type Reverted = { value: unknown; kept: number };

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const hasIds = (list: unknown[]): list is Entry[] => list.every((e) => isObject(e) && typeof e.id === "string" && !!e.id);

/** `now` with the AI's change (before → after) taken out; what the user edited since is kept. */
function revert(before: unknown, after: unknown, now: unknown): Reverted {
  if (same(now, after)) return { value: before, kept: 0 };
  if (same(before, after) || same(now, before)) return { value: now, kept: 0 };
  if (isObject(before) && isObject(after) && isObject(now)) {
    let kept = 0;
    const value: Record<string, unknown> = {};
    for (const key of new Set([...Object.keys(now), ...Object.keys(before)])) {
      const field = revert(before[key], after[key], now[key]);
      kept += field.kept;
      if (field.value !== undefined) value[key] = field.value;
    }
    return { value, kept };
  }
  if (Array.isArray(before) && Array.isArray(after) && Array.isArray(now)) {
    if (hasIds(before) && hasIds(after) && hasIds(now) && before.some((b) => after.some((a) => a.id === b.id))) {
      return revertEntries(before, after, now);
    }
    if (before.length === after.length && after.length === now.length) {
      const items = now.map((item, i) => revert(before[i], after[i], item));
      return { value: items.map((i) => i.value), kept: items.reduce((n, i) => n + i.kept, 0) };
    }
  }
  return revertLines(before, after, now) ?? { value: now, kept: 1 };
}

/** Jobs, projects…: matched by id, so an entry the user added, moved or deleted since stays that way. */
function revertEntries(before: Entry[], after: Entry[], now: Entry[]): Reverted {
  const find = (list: Entry[], id: string) => list.find((e) => e.id === id);
  let kept = 0;
  const value: unknown[] = [];
  for (const entry of now) {
    const was = find(before, entry.id);
    const ai = find(after, entry.id);
    if (!ai) value.push(entry); // the user's own, added since
    else if (was) {
      const field = revert(was, ai, entry);
      kept += field.kept;
      value.push(field.value);
    } else if (!same(entry, ai)) {
      // The AI added it and the user worked on it.
      kept += 1;
      value.push(entry);
    }
  }
  // What the AI took out goes back in its old place.
  before.forEach((entry, i) => {
    if (!find(after, entry.id) && !find(now, entry.id)) value.splice(Math.min(i, value.length), 0, entry);
  });
  return { value, kept };
}

/** One bullet, paragraph or skill. `wrap`: the list or paragraph it's in ("<ul>", "<p>"); "" for plain text. */
type Line = { wrap: string; open: string; html: string; key: string };

const escapeText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** How a line reads (words, bold, links): the same line saved with other tags around it is still that line. */
function lineKey(html: string): string {
  return html
    .replace(/<(\/?)([a-z][a-z0-9]*)[^>]*>/gi, (_, close: string, tag: string) => {
      const name = { b: "strong", i: "em" }[tag.toLowerCase()] ?? tag.toLowerCase();
      return ["strong", "em", "u", "a"].includes(name) ? `<${close}${name}>` : "";
    })
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/(?:&nbsp;|\s)+/g, " ")
    .trim();
}

const makeLine = (wrap: string, open: string, html: string): Line => ({ wrap, open, html: html.trim(), key: lineKey(html) });

/** A value as lines; null when it isn't just lines (a list inside a list, a list of records…). */
function linesOf(value: unknown): Line[] | null {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) {
    if (value.length === 1 && /<(ul|ol|p)[\s>]/i.test(String(value[0]))) return linesOf(value[0]);
    if (value.some((v) => typeof v !== "string" || /<(ul|ol|p|div|br)[\s/>]/i.test(v))) return null;
    return value.map((v) => makeLine("", "", v)).filter((l) => l.key);
  }
  if (typeof value !== "string") return null;
  if (!/<(ul|ol|p|div|br)[\s/>]/i.test(value)) return value.split("\n").map((l) => makeLine("", "", l)).filter((l) => l.key);
  const out: Line[] = [];
  const rest = value.replace(/<(ul|ol)\b[^>]*>([\s\S]*?)<\/\1>|<p\b[^>]*>([\s\S]*?)<\/p>/gi, (block, list?: string, items = "", text = "") => {
    const open = block.slice(0, block.indexOf(">") + 1);
    if (!list) out.push(makeLine("<p>", open, text));
    if (!list) return "";
    if (/<(ul|ol)[\s>]/i.test(items)) return block;
    return items.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (item: string, inner: string) => {
      out.push(makeLine(open, item.slice(0, item.indexOf(">") + 1), inner));
      return "";
    });
  });
  return rest.trim() ? null : out.filter((l) => l.key);
}

/** Lines as they are stored. */
function fromLines(lines: Line[]): string {
  let out = "";
  lines.forEach(({ wrap, open, html }, i) => {
    if (!wrap) out += `${i ? "\n" : ""}${html}`;
    else if (wrap === "<p>") out += `${open}${html}</p>`;
    else {
      const [first, last] = [lines[i - 1]?.wrap !== wrap, lines[i + 1]?.wrap !== wrap];
      out += `${first ? wrap : ""}${open}${html}</li>${last ? `</${wrap.slice(1, 3)}>` : ""}`;
    }
  });
  return out;
}

/** For each line of `a`, where it is in `b` (the longest run in the same order); -1: it isn't. */
function matchLines(a: Line[], b: Line[]): number[] {
  const run = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) run[i][j] = a[i].key === b[j].key ? run[i + 1][j + 1] + 1 : Math.max(run[i + 1][j], run[i][j + 1]);
  const out = new Array<number>(a.length).fill(-1);
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i].key === b[j].key) out[i++] = j++;
    else if (run[i + 1][j] >= run[i][j + 1]) i++;
    else j++;
  }
  return out;
}

/** For each line of `a`, the line of `b` it was reworded into, the most alike first; -1: none. */
function pairLines(a: Line[], b: Line[], alike: number): number[] {
  const words = (l: Line) => l.key.replace(/<[^>]+>/g, " ");
  const out = new Array<number>(a.length).fill(-1);
  a.flatMap((x, i) => b.map((y, j) => ({ i, j, score: overlap(words(x), words(y)) })))
    .filter((p) => p.score >= alike)
    .sort((x, y) => y.score - x.score)
    .forEach(({ i, j }) => {
      if (out[i] < 0 && !out.includes(j)) out[i] = j;
    });
  return out;
}

/**
 * Inside one job's description (or the skills): the AI's lines the user hasn't touched go back to
 * the lines they replaced; every line the user typed, changed or added stays. Null: not lines.
 */
function revertLines(beforeValue: unknown, afterValue: unknown, nowValue: unknown): Reverted | null {
  const [before, after, now] = [linesOf(beforeValue), linesOf(afterValue), linesOf(nowValue)];
  if (!before || !after || !now || (now.length < 2 && after.length < 2)) return null;

  const wasAt = matchLines(after, before); // ≥ 0: the AI left this line alone
  const nowAt = matchLines(after, now); // ≥ 0: so did the user
  after.forEach((line, a) => {
    // Moved by the user, the words unchanged.
    if (nowAt[a] < 0) nowAt[a] = now.findIndex((l, n) => l.key === line.key && !nowAt.includes(n));
  });
  // None of it is as the AI left it: all the user's.
  if (nowAt.every((n) => n < 0)) return null;

  const mine = now.filter((_, n) => !nowAt.includes(n));
  const gone = after.map((_, a) => a).filter((a) => wasAt[a] < 0 && nowAt[a] < 0);
  const rewordedInto = pairLines(gone.map((a) => after[a]), mine, 0.5);
  const reworded = new Set(gone.filter((_, i) => rewordedInto[i] >= 0));

  const out = now.map((line) => ({ above: [] as Line[], here: [line], below: [] as Line[] }));
  const end: Line[] = [];
  // Each run of lines the AI wrote (after[a0] up to a1), and the ones it replaced (before[b0] up to b1).
  for (let a0 = 0, b0 = 0; a0 < after.length || b0 < before.length; ) {
    if (a0 < after.length && wasAt[a0] === b0) {
      a0++;
      b0++;
      continue;
    }
    let a1 = a0;
    while (a1 < after.length && wasAt[a1] < 0) a1++;
    const b1 = a1 < after.length ? wasAt[a1] : before.length;
    const [ai, old] = [after.slice(a0, a1), before.slice(b0, b1)];

    const from = pairLines(ai, old, 0.3);
    if (ai.length === old.length) {
      const left = old.map((_, i) => i).filter((i) => !from.includes(i));
      from.forEach((i, k) => i < 0 && (from[k] = left.shift()!));
    }
    // The line under one the user reworded doesn't come back as well: theirs stands for it.
    const back = old.filter((line, i) => !mine.some((l) => l.key === line.key) && !ai.some((_, k) => from[k] === i && reworded.has(a0 + k)));
    const spots = ai.map((_, k) => nowAt[a0 + k]).filter((n) => n >= 0).sort((x, y) => x - y);
    spots.forEach((n, i) => (out[n].here = back.slice(i, i === spots.length - 1 ? undefined : i + 1)));
    if (!spots.length) {
      const above = nowAt.slice(0, a0).reverse().find((n) => n >= 0);
      const below = nowAt.slice(a1).find((n) => n >= 0);
      if (!ai.length && above !== undefined) out[above].below.push(...back);
      else if (below !== undefined) out[below].above.push(...back);
      else end.push(...back);
    }
    [a0, b0] = [a1, b1];
  }

  const lines = [...out.flatMap((l) => [...l.above, ...l.here, ...l.below]), ...end];
  const kept = reworded.size;
  // In the shape they had before: bullets, numbers or paragraphs.
  const shape = before.every((l) => l.wrap === before[0].wrap) ? before[0] : undefined;
  const to = shape?.wrap ? shape : lines.find((l) => l.wrap);
  if (!to) {
    const [list, wasList] = [Array.isArray(nowValue), Array.isArray(beforeValue)];
    if (list !== wasList && before.length) return null;
    return { value: list ? lines.map((l) => l.html) : fromLines(lines), kept };
  }
  const shaped = lines.map((l) => {
    if (l.wrap === to.wrap || (l.wrap && !shape?.wrap)) return l;
    const text = l.wrap ? l.html.replace(/<\/?p\b[^>]*>/gi, "") : /<[a-z]/i.test(l.html) ? l.html : escapeText(l.key);
    return { ...l, wrap: to.wrap, open: to.wrap === "<p>" ? "<p>" : "<li>", html: text };
  });
  return { value: fromLines(shaped), kept };
}

/**
 * "Undo all" after an AI rewrite: puts back what the AI changed, and only that. `kept`: places
 * the user edited after the AI did, left as they are.
 */
export function revertAiChanges(before: ResumeWords, after: ResumeWords, now: ResumeWords): ResumeWords & { kept: number } {
  // The summary is stored twice (the page prints one, the checks read the other): one change.
  const split = (words: ResumeWords) => {
    const { profileSummary: copy, ...rest } = words.content as Resume["content"] & { profileSummary?: unknown };
    return { rest, summary: words.profileSummary ?? (typeof copy === "string" ? copy : ""), hasCopy: typeof copy === "string" };
  };
  const [b, a, n] = [split(before), split(after), split(now)];
  const rest = revert(b.rest, a.rest, n.rest);
  const summary = revert(b.summary, a.summary, n.summary);
  const profileSummary = summary.value as string;
  return structuredClone({
    content: { ...(rest.value as Resume["content"]), ...(n.hasCopy ? { profileSummary } : {}) },
    profileSummary,
    kept: rest.kept + summary.kept,
  });
}
