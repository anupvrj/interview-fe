"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { marksOf, withMarks } from "@/lib/aiFormat";
import { unwrapSkills } from "@/lib/skillsShape";

/**
 * Skills are stored as an array, a comma list, lines, or an HTML list depending on
 * where they came from. Edit them as tags and write back in the same shape.
 */
export type TagShape = "array" | "comma" | "lines" | "html" | "html-inline" | "paragraphs";

const textOf = (html: string) =>
  html
    .replace(/<\/?(?:b|strong|i|em|u|a|span)\b[^>]*>/gi, "")
    .replace(/<[^>]+>|&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** The bullets and paragraphs of some HTML, in order. */
function htmlBlocks(html: string): { text: string; html: string; bullet: boolean }[] {
  const block = /<li\b[^>]*>([\s\S]*?)<\/li>|<(p|div|h[1-6])\b[^>]*>((?:(?!<(?:li|p|div)\b)[\s\S])*?)<\/\2>/gi;
  return Array.from(html.matchAll(block))
    .map((m) => ({ text: textOf(m[1] ?? m[3]), html: (m[1] ?? m[3]).trim(), bullet: m[1] !== undefined }))
    .filter(({ text }) => text);
}

export function parseTags(raw: unknown): { tags: string[]; shape: TagShape } {
  const value = unwrapSkills(raw);
  if (Array.isArray(value)) {
    return { tags: value.map((v) => String(v ?? "").trim()).filter(Boolean), shape: "array" };
  }
  if (value && typeof value === "object") {
    // Kept in groups ({ technical, soft }): every group's items (with none, adding one wiped them all).
    return { tags: Object.values(value).flatMap((group) => parseTags(group).tags), shape: "array" };
  }
  const text = typeof value === "string" ? value : "";
  if (/<li[\s>]/i.test(text)) {
    const tags = htmlBlocks(text).map((block) => block.text);
    // One bullet holding a comma list ("Chess, Running, Travel"): edit the items, keep the look.
    if (tags.length === 1 && tags[0].includes(",")) {
      return { tags: tags[0].split(",").map((t) => t.trim()).filter(Boolean), shape: "html-inline" };
    }
    return { tags, shape: "html" };
  }
  const lines = text.split(/<\/?(?:p|div|h[1-6]|br)\b[^>]*>|\n/i).map(textOf).filter(Boolean);
  if (lines.length > 1) {
    // One line per group ("Languages: Go, Java") — keep each line whole.
    return { tags: lines, shape: /<(?:p|div|h[1-6]|br)\b/i.test(text) ? "paragraphs" : "lines" };
  }
  return { tags: (lines[0] ?? "").split(",").map((t) => t.trim()).filter(Boolean), shape: "comma" };
}

/** `raw`: what the tags were read from, so its groups, bold and links stay. */
export function serialiseTags(tags: string[], shape: TagShape, raw?: unknown): string | string[] | Record<string, unknown> {
  const clean = tags.map((t) => t.trim()).filter(Boolean);
  const source = unwrapSkills(raw);
  if (clean.length && source && typeof source === "object" && !Array.isArray(source)) {
    const groups = Object.entries(source).map(([name, value]) => ({ name, value, ...parseTags(value) }));
    const known = new Set(groups.flatMap((group) => group.tags));
    return Object.fromEntries(
      groups.map((group, i) => [
        group.name,
        // A new one joins the first group.
        serialiseTags(clean.filter((t) => group.tags.includes(t) || (i === 0 && !known.has(t))), group.shape, group.value),
      ]),
    );
  }
  if (shape === "array") return clean;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = typeof source === "string" ? source : "";
  const blocks = new Map(htmlBlocks(html).map((block) => [block.text, block]));
  if (shape === "html") {
    return clean
      .map((t) => (blocks.get(t)?.bullet === false ? `<p>${blocks.get(t)!.html}</p>` : `<ul><li>${blocks.get(t)?.html ?? esc(t)}</li></ul>`))
      .join("")
      .replace(/<\/ul><ul>/g, "");
  }
  if (shape === "paragraphs") return clean.map((t) => `<p>${blocks.get(t)?.html ?? esc(t)}</p>`).join("");
  const marks = /<\w/.test(html) ? marksOf(html) : [];
  if (shape === "html-inline") return clean.length ? `<ul><li>${withMarks(clean.join(", "), marks)}</li></ul>` : "";
  if (shape === "lines") return clean.join("\n");
  return marks.length && clean.length ? `<p>${withMarks(clean.join(", "), marks)}</p>` : clean.join(", ");
}

export function TagListPopover({
  title,
  tags,
  onChange,
  onClose,
  placeholder = "Add a skill and press Enter",
}: {
  title: string;
  tags: string[];
  onChange: (tags: string[]) => void;
  onClose: () => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState("");
  /** Chips to bring into view and light up (just added, or already there). */
  const [flash, setFlash] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const add = () => {
    const typed = draft
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    const same = (p: string) => (t: string) => t.toLowerCase() === p.toLowerCase();
    const fresh = typed.filter((p, i) => !tags.some(same(p)) && typed.findIndex(same(p)) === i);
    if (fresh.length) onChange([...tags, ...fresh]);
    // New chips land at the end of a list that scrolls, so show them (and any that were already there).
    if (typed.length) setFlash(typed.map((p) => p.toLowerCase()));
    setDraft("");
  };
  useEffect(() => {
    if (!flash.length) return;
    const list = listRef.current;
    const chip = list
      ? Array.from(list.querySelectorAll<HTMLElement>("[data-tag]")).reverse().find((el) => flash.includes(el.dataset.tag ?? ""))
      : null;
    chip?.scrollIntoView({ block: "nearest" });
    const timer = window.setTimeout(() => setFlash([]), 1600);
    return () => window.clearTimeout(timer);
  }, [flash, tags]);
  const move = (i: number, delta: -1 | 1) => {
    const j = i + delta;
    if (j < 0 || j >= tags.length) return;
    const next = [...tags];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className="w-80 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl" role="dialog" aria-label={title}>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
      <div ref={listRef} className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto">
        {/* Move arrows keep their space (fade in on hover) so "remove" never slides under the pointer. */}
        {tags.map((tag, i) => (
          <span
            key={`${tag}-${i}`}
            data-tag={tag.toLowerCase()}
            className={cn(
              "group inline-flex items-center gap-0.5 rounded-md border py-0.5 pl-2 pr-0.5 text-xs transition-colors",
              flash.includes(tag.toLowerCase()) ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40" : "border-border bg-muted/50",
            )}
          >
            <button type="button" aria-label={`Move ${tag} earlier`} onClick={() => move(i, -1)} className="text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
              <ArrowLeft className="h-3 w-3" />
            </button>
            <span className="max-w-[14rem] truncate" title={tag}>
              {tag}
            </span>
            <button type="button" aria-label={`Move ${tag} later`} onClick={() => move(i, 1)} className="text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
              <ArrowRight className="h-3 w-3" />
            </button>
            <button
              type="button"
              aria-label={`Remove ${tag}`}
              onClick={() => onChange(tags.filter((_, k) => k !== i))}
              className="rounded p-0.5 text-muted-foreground hover:bg-red-50 hover:text-red-600"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {tags.length === 0 ? <span className="text-xs italic text-muted-foreground">Nothing here yet.</span> : null}
      </div>
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        // Clicking away closes this: what's typed is added, not dropped.
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          } else if (e.key === "Escape") {
            onClose();
          }
        }}
        placeholder={placeholder}
        className="mt-3 w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary"
      />
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[11px] text-muted-foreground">Tip: paste a comma list to add many at once.</span>
        <button
          type="button"
          onClick={() => {
            // Typed but not yet added (no Enter): add it rather than drop it.
            if (draft.trim()) add();
            onClose();
          }}
          className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
        >
          Done
        </button>
      </div>
    </div>
  );
}
