"use client";

import { useEffect } from "react";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Sticky "Unsaved changes" bar for settings forms. It shows only while there are edits, offers
 * Discard + Save, and warns before leaving the page with unsaved edits. Sticky from `sm` up; on phones
 * it stays in the flow so it never covers the focused field (WCAG 2.4.11).
 */
export function SaveBar({
  dirty,
  saving,
  onDiscard,
  saveLabel = "Save changes",
  detail,
  className,
}: {
  dirty: boolean;
  saving?: boolean;
  onDiscard: () => void;
  /** The form's submit button label. The bar's Save button is `type="submit"`. */
  saveLabel?: string;
  detail?: string;
  className?: string;
}) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!dirty && !saving) return null;
  return (
    <div
      data-sticky-actions
      role="region"
      aria-label="Unsaved changes"
      className={cn(
        "z-20 flex flex-col gap-3 rounded-[18px] border border-primary/40 bg-card/95 px-4 py-3 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.45)] backdrop-blur sm:sticky sm:bottom-4 sm:flex-row sm:items-center sm:px-5",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-amber-500" aria-hidden />
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-foreground">Unsaved changes</p>
          {detail ? <p className="text-[12.5px] text-muted-foreground">{detail}</p> : null}
        </div>
      </div>
      <div className="flex gap-2 max-sm:[&>*]:flex-1">
        <Button type="button" variant="outline" className="h-11 rounded-xl" disabled={saving} onClick={onDiscard}>
          Discard
        </Button>
        <Button type="submit" className="h-11 rounded-xl px-5" disabled={saving}>
          {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Save className="mr-2 size-4" aria-hidden />}
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}
