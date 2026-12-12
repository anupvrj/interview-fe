"use client";

import React, { useCallback } from "react";
import type { CanvasEditApi } from "./CanvasEditContext";
import { plainFieldText, sanitizeRichHtml } from "./canvasOps";
import { pastedToHtml } from "@/lib/aiFormat";
import { plainText } from "@/lib/plainText";

/**
 * Paste into a rich field, keeping lists, paragraphs, bold, italic and links (Word, Google Docs,
 * web pages, PDF text) in the editor's own markup; fonts, colours and sizes are dropped.
 * Inside a bullet list each pasted line or item becomes its own bullet.
 */
function pasteRich(field: HTMLElement, html: string, text: string): void {
  const converted = pastedToHtml(html, text);
  const clean = converted ? sanitizeRichHtml(converted) : "";
  if (!clean) {
    document.execCommand("insertText", false, text);
    return;
  }
  const sel = window.getSelection();
  // What's selected is replaced.
  if (sel && !sel.isCollapsed) document.execCommand("delete");
  const anchor = sel?.anchorNode ?? null;
  const inItem = !!anchor && field.contains(anchor) && !!(anchor instanceof Element ? anchor : anchor.parentElement)?.closest("li");
  const tpl = document.createElement("template");
  tpl.innerHTML = clean;
  // Each item's own line: a bullet with bullets under it is a line too.
  const blocks = Array.from(tpl.content.querySelectorAll("li, p"), (b) => {
    const line = b.cloneNode(true) as HTMLElement;
    line.querySelectorAll("ul, ol, p").forEach((inner) => inner.remove());
    return line;
  }).filter((line) => line.textContent?.trim());
  if (inItem && blocks.length) {
    // A list inside a bullet would nest: each pasted item becomes a sibling bullet instead.
    const li = (anchor instanceof Element ? anchor : anchor!.parentElement)!.closest("li")!;
    const range = sel!.getRangeAt(0);
    const after = document.createRange();
    after.selectNodeContents(li);
    after.setStart(range.endContainer, range.endOffset);
    // Caret at the end of a line that has text: the paste starts on a new bullet; otherwise the
    // first item goes in at the caret. The rest are new bullets right after (built directly, so
    // one item's bold never carries on to the next the way Enter + insert would).
    // (One pasted phrase just goes in at the caret.)
    const startNew = blocks.length > 1 && !!li.textContent?.trim() && !after.toString().trim();
    const rest = startNew ? blocks : blocks.slice(1);
    if (!startNew) document.execCommand("insertHTML", false, blocks[0].innerHTML);
    let prev: Element = li;
    for (const b of rest) {
      const item = document.createElement("li");
      item.innerHTML = b.innerHTML;
      prev.after(item);
      prev = item;
    }
    if (prev !== li) {
      const end = document.createRange();
      end.selectNodeContents(prev);
      end.collapse(false);
      sel!.removeAllRanges();
      sel!.addRange(end);
    }
    return;
  }
  document.execCommand("insertHTML", false, clean);
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * React 19 re-applies `dangerouslySetInnerHTML` whenever the prop object changes
 * identity, even with the same HTML. On an editable element that resets the text
 * mid-typing and swaps nodes under the pointer (so clicks never fire). One shared
 * object per HTML string keeps the prop stable until the HTML really changes.
 */
const htmlCache = new Map<string, { __html: string }>();
export function stableHtml(input: string | { __html: string }): { __html: string } {
  const html = typeof input === "string" ? input : input.__html ?? "";
  let entry = htmlCache.get(html);
  if (!entry) {
    entry = { __html: html };
    htmlCache.set(html, entry);
    if (htmlCache.size > 2000) htmlCache.delete(htmlCache.keys().next().value as string);
  }
  return entry;
}

/** Header fields that keep their hint even when nothing is selected (the page has no other way in). */
const ALWAYS_HINT = new Set(["personalInfo.fullName", "personalInfo.portfolio"]);

const FIELD_HINTS: Record<string, string> = {
  company: "Company",
  position: "Job title",
  location: "Location",
  institution: "School or university",
  degree: "Degree",
  field: "Field of study",
  gpa: "e.g. 8.5/10",
  percentage: "e.g. 85%",
  title: "Title",
  issuer: "Issued by",
  date: "Date",
  issueDate: "Date",
  certificateId: "Certificate ID",
  email: "Email",
  phone: "Phone",
  technologies: "Tools & technologies",
  link: "Link",
  publisher: "Publisher",
  role: "Role",
  description: "Description",
};
const NAME_HINTS: Record<string, string> = {
  projects: "Project name",
  languages: "Language",
  organisations: "Organisation",
  references: "Reference name",
  courses: "Course name",
};

/** What an empty field shows on the canvas, from its path ("experience.2.company" → "Company"). */
export function fieldHint(path: string): string {
  const parts = path.split(".");
  const last = parts[parts.length - 1];
  if (last === "name") return NAME_HINTS[parts[0]] ?? "Name";
  if (/^\d+$/.test(last)) return parts[0] === "achievements" ? "Achievement" : "Add text";
  return FIELD_HINTS[last] ?? "Add text";
}

/**
 * Is this field inside what the user selected? Empty fields only show their hint
 * (and empty optional slots only appear) there — elsewhere the page is exactly the export.
 */
export function pathRevealed(canvas: CanvasEditApi | null, path: string): boolean {
  if (!canvas) return false;
  if (ALWAYS_HINT.has(path)) return true;
  const focus = canvas.focus;
  if (!focus) return false;
  const entry = /^([A-Za-z_]+)\.(\d+)(?:\.|$)/.exec(path);
  if (entry) return focus.sectionType === entry[1] && (focus.index === null || focus.index === Number(entry[2]));
  if (path.startsWith("personalInfo.")) return focus.sectionType === "personalInfo";
  if (path.startsWith("@custom:")) return focus.sectionId === path.slice("@custom:".length);
  if (path === "@profileSummary") return focus.sectionType === "profileSummary";
  return true;
}

/** Descriptions that are bullet lists on every template: typing into an empty one starts a bullet. */
const BULLET_PATH = /^(experience|projects)\.\d+\.description$/;

function startBulletList(el: HTMLElement) {
  el.innerHTML = "<ul><li><br></li></ul>";
  const li = el.querySelector("li");
  if (!li) return;
  const range = document.createRange();
  range.setStart(li, 0);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** Text the field had when it gained focus, so Escape can revert and blur can skip no-op commits. */
const ORIGINAL = "data-rx-original";

/**
 * Nothing typed into this page field since it got focus. Ctrl/⌘ Z then belongs to the
 * editor's own undo (e.g. the item just added), not to the browser's undo inside the field.
 */
export function fieldUnchangedSinceFocus(el: HTMLElement): boolean {
  const original = el.getAttribute(ORIGINAL);
  if (original === null) return true;
  if (el.hasAttribute("data-rx-rich")) {
    // An empty bullet field gets a starter "•" list on focus: still nothing typed.
    return original === el.innerHTML || (!original.trim() && !(el.textContent ?? "").trim());
  }
  return original === (el.textContent ?? "");
}

function selectAllIn(el: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(el);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/**
 * A triple-click selects the whole bullet or paragraph plus the break after it, so typing over
 * it pulled the next bullet into this one. Keep the selection to the clicked line's own text.
 */
export function selectClickedLine(field: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return;
  const start = selection.getRangeAt(0).startContainer;
  const line = (start instanceof Element ? start : start.parentElement)?.closest("li, p");
  selectAllIn(line && field.contains(line) ? (line as HTMLElement) : field);
}

/**
 * Single-line field. Without the canvas it is just the text (no extra markup).
 * With it, a contentEditable span whose children React never reconciles
 * (it owns them via innerHTML), so typing never fights re-renders.
 */
export function EdText({
  canvas,
  path,
  value,
  placeholder,
  multiline = false,
  uppercase = false,
}: {
  canvas: CanvasEditApi | null;
  path: string;
  value: string | undefined | null;
  placeholder?: string;
  multiline?: boolean;
  /** Display in capitals (CSS only) while keeping the stored text as typed. */
  uppercase?: boolean;
}) {
  const text = plainText(value ?? "");
  const onFocus = useCallback(
    (e: React.FocusEvent<HTMLSpanElement>) => {
      const el = e.currentTarget;
      el.setAttribute(ORIGINAL, el.textContent ?? "");
      // Sample text is meant to be replaced: select it all so typing overwrites it.
      if (/^(sample|your)\b/i.test(el.textContent ?? "")) requestAnimationFrame(() => selectAllIn(el));
      canvas?.onFieldFocus?.(path, el);
    },
    [canvas, path],
  );
  const onBlur = useCallback(
    (e: React.FocusEvent<HTMLSpanElement>) => {
      const el = e.currentTarget;
      const next = multiline ? (el.innerText ?? "").replace(/ /g, " ").trim() : plainFieldText(el.textContent ?? "");
      const original = el.getAttribute(ORIGINAL);
      el.removeAttribute(ORIGINAL);
      canvas?.onFieldBlur?.(path);
      if (original !== null && plainFieldText(original) === next && next === text) return;
      if (next !== text) canvas?.commitField(path, next);
    },
    [canvas, path, text, multiline],
  );
  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLSpanElement>) => {
      const el = e.currentTarget;
      if (e.key === "Escape") {
        e.preventDefault();
        el.textContent = el.getAttribute(ORIGINAL) ?? text;
        el.blur();
      } else if (e.key === "Enter" && !(multiline && e.shiftKey)) {
        e.preventDefault();
        el.blur();
      } else if ((e.ctrlKey || e.metaKey) && /^[biu]$/i.test(e.key)) {
        // The field is saved as plain words.
        e.preventDefault();
      }
    },
    [text, multiline],
  );
  const onPaste = useCallback((e: React.ClipboardEvent<HTMLSpanElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text/plain");
    document.execCommand("insertText", false, multiline ? pasted : pasted.replace(/\s+/g, " "));
  }, [multiline]);

  if (!canvas) return <>{uppercase ? text.toUpperCase() : text}</>;
  const hint = placeholder ?? fieldHint(path);
  return (
    <span
      className="rx-ed"
      style={uppercase ? { textTransform: "uppercase" } : undefined}
      data-rx-path={path}
      data-placeholder={pathRevealed(canvas, path) ? hint : undefined}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      role="textbox"
      aria-label={hint}
      onFocus={onFocus}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      dangerouslySetInnerHTML={stableHtml(escapeHtml(text))}
    />
  );
}

/**
 * Props to spread onto an element that already renders rich HTML via
 * dangerouslySetInnerHTML (descriptions, bullets, summary). Returns nothing
 * outside the canvas, so the element is unchanged for PDF and thumbnails.
 */
export function richEditProps(
  canvas: CanvasEditApi | null,
  path: string,
  placeholder?: string,
): React.HTMLAttributes<HTMLElement> & Record<string, unknown> {
  if (!canvas) return {};
  return {
    "data-rx-path": path,
    "data-rx-rich": "",
    "data-placeholder": pathRevealed(canvas, path) ? placeholder ?? "Describe what you did and the impact it had" : undefined,
    contentEditable: true,
    suppressContentEditableWarning: true,
    spellCheck: true,
    role: "textbox",
    "aria-multiline": true,
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      const el = e.currentTarget;
      el.setAttribute(ORIGINAL, el.innerHTML);
      if (BULLET_PATH.test(path) && !(el.textContent ?? "").trim()) startBulletList(el);
      canvas.onFieldFocus?.(path, el);
    },
    onBlur: (e: React.FocusEvent<HTMLElement>) => {
      const el = e.currentTarget;
      // Nothing typed into the starter bullet: leave the field empty again.
      if (!(el.textContent ?? "").trim() && !el.querySelector("img")) el.innerHTML = "";
      const original = el.getAttribute(ORIGINAL);
      el.removeAttribute(ORIGINAL);
      canvas.onFieldBlur?.(path);
      if (original === el.innerHTML) return;
      canvas.commitField(path, sanitizeRichHtml(el.innerHTML));
    },
    onMouseUp: (e: React.MouseEvent<HTMLElement>) => {
      if (e.detail >= 3) selectClickedLine(e.currentTarget);
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key === "Escape") {
        e.preventDefault();
        const original = e.currentTarget.getAttribute(ORIGINAL);
        if (original !== null) e.currentTarget.innerHTML = original;
        e.currentTarget.blur();
      }
    },
    onPaste: (e: React.ClipboardEvent<HTMLElement>) => {
      e.preventDefault();
      pasteRich(e.currentTarget, e.clipboardData.getData("text/html"), e.clipboardData.getData("text/plain"));
    },
  };
}
