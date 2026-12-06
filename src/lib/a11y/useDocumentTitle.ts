"use client";

import { useEffect } from "react";

/** Same suffix as the root metadata template (`%s | Interview Trix`). */
export const TITLE_SUFFIX = " | Interview Trix";
export const formatDocumentTitle = (title: string) => `${title.trim()}${TITLE_SUFFIX}`;

/**
 * Who sets the title. Several components can claim it at once (a layout's route-level fallback and a
 * page's own title); the highest priority wins, and among equals the latest claim.
 */
export const TITLE_PRIORITY = { layout: 1, page: 2 } as const;

type Claim = { id: number; title: string; priority: number };
const claims: Claim[] = [];
let nextId = 1;
let observer: MutationObserver | null = null;

function winner(): Claim | undefined {
  return claims.reduce<Claim | undefined>((best, c) => (!best || c.priority > best.priority || (c.priority === best.priority && c.id > best.id) ? c : best), undefined);
}

function apply() {
  const w = winner();
  if (!w) return;
  const full = formatDocumentTitle(w.title);
  if (document.title !== full) document.title = full;
}

function ensureObserver() {
  if (observer || typeof MutationObserver === "undefined") return;
  // Next.js writes the route's metadata <title> after navigation; put ours back when it does.
  observer = new MutationObserver(apply);
  observer.observe(document.head, { childList: true, subtree: true, characterData: true });
}

/**
 * Sets a page-specific document title (WCAG 2.4.2) from client components, for routes whose
 * pages are client components and so can't export `metadata`. Pass null/empty while loading.
 */
export function useDocumentTitle(title: string | null | undefined, priority: number = TITLE_PRIORITY.page) {
  useEffect(() => {
    const t = title?.trim();
    if (!t) return;
    const claim: Claim = { id: nextId++, title: t, priority };
    claims.push(claim);
    ensureObserver();
    apply();
    return () => {
      const i = claims.indexOf(claim);
      if (i >= 0) claims.splice(i, 1);
      if (!claims.length) {
        observer?.disconnect();
        observer = null;
      } else apply();
    };
  }, [title, priority]);
}
