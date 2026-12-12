"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { LayoutNumberField, type LayoutTypographyValues } from "@/components/resume-editor/LayoutTypographyControls";
import { DEFAULT_LAYOUT_PADDING_MM, type LayoutPaddingMm } from "@/lib/resume-page-dimensions";
import { RESUME_DATE_FORMATS } from "@/lib/resume-date-utils";
import { cn } from "@/lib/utils";

type FontSizes = LayoutTypographyValues["fontSize"];

/** What a change sets on the layout; `undefined` puts that part back to the design's default. */
export interface StylePatch {
  fontSize?: Partial<FontSizes>;
  fontFamily?: string;
  padding?: LayoutPaddingMm;
  columnWidths?: { left: number; right: number };
  columnWidthsSet?: boolean;
  dateFormat?: string;
}

type Preset = "compact" | "balanced" | "spacious";
const PRESETS: Array<{ id: Preset; label: string; scale: number; margin: number | null }> = [
  { id: "compact", label: "Compact", scale: 0.9, margin: 6 },
  { id: "balanced", label: "Balanced", scale: 1, margin: null },
  { id: "spacious", label: "Spacious", scale: 1.1, margin: 14 },
];

const half = (n: number) => Math.round(n * 2) / 2;
const scaled = (sizes: FontSizes, scale: number): FontSizes => ({
  heading: half(sizes.heading * scale),
  subheading: half(sizes.subheading * scale),
  body: half(sizes.body * scale),
  small: half(sizes.small * scale),
  sectionHeader: half(sizes.sectionHeader * scale),
});
const sameSizes = (a: FontSizes, b: FontSizes) => (Object.keys(a) as Array<keyof FontSizes>).every((k) => a[k] === b[k]);
const samePadding = (a: LayoutPaddingMm, b: LayoutPaddingMm) => a.top === b.top && a.bottom === b.bottom && a.left === b.left && a.right === b.right;
const allSides = (mm: number): LayoutPaddingMm => ({ top: mm, bottom: mm, left: mm, right: mm });

function Group({ title, onReset, children }: { title: string; onReset?: () => void; children: ReactNode }) {
  return (
    <section className="space-y-2.5 rounded-xl border border-border bg-card p-3.5">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        {onReset ? (
          <Button type="button" size="sm" variant="ghost" className="-my-1 h-7 px-2 text-xs text-muted-foreground" onClick={onReset}>
            <RotateCcw className="mr-1 h-3 w-3" /> Reset
          </Button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function Fold({ open, onToggle, closedLabel, openLabel }: { open: boolean; onToggle: () => void; closedLabel: string; openLabel: string }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
      {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      {open ? openLabel : closedLabel}
    </button>
  );
}

function PickSelect({ label, value, options, onChange }: { label: string; value: string; options: Array<{ value: string; label: string }>; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <Label className="text-xs font-normal text-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="h-7 w-[9.5rem] !h-7 !px-2 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value} className="text-xs">
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Style beside the page: one "how much fits" choice up front (text size and margins together),
 * then Text, Page and Dates, with the finer controls folded away.
 */
export function StylePanel({
  typography,
  defaultSizes,
  fontFamilyOptions,
  selectedFontFamily,
  padding,
  twoColumn,
  columnWidths,
  dateFormat,
  onChange,
}: {
  /** What the page uses now (the design's values plus the user's changes). */
  typography: LayoutTypographyValues;
  /** The design's own sizes (Balanced, and what Reset goes back to). */
  defaultSizes: FontSizes;
  fontFamilyOptions: Array<{ value: string; label: string }>;
  selectedFontFamily: string;
  padding: LayoutPaddingMm;
  twoColumn: boolean;
  columnWidths?: { left: number; right: number };
  dateFormat: string;
  onChange: (patch: StylePatch) => void;
}) {
  const evenMargins = padding.top === padding.bottom && padding.top === padding.left && padding.top === padding.right;
  const [moreText, setMoreText] = useState(false);
  const [eachSide, setEachSide] = useState(!evenMargins);
  const sizes = typography.fontSize;
  const defaultPadding: LayoutPaddingMm = { ...DEFAULT_LAYOUT_PADDING_MM };

  const presetPadding = (p: (typeof PRESETS)[number]) => (p.margin === null ? defaultPadding : allSides(p.margin));
  const activePreset = PRESETS.find((p) => sameSizes(sizes, scaled(defaultSizes, p.scale)) && samePadding(padding, presetPadding(p)))?.id;
  const setSize = (key: keyof FontSizes, value: number) => onChange({ fontSize: { ...sizes, [key]: value } });

  return (
    // The form area around it already pads 16–24px.
    <div className="space-y-4 sm:-mx-2 sm:-mt-2">
      <section>
        <p className="text-sm font-semibold text-foreground">How much fits on a page</p>
        <div role="radiogroup" aria-label="How much fits on a page" className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={activePreset === p.id}
              onClick={() =>
                onChange(
                  p.margin === null
                    ? { fontSize: undefined, padding: undefined }
                    : { fontSize: scaled(defaultSizes, p.scale), padding: allSides(p.margin) },
                )
              }
              className={cn(
                "rounded-md px-2 py-1.5 text-xs font-semibold transition-colors",
                activePreset === p.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-muted-foreground">Sets text size, spacing and margins together. Fine-tune below.</p>
      </section>

      <Group title="Text" onReset={() => onChange({ fontSize: undefined, fontFamily: undefined })}>
        <PickSelect label="Font" value={selectedFontFamily} options={fontFamilyOptions} onChange={(v) => onChange({ fontFamily: v })} />
        <LayoutNumberField inline unit="pt" label="Body size" value={sizes.body} min={8} max={24} onChange={(v) => setSize("body", v)} />
        <Fold open={moreText} onToggle={() => setMoreText((v) => !v)} closedLabel="Heading sizes and small text" openLabel="Fewer options" />
        {moreText ? (
          <div className="space-y-2">
            <LayoutNumberField inline unit="pt" label="Name / heading" value={sizes.heading} min={10} max={48} onChange={(v) => setSize("heading", v)} />
            <LayoutNumberField inline unit="pt" label="Section titles" value={sizes.sectionHeader} min={8} max={24} onChange={(v) => setSize("sectionHeader", v)} />
            <LayoutNumberField inline unit="pt" label="Job titles" value={sizes.subheading} min={8} max={36} onChange={(v) => setSize("subheading", v)} />
            <LayoutNumberField inline unit="pt" label="Small text" value={sizes.small} min={6} max={20} onChange={(v) => setSize("small", v)} />
          </div>
        ) : null}
      </Group>

      <Group title="Page" onReset={() => onChange({ padding: undefined })}>
        {!eachSide ? (
          <LayoutNumberField inline unit="mm" label="Margins" value={padding.top} min={0} max={50} step={1} onChange={(v) => onChange({ padding: allSides(v) })} />
        ) : null}
        <Fold open={eachSide} onToggle={() => setEachSide((v) => !v)} closedLabel="Set each side" openLabel="Same on all sides" />
        {eachSide ? (
          <div className="space-y-2">
            {(["top", "bottom", "left", "right"] as const).map((side) => (
              <LayoutNumberField
                key={side}
                inline
                unit="mm"
                label={side[0].toUpperCase() + side.slice(1)}
                value={padding[side]}
                min={0}
                max={50}
                step={1}
                onChange={(v) => onChange({ padding: { ...padding, [side]: v } })}
              />
            ))}
          </div>
        ) : null}
        {twoColumn && columnWidths ? (
          <div className="space-y-2 border-t border-border pt-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-foreground">Column width</span>
              <span className="tabular-nums text-muted-foreground">
                Left {columnWidths.left}% · Right {columnWidths.right}%
              </span>
            </div>
            <Slider
              variant="primary"
              aria-label="Left column width"
              min={10}
              max={90}
              step={5}
              value={[columnWidths.left]}
              onValueChange={([left]) => onChange({ columnWidths: { left, right: 100 - left }, columnWidthsSet: true })}
            />
          </div>
        ) : null}
      </Group>

      <Group title="Dates">
        <PickSelect
          label="Format"
          value={dateFormat}
          options={RESUME_DATE_FORMATS.map((f) => ({ value: f.id, label: f.label }))}
          onChange={(v) => onChange({ dateFormat: v === "auto" ? undefined : v })}
        />
      </Group>
    </div>
  );
}
