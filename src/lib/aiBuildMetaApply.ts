/**
 * Apply "What's left for you" actions to a resume's content: fill a number slot, add a
 * suggested bullet, move a line out. Pure functions on content.
 */
import type { AiBuildMeta, Resume } from "@/lib/api";
import { marksOf, withMarks } from "./aiFormat";

type Content = Resume["content"];

export const SLOT_RE = /\[(?:X%?|N|\$X|X [a-z]+|N [a-z]+)\]/;

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function decode(s: string) {
  return s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").trim();
}

/**
 * A description as one HTML string. Stored descriptions can be an array: one element holding
 * the whole list (["<ul>…</ul>"]), or one element per line.
 */
function asHtml(description: unknown): string {
  if (typeof description === "string") return description;
  if (!Array.isArray(description)) return "";
  const items = description.map((d) => String(d).trim()).filter(Boolean);
  if (items.length === 1 && /<(ul|ol)[\s>]/i.test(items[0])) return items[0];
  return `<ul>${items.map((i) => `<li>${/<[a-z]/i.test(i) ? i.replace(/<\/?(?:p|div|ul|ol|li)\b[^>]*>/gi, "") : esc(decode(i))}</li>`).join("")}</ul>`;
}

/** Bullet lines of a description (HTML list or plain lines). */
export function bulletsOf(description: unknown): string[] {
  const d = asHtml(description);
  const lis = d.match(/<li[^>]*>([\s\S]*?)<\/li>/gi);
  if (lis) return lis.map((l) => decode(l)).filter(Boolean);
  return d
    .split(/\n+|<br\s*\/?>|<\/p>/i)
    .map((l) => decode(l))
    .filter(Boolean);
}

export function toList(lines: string[]): string {
  return lines.length ? `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "";
}

/** "experience.2.description.1" → { section, entry, line } */
export function parseLinePath(path: string): { section: "experience" | "projects"; entry: number; line: number } | null {
  const m = /^(experience|projects)\.(\d+)\.description\.(\d+)$/.exec(path);
  return m ? { section: m[1] as "experience" | "projects", entry: Number(m[2]), line: Number(m[3]) } : null;
}

function withLines(content: Content, section: "experience" | "projects", entry: number, edit: (lines: string[]) => string[]): Content {
  const list = [...(((content as Record<string, unknown>)[section] as Array<Record<string, unknown>>) ?? [])];
  const item = list[entry];
  if (!item) return content;
  list[entry] = { ...item, description: toList(edit(bulletsOf(item.description))) };
  return { ...content, [section]: list } as Content;
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The same line, or the same one with some of its blanks filled in since. */
function isLine(now: string, text: string): boolean {
  if (now === text) return true;
  const parts = text.split(SLOT_RE);
  return parts.length > 1 && new RegExp(`^${parts.map(escRe).join(".+?")}$`).test(now);
}

/** Where a line is now in its job, by its own words: another one may sit in its old place. */
function locate(content: Content, path: string, text: string): { section: "experience" | "projects"; entry: number; line: number } | null {
  const p = parseLinePath(path);
  if (!p) return null;
  const list = ((content as Record<string, unknown>)[p.section] as Array<Record<string, unknown>>) ?? [];
  const lines = bulletsOf(list[p.entry]?.description);
  const line = isLine(lines[p.line] ?? "", text) ? p.line : lines.findIndex((l) => isLine(l, text));
  return line >= 0 ? { ...p, line } : null;
}

/** The line as it is now, if it's still on the resume with a blank to fill. */
function openSlot(content: Content, path: string, text: string): string | null {
  const p = locate(content, path, text);
  if (!p) return null;
  const list = ((content as Record<string, unknown>)[p.section] as Array<Record<string, unknown>>) ?? [];
  const line = bulletsOf(list[p.entry]?.description)[p.line];
  return line && SLOT_RE.test(line) ? line : null;
}

/** Edit one line in place in the raw description (keeps its markup); rebuild the list only if needed. */
function editLine(content: Content, p: { section: "experience" | "projects"; entry: number; line: number }, next: string | null): Content {
  const list = [...(((content as Record<string, unknown>)[p.section] as Array<Record<string, unknown>>) ?? [])];
  const item = list[p.entry];
  if (!item) return content;
  const raw = asHtml(item.description);
  const lines = bulletsOf(raw);
  const old = lines[p.line];
  if (old !== undefined) {
    const block = (raw.match(/<li[^>]*>[\s\S]*?<\/li>/gi) ?? raw.match(/<p[^>]*>[\s\S]*?<\/p>/gi))?.find((l) => decode(l) === old);
    if (block) {
      // (Functions, not strings: a "$1" in the new words isn't an instruction.)
      const replaced =
        next === null ? "" : block.replace(/^(<[^>]+>)[\s\S]*(<\/[^>]+>)$/, (_, open: string, close: string) => open + withMarks(next, marksOf(block)) + close);
      list[p.entry] = { ...item, description: raw.replace(block, () => replaced) };
      return { ...content, [p.section]: list } as Content;
    }
  }
  return withLines(content, p.section, p.entry, (ls) => (next === null ? ls.filter((_, i) => i !== p.line) : ls.map((l, i) => (i === p.line ? next : l))));
}

/** Puts a number in: into the line's blank, or (`line`: the line as it is, with no blank) as `text` with its blank filled. */
export function fillSlot(content: Content, path: string, text: string, value: string, line?: string): Content | null {
  const p = locate(content, path, text) ?? (line ? locate(content, path, line) : null);
  const v = value.trim();
  if (!p || !v) return null;
  const list = ((content as Record<string, unknown>)[p.section] as Array<Record<string, unknown>>) ?? [];
  const now = bulletsOf(list[p.entry]?.description)[p.line];
  const blank = !now ? "" : SLOT_RE.test(now) ? now : now === line ? text : "";
  return blank ? editLine(content, p, blank.replace(SLOT_RE, (slot) => withUnit(v, slot))) : null;
}

/** "30" for "[X%]" is "30%", "12" for "[X hrs]" is "12 hrs", "500" for "[$X]" is "$500". */
function withUnit(value: string, slot: string): string {
  if (!/^\d+(?:[.,]\d+)*\+?$/.test(value)) return value;
  return slot.slice(1, -1).replace(/^(\$?)[XN]/, (_, currency: string) => currency + value);
}

/** Where the job / project called `label` ("Engineer at Acme (2020 – 2022)") is now; null if it's gone. */
export function entryNamed(content: Content, section: "experience" | "projects", index: number, label: string): number | null {
  const list = ((content as Record<string, unknown>)[section] as Array<Record<string, unknown>>) ?? [];
  const said = ` ${words(label).join(" ")} `;
  const isIt = (e: Record<string, unknown> | undefined) => {
    const names = [e?.position, e?.name, e?.company].map((v) => words(String(v ?? "")).join(" ")).filter(Boolean);
    return names.length > 0 && names.every((n) => said.includes(` ${n} `));
  };
  if (isIt(list[index])) return index;
  const hits = list.map((e, i) => (isIt(e) ? i : -1)).filter((i) => i >= 0);
  return hits.length === 1 ? hits[0] : null;
}

/** `addLine` to the job / project called `label`, wherever it is now; null if it's gone. */
export function addLineTo(content: Content, section: "experience" | "projects", index: number, label: string, text: string): Content | null {
  const at = entryNamed(content, section, index, label);
  return at === null ? null : addLine(content, section, at, text);
}

/** Append one line to a job's or project's description (keeps its markup). */
export function addLine(content: Content, section: "experience" | "projects", index: number, text: string): Content {
  const list = [...(((content as Record<string, unknown>)[section] as Array<Record<string, unknown>>) ?? [])];
  const item = list[index];
  if (!item) return content;
  const raw = asHtml(item.description);
  // At the end of the last list, else as one more paragraph like the others.
  const added = /<\/[uo]l>/i.test(raw)
    ? raw.replace(/<\/([uo]l)>(?![\s\S]*<\/[uo]l>)/i, (end) => `<li>${esc(text)}</li>${end}`)
    : /<p[\s>]/i.test(raw)
      ? `${raw}<p>${esc(text)}</p>`
      : null;
  if (added) {
    list[index] = { ...item, description: added };
    return { ...content, [section]: list } as Content;
  }
  return withLines(content, section, index, (lines) => [...lines, text]);
}

export type RoleRef = { section: "experience" | "projects"; index: number; title: string; company?: string; lines: string[] };

const words = (t: string) => t.toLowerCase().replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * A finding that points at a role's heading ("Independent Accounting Contractor at Greenland…"),
 * not at one of its lines: the fix is a new line under that role, never replacing the title.
 */
export function roleForQuote(content: Content, quote: string): RoleRef | null {
  const q = words(quote);
  if (!q.length) return null;
  const qs = new Set(q);
  const entries: RoleRef[] = [
    ...((((content as Record<string, unknown>).experience as Array<Record<string, unknown>>) ?? []).map((e, index) => ({
      section: "experience" as const,
      index,
      title: String(e.position ?? ""),
      company: String(e.company ?? ""),
      lines: bulletsOf(e.description),
    }))),
    ...((((content as Record<string, unknown>).projects as Array<Record<string, unknown>>) ?? []).map((p, index) => ({
      section: "projects" as const,
      index,
      title: String(p.name ?? ""),
      lines: bulletsOf(p.description),
    }))),
  ];
  for (const e of entries) {
    const title = words(e.title);
    if (!title.length || !title.every((w) => qs.has(w))) continue;
    // Quoting one of its lines is about that line, not the heading.
    if (e.lines.some((l) => words(l).join(" ").includes(q.join(" ")))) continue;
    // Nothing beyond the title, company and joining words ("at", "for", "–").
    const heading = new Set([...title, ...words(e.company ?? ""), "at", "for", "with", "in", "and", "of", "the"]);
    if (q.filter((w) => !heading.has(w)).length > 1) continue;
    return e;
  }
  return null;
}

export function removeLine(content: Content, path: string, text: string): Content | null {
  const p = locate(content, path, text);
  return p ? editLine(content, p, null) : null;
}

/** AI notes that slipped into a suggested line ("[scope; R3F1]", "(R1F2)"). Fill-in slots like [N] stay. */
export function cleanAiNote(text: string): string {
  return String(text ?? "")
    .replace(/\s*\[[a-z][a-z ]*;\s*[RPSC]\d+(?:F\d+)?(?:\s*[,;]\s*[RPSC]\d+(?:F\d+)?)*\]/gi, "")
    .replace(/\s*[[(](?:[RPSC]\d+(?:F\d+)?)(?:\s*[,;]\s*[RPSC]\d+(?:F\d+)?)*[\])]/g, "")
    .trim();
}

export type WhatsLeftItem =
  | { kind: "contact"; key: string; field: "email" | "phone" | "linkedin"; label: string }
  | { kind: "slot"; key: string; path: string; text: string; line?: string }
  | { kind: "skill"; key: string; skill: string }
  | { kind: "suggestion"; key: string; roleIndex: number; role: string; text: string }
  | { kind: "length"; key: string; path: string; text: string }
  | { kind: "personal"; key: string; fields: string[]; label: string; region: string }
  | { kind: "timeline"; key: string; role: string; tool: string; released: number; roleEnded: number }
  | { kind: "functional"; key: string }
  | { kind: "peer-skills"; key: string; skills: string[]; role?: string }
  | { kind: "skill-place"; key: string; skill: string; section: "experience" | "projects"; index: number; entryTitle: string; text: string };

/** Details recruiters in these regions usually don't expect (and some screen out for bias). */
export const SENSITIVE_PERSONAL: { field: string; label: string }[] = [
  { field: "profilePicture", label: "photo" },
  { field: "dateOfBirth", label: "date of birth" },
  { field: "maritalStatus", label: "marital status" },
  { field: "gender", label: "gender" },
  { field: "nationality", label: "nationality" },
  { field: "passportNo", label: "passport details" },
];
const PASSPORT_FIELDS = ["passport", "passportNo", "passportPlaceOfIssue", "passportDateOfIssue", "passportDateOfExpiry"];
const REGION_NAMES: Record<string, string> = { us: "the US", uk: "the UK", india: "India" };

/** Fields to clear for one "personal" item (passport covers all its parts). */
export function personalFieldsToClear(fields: string[]): string[] {
  return fields.flatMap((f) => (f === "passportNo" ? PASSPORT_FIELDS : [f]));
}

/** Everything still open, minus what the user dealt with. `hasJob`: the resume has a target job. */
export function whatsLeft(content: Content, meta: AiBuildMeta | undefined | null, { hasJob = true }: { hasJob?: boolean } = {}): WhatsLeftItem[] {
  const dismissed = new Set(meta?.dismissed ?? []);
  const items: WhatsLeftItem[] = [];
  const pi = (content.personalInfo ?? {}) as Record<string, string | undefined>;
  const contact: [WhatsLeftItem & { kind: "contact" }][] = [];
  if (!pi.email?.trim()) contact.push([{ kind: "contact", key: "contact:email", field: "email", label: "Add your email" }]);
  if (!pi.phone?.trim()) contact.push([{ kind: "contact", key: "contact:phone", field: "phone", label: "Add your phone number" }]);
  if (!pi.linkedin?.trim()) contact.push([{ kind: "contact", key: "contact:linkedin", field: "linkedin", label: "Add your LinkedIn profile" }]);
  if (meta) items.push(...contact.map(([c]) => c));
  for (const s of meta?.slots ?? []) {
    const key = `slot:${s.path}`;
    if (dismissed.has(key)) continue;
    const text = openSlot(content, s.path, s.text) ?? (s.line && locate(content, s.path, s.line) ? s.text : null);
    if (text) items.push({ kind: "slot", key, path: s.path, text, line: s.line });
  }
  // ("The job asks for …": nothing to ask with no job.)
  for (const skill of hasJob ? (meta?.skillsToConfirm ?? []) : []) {
    const key = `skill:${skill.toLowerCase()}`;
    if (!dismissed.has(key)) items.push({ kind: "skill", key, skill });
  }
  (meta?.suggestions ?? []).forEach((s, i) => {
    const key = `suggestion:${s.roleIndex}:${i}`;
    // (Its job was deleted, or another resume was imported over this one: nowhere to add it.)
    if (!dismissed.has(key) && entryNamed(content, "experience", s.roleIndex, s.role) !== null) items.push({ kind: "suggestion", key, roleIndex: s.roleIndex, role: s.role, text: cleanAiNote(s.text) });
  });
  for (const l of meta?.lengthSuggestions ?? []) {
    const key = `length:${l.path}`;
    if (!dismissed.has(key) && locate(content, l.path, l.text)) items.push({ kind: "length", key, path: l.path, text: l.text });
  }
  if (meta?.functionalLayout && !dismissed.has("functional:layout")) items.push({ kind: "functional", key: "functional:layout" });
  // Skills that probably belong to a job: one click to add, if true (hidden once the work shows it).
  const work = JSON.stringify([content.experience, content.projects, (content as Record<string, unknown>).profileSummary]).toLowerCase();
  for (const p of meta?.skillPlacements ?? []) {
    const key = `skillplace:${p.skill.toLowerCase()}`;
    if (dismissed.has(key) || work.includes(p.skill.toLowerCase()) || entryNamed(content, p.section, p.index, p.entryTitle) === null) continue;
    items.push({ kind: "skill-place", key, skill: p.skill, section: p.section, index: p.index, entryTitle: p.entryTitle, text: cleanAiNote(p.text) });
  }
  for (const f of meta?.timelineFlags ?? []) {
    const key = `timeline:${f.roleIndex}:${f.tool}`;
    if (!dismissed.has(key)) items.push({ kind: "timeline", key, role: f.role, tool: f.tool, released: f.released, roleEnded: f.roleEnded });
  }
  const region = String((meta?.brief as { region?: string } | undefined)?.region ?? "");
  if (REGION_NAMES[region] && !dismissed.has("personal:details")) {
    const shown = SENSITIVE_PERSONAL.filter(({ field }) =>
      field === "passportNo" ? PASSPORT_FIELDS.some((f) => String(pi[f] ?? "").trim()) : String(pi[field] ?? "").trim(),
    );
    if (shown.length) {
      items.push({
        kind: "personal",
        key: "personal:details",
        fields: shown.map((s) => s.field),
        label: shown.map((s) => s.label).join(", "),
        region: REGION_NAMES[region],
      });
    }
  }
  return items.filter((it) => !dismissed.has(it.key));
}
