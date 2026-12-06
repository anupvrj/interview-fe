"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RESUME_DATE_FORMATS } from "@/lib/resume-date-utils";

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

interface FontOption {
  value: string;
  label: string;
}

interface LayoutTypographyControlsProps {
  typography: LayoutTypographyValues;
  fontFamilyOptions: FontOption[];
  selectedFontFamily: string;
  onFontSizeChange: (
    key: keyof LayoutTypographyValues["fontSize"],
    value: number,
  ) => void;
  onFontFamilyChange: (value: string) => void;
  /** How dates print ("auto" = the design's own style). */
  dateFormat?: string;
  onDateFormatChange?: (value: string) => void;
}

export function LayoutTypographyControls({
  typography,
  fontFamilyOptions,
  selectedFontFamily,
  onFontSizeChange,
  onFontFamilyChange,
  dateFormat = "auto",
  onDateFormatChange,
}: LayoutTypographyControlsProps) {
  return (
    <div className="space-y-2 border-t border-border/60 pt-2">
      <Label className="text-xs font-semibold text-muted-foreground">Typography</Label>

      <div className="grid grid-cols-2 gap-3">
        <LayoutNumberField
          label="Heading"
          value={typography.fontSize.heading}
          min={10}
          max={48}
          onChange={(value) => onFontSizeChange("heading", value)}
        />
        <LayoutNumberField
          label="Subheading"
          value={typography.fontSize.subheading}
          min={8}
          max={36}
          onChange={(value) => onFontSizeChange("subheading", value)}
        />
        <LayoutNumberField
          label="Body"
          value={typography.fontSize.body}
          min={8}
          max={24}
          onChange={(value) => onFontSizeChange("body", value)}
        />
        <LayoutNumberField
          label="Small"
          value={typography.fontSize.small}
          min={6}
          max={20}
          onChange={(value) => onFontSizeChange("small", value)}
        />
        <LayoutNumberField
          label="Section header"
          value={typography.fontSize.sectionHeader}
          min={8}
          max={24}
          onChange={(value) => onFontSizeChange("sectionHeader", value)}
        />
      </div>

      <div className="space-y-1 pt-1">
        <Label className="block text-xs font-normal text-muted-foreground">
          Font family
        </Label>
        <Select value={selectedFontFamily} onValueChange={onFontFamilyChange}>
          <SelectTrigger className="h-7 w-[9.5rem] max-w-full shrink-0 !h-7 !px-2 text-xs max-md:h-6 max-md:w-[8.5rem] max-md:!h-6 max-md:text-[11px]">
            <SelectValue placeholder="Select font" />
          </SelectTrigger>
          <SelectContent>
            {fontFamilyOptions.map((opt) => (
              <SelectItem
                key={opt.value}
                value={opt.value}
                className="text-xs"
              >
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {onDateFormatChange ? (
        <div className="space-y-1 pt-1">
          <Label className="block text-xs font-normal text-muted-foreground">Date format</Label>
          <Select value={dateFormat} onValueChange={onDateFormatChange}>
            <SelectTrigger
              aria-label="Date format"
              className="h-7 w-[9.5rem] max-w-full shrink-0 !h-7 !px-2 text-xs max-md:h-6 max-md:w-[8.5rem] max-md:!h-6 max-md:text-[11px]"
            >
              <SelectValue placeholder="Date format" />
            </SelectTrigger>
            <SelectContent>
              {RESUME_DATE_FORMATS.map((f) => (
                <SelectItem key={f.id} value={f.id} className="text-xs">
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>
  );
}
