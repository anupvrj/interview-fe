"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { AiAssistPanel, type AiAssistPanelProps } from "./AiAssistPanel";

/** Kept for callers that still pass a snapshot; bottom bar ignores live position. */
export type AiAssistAnchor = { top: number; left: number; width: number; height: number };

/** A4 @ 96dpi ≈ 794px — used when `.resume-page` isn't measurable yet. */
const A4_CSS_PX = 794;
/** Keep the bar a bit narrower than the PDF page. */
const PAGE_INSET_PX = 40;

type BarBox = { width: number; left: number };

function measureBarBox(isMobile: boolean): BarBox {
  if (typeof window === "undefined") {
    return { width: A4_CSS_PX - PAGE_INSET_PX, left: A4_CSS_PX / 2 };
  }
  const vw = window.innerWidth;
  if (isMobile) {
    const width = Math.max(280, vw - 24);
    return { width, left: vw / 2 };
  }
  const page = document.querySelector<HTMLElement>(".resume-page");
  const rect = page?.getBoundingClientRect();
  if (rect && rect.width > 120) {
    return {
      width: Math.min(rect.width - PAGE_INSET_PX, vw - 24),
      left: rect.left + rect.width / 2,
    };
  }
  return { width: Math.min(A4_CSS_PX - PAGE_INSET_PX, vw - 24), left: vw / 2 };
}

/**
 * Docs-style refine bar: fixed bottom, centered on the PDF page (not the viewport).
 * Results expand upward above the bar when present.
 */
export function AiAssistPopover({
  open,
  onClose,
  isMobile,
  panelProps,
}: {
  open: boolean;
  onClose: () => void;
  anchorEl?: HTMLElement | null;
  anchor?: AiAssistAnchor | null;
  isMobile: boolean;
  panelProps: AiAssistPanelProps;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<BarBox>(() => measureBarBox(isMobile));

  useLayoutEffect(() => {
    if (!open) return;
    const sync = () => setBox(measureBarBox(isMobile));
    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("scroll", sync, true);
    const page = document.querySelector(".resume-page");
    const ro =
      page && typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    if (page && ro) ro.observe(page);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("scroll", sync, true);
      ro?.disconnect();
    };
  }, [open, isMobile]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    // Skip the opening gesture so the click that opened the bar can't dismiss it / eat More.
    let armed = false;
    const arm = window.setTimeout(() => {
      armed = true;
    }, 0);
    const onDown = (e: MouseEvent) => {
      if (!armed) return;
      const t = e.target as Node | null;
      if (!t) return;
      if (cardRef.current?.contains(t)) return;
      // Clicks on the page stay too: that's picking another line to refine.
      if ((t as HTMLElement).closest?.(".resume-page,[data-rx-overlay],[data-rx-ai-button],[data-ai-more-menu]")) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      window.clearTimeout(arm);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={cardRef}
      data-rx-overlay
      data-testid="ai-assist-popover"
      role="dialog"
      aria-label="Refine"
      className={cn(
        // overflow-visible so the More menu can open above the bar
        "pointer-events-auto fixed z-[70] flex flex-col overflow-visible rounded-2xl border border-border/80 bg-background shadow-[0_8px_28px_rgba(0,0,0,0.18)]",
        isMobile ? "bottom-3" : "bottom-6",
      )}
      style={{
        position: "fixed",
        width: box.width,
        left: box.left,
        transform: "translateX(-50%)",
      }}
    >
      {/* On the corner, so it is there whether the bar is slim or showing options. */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close Refine"
        title="Close (Esc)"
        className="absolute -right-2.5 -top-2.5 z-20 grid h-7 w-7 place-items-center rounded-full border border-border bg-background text-foreground/80 shadow-md hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
      <AiAssistPanel
        {...panelProps}
        layout="popover"
        onClose={onClose}
        onTailor={
          panelProps.onTailor
            ? () => {
                onClose();
                panelProps.onTailor?.();
              }
            : undefined
        }
        onFixMistakes={
          panelProps.onFixMistakes
            ? () => {
                onClose();
                panelProps.onFixMistakes?.();
              }
            : undefined
        }
      />
    </div>
  );
}
