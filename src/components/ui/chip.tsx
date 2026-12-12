"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** A toggle chip: shows as picked and sets aria-pressed. Leave undefined for a plain chip. */
  selected?: boolean;
  /** An "add" chip: dashed border with a plus. */
  add?: boolean;
}

/** Small rounded pill for picking things (skills, keywords, filters). */
export const Chip = React.forwardRef<HTMLButtonElement, ChipProps>(({ selected, add, className, children, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    aria-pressed={selected === undefined ? undefined : selected}
    className={cn(
      "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[12px] transition-colors disabled:opacity-50",
      selected
        ? "border-primary bg-primary text-white"
        : add
          ? "border-dashed border-border text-muted-foreground hover:border-primary/60 hover:text-foreground"
          : "border-border text-foreground hover:border-primary/60",
      className,
    )}
    {...props}
  >
    {add ? <Plus className="h-3 w-3" aria-hidden /> : null}
    {children}
  </button>
));
Chip.displayName = "Chip";
