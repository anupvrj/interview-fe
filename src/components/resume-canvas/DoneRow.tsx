"use client";

import type { ReactNode } from "react";
import { Check, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";

const btn =
  "inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11.5px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-900/40";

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
        "flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-50 px-2.5 py-2 dark:bg-emerald-950/30",
        className,
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-500 text-white">
        <Check className="h-3.5 w-3.5" aria-hidden />
      </span>
      <span className="text-[12.5px] font-semibold text-emerald-800 dark:text-emerald-200">{label}</span>
      {onUndo || extra ? (
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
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
