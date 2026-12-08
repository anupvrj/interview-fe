"use client";

import type { ReactNode } from "react";
import { Check, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";

const btn =
  "inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11.5px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-900/40";

/** The shared "it's in your resume" state: a green row with Undo and one optional extra action. */
export function DoneRow({
  label = "In your resume",
  onUndo,
  extra,
  className,
  testId,
}: {
  label?: ReactNode;
  onUndo?: () => void;
  /** One more action, e.g. "Other options". */
  extra?: { label: string; icon?: ReactNode; onClick: () => void };
  className?: string;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-1.5 rounded-lg bg-emerald-50 px-2 py-1 dark:bg-emerald-950/30",
        className,
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
      <span className="text-[12px] font-semibold text-emerald-800 dark:text-emerald-200">{label}</span>
      {onUndo || extra ? (
        <div className="ml-auto flex flex-wrap items-center justify-end gap-0.5">
          {onUndo ? (
            <button type="button" onClick={onUndo} className={btn}>
              <Undo2 className="h-3.5 w-3.5" aria-hidden /> Undo
            </button>
          ) : null}
          {extra ? (
            <button type="button" onClick={extra.onClick} className={btn}>
              {extra.icon} {extra.label}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
