"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Camera,
  GripVertical,
  Sparkles,
  Pencil,
  CalendarDays,
  Copy,
  EyeOff,
  LayoutGrid,
  MoreHorizontal,
  Plus,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isEntrySection } from "./canvasOps";
import { locateText, type TextHit } from "./textLocator";
import { LinkEditPopover } from "./LinkEditPopover";
import { DatePickerPopover, type EntryDates } from "./DatePickerPopover";
import { TagListPopover } from "./TagListPopover";
import { SectionDesignPicker } from "./SectionDesignPicker";
import type { ListDesignId } from "@/lib/resume-section-designs";
import { RichFieldAiChip, RichTextToolbar, RICH_ACTIONS, type RichCommand } from "./RichTextToolbar";

/** Labels used by templates that merge several sections into one block. */
/** Sections that are a plain list of short items, edited as tags (add / remove / reorder). */
const TAG_SECTIONS = new Set(["skills", "interests"]);
/** Where AI can write a whole section or item (page: buildAiBlock). */
const AI_SECTIONS = new Set(["profileSummary", "experience", "projects", "education", "skills", "custom"]);
const TAG_WORDS: Record<string, { add: string; edit: string; placeholder: string }> = {
  skills: { add: "Add skills", edit: "Edit skills", placeholder: "Add a skill and press Enter" },
  interests: { add: "Add interests", edit: "Add or edit interests", placeholder: "Add an interest and press Enter" },
  // Listed on one line in some designs ("Certifications: …", data-rx-tags).
  languages: { add: "Add languages", edit: "Edit languages", placeholder: "Add a language and press Enter" },
  certificates: { add: "Add certificates", edit: "Edit certificates", placeholder: "Add a certificate and press Enter" },
  awards: { add: "Add awards", edit: "Edit awards", placeholder: "Add an award and press Enter" },
  achievements: { add: "Add achievements", edit: "Edit achievements", placeholder: "Add an achievement and press Enter" },
};
const tagWords = (type: string) => TAG_WORDS[type] ?? TAG_WORDS.skills;

/** Sections whose entries have a From/To date. */
const DATED_SECTIONS = new Set(["experience", "education", "projects", "organisations"]);
/** Sections with one date per entry, and the field it lives in. */
const SINGLE_DATE_FIELD: Record<string, string> = { certificates: "issueDate", awards: "date", courses: "date", publications: "date" };
/** "certificates.0.issueDate" (one date) vs "experience.2" (start / end). */
const isSingleDatePath = (path: string) => path.split(".").length === 3;

/** Text highlighted on the page: an issue (red/blue), a matched keyword (green) or an AI edit (orange). */
export interface CanvasMark {
  id: string;
  text: string;
  tone: "error" | "weak" | "keyword" | "ai";
  wholeWord?: boolean;
  /** The words around a one-word finding, when known: that copy of the word is the one. */
  phrase?: string;
  /** Section type the finding is about — outlined when it's picked and its text can't be pointed at. */
  section?: string;
  /** Why it's marked (the finding's title), shown on hover. */
  label?: string;
}

/**
 * ATS findings get a border tinted by resume section so summary vs experience vs skills read apart;
 * keywords are a green underline and AI edits a dashed indigo one.
 */
const WAVY =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='3'%3E%3Cpath d='M0 2.5 Q1.5 0 3 2.5 T6 2.5' fill='none' stroke='%23e11d48' stroke-width='1'/%3E%3C/svg%3E\")";
const MARK_STYLE: Record<CanvasMark["tone"], string> = {
  error: "rounded-[3px] border",
  weak: "rounded-[3px] border",
  keyword: "border-b-2 border-teal-500",
  ai: "border-b-2 border-dashed border-indigo-500 bg-indigo-500/[0.06]",
};

/**
 * Error/weak borders only — never green/teal (those read as “fine”).
 * Warm/alert hues stay distinct by section while still looking like problems.
 */
export const SECTION_MARK_COLORS: Record<string, { border: string; fill: string; activeShadow: string }> = {
  personalInfo: { border: "rgba(217, 119, 6, 0.9)", fill: "rgba(245, 158, 11, 0.16)", activeShadow: "rgba(217, 119, 6, 0.22)" },
  profileSummary: { border: "rgba(217, 119, 6, 0.9)", fill: "rgba(245, 158, 11, 0.16)", activeShadow: "rgba(217, 119, 6, 0.22)" },
  summary: { border: "rgba(217, 119, 6, 0.9)", fill: "rgba(245, 158, 11, 0.16)", activeShadow: "rgba(217, 119, 6, 0.22)" },
  experience: { border: "rgba(225, 29, 72, 0.9)", fill: "rgba(244, 63, 94, 0.14)", activeShadow: "rgba(225, 29, 72, 0.2)" },
  education: { border: "rgba(37, 99, 235, 0.85)", fill: "rgba(59, 130, 246, 0.14)", activeShadow: "rgba(37, 99, 235, 0.2)" },
  skills: { border: "rgba(192, 38, 211, 0.85)", fill: "rgba(217, 70, 239, 0.12)", activeShadow: "rgba(192, 38, 211, 0.18)" },
  technicalSkills: { border: "rgba(192, 38, 211, 0.85)", fill: "rgba(217, 70, 239, 0.12)", activeShadow: "rgba(192, 38, 211, 0.18)" },
  projects: { border: "rgba(234, 88, 12, 0.9)", fill: "rgba(249, 115, 22, 0.14)", activeShadow: "rgba(234, 88, 12, 0.2)" },
  certificates: { border: "rgba(124, 58, 237, 0.85)", fill: "rgba(139, 92, 246, 0.12)", activeShadow: "rgba(124, 58, 237, 0.18)" },
  awards: { border: "rgba(124, 58, 237, 0.85)", fill: "rgba(139, 92, 246, 0.12)", activeShadow: "rgba(124, 58, 237, 0.18)" },
  languages: { border: "rgba(190, 24, 93, 0.85)", fill: "rgba(219, 39, 119, 0.12)", activeShadow: "rgba(190, 24, 93, 0.18)" },
  interests: { border: "rgba(190, 24, 93, 0.85)", fill: "rgba(219, 39, 119, 0.12)", activeShadow: "rgba(190, 24, 93, 0.18)" },
  custom: { border: "rgba(100, 116, 139, 0.9)", fill: "rgba(148, 163, 184, 0.16)", activeShadow: "rgba(100, 116, 139, 0.2)" },
  additional: { border: "rgba(100, 116, 139, 0.9)", fill: "rgba(148, 163, 184, 0.16)", activeShadow: "rgba(100, 116, 139, 0.2)" },
};
const DEFAULT_SECTION_COLOR = { border: "rgba(225, 29, 72, 0.85)", fill: "rgba(244, 63, 94, 0.12)", activeShadow: "rgba(225, 29, 72, 0.18)" };

export function markColorForSection(sectionType?: string | null) {
  if (!sectionType) return DEFAULT_SECTION_COLOR;
  return SECTION_MARK_COLORS[sectionType] ?? DEFAULT_SECTION_COLOR;
}

/** Typos keep a wavy line under the word inside the red box. */
const TYPO_WAVE: React.CSSProperties = { backgroundImage: WAVY, backgroundRepeat: "repeat-x", backgroundPosition: "left bottom", backgroundSize: "6px 3px" };

/**
 * The copy of a word its finding is about: the one in the quoted phrase, else the first in a
 * bullet or the summary (where its fix goes too), not the same word in a job title.
 */
function findingWord(hits: TextHit[], phrase?: string): TextHit | undefined {
  const loose = (text: string) => ` ${text.replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase()} `;
  const within = (selector: string) => hits.find((h) => h.element?.closest(selector));
  return (
    (phrase ? hits.find((h) => loose((h.element?.closest("li, p") ?? h.element)?.textContent ?? "").includes(loose(phrase))) : undefined) ??
    within('[data-rx-path$=".description"], [data-rx-path^="achievements."]') ??
    within('[data-rx-path="@profileSummary"]') ??
    // The report page (not editable) has no paths.
    (hits.some((h) => h.field) ? undefined : within("li")) ??
    hits[0]
  );
}

/**
 * Find a mark's text on the page. AI quotes don't always match the page word for word
 * (trailing words cut, punctuation), so fall back to the first words of the quote.
 */
export function locateMark(root: HTMLElement, mark: CanvasMark, max: number): TextHit[] {
  if (!mark.text.trim()) return [];
  if (mark.wholeWord && mark.tone !== "keyword") {
    const hit = findingWord(locateText(root, mark.text, { wholeWord: true, max: 30 }), mark.phrase);
    return hit ? [hit] : [];
  }
  const exact = locateText(root, mark.text, { wholeWord: mark.wholeWord, max });
  if (exact.length || mark.wholeWord) return exact;
  const words = mark.text.trim().split(/\s+/);
  for (const n of [8, 5, 3]) {
    if (words.length <= n) continue;
    const prefix = words.slice(0, n).join(" ");
    if (prefix.length < 8) continue;
    const hits = locateText(root, prefix, { max });
    if (hits.length) return hits;
  }
  // A quoted list ("Python, Go, Rag") where the design shows each item on its own (tags,
  // blocks): box each item instead.
  const items = mark.text.split(/\s*[,;]\s*/).map((t) => t.trim()).filter(Boolean);
  if (items.length >= 2 && items.every((t) => t.split(/\s+/).length <= 4)) {
    // Each item can also appear elsewhere ("AWS" in a bullet): keep the section most items share.
    const sectionOf = (hit: TextHit) => hit.field?.closest("[data-section]")?.getAttribute("data-section") ?? "";
    const perItem = items.map((item) => locateText(root, item, { wholeWord: true, max: 8 }));
    const votes = new Map<string, number>();
    for (const hits of perItem) for (const id of new Set(hits.map(sectionOf))) votes.set(id, (votes.get(id) ?? 0) + 1);
    const best = [...votes.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
    return perItem.flatMap((hits) => hits.filter((h) => sectionOf(h) === best).slice(0, 1));
  }
  return [];
}

export interface CanvasSectionRef {
  id: string;
  type: string;
  title: string;
}

/** What is focused on the page: a section, optionally one entry in it. */
export interface CanvasFocus {
  sectionId: string;
  index: number | null;
}

export interface CanvasInteractionHandlers {
  onAddEntry: (sectionId: string, afterIndex: number | null) => void;
  onMoveEntry: (sectionId: string, index: number, delta: -1 | 1) => void;
  onDuplicateEntry: (sectionId: string, index: number) => void;
  onDeleteEntry: (sectionId: string, index: number) => void;
  onMoveSection: (sectionId: string, delta: -1 | 1) => void;
  /** Whether ↑ / ↓ can move a section within its column (two-column designs move per column). */
  canMoveSection?: (sectionId: string) => { up: boolean; down: boolean };
  onHideSection: (sectionId: string) => void;
  onDeleteSection: (sectionId: string) => void;
  /** Every contact and personal field (the header's "All fields…"). */
  onOpenDetails: () => void;
  onAddSectionAfter: (sectionId: string) => void;
  onNotice?: (message: string) => void;
  /** Current dates of an entry ("experience.2"). */
  getDates: (entryPath: string) => EntryDates;
  onSetDates: (entryPath: string, dates: EntryDates) => void;
  /** Language level 1–5 ("languages.2"); null removes it. */
  getLevel?: (entryPath: string) => number | null;
  onSetLevel?: (entryPath: string, level: number | null) => void;
  getTags: (sectionType: string) => string[];
  onSetTags: (sectionType: string, tags: string[]) => void;
  /** One stored field ("projects.0.link"): read it / set it (the on-page link editor). */
  getField?: (path: string) => string;
  onSetField?: (path: string, value: string) => void;
  /** Profile photo on the page: pick a new one (opens upload + crop) or remove it. */
  onChangePhoto?: () => void;
  onRemovePhoto?: () => void;
  /** Section designs (skills as a table, as commas…): offered only where the template allows. */
  canDesignSection?: (sectionId: string) => boolean;
  getSectionDesign?: (sectionId: string) => ListDesignId | null;
  onSetSectionDesign?: (sectionId: string, design: ListDesignId | null) => void;
  /** "AI" on a bullet / summary being edited: reword that line (or the selected words) in the AI Coach. */
  onAskAi?: () => void;
  /** ✦ on a section (or one entry of it): write it with AI if empty, rewrite it if filled. */
  onSectionAi?: (sectionId: string, entryIndex: number | null) => void;
  /** Body text size (pt) and A−/A+ on the text toolbar; the same setting as Style → Body. */
  textSize?: number;
  onTextSize?: (delta: 1 | -1) => void;
}

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}


/**
 * A popover anchored on the page that slides up (or left) when it would run past the bottom
 * (or right edge) of the window: a menu or date picker opened near the fold or by a right-hand
 * date must stay fully usable.
 */
const KeepInView = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { "data-rx-overlay"?: boolean }>(
  function KeepInView(props, forwarded) {
    const ref = useRef<HTMLDivElement | null>(null);
    useLayoutEffect(() => {
      const el = ref.current;
      if (!el || getComputedStyle(el).position === "fixed") return;
      el.style.translate = "";
      const rect = el.getBoundingClientRect();
      const overflowY = rect.bottom - (window.innerHeight - 12);
      const overflowX = rect.right - (window.innerWidth - 12);
      const dy = overflowY > 0 ? -Math.min(overflowY, Math.max(0, rect.top - 64)) : 0;
      const dx = overflowX > 0 ? -Math.min(overflowX, Math.max(0, rect.left - 12)) : 0;
      if (dx || dy) el.style.translate = `${dx}px ${dy}px`;
    });
    return (
      <div
        {...props}
        ref={(node) => {
          ref.current = node;
          if (typeof forwarded === "function") forwarded(node);
          else if (forwarded) forwarded.current = node;
        }}
      />
    );
  },
);

/** Visible page elements of the sections with this type ("skills", "personalInfo"…). */
function sectionElementsOfType(root: HTMLElement, sections: CanvasSectionRef[], type: string): HTMLElement[] {
  const ids = new Set(sections.filter((s) => s.type === type).map((s) => s.id));
  return Array.from(root.querySelectorAll<HTMLElement>(".resume-page [data-section]")).filter(
    (el) => ids.has(el.getAttribute("data-section") ?? "") && isVisible(el) && el.getBoundingClientRect().height > 0,
  );
}

function isVisible(el: Element): boolean {
  if ((el as HTMLElement).closest("[id^='resume-measure-']")) return false;
  return el.getClientRects().length > 0;
}

function cssEscape(value: string): string {
  return typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value.replace(/"/g, '\\"');
}

/** Visible elements for a focus target, across pages (an entry can be split over two pages). */
function targetElements(root: HTMLElement, target: CanvasFocus): HTMLElement[] {
  const sections = Array.from(
    root.querySelectorAll<HTMLElement>(`.resume-page [data-section="${cssEscape(target.sectionId)}"]`),
  ).filter(isVisible);
  if (target.index === null) return sections;
  return sections.flatMap((section) =>
    Array.from(section.querySelectorAll<HTMLElement>(`[data-item-index="${target.index}"]`)).filter(
      (el) => isVisible(el) && el.closest("[data-section]") === section,
    ),
  );
}

function boxesFor(root: HTMLElement, elements: HTMLElement[], pad = 4): Box[] {
  const origin = root.getBoundingClientRect();
  return elements
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({
      top: r.top - origin.top - pad,
      left: r.left - origin.left - pad,
      width: r.width + pad * 2,
      height: r.height + pad * 2,
    }));
}

function pageBoxes(root: HTMLElement): Box[] {
  const origin = root.getBoundingClientRect();
  return Array.from(root.querySelectorAll<HTMLElement>(".resume-page")).map((page) => {
    const r = page.getBoundingClientRect();
    return { top: r.top - origin.top, left: r.left - origin.left, width: r.width, height: r.height };
  });
}

function sameTarget(a: CanvasFocus | null, b: CanvasFocus | null) {
  return a?.sectionId === b?.sectionId && a?.index === b?.index;
}

/** Find what a pointer event landed on: the entry if the section has entries, else the section. */
function targetFromEvent(event: Event, sections: CanvasSectionRef[]): CanvasFocus | null {
  const el = event.target as HTMLElement | null;
  if (!el || !el.closest(".resume-page")) return null;
  const sectionEl = el.closest<HTMLElement>("[data-section]");
  if (!sectionEl) return null;
  const sectionId = sectionEl.getAttribute("data-section") ?? "";
  const section = sections.find((s) => s.id === sectionId);
  if (!section) return null;
  if (isEntrySection(section.type)) {
    const item = el.closest<HTMLElement>("[data-item-index]");
    if (item && sectionEl.contains(item)) {
      const index = Number(item.getAttribute("data-item-index"));
      if (Number.isFinite(index)) return { sectionId, index };
    }
  }
  return { sectionId, index: null };
}


export function CanvasInteractionLayer({
  rootRef,
  sections,
  entryCounts,
  focus,
  onFocusChange,
  handlers,
  isMobile,
  revision,
  marks = [],
  activeMarkId = null,
  activeMarkIds,
  onMarkClick,
  onMarkOpen,
}: {
  /** Element wrapping the rendered pages; overlay coordinates are relative to it. */
  rootRef: React.RefObject<HTMLElement | null>;
  sections: CanvasSectionRef[];
  /** Number of entries per section id (for enabling move up/down). */
  entryCounts: Record<string, number>;
  focus: CanvasFocus | null;
  onFocusChange: (focus: CanvasFocus | null) => void;
  handlers: CanvasInteractionHandlers;
  isMobile: boolean;
  /** Changes whenever the rendered resume changes, so boxes are re-measured. */
  revision: unknown;
  marks?: CanvasMark[];
  /** Primary mark (scrolled into view). Prefer activeMarkIds when set. */
  activeMarkId?: string | null;
  /** All selected marks — each gets a strong outline. */
  activeMarkIds?: string[];
  /** A click landed on a marked finding on the page (the caret goes there too: nothing may move). */
  onMarkClick?: (id: string, tone: CanvasMark["tone"], event?: MouseEvent) => void;
  /** "See the fix" on a finding's tip: show its explanation (the panel card). */
  onMarkOpen?: (id: string) => void;
}) {
  const selectedMarkIds = activeMarkIds?.length
    ? activeMarkIds
    : activeMarkId
      ? [activeMarkId]
      : [];
  const selectedMarkSet = useMemo(() => new Set(selectedMarkIds), [selectedMarkIds.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const primaryMarkId = selectedMarkIds[selectedMarkIds.length - 1] ?? null;

  const [hover, setHover] = useState<CanvasFocus | null>(null);
  const [focusBoxes, setFocusBoxes] = useState<Box[]>([]);
  const [hoverBoxes, setHoverBoxes] = useState<Box[]>([]);
  const [hoverSectionBoxes, setHoverSectionBoxes] = useState<Box[]>([]);
  const [pages, setPages] = useState<Box[]>([]);
  /** Skills / interests sections with nothing in them yet: where to put the "Add …" button. */
  const [emptyTagBoxes, setEmptyTagBoxes] = useState<Array<Box & { sectionId: string; type: string; title: string }>>([]);
  const [photoBox, setPhotoBox] = useState<Box | null>(null);
  /** Where a photo would go on a design that has one, when there is none yet. */
  const [photoSlotBox, setPhotoSlotBox] = useState<Box | null>(null);
  const [photoMenu, setPhotoMenu] = useState(false);
  const [markBoxes, setMarkBoxes] = useState<Array<Box & { id: string; tone: CanvasMark["tone"]; typo: boolean; sectionType?: string; label?: string }>>([]);
  const markBoxesRef = useRef(markBoxes);
  markBoxesRef.current = markBoxes;
  /** The highlight under the pointer, for its "why" tooltip. */
  const [markTip, setMarkTip] = useState<{ id: string; label: string; top: number; left: number; kind: string; below: boolean } | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let hiding: ReturnType<typeof setTimeout> | undefined;
    const stay = () => {
      clearTimeout(hiding);
      hiding = undefined;
    };
    const hide = () => {
      stay();
      setMarkTip(null);
    };
    // Not at once: the pointer may be on its way to the tip's button.
    const hideSoon = () => {
      hiding ??= setTimeout(hide, 250);
    };
    const onMove = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-rx-mark-tip]")) return stay();
      // The line is being edited: the tip would cover it.
      const field = target?.closest("[data-rx-path]");
      if (field && field === document.activeElement) return hide();
      const origin = root.getBoundingClientRect();
      const x = e.clientX - origin.left;
      const y = e.clientY - origin.top;
      const hit = markBoxesRef.current.find(
        (b) => b.label && x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height,
      );
      // The tip opens above the mark, unless the text toolbar sits there: then below it.
      let below = false;
      if (hit?.label) {
        const bar = root.querySelector<HTMLElement>('[role="toolbar"]')?.getBoundingClientRect();
        if (bar && bar.width > 0) {
          const barTop = bar.top - origin.top;
          const barLeft = bar.left - origin.left;
          const tipBottom = hit.top - 4;
          const tipTop = tipBottom - MARK_TIP_HEIGHT;
          below =
            barTop < tipBottom && barTop + bar.height > tipTop && barLeft < hit.left + MARK_TIP_WIDTH && barLeft + bar.width > hit.left;
        }
      }
      if (!hit?.label) return hideSoon();
      stay();
      const label = hit.label;
      setMarkTip((prev) => {
        if (prev && prev.id === hit.id && prev.label === label && prev.top === hit.top && prev.left === hit.left && prev.below === below) return prev;
        return {
          id: hit.id,
          label,
          top: below ? hit.top + hit.height : hit.top,
          left: hit.left,
          kind: MARK_KIND[hit.typo && hit.tone === "error" ? "typo" : hit.tone],
          below,
        };
      });
    };
    const onFocusIn = (e: FocusEvent) => {
      if ((e.target as HTMLElement | null)?.closest("[data-rx-path]")) hide();
    };
    root.addEventListener("pointermove", onMove, { passive: true });
    root.addEventListener("pointerleave", hide);
    root.addEventListener("focusin", onFocusIn);
    return () => {
      stay();
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", hide);
      root.removeEventListener("focusin", onFocusIn);
    };
  }, [rootRef]);
  const onMarkClickRef = useRef(onMarkClick);
  onMarkClickRef.current = onMarkClick;
  // Clicking marked text on the page picks its finding (the caret still goes where you clicked,
  // so editing works as usual). Boxes are relative to the root, like the overlay.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onClick = (e: MouseEvent) => {
      if (!onMarkClickRef.current || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      // Only the editor's own floating controls are skipped; text on the page that is also a
      // button (skills open their editor) still shows its finding.
      if (target?.closest("[data-rx-overlay]")) return;
      const origin = root.getBoundingClientRect();
      const x = e.clientX - origin.left;
      const y = e.clientY - origin.top;
      const hit = markBoxesRef.current.find(
        (b) => x >= b.left - 2 && x <= b.left + b.width + 2 && y >= b.top - 2 && y <= b.top + b.height + 2,
      );
      if (hit) onMarkClickRef.current(hit.id, hit.tone, e);
    };
    // Capture phase: page elements that handle their own click (skills open an editor) may stop it.
    root.addEventListener("click", onClick, true);
    return () => root.removeEventListener("click", onClick, true);
  }, [rootRef]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dateEdit, setDateEdit] = useState<{ path: string; top: number; left: number } | null>(null);
  /** An entry's link being edited on the page ("projects.0.link"). */
  const [linkEdit, setLinkEdit] = useState<{ path: string; top: number; left: number } | null>(null);
  const [levelEdit, setLevelEdit] = useState<{ path: string; top: number; left: number } | null>(null);
  const [tagEdit, setTagEdit] = useState<{ sectionType: string; title: string; top: number; left: number } | null>(null);
  const [designEdit, setDesignEdit] = useState<{ sectionId: string; title: string; top: number; left: number } | null>(null);
  /**
   * One card at a time: whichever card opened last (item menu, skills, date, link, level,
   * design, photo) closes the others, so cards never stack on top of each other.
   */
  const openCards = [menuOpen, dateEdit, linkEdit, levelEdit, tagEdit, designEdit, photoMenu] as const;
  const prevOpenRef = useRef<boolean[]>(openCards.map(Boolean));
  useEffect(() => {
    const now = openCards.map(Boolean);
    const opened = now.findIndex((on, i) => on && !prevOpenRef.current[i]);
    prevOpenRef.current = now;
    if (opened < 0) return;
    const closers = [
      () => setMenuOpen(false),
      () => setDateEdit(null),
      () => setLinkEdit(null),
      () => setLevelEdit(null),
      () => setTagEdit(null),
      () => setDesignEdit(null),
      () => setPhotoMenu(false),
    ];
    closers.forEach((close, i) => {
      if (i !== opened && now[i]) close();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, openCards);
  const sectionsRef = useRef(sections);
  sectionsRef.current = sections;
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  /**
   * Keeps the selected item where it is on screen when the layout changes under it
   * (pages re-flowing after an edit, autosave work). The user's own scrolling just
   * moves the anchor.
   */
  const anchorRef = useRef<{ key: string; top: number } | null>(null);
  const keepFocusInPlace = useCallback(
    (root: HTMLElement) => {
      if (!focus) {
        anchorRef.current = null;
        return;
      }
      const el = targetElements(root, focus)[0];
      if (!el) return;
      const key = `${focus.sectionId}:${focus.index}`;
      const top = el.getBoundingClientRect().top;
      const scroller = root.closest(".rx-canvas-scroll") as HTMLElement | null;
      const prev = anchorRef.current;
      // Only hold the item in place while it is on screen — if the user has scrolled
      // elsewhere, never pull the view back to it.
      const view = scroller?.getBoundingClientRect();
      const onScreen = !!view && prev !== null && prev.top > view.top - 40 && prev.top < view.bottom;
      if (scroller && prev && onScreen && prev.key === key && Math.abs(top - prev.top) > 2) {
        scroller.scrollTop += top - prev.top;
        anchorRef.current = { key, top: el.getBoundingClientRect().top };
        return;
      }
      anchorRef.current = { key, top };
    },
    [focus],
  );

  // Scrolling (by the user or by us) re-bases the anchor instead of fighting it. Listen at
  // the document (capture) so a re-mounted canvas scroller is always covered.
  useEffect(() => {
    const onScroll = () => {
      const root = rootRef.current;
      if (!root || !focus) return;
      const el = targetElements(root, focus)[0];
      if (el) anchorRef.current = { key: `${focus.sectionId}:${focus.index}`, top: el.getBoundingClientRect().top };
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, [rootRef, focus]);

  const measure = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    keepFocusInPlace(root);
    setPages(pageBoxes(root));
    setFocusBoxes(focus ? boxesFor(root, targetElements(root, focus)) : []);
    setHoverBoxes(hover && !sameTarget(hover, focus) ? boxesFor(root, targetElements(root, hover), 3) : []);
    setHoverSectionBoxes(hover ? boxesFor(root, targetElements(root, { sectionId: hover.sectionId, index: null }), 3) : []);
    setEmptyTagBoxes(
      sectionsRef.current
        .filter((s) => TAG_SECTIONS.has(s.type) && handlersRef.current.getTags(s.type).length === 0)
        .flatMap((s) => {
          const boxes = boxesFor(root, targetElements(root, { sectionId: s.id, index: null }), 0);
          const last = boxes[boxes.length - 1];
          return last ? [{ ...last, sectionId: s.id, type: s.type, title: s.title }] : [];
        }),
    );
    const photo = Array.from(root.querySelectorAll<HTMLElement>(".resume-page [data-rx-photo]")).find(isVisible);
    setPhotoBox(photo ? boxesFor(root, [photo], 0)[0] ?? null : null);
    const slot = photo ? undefined : Array.from(root.querySelectorAll<HTMLElement>(".resume-page [data-rx-photo-slot]")).find(isVisible);
    setPhotoSlotBox(slot ? boxesFor(root, [slot], 0)[0] ?? null : null);
    const origin = root.getBoundingClientRect();
    setMarkBoxes(
      marks.flatMap((mark) => {
        // Keywords: every mention; a typo or a quoted sentence: where it is, once.
        const hits = locateMark(root, mark, mark.tone === "keyword" ? 6 : 1);
        if (hits.length) {
          return hits.flatMap((hit) => {
            const sectionId = hit.field?.closest("[data-section]")?.getAttribute("data-section") ?? "";
            const sectionType =
              sectionsRef.current.find((s) => s.id === sectionId)?.type ?? mark.section;
            return hit.rects.map((r) => ({
              id: mark.id,
              tone: mark.tone,
              typo: !!mark.wholeWord,
              sectionType,
              label: mark.label,
              top: r.top - origin.top - 1,
              left: r.left - origin.left - 1,
              width: r.width + 2,
              height: r.height + 2,
            }));
          });
        }
        // Nothing quotable (e.g. "Missing LinkedIn"): outline its section once it's picked.
        if (mark.section && selectedMarkSet.has(mark.id)) {
          return sectionElementsOfType(root, sectionsRef.current, mark.section)
            .slice(0, 1)
            .flatMap((el) => boxesFor(root, [el], 3))
            .map((b) => ({ ...b, id: mark.id, tone: mark.tone, typo: false, sectionType: mark.section, label: mark.label }));
        }
        return [];
      }),
    );
  }, [rootRef, focus, hover, marks, keepFocusInPlace, selectedMarkSet]);

  // Bring the latest picked issue into view, once (`marks` changes after every edit).
  const shownMarkRef = useRef<string | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!primaryMarkId) shownMarkRef.current = null;
    if (!root || !primaryMarkId || shownMarkRef.current === primaryMarkId) return;
    const mark = marks.find((m) => m.id === primaryMarkId);
    if (!mark) return;
    const hit = locateMark(root, mark, 1)[0];
    const rect =
      hit?.rects[0] ??
      (mark.section ? sectionElementsOfType(root, sectionsRef.current, mark.section)[0]?.getBoundingClientRect() : undefined);
    if (!rect) return;
    shownMarkRef.current = primaryMarkId;
    const scroller = root.closest(".rx-canvas-scroll") as HTMLElement | null;
    if (scroller) {
      const box = scroller.getBoundingClientRect();
      // In view already (a tall section: its top is enough), or being typed in: the page stays put.
      const offY = rect.top < box.top || Math.min(rect.bottom, rect.top + 60) > box.bottom;
      if (
        hit?.field?.contains(document.activeElement) &&
        hit.rects.some((r) => r.bottom > box.top && r.top < box.bottom)
      )
        return;
      // Sideways only when it's off screen (a zoomed-in page on a phone): centre it.
      const left = rect.left - box.left;
      const offX = left < 0 || left + rect.width > box.width;
      if (!offX && !offY) return;
      scroller.scrollBy({
        top: offY ? rect.top - box.top - box.height / 3 : 0,
        left: offX ? left - (box.width - Math.min(rect.width, box.width)) / 2 : 0,
        behavior: "smooth",
      });
    }
  }, [primaryMarkId, marks, rootRef]);

  useLayoutEffect(measure, [measure, revision]);

  // Re-measure when pagination re-flows or the window/zoom changes.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let frame = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
      // Zoom animates (CSS transition); measure again once it has settled.
      clearTimeout(settle);
      settle = setTimeout(measure, 260);
    };
    const observer = new MutationObserver(schedule);
    // Text and index changes too: adding/moving an entry often reuses DOM nodes in place.
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["style", "class", "data-item-index", "data-section"],
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    window.addEventListener("resize", schedule);
    root.addEventListener("transitionend", schedule);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      root.removeEventListener("transitionend", schedule);
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [rootRef, measure]);

  // Pointer tracking + click-to-focus on the pages (delegated, so templates need no handlers).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const inOverlay = (e: Event) => Boolean((e.target as HTMLElement | null)?.closest("[data-rx-overlay]"));
    const onMove = (e: PointerEvent) => {
      if (inOverlay(e) || e.pointerType === "touch") return;
      const next = targetFromEvent(e, sectionsRef.current);
      setHover((prev) => (sameTarget(prev, next) ? prev : next));
    };
    const onLeave = () => setHover(null);
    const onClick = (e: MouseEvent) => {
      if (inOverlay(e)) return;
      // A click on the page closes the item menu, so it never sits under a popover it opens.
      setMenuOpen(false);
      // "Add …" slot of an empty section: create its first entry right there.
      const emptySlot = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-rx-empty-section]");
      if (emptySlot) {
        e.preventDefault();
        handlersRef.current.onAddEntry(emptySlot.getAttribute("data-rx-empty-section") ?? "", null);
        return;
      }
      const levelEl = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-rx-level]");
      if (levelEl && levelEl.closest(".resume-page")) {
        const origin = root.getBoundingClientRect();
        const r = levelEl.getBoundingClientRect();
        setLevelEdit({ path: levelEl.getAttribute("data-rx-level") ?? "", top: r.bottom - origin.top + 6, left: r.left - origin.left });
      } else {
        setLevelEdit(null);
      }
      const linkEl = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-rx-link]");
      if (linkEl && linkEl.closest(".resume-page")) {
        const origin = root.getBoundingClientRect();
        const r = linkEl.getBoundingClientRect();
        setLinkEdit({ path: linkEl.getAttribute("data-rx-link") ?? "", top: r.bottom - origin.top + 6, left: r.left - origin.left });
      } else {
        setLinkEdit(null);
      }
      const dateEl = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-rx-date]");
      if (dateEl && dateEl.closest(".resume-page")) {
        const origin = root.getBoundingClientRect();
        const r = dateEl.getBoundingClientRect();
        setDateEdit({ path: dateEl.getAttribute("data-rx-date") ?? "", top: r.bottom - origin.top + 6, left: r.left - origin.left });
      } else {
        setDateEdit(null);
      }
      // Skills / interests: anywhere but the editable text opens the tag editor (of the section
      // whose items that line lists, in designs that put several on one line).
      const target = e.target as HTMLElement | null;
      const sectionEl = target?.closest<HTMLElement>(".resume-page [data-section]");
      const section = sectionEl ? sectionsRef.current.find((s) => s.id === sectionEl.getAttribute("data-section")) : undefined;
      const inField = target?.closest("[data-rx-path], [data-rx-level], [data-section-header], h2");
      const tagType = target?.closest<HTMLElement>("[data-rx-tags]")?.dataset.rxTags ?? section?.type ?? "";
      if (section && TAG_SECTIONS.has(section.type) && !inField) {
        const origin = root.getBoundingClientRect();
        const r = sectionEl!.getBoundingClientRect();
        const title = sectionsRef.current.find((s) => s.type === tagType)?.title ?? section.title;
        setTagEdit({ sectionType: tagType, title, top: r.bottom - origin.top + 6, left: r.left - origin.left });
      } else {
        setTagEdit(null);
        // A label beside a field ("CGPA: …"): type in the field.
        const hasOwnText =
          !!target && Array.from(target.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim().length > 1);
        if (
          section &&
          hasOwnText &&
          !target!.closest("[data-rx-path], [data-rx-date], [data-rx-level], [data-section-header], a") &&
          section.type !== "personalInfo"
        ) {
          focusFieldBesideLabel(target!);
        }
      }
      // Links on the page (email, LinkedIn…) must not navigate away while editing.
      if ((e.target as HTMLElement | null)?.closest(".resume-page a")) e.preventDefault();
      const next = targetFromEvent(e, sectionsRef.current);
      setMenuOpen(false);
      // Clicking the photo opens its Change / Remove menu.
      setPhotoMenu(!!(e.target as HTMLElement | null)?.closest?.("[data-rx-photo]"));
      onFocusChange(next);
    };
    // Clicking the canvas around the pages leaves the selection, like clicking outside a doc.
    const scroller = root.closest(".rx-canvas-scroll");
    const onCanvasClick = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target || root.contains(target) || target.closest("[data-rx-overlay], button, a, input, select, textarea")) return;
      setMenuOpen(false);
      setPhotoMenu(false);
      setDateEdit(null);
      setLinkEdit(null);
      setLevelEdit(null);
      setTagEdit(null);
      onFocusChange(null);
    };
    scroller?.addEventListener("click", onCanvasClick);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerleave", onLeave);
    root.addEventListener("click", onClick, true);
    return () => {
      scroller?.removeEventListener("click", onCanvasClick);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("click", onClick, true);
    };
  }, [rootRef, onFocusChange]);


  // Shortcuts for the selected item: Alt+↑/↓ move it, Ctrl/⌘+Enter adds one below.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!focus || focus.index === null) return;
      // Typing somewhere else (the AI box, a search, a dialog): not for the page.
      if ((e.target as Element | null)?.closest?.('input, textarea, select, [role="dialog"], [contenteditable]:not([data-rx-path])')) return;
      const section = sectionsRef.current.find((s) => s.id === focus.sectionId);
      if (!section || !isEntrySection(section.type)) return;
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        handlersRef.current.onMoveEntry(section.id, focus.index, e.key === "ArrowUp" ? -1 : 1);
      } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        handlersRef.current.onAddEntry(section.id, focus.index);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus]);

  // Escape (outside a field) leaves focus mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (dateEdit || tagEdit || levelEdit || linkEdit || designEdit)) {
        setDateEdit(null);
        setTagEdit(null);
        setDesignEdit(null);
        setLevelEdit(null);
        setLinkEdit(null);
        return;
      }
      if (e.key !== "Escape" || !focus) return;
      const active = document.activeElement as HTMLElement | null;
      if (active?.isContentEditable) return;
      setMenuOpen(false);
      onFocusChange(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus, onFocusChange, dateEdit, tagEdit, levelEdit, linkEdit, designEdit]);

  const focusSection = focus ? sections.find((s) => s.id === focus.sectionId) : undefined;
  const hoverSection = hover ? sections.find((s) => s.id === hover.sectionId) : undefined;
  const sectionIndex = focusSection ? sections.findIndex((s) => s.id === focusSection.id) : -1;
  const count = focus ? entryCounts[focus.sectionId] ?? 0 : 0;
  const entryFocused = Boolean(focusSection && focus?.index !== null && isEntrySection(focusSection.type));
  const canAddEntry = Boolean(focusSection && isEntrySection(focusSection.type));

  const format = (command: RichCommand) => {
    const active = document.activeElement as HTMLElement | null;
    if (!active?.hasAttribute("data-rx-rich")) {
      handlers.onNotice?.("Text styling works in descriptions and bullet points.");
      return;
    }
    document.execCommand(command);
  };

  // The handle follows the selected item, or the item under the pointer.
  const handleTarget: CanvasFocus | null = focus ?? hover;
  const handleSection = handleTarget ? sections.find((s) => s.id === handleTarget.sectionId) : undefined;
  const handleBox = focus ? focusBoxes[0] : hoverBoxes[0] ?? hoverSectionBoxes[0];
  const handleIsEntry = Boolean(handleSection && handleTarget?.index !== null && isEntrySection(handleSection.type));
  const handleIndex = handleTarget?.index ?? null;
  const handleSectionIndex = handleSection ? sections.findIndex((s) => s.id === handleSection.id) : -1;
  const handleMoves = handleSection
    ? handlers.canMoveSection?.(handleSection.id) ?? { up: handleSectionIndex > 0, down: handleSectionIndex < sections.length - 1 }
    : { up: false, down: false };
  const handleCount = handleSection ? entryCounts[handleSection.id] ?? 0 : 0;

  const addBelow = () => {
    if (!handleSection) return;
    if (isEntrySection(handleSection.type)) handlers.onAddEntry(handleSection.id, handleIndex);
    else if (TAG_SECTIONS.has(handleSection.type) && handleBox) {
      // Skills / interests: "+" adds to the list (it used to open "insert a section").
      (document.activeElement as HTMLElement | null)?.blur?.();
      setMenuOpen(false);
      setDateEdit(null);
      setTagEdit({ sectionType: handleSection.type, title: handleSection.title, top: handleBox.top + handleBox.height + 6, left: handleBox.left });
    } else handlers.onAddSectionAfter(handleSection.id);
  };
  const openDates = () => {
    if (!handleSection || handleIndex === null || !handleBox) return;
    setMenuOpen(false);
    setTagEdit(null);
    const single = SINGLE_DATE_FIELD[handleSection.type];
    const path = single ? `${handleSection.type}.${handleIndex}.${single}` : `${handleSection.type}.${handleIndex}`;
    setDateEdit({ path, top: handleBox.top + 22, left: handleBox.left + 8 });
  };

  type MenuItem = { label: string; icon: React.ComponentType<{ className?: string }>; run: () => void; off?: boolean; danger?: boolean; hint?: string };
  // Three groups: this item, its section, then the deletes. Sections move in Outline / Reorder.
  const itemGroup: MenuItem[] = handleSection
    ? [
        ...(isEntrySection(handleSection.type) ? [{ label: "Add item below", icon: Plus, run: addBelow, hint: "Ctrl/⌘ ↵" }] : []),
        ...(handleIsEntry && handleIndex !== null
          ? [
              { label: "Duplicate", icon: Copy, run: () => handlers.onDuplicateEntry(handleSection.id, handleIndex) },
              { label: "Move up", icon: ArrowUp, run: () => handlers.onMoveEntry(handleSection.id, handleIndex, -1), off: handleIndex <= 0, hint: "Alt ↑" },
              {
                label: "Move down",
                icon: ArrowDown,
                run: () => handlers.onMoveEntry(handleSection.id, handleIndex, 1),
                off: handleIndex >= handleCount - 1,
                hint: "Alt ↓",
              },
              ...(DATED_SECTIONS.has(handleSection.type) ? [{ label: "Edit dates", icon: CalendarDays, run: openDates }] : []),
              ...(SINGLE_DATE_FIELD[handleSection.type] ? [{ label: "Edit date", icon: CalendarDays, run: openDates }] : []),
            ]
          : []),
        ...(handlers.onSectionAi && AI_SECTIONS.has(handleSection.type)
          ? [
              {
                label: handleIsEntry && handleIndex !== null ? "Rewrite this item with AI…" : "Write or rewrite with AI…",
                icon: Sparkles,
                run: () => handlers.onSectionAi?.(handleSection.id, handleIsEntry ? handleIndex : null),
              },
            ]
          : []),
      ]
    : [];
  const sectionGroup: MenuItem[] = handleSection
    ? [
        ...(TAG_SECTIONS.has(handleSection.type) && handleBox
          ? [
              {
                label: tagWords(handleSection.type).edit,
                icon: Plus,
                run: () =>
                  setTagEdit({
                    sectionType: handleSection.type,
                    title: handleSection.title,
                    top: handleBox.top + handleBox.height + 6,
                    left: handleBox.left,
                  }),
              },
            ]
          : []),
        ...(handleSection.type !== "personalInfo"
          ? [
              { label: "Insert section below", icon: Plus, run: () => handlers.onAddSectionAfter(handleSection.id) },
              { label: "Hide section", icon: EyeOff, run: () => handlers.onHideSection(handleSection.id) },
            ]
          : []),
        ...(handlers.onSetSectionDesign && handlers.canDesignSection?.(handleSection.id) && handleBox
          ? [
              {
                label: "Change design…",
                icon: LayoutGrid,
                run: () =>
                  setDesignEdit({
                    sectionId: handleSection.id,
                    title: handleSection.title,
                    top: handleBox.top + 30,
                    left: handleBox.left,
                  }),
              },
            ]
          : []),
        ...(handleSection.type === "personalInfo" ? [{ label: "All fields…", icon: SlidersHorizontal, run: handlers.onOpenDetails }] : []),
      ]
    : [];
  const deleteGroup: MenuItem[] = handleSection
    ? [
        ...(handleIsEntry && handleIndex !== null
          ? [{ label: "Delete this item", icon: Trash2, run: () => handlers.onDeleteEntry(handleSection.id, handleIndex), danger: true }]
          : []),
        ...(handleSection.type !== "personalInfo"
          ? [{ label: "Delete section", icon: Trash2, run: () => handlers.onDeleteSection(handleSection.id), danger: true }]
          : []),
      ]
    : [];
  const menuGroups: Array<{ title?: string; items: MenuItem[] }> = [
    { title: itemGroup.length ? "This item" : undefined, items: itemGroup },
    { title: handleSection ? `${handleSection.title || "This"} section` : undefined, items: sectionGroup },
    { items: deleteGroup },
  ].filter((g) => g.items.length);

  // Phones: these sit at the bottom, and the setup chip stays above whatever does.
  const phoneBar = isMobile ? { "data-editor-bottom-bar": "" } : {};

  const menu = menuOpen && handleSection ? (
    <KeepInView
      data-rx-overlay
      {...phoneBar}
      role="menu"
      className={cn(
        "pointer-events-auto z-40 w-60 rounded-xl border border-border bg-popover p-1 text-sm text-popover-foreground shadow-xl",
        isMobile ? "fixed bottom-[8.5rem] right-3 max-h-[60dvh] overflow-y-auto" : "absolute",
      )}
      style={isMobile || !handleBox ? undefined : { top: handleBox.top + 30, left: Math.max(0, handleBox.left - 44) }}
    >
      {menuGroups.map((group, gi) => (
        <div key={gi} role="group" aria-label={group.title} className={cn(gi > 0 && "mt-1 border-t border-border pt-1")}>
          {group.title ? (
            <p className="truncate px-2.5 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{group.title}</p>
          ) : null}
          {group.items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.off}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setMenuOpen(false);
                item.run();
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-muted disabled:opacity-40",
                item.danger ? "text-rose-600 hover:bg-rose-500/10 dark:text-rose-400" : "",
              )}
            >
              <item.icon className="h-4 w-4 opacity-70" />
              <span className="flex-1">{item.label}</span>
              {item.hint && !isMobile ? <span className="text-[10px] text-muted-foreground">{item.hint}</span> : null}
            </button>
          ))}
        </div>
      ))}
    </KeepInView>
  ) : null;

  // Desktop gutter handle (＋ / ⋮⋮) beside the item, Notion-style rather than a toolbar on top.
  const handle =
    !isMobile && handleSection && handleBox ? (
      <div
        data-rx-overlay
        className="pointer-events-auto absolute z-30 flex flex-col overflow-hidden rounded-lg border border-border bg-background shadow-sm"
        style={{ top: handleBox.top, left: Math.max(0, handleBox.left - 34) }}
      >
        <button
          type="button"
          title="Options for this item"
          aria-label="Item options"
          aria-haspopup="menu"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (!focus && hover) onFocusChange(hover);
            setMenuOpen((v) => !v);
          }}
          className="flex h-6 w-6 items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>
      </div>
    ) : null;

  // Mobile: compact action strip above the studio tab bar while an item is selected.
  const mobileBar =
    isMobile && focus && focusSection ? (
      <div
        data-rx-overlay
        {...phoneBar}
        role="toolbar"
        aria-label="Item actions"
        className="pointer-events-auto fixed inset-x-2 bottom-[4.5rem] z-30 flex items-center gap-1 overflow-x-auto rounded-2xl bg-slate-900 p-1.5 text-white shadow-2xl [&::-webkit-scrollbar]:hidden"
      >
        {canAddEntry ? (
          <button type="button" onClick={addBelow} className="flex shrink-0 items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold">
            <Plus className="h-4 w-4" /> Add item
          </button>
        ) : null}
        {entryFocused && (DATED_SECTIONS.has(focusSection.type) || SINGLE_DATE_FIELD[focusSection.type]) ? (
          <button type="button" onClick={openDates} className="shrink-0 rounded-xl px-3 py-2 text-xs" aria-label="Edit dates">
            <CalendarDays className="h-4 w-4" />
          </button>
        ) : null}
        {RICH_ACTIONS.map((a) => (
          <button
            key={a.cmd}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => format(a.cmd)}
            className="shrink-0 rounded-xl px-3 py-2"
            aria-label={a.label}
          >
            <a.icon className="h-4 w-4" />
          </button>
        ))}
        {/* Pinned to the right edge: the formatting buttons scroll under it, so Move / Delete /
            Duplicate never sit off-screen on a phone. */}
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className="sticky right-0 ml-auto flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs shadow-[-8px_0_8px_-4px_rgba(15,23,42,0.9)]"
          aria-label="More actions"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </div>
    ) : null;

  // Text styling while a description / bullet / summary is being edited.
  // Desktop: an "AI" button leads the style toolbar. Phones: a small "AI" chip by the field.
  const askAi = handlers.onAskAi ? () => handlersRef.current.onAskAi?.() : undefined;
  const selectionBar = !isMobile ? (
    <RichTextToolbar
      rootRef={rootRef}
      onAskAi={askAi}
      hidden={openCards.some(Boolean)}
      textSize={handlers.textSize}
      onTextSize={handlers.onTextSize ? (d) => handlersRef.current.onTextSize?.(d) : undefined}
    />
  ) : askAi ? (
    <RichFieldAiChip rootRef={rootRef} onAskAi={askAi} />
  ) : null;

  return (
    <div data-rx-overlay className="pointer-events-none absolute inset-0 z-10" aria-hidden={false}>
      {/* Selected item: soft tint + accent bar on the left (no page dimming). */}
      {focusBoxes.map((b, i) => (
        <React.Fragment key={`focus-${i}`}>
          <div className="absolute rounded-md bg-primary/[0.045] transition-all duration-150" style={{ top: b.top, left: b.left, width: b.width, height: b.height }} />
          <div className="absolute w-[3px] rounded-full bg-primary transition-all duration-150" style={{ top: b.top + 2, left: b.left - 6, height: b.height - 4 }} />
        </React.Fragment>
      ))}
      {hoverBoxes.map((b, i) => (
        <div key={`hover-${i}`} className="absolute rounded-md bg-primary/[0.025]" style={{ top: b.top, left: b.left, width: b.width, height: b.height }} />
      ))}
      {markBoxes.map((b, i) => {
        const sectionColor = b.tone === "error" || b.tone === "weak" ? markColorForSection(b.sectionType) : null;
        const selected = selectedMarkSet.has(b.id);
        return (
          <div
            key={`mark-${b.id}-${i}`}
            data-rx-mark={b.tone}
            data-rx-section={b.sectionType || undefined}
            className={cn(
              "absolute transition-shadow",
              MARK_STYLE[b.tone],
              selected &&
                (b.tone === "error" || b.tone === "weak"
                  ? "z-10 border-2"
                  : "rounded-sm bg-primary/10 ring-2 ring-primary/60"),
            )}
            style={{
              top: b.top,
              left: b.left,
              width: b.width,
              height: b.height,
              ...(sectionColor
                ? {
                    borderColor: sectionColor.border,
                    backgroundColor: selected ? sectionColor.fill.replace(/[\d.]+\)$/, "0.22)") : sectionColor.fill,
                    boxShadow: selected ? `0 0 0 4px ${sectionColor.activeShadow}` : undefined,
                  }
                : null),
              ...(b.typo && b.tone === "error" ? TYPO_WAVE : {}),
            }}
          />
        );
      })}
      {markTip ? (
        <div
          role="tooltip"
          className={cn(
            "pointer-events-none absolute z-20 max-w-[280px] rounded-lg bg-popover px-2.5 py-1.5 text-xs leading-snug text-popover-foreground shadow-lg ring-1 ring-border",
            !markTip.below && "-translate-y-full",
          )}
          style={{ top: markTip.below ? markTip.top + 4 : markTip.top - 4, left: markTip.left }}
        >
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{markTip.kind}</span>
          <span className="block font-medium">{markTip.label}</span>
          {markTip.kind === MARK_KIND.keyword || markTip.kind === MARK_KIND.ai || !onMarkOpen ? null : (
            <button
              type="button"
              data-rx-mark-tip
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setMarkTip(null);
                onMarkOpen(markTip.id);
              }}
              className="pointer-events-auto mt-0.5 block text-[10.5px] font-semibold text-primary hover:underline"
            >
              See the fix
            </button>
          )}
        </div>
      ) : null}
      {emptyTagBoxes.map((b) => (
        <button
          key={`add-tags-${b.sectionId}`}
          type="button"
          data-rx-overlay
          onClick={() => {
            setMenuOpen(false);
            setDateEdit(null);
            setTagEdit({ sectionType: b.type, title: b.title, top: b.top + b.height + 6, left: b.left });
          }}
          className="pointer-events-auto absolute z-20 inline-flex items-center gap-1 rounded-full border border-dashed border-primary/60 bg-background px-3 py-1 text-xs font-semibold text-primary shadow-sm hover:bg-primary/5"
          style={{ top: b.top + Math.max(0, b.height / 2 - 13), left: Math.max(b.left, b.left + b.width - 118) }}
        >
          <Plus className="h-3.5 w-3.5" /> {tagWords(b.type).add}
        </button>
      ))}
      {photoSlotBox && handlers.onChangePhoto && focusBoxes[0] && focus && sectionsRef.current.find((s) => s.id === focus.sectionId)?.type === "personalInfo" ? (
        // No photo yet, and the design has room for one: offered while the header is selected,
        // just above it (taking space on the page would make the page differ from the PDF).
        <button
          type="button"
          data-rx-overlay
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => handlers.onChangePhoto?.()}
          className="pointer-events-auto absolute z-30 inline-flex items-center gap-1 rounded-full border border-dashed border-primary/60 bg-background px-3 py-1 text-xs font-semibold text-primary shadow-sm hover:bg-primary/5"
          style={{ top: Math.max(0, focusBoxes[0].top - 30), left: Math.max(0, focusBoxes[0].left) }}
        >
          <Camera className="h-3.5 w-3.5" /> Add photo
        </button>
      ) : null}
      {photoBox && handlers.onChangePhoto ? (
        <>
          <button
            type="button"
            data-rx-overlay
            aria-label="Edit photo"
            title="Change or remove photo"
            aria-expanded={photoMenu}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setMenuOpen(false);
              setPhotoMenu((open) => !open);
            }}
            className="pointer-events-auto absolute z-30 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-md hover:border-primary/50 hover:text-primary"
            style={{ top: photoBox.top - 8, left: photoBox.left + photoBox.width - 20 }}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          {photoMenu ? (
            <KeepInView
              data-rx-overlay
              role="menu"
              className="pointer-events-auto absolute z-40 w-44 rounded-xl border border-border bg-popover p-1 text-sm text-popover-foreground shadow-xl"
              style={{ top: photoBox.top + 24, left: Math.max(0, photoBox.left + photoBox.width - 176) }}
            >
              <button
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setPhotoMenu(false);
                  handlers.onChangePhoto?.();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-muted"
              >
                <Camera className="h-4 w-4 opacity-70" /> Change photo
              </button>
              {handlers.onRemovePhoto ? (
                <button
                  type="button"
                  role="menuitem"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setPhotoMenu(false);
                    handlers.onRemovePhoto?.();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-rose-600 hover:bg-muted"
                >
                  <Trash2 className="h-4 w-4 opacity-70" /> Remove photo
                </button>
              ) : null}
            </KeepInView>
          ) : null}
        </>
      ) : null}
      {handle}
      {menu}
      {mobileBar}
      {selectionBar}
      {tagEdit ? (
        <KeepInView
          data-rx-overlay
          {...phoneBar}
          className={cn("pointer-events-auto z-40", isMobile ? "fixed inset-x-0 bottom-[8.5rem] flex justify-center" : "absolute")}
          style={isMobile ? undefined : { top: tagEdit.top, left: Math.max(0, tagEdit.left) }}
        >
          <TagListPopover
            title={tagEdit.title}
            tags={handlers.getTags(tagEdit.sectionType)}
            onChange={(tags) => handlers.onSetTags(tagEdit.sectionType, tags)}
            onClose={() => setTagEdit(null)}
            placeholder={tagWords(tagEdit.sectionType).placeholder}
          />
        </KeepInView>
      ) : null}
      {designEdit && handlers.onSetSectionDesign ? (
        <KeepInView
          data-rx-overlay
          {...phoneBar}
          className={cn("pointer-events-auto z-40", isMobile ? "fixed inset-x-0 bottom-[8.5rem] flex justify-center" : "absolute")}
          style={isMobile ? undefined : { top: designEdit.top, left: Math.max(0, designEdit.left) }}
        >
          <SectionDesignPicker
            title={designEdit.title}
            sectionType={sections.find((x) => x.id === designEdit.sectionId)?.type}
            value={handlers.getSectionDesign?.(designEdit.sectionId) ?? null}
            onPick={(design) => handlers.onSetSectionDesign?.(designEdit.sectionId, design)}
            onClose={() => setDesignEdit(null)}
          />
        </KeepInView>
      ) : null}
      {levelEdit && handlers.onSetLevel ? (
        <KeepInView
          data-rx-overlay
          {...phoneBar}
          className={cn("pointer-events-auto z-40", isMobile ? "fixed inset-x-0 bottom-[8.5rem] flex justify-center" : "absolute")}
          style={isMobile ? undefined : { top: levelEdit.top, left: Math.max(0, levelEdit.left) }}
        >
          <LevelPicker
            value={handlers.getLevel?.(levelEdit.path) ?? null}
            onPick={(level) => {
              handlers.onSetLevel?.(levelEdit.path, level);
              setLevelEdit(null);
            }}
            onClose={() => setLevelEdit(null)}
          />
        </KeepInView>
      ) : null}
      {dateEdit ? (
        <KeepInView
          data-rx-overlay
          {...phoneBar}
          className={cn("pointer-events-auto z-40", isMobile ? "fixed inset-x-0 bottom-[8.5rem] flex justify-center" : "absolute")}
          style={isMobile ? undefined : { top: dateEdit.top, left: Math.max(0, dateEdit.left) }}
        >
          <DatePickerPopover
            key={dateEdit.path}
            dates={handlers.getDates(dateEdit.path)}
            presentLabel={dateEdit.path.startsWith("education") ? "I still study here" : undefined}
            single={isSingleDatePath(dateEdit.path)}
            onChange={(dates) => handlers.onSetDates(dateEdit.path, dates)}
            onClose={() => setDateEdit(null)}
          />
        </KeepInView>
      ) : null}
      {linkEdit && handlers.getField && handlers.onSetField ? (
        <KeepInView
          data-rx-overlay
          {...phoneBar}
          className={cn("pointer-events-auto z-40", isMobile ? "fixed inset-x-0 bottom-[8.5rem] flex justify-center" : "absolute")}
          style={isMobile ? undefined : { top: linkEdit.top, left: Math.max(0, linkEdit.left) }}
        >
          {/^personalInfo\.(linkedin|github|website)$/.test(linkEdit.path) ? (
            // Contact link: its own text ("GitHub") on the page, the URL behind it.
            <LinkEditPopover
              key={linkEdit.path}
              value={handlers.getField(linkEdit.path)}
              text={handlers.getField(`${linkEdit.path}Label`)}
              textPlaceholder={CONTACT_LINK_TEXT[linkEdit.path.split(".")[1]]}
              onSave={(url) => handlers.onSetField?.(linkEdit.path, url)}
              onSaveText={(text) => handlers.onSetField?.(`${linkEdit.path}Label`, text)}
              onClose={() => setLinkEdit(null)}
            />
          ) : (
            <LinkEditPopover
              key={linkEdit.path}
              value={handlers.getField(linkEdit.path)}
              onSave={(url) => handlers.onSetField?.(linkEdit.path, url)}
              onClose={() => setLinkEdit(null)}
            />
          )}
        </KeepInView>
      ) : null}
    </div>
  );
}

/** Suggested link text for the header's contact links. */
const CONTACT_LINK_TEXT: Record<string, string> = { linkedin: "e.g. LinkedIn", github: "e.g. GitHub", website: "e.g. Portfolio" };

/** The eyebrow on a mark's hover tip. */
/**
 * A click on a label wrapped around one field ("(CGPA: 8.5)", "in Cloud Computing") types
 * into that field.
 */
function focusFieldBesideLabel(target: HTMLElement): boolean {
  const fields = target.querySelectorAll<HTMLElement>("[data-rx-path][contenteditable]");
  if (fields.length !== 1) return false;
  const field = fields[0];
  field.focus();
  const range = document.createRange();
  range.selectNodeContents(field);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  return true;
}

/** Room the mark tooltip takes (max width, ~3 lines), to keep it clear of the text toolbar. */
const MARK_TIP_WIDTH = 280;
const MARK_TIP_HEIGHT = 64;
const MARK_KIND: Record<string, string> = { typo: "Possible typo", error: "To fix", weak: "Could be stronger", keyword: "Job keyword", ai: "Changed by AI" };

const LEVELS: Array<{ value: number; label: string }> = [
  { value: 1, label: "Beginner" },
  { value: 2, label: "Elementary" },
  { value: 3, label: "Intermediate" },
  { value: 4, label: "Fluent" },
  { value: 5, label: "Native" },
];

/** Language level for one entry: 1–5 or none (each design words / draws it its own way). */
function LevelPicker({ value, onPick, onClose }: { value: number | null; onPick: (level: number | null) => void; onClose: () => void }) {
  return (
    <div role="dialog" aria-label="Language level" className="w-56 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl">
      <p className="px-2 pb-1 pt-0.5 text-[11px] font-semibold text-muted-foreground">Level</p>
      {LEVELS.map((l) => (
        <button
          key={l.value}
          type="button"
          role="menuitemradio"
          aria-checked={value === l.value}
          onClick={() => onPick(l.value)}
          className={cn(
            "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted",
            value === l.value && "bg-primary/10 font-semibold text-primary",
          )}
        >
          <span className="flex gap-0.5" aria-hidden>
            {[1, 2, 3, 4, 5].map((d) => (
              <span key={d} className={cn("h-1.5 w-1.5 rounded-full", d <= l.value ? "bg-current" : "bg-muted-foreground/30")} />
            ))}
          </span>
          {l.label}
        </button>
      ))}
      <div className="mt-1 flex items-center justify-between border-t border-border px-1 pt-1">
        <button type="button" onClick={() => onPick(null)} className="rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:text-foreground">
          No level
        </button>
        <button type="button" onClick={onClose} className="rounded-md px-1.5 py-1 text-xs font-semibold text-primary">
          Done
        </button>
      </div>
    </div>
  );
}
