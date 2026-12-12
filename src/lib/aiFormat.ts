/**
 * Keeping a field's shape when AI rewrites it, and when text is pasted in.
 *
 * - AI returns plain lines. `rebuildLike` puts them back in the original's structure (numbered
 *   list stays numbered, bullets stay bullets, paragraphs stay paragraphs) and `withMarks` puts
 *   bold / italic / underline / links back on the words that are still there.
 * - Paste: `pastedToHtml` keeps lists, paragraphs, bold, italic and links from Word, Google Docs,
 *   web pages and PDF text, and drops fonts, colours, sizes and anything unsafe.
 */

export type InlineMark = { text: string; tag: "strong" | "em" | "u" | "a"; href?: string };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => esc(s).replace(/"/g, "&quot;");

function parse(html: string): HTMLElement | null {
  if (typeof DOMParser === "undefined") return null;
  return new DOMParser().parseFromString(`<body>${html}</body>`, "text/html").body;
}

/** Bold / italic / underline / link phrases in some HTML (or an element). */
export function marksOf(source: string | Element): InlineMark[] {
  const root = typeof source === "string" ? parse(source) : source;
  if (!root) return [];
  const out: InlineMark[] = [];
  root.querySelectorAll("b, strong, i, em, u, a[href]").forEach((el) => {
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text.length < 2) return;
    const name = el.tagName;
    const tag = name === "B" || name === "STRONG" ? "strong" : name === "I" || name === "EM" ? "em" : name === "U" ? "u" : "a";
    const href = tag === "a" ? el.getAttribute("href") ?? undefined : undefined;
    if (tag === "a" && !/^(https?:|mailto:)/i.test(href ?? "")) return;
    out.push({ text, tag, href });
  });
  return out;
}

/** `text` as HTML, with each mark wrapped around its first whole-word match (if still there). */
export function withMarks(text: string, marks: InlineMark[]): string {
  type Span = { start: number; end: number; open: string; close: string };
  const spans: Span[] = [];
  for (const m of [...marks].sort((a, b) => b.text.length - a.text.length)) {
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${m.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?=[^\\p{L}\\p{N}]|$)`, "u");
    const hit = re.exec(text);
    if (!hit) continue;
    const start = hit.index + hit[1].length;
    const end = start + hit[2].length;
    // A mark inside another one of the same kind adds nothing; crossing ones would break the HTML.
    if (spans.some((s) => start < s.end && end > s.start && !(start >= s.start && end <= s.end))) continue;
    const open = m.tag === "a" ? `<a href="${escAttr(m.href ?? "")}">` : `<${m.tag}>`;
    spans.push({ start, end, open, close: `</${m.tag}>` });
  }
  if (!spans.length) return esc(text);
  const opens = new Map<number, string[]>();
  const closes = new Map<number, string[]>();
  // Outer spans open first and close last.
  for (const s of [...spans].sort((a, b) => a.start - b.start || b.end - a.end)) {
    opens.set(s.start, [...(opens.get(s.start) ?? []), s.open]);
    closes.set(s.end, [s.close, ...(closes.get(s.end) ?? [])]);
  }
  let out = "";
  for (let i = 0; i <= text.length; i++) {
    out += (closes.get(i) ?? []).join("") + (opens.get(i) ?? []).join("");
    if (i < text.length) out += esc(text[i]);
  }
  return out;
}

export type FieldShape = "ol" | "ul" | "paragraphs" | "plain";

/** How a field is laid out now. */
export function shapeOf(html: string): FieldShape {
  if (/<ol[\s>]/i.test(html)) return "ol";
  if (/<ul[\s>]/i.test(html)) return "ul";
  if (/<p[\s>]/i.test(html)) return "paragraphs";
  return "plain";
}

/**
 * New lines in the original's structure. `fallback` is used when the original was empty
 * (bullets for a job, a paragraph for a summary). Alignment set on the original list/paragraphs is kept,
 * and so is text around a list: only its bullets were rewritten.
 */
export function rebuildLike(originalHtml: string, lines: string[], fallback: FieldShape = "ul"): string {
  const clean = lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!clean.length) return "";
  const shape = originalHtml.trim() ? shapeOf(originalHtml) : fallback;
  const root = parse(originalHtml);
  const lists = Array.from(root?.querySelectorAll("ul, ol") ?? []).filter((l) => !l.parentElement?.closest("ul, ol"));
  const marks = lists.length ? lists.flatMap((l) => marksOf(l)) : marksOf(originalHtml);
  const align = /text-align:\s*(center|right|justify)/i.exec(originalHtml)?.[1];
  const style = align ? ` style="text-align: ${align}"` : "";
  const items = clean.map((l) => withMarks(l, marks));
  if (root && lists.length) {
    let rest = items;
    lists.forEach((list, i) => {
      // Each list keeps its number of bullets; the last one takes what's left.
      const count = i === lists.length - 1 ? rest.length : list.children.length;
      list.innerHTML = rest.slice(0, count).map((item) => `<li>${item}</li>`).join("");
      if (align) (list as HTMLElement).style.textAlign = align;
      rest = rest.slice(count);
      if (!list.children.length) list.remove();
    });
    return root.innerHTML;
  }
  if (shape === "ol" || shape === "ul") return `<${shape}${style}>${items.map((i) => `<li>${i}</li>`).join("")}</${shape}>`;
  if (shape === "paragraphs") return items.map((i) => `<p${style}>${i}</p>`).join("");
  return items.join("<br>");
}

// ───────────────────────── paste ─────────────────────────

const BULLET_LINE = /^\s*(?:[•●▪◦‣∙·○■□➢➤►\uf0b7\uf0a7\-–—*]|o(?=\s))\s+/;
const NUMBER_LINE = /^\s*(?:\d{1,2}|[a-z])[.)]\s+/i;

/** Plain pasted text (PDF, email, notes) → paragraphs and lists. */
export function plainTextToHtml(text: string): string {
  const rows = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Array<{ kind: "ul" | "ol" | "p"; lines: string[] }> = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", lines: [para.join(" ")] });
    para = [];
  };
  for (const raw of rows) {
    const row = raw.replace(/\s+/g, " ").trim();
    if (!row) {
      flush();
      continue;
    }
    const kind = BULLET_LINE.test(raw) ? "ul" : NUMBER_LINE.test(raw) ? "ol" : null;
    if (kind) {
      flush();
      const item = raw.replace(kind === "ul" ? BULLET_LINE : NUMBER_LINE, "").replace(/\s+/g, " ").trim();
      const last = blocks[blocks.length - 1];
      if (last?.kind === kind) last.lines.push(item);
      else blocks.push({ kind, lines: [item] });
      continue;
    }
    const last = blocks[blocks.length - 1];
    // A PDF wraps long bullets onto the next line: a lower-case continuation belongs to the item above.
    if (!para.length && (last?.kind === "ul" || last?.kind === "ol") && /^[a-z(]/.test(row)) {
      last.lines[last.lines.length - 1] += ` ${row}`;
      continue;
    }
    // …and wraps paragraphs too: join a line onto the one before unless that one ended a
    // sentence, or was too short to have been wrapped.
    const above = para[para.length - 1];
    if (above && /^[\p{Lu}\d]/u.test(row) && (/[.!?:]$/.test(above) || above.length < 60)) flush();
    para.push(row);
  }
  flush();
  return blocks
    .map((b) => (b.kind === "p" ? `<p>${esc(b.lines[0])}</p>` : `<${b.kind}>${b.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</${b.kind}>`))
    .join("");
}

/**
 * Pasted HTML → the editor's own markup: headings become bold paragraphs (resume fields have no
 * heading levels), Word / Google Docs styling becomes real <strong>/<em>/lists, and everything
 * else (fonts, colours, sizes, classes, scripts) is dropped. The caller still runs the field's
 * own allow-list sanitiser on the result.
 */
export function normalizePastedHtml(html: string): string {
  // (Word wraps its bullet characters in "<![if …]>" comments.)
  const body = parse(html.replace(/<!--[\s\S]*?-->|<!\[[^>]*>/g, ""));
  if (!body) return html;
  const doc = body.ownerDocument;
  body.querySelectorAll("script, style, meta, link, title, xml, img, svg, iframe, object").forEach((el) => el.remove());
  // Google Docs wraps the whole paste in <b style="font-weight:normal">.
  body.querySelectorAll('b[style*="font-weight:normal"], b[style*="font-weight: normal"]').forEach((el) => el.replaceWith(...Array.from(el.childNodes)));
  // Styled spans → semantic tags.
  body.querySelectorAll<HTMLElement>("span[style]").forEach((el) => {
    const st = el.getAttribute("style") ?? "";
    const wrap = (tag: string) => {
      const w = doc.createElement(tag);
      w.append(...Array.from(el.childNodes));
      el.append(w);
    };
    if (/font-weight:\s*(bold|[6-9]00)/i.test(st)) wrap("strong");
    if (/font-style:\s*italic/i.test(st)) wrap("em");
    if (/text-decoration[^;]*underline/i.test(st)) wrap("u");
  });
  // The spans themselves carry nothing now.
  body.querySelectorAll("span").forEach((el) => el.replaceWith(...Array.from(el.childNodes)));
  // Headings → a bold paragraph.
  body.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((h) => {
    const p = doc.createElement("p");
    const b = doc.createElement("strong");
    b.append(...Array.from(h.childNodes));
    p.append(b);
    h.replaceWith(p);
  });
  // Word list paragraphs ("·  item" / "1.  item" with class MsoListParagraph…) → real lists.
  const wordItems = Array.from(body.querySelectorAll<HTMLElement>("p")).filter((p) => /MsoList/i.test(p.className) || /mso-list/i.test(p.getAttribute("style") ?? ""));
  let list: HTMLElement | null = null;
  for (const p of wordItems) {
    p.querySelectorAll('span[style*="mso-list:Ignore"], span[style*="mso-list: Ignore"]').forEach((s) => s.remove());
    const text = p.textContent ?? "";
    const ordered = NUMBER_LINE.test(text);
    const li = doc.createElement("li");
    li.innerHTML = p.innerHTML.replace(/^\s*(?:[•·o§▪\uf0b7\uf0a7\-–]|\d{1,2}[.)])(?:\s|&nbsp;)+/, "");
    const prev = p.previousElementSibling;
    if (!list || prev !== list) {
      list = doc.createElement(ordered ? "ol" : "ul");
      p.before(list);
    }
    list.append(li);
    p.remove();
  }
  // Web pages and Docs use <div> for blocks: paragraphs here.
  body.querySelectorAll("div").forEach((d) => {
    const p = doc.createElement("p");
    p.append(...Array.from(d.childNodes));
    d.replaceWith(p);
  });
  // Table cells (copied from a web page or Docs table) → one paragraph each.
  body.querySelectorAll("td, th").forEach((c) => {
    const p = doc.createElement("p");
    p.append(...Array.from(c.childNodes));
    c.replaceWith(p);
  });
  body.querySelectorAll("table, tbody, thead, tr").forEach((t) => t.replaceWith(...Array.from(t.childNodes)));
  return body.innerHTML.replace(/&nbsp;/g, " ").trim();
}

/** The clipboard as editor HTML, or null when it's a short single line (plain insert is better). */
export function pastedToHtml(html: string, text: string): string | null {
  const hasStructure = /<(ul|ol|li|p|h[1-6]|br|div|b|strong|i|em|u|a|table)[\s>]/i.test(html);
  if (html.trim() && hasStructure) return normalizePastedHtml(html);
  if (/\n/.test(text.trim())) return plainTextToHtml(text);
  return null;
}
