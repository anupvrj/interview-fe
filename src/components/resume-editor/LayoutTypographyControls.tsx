"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INPUT_CLASS =
  "h-7 w-[4.25rem] shrink-0 !h-7 !px-1.5 text-center text-xs tabular-nums max-md:h-6 max-md:w-[3.75rem] max-md:!h-6 max-md:!px-1 max-md:text-[11px] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

interface LayoutNumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** Label on the left, stepper on the right (one row). */
  inline?: boolean;
  /** Shown after the number, e.g. "pt" or "mm". */
  unit?: string;
}

function LayoutNumberField({
  label,
  value,
  min,
  max,
  step = 0.5,
  onChange,
  inline = false,
  unit,
}: LayoutNumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);

  const clamp = (next: number) => {
    const bounded = Math.max(min, Math.min(max, next));
    return Number.isInteger(step) ? Math.round(bounded) : Number(bounded.toFixed(1));
  };

  const commitDraft = (raw: string) => {
    if (raw.trim() === "" || raw === "-") {
      onChange(min);
      return;
    }

    const parsed = Number(raw);
    if (Number.isNaN(parsed)) {
      onChange(value);
      return;
    }

    onChange(clamp(parsed));
  };

  return (
    <div className={inline ? "flex items-center justify-between gap-2" : "space-y-1"}>
      <Label className={inline ? "text-xs font-normal text-foreground" : "block text-xs font-normal text-muted-foreground"}>{label}</Label>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-7 w-7 shrink-0 max-md:h-6 max-md:w-6"
          onClick={() => onChange(clamp(value - step))}
          aria-label={`Decrease ${label}`}
        >
          -
        </Button>
        <Input
          type="number"
          min={min}
          max={max}
          step={step}
          value={draft ?? value}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);

            if (raw.trim() === "" || raw === "-") {
              return;
            }

            const parsed = Number(raw);
            if (!Number.isNaN(parsed)) {
              onChange(clamp(parsed));
            }
          }}
          onBlur={() => {
            if (draft !== null) {
              commitDraft(draft);
              setDraft(null);
            }
          }}
          className={INPUT_CLASS}
          aria-label={unit ? `${label} (${unit})` : label}
        />
        {unit ? <span className="w-5 text-[11px] text-muted-foreground">{unit}</span> : null}
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-7 w-7 shrink-0 max-md:h-6 max-md:w-6"
          onClick={() => onChange(clamp(value + step))}
          aria-label={`Increase ${label}`}
        >
          +
        </Button>
      </div>
    </div>
  );
}

export { LayoutNumberField };

export interface LayoutTypographyValues {
  fontSize: {
    heading: number;
    subheading: number;
    body: number;
    small: number;
    sectionHeader: number;
  };
  fontFamily: string;
}
