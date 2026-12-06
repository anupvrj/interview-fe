"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * The in-app path a click would open, or null when the click should be left alone
 * (modified click, new tab, download, another site, or a link to the page already open).
 */
export function internalLinkTarget(e: Pick<MouseEvent, "target" | "button" | "defaultPrevented" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">, current: Location | URL): string | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const anchor = e.target instanceof Element ? e.target.closest("a[href]") : null;
  if (!(anchor instanceof HTMLAnchorElement)) return null;
  if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return null;
  const url = new URL(anchor.href, current.href);
  if (url.origin !== current.origin) return null;
  if (url.pathname === current.pathname && url.search === current.search) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Asks before leaving with unsaved changes: on reload or tab close (browser prompt), on any in-app
 * link (breadcrumbs, sidebar) and on `leave(href)`. `pending` is the path waiting for an answer.
 */
export function useLeaveGuard(dirty: boolean) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const href = internalLinkTarget(e, window.location);
      if (!href) return;
      // Capture phase: stop the link (and Next's router) before it navigates.
      e.preventDefault();
      e.stopPropagation();
      setPending(href);
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  const leave = useCallback((href: string) => (dirty ? setPending(href) : router.push(href)), [dirty, router]);
  const confirmLeave = useCallback(() => {
    if (pending) router.push(pending);
    setPending(null);
  }, [pending, router]);
  const stay = useCallback(() => setPending(null), []);

  return { pending, leave, confirmLeave, stay };
}
