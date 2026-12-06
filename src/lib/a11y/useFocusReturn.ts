"use client";

import { useCallback, useRef } from "react";

/**
 * Returns focus to whatever had it before a Radix dialog/sheet opened.
 *
 * Radix only restores focus to a `<DialogTrigger>`; controlled dialogs opened from a plain button
 * (our usual pattern) drop focus on `<body>` when they close (WCAG 2.4.3). The open handler runs
 * before Radix moves focus into the content, so `document.activeElement` is still the opener.
 * When the opener is gone (e.g. a menu item that unmounted) Radix's own behaviour is kept.
 */
export function useFocusReturn<E extends Event>(
  onOpenAutoFocus?: (event: E) => void,
  onCloseAutoFocus?: (event: E) => void,
) {
  const opener = useRef<HTMLElement | null>(null);

  const handleOpen = useCallback(
    (event: E) => {
      const active = typeof document !== "undefined" ? document.activeElement : null;
      let el = active instanceof HTMLElement && active !== document.body ? active : null;
      // Opened from a dropdown item: the item unmounts with the menu, so return to the menu's trigger.
      const menu = el?.closest<HTMLElement>('[role="menu"]');
      if (menu?.id) el = document.querySelector<HTMLElement>(`[aria-controls="${menu.id.replace(/"/g, "\\\"")}"]`) ?? el;
      opener.current = el;
      onOpenAutoFocus?.(event);
    },
    [onOpenAutoFocus],
  );

  const handleClose = useCallback(
    (event: E) => {
      onCloseAutoFocus?.(event);
      const el = opener.current;
      opener.current = null;
      if (event.defaultPrevented || !el || !el.isConnected) return;
      event.preventDefault();
      el.focus({ preventScroll: true });
    },
    [onCloseAutoFocus],
  );

  return { onOpenAutoFocus: handleOpen, onCloseAutoFocus: handleClose };
}
