import type { Resume } from "@/lib/api";

/** Keys that hold ids/dates, never text a finding could be about. */
const SKIP_KEYS = new Set(["id", "_id", "startDate", "endDate", "date", "issueDate", "expiryDate", "profilePicture", "current"]);

const norm = (value: string) => value.replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The text to find (any whitespace, whole words, any case for a single word) and what goes in its place. */
type Change = { pattern: RegExp; put: (found: string) => string };

function changeFor(original: string, improved: string): Change {
  const word = !/\s/.test(norm(original));
  const body = norm(original).split(" ").map(escapeRegExp).join("[\\s\\u00A0]+");
  return {
    pattern: word ? new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, "iu") : new RegExp(body, "u"),
    // "Led" at the start of a bullet stays a capital.
    put: (found) => (word && /^\p{Lu}/u.test(found) && !/^\p{Lu}/u.test(original.trim()) ? improved.charAt(0).toUpperCase() + improved.slice(1) : improved),
  };
}

function replacePlain(value: string, { pattern, put }: Change): string | null {
  return pattern.test(value) ? value.replace(pattern, put) : null;
}

/**
 * Replace inside HTML without flattening it: the change happens in the innermost
 * element (bullet, paragraph…) that contains the text, so other bullets, lists and
 * formatting stay exactly as they were.
 */
function replaceHtml(html: string, change: Change): string | null {
  if (typeof DOMParser === "undefined") return replacePlain(html, change);
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const { pattern, put } = change;

  // 1) Inside a single text node: keeps inline formatting around it.
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue ?? "";
    if (pattern.test(text)) {
      node.nodeValue = text.replace(pattern, put);
      return doc.body.innerHTML;
    }
  }

  // 2) Spread over inline tags (e.g. part bold): rewrite only the innermost block holding it.
  const blocks = Array.from(doc.body.querySelectorAll<HTMLElement>("li, p, div, span, strong, em, b, i, u"));
  const holder = blocks
    .filter((el) => pattern.test(el.textContent ?? ""))
    .find((el) => !Array.from(el.querySelectorAll("*")).some((child) => pattern.test(child.textContent ?? "")));
  if (holder) {
    holder.textContent = (holder.textContent ?? "").replace(pattern, put);
    return doc.body.innerHTML;
  }
  return null;
}

function replaceInField(value: string, change: Change): string | null {
  return value.includes("<") ? replaceHtml(value, change) : replacePlain(value, change);
}

/** Where bullets are: a repeated word is about them, not the headline or a job title. */
const BULLET_KEYS = new Set(["description", "achievements"]);

/** Replaces the FIRST occurrence only (a fix is about one spot, not every repeat). */
function replaceFirst(value: unknown, change: Change, bulletsOnly = false): { value: unknown; replaced: boolean } {
  if (typeof value === "string" && !bulletsOnly) {
    const next = replaceInField(value, change);
    return next === null ? { value, replaced: false } : { value: next, replaced: true };
  }
  if (Array.isArray(value)) {
    const out = [...value];
    for (let i = 0; i < out.length; i++) {
      const result = replaceFirst(out[i], change, bulletsOnly);
      if (result.replaced) {
        out[i] = result.value;
        return { value: out, replaced: true };
      }
    }
    return { value, replaced: false };
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const [key, nested] of Object.entries(record)) {
      if (SKIP_KEYS.has(key)) continue;
      const result = replaceFirst(nested, change, bulletsOnly && !BULLET_KEYS.has(key));
      if (result.replaced) return { value: { ...record, [key]: result.value }, replaced: true };
    }
  }
  return { value, replaced: false };
}

/**
 * Apply a suggested fix to the resume: the first place `original` appears (summary
 * included) gets `improved`. Single words are matched as whole words, so fixing "Go"
 * never touches "Google", and in the bullets first. `phrase`: the words around a single word,
 * when known (that copy of it, not another). Returns null when the text isn't on the resume
 * any more.
 */
export function applyAtsIssueFixToResume(resume: Resume, original: string, improved: string, phrase?: string): Resume | null {
  if (!norm(original)) return null;
  const change = changeFor(original, improved);
  if (phrase && /\s/.test(norm(phrase))) {
    const inPhrase = applyAtsIssueFixToResume(resume, phrase, phrase.replace(change.pattern, change.put));
    if (inPhrase) return inPhrase;
  }
  if (!/\s/.test(norm(original))) {
    const inBullet = replaceFirst(resume.content, change, true);
    if (inBullet.replaced) return { ...resume, content: inBullet.value as Resume["content"] };
  }
  const summary = resume.profileSummary;
  if (typeof summary === "string" && summary) {
    const next = replaceInField(summary, change);
    if (next !== null) {
      const content = resume.content as Resume["content"] & { profileSummary?: string };
      return {
        ...resume,
        profileSummary: next,
        // Some resumes mirror the summary inside content; keep both in step.
        content: (typeof content.profileSummary === "string" ? { ...content, profileSummary: next } : resume.content) as Resume["content"],
      };
    }
  }
  const { value, replaced } = replaceFirst(resume.content, change);
  return replaced ? { ...resume, content: value as Resume["content"] } : null;
}
