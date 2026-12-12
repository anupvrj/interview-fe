"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronUp, ListChecks, Plus, Scissors, Sparkles, X } from "lucide-react";
import type { WhatsLeftItem } from "@/lib/aiBuildMetaApply";
import { SLOT_RE } from "@/lib/aiBuildMetaApply";
import { cn } from "@/lib/utils";

/**
 * "What's left for you": after the AI build, only what the user alone knows — their contact
 * details, the real numbers for achievement lines, skills to confirm, suggested lines to adopt,
 * and optional cuts if the resume runs long. Each item is one click.
 */
export function WhatsLeftCard({
  items,
  compact = false,
  onFillSlot,
  onConfirmSkill,
  onAddSuggestion,
  onRemoveLine,
  onEditContact,
  onDismiss,
  onRemovePersonal,
  onAddSkillLine,
  onAddPeerSkills,
  inPanel = false,
}: {
  items: WhatsLeftItem[];
  compact?: boolean;
  /** Inside the ATS score panel: a card, one item per row, actions under the text. */
  inPanel?: boolean;
  onFillSlot: (item: WhatsLeftItem & { kind: "slot" }, value: string) => void;
  onConfirmSkill: (skill: string, key: string) => void;
  onAddSuggestion: (item: WhatsLeftItem & { kind: "suggestion" }) => void;
  onRemoveLine: (item: WhatsLeftItem & { kind: "length" }) => void;
  onEditContact: (field: string) => void;
  onDismiss: (key: string) => void;
  onRemovePersonal?: (item: WhatsLeftItem & { kind: "personal" }) => void;
  onAddSkillLine?: (item: WhatsLeftItem & { kind: "skill-place" }) => void;
  onAddPeerSkills?: (skills: string[], key: string) => void;
}) {
  // Above the page it starts as one line, so the resume stays in view.
  const [open, setOpen] = useState(inPanel);
  const [values, setValues] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  if (!items.length) return null;

  const row = cn(
    "relative flex flex-col gap-2 rounded-lg border border-border bg-background/70 p-2.5",
    inPanel ? "pr-8 [&>button]:self-start [&>form]:self-start [&>button:last-child]:absolute [&>button:last-child]:right-1 [&>button:last-child]:top-1.5" : "sm:flex-row sm:items-center",
  );
  const btn = "inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[12px] font-semibold transition-colors";

  return (
    <div
      data-testid="whats-left"
      className={cn(
        inPanel ? "rounded-2xl p-3 ring-1 ring-border" : "border-b border-border bg-primary/[0.04]",
        !inPanel && (compact ? "px-3 py-2" : "px-4 py-2.5"),
      )}
    >
      <div className="flex items-center gap-2">
        <ListChecks className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 truncate">
          <span className="text-[13.5px] font-semibold text-foreground">What&apos;s left for you · {items.length}</span>
          {inPanel ? null : <span className="ml-2 hidden text-[12.5px] text-muted-foreground sm:inline">Only what you know. AI did the rest.</span>}
        </p>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[12px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {open ? "Hide for now" : "Show"}
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>
      {open ? (
        <ul className={cn("mt-2.5 grid gap-2 pb-1", inPanel ? "" : "max-h-[38vh] overflow-y-auto lg:grid-cols-2")}>
          {items.map((it) => (
            <li key={it.key} className={row}>
              {it.kind === "contact" ? (
                <>
                  <p className="min-w-0 flex-1 text-[13px] text-foreground">{it.label}</p>
                  <button type="button" className={cn(btn, "bg-primary text-white hover:bg-primary/90")} onClick={() => onEditContact(it.field)}>
                    Add
                  </button>
                </>
              ) : it.kind === "slot" ? (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Add your real number</p>
                    <p className="line-clamp-2 text-[13px] text-foreground">
                      {it.text.split(SLOT_RE)[0]}
                      <mark className="rounded bg-amber-200/70 px-1 font-semibold text-amber-900 dark:bg-amber-500/30 dark:text-amber-100">{it.text.match(SLOT_RE)?.[0]}</mark>
                      {it.text.slice(it.text.search(SLOT_RE)).replace(SLOT_RE, "")}
                    </p>
                  </div>
                  <form
                    className="flex shrink-0 items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const v = values[it.key]?.trim();
                      if (!v) return;
                      onFillSlot(it, v);
                      // The line may have another blank, filled from this same box.
                      setValues((s) => ({ ...s, [it.key]: "" }));
                    }}
                  >
                    <input
                      aria-label="Your number"
                      placeholder={/%/.test(it.text.match(SLOT_RE)?.[0] ?? "") ? "e.g. 30%" : "e.g. 12"}
                      value={values[it.key] ?? ""}
                      onChange={(e) => setValues((s) => ({ ...s, [it.key]: e.target.value }))}
                      className="h-7 w-24 rounded-md border border-border bg-background px-2 text-[12.5px] text-foreground"
                    />
                    <button type="submit" className={cn(btn, "bg-primary text-white hover:bg-primary/90")}>
                      <Check className="h-3.5 w-3.5" /> Fill
                    </button>
                  </form>
                </>
              ) : it.kind === "skill" ? (
                <>
                  <p className="min-w-0 flex-1 text-[13px] text-foreground">
                    The job asks for <b className="font-semibold">{it.skill}</b>. Do you have it?
                  </p>
                  <button type="button" className={cn(btn, "bg-primary text-white hover:bg-primary/90")} onClick={() => onConfirmSkill(it.skill, it.key)}>
                    <Plus className="h-3.5 w-3.5" /> Yes, add
                  </button>
                </>
              ) : it.kind === "skill-place" ? (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Did you use {it.skill} {it.section === "projects" ? "in" : "as"} {it.entryTitle.split(" at ")[0]}?
                    </p>
                    <p className="text-[13px] text-foreground">{it.text}</p>
                  </div>
                  <button type="button" className={cn(btn, "bg-primary text-white hover:bg-primary/90")} onClick={() => onAddSkillLine?.(it)}>
                    <Plus className="h-3.5 w-3.5" /> Add if true
                  </button>
                </>
              ) : it.kind === "peer-skills" ? (
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Skills recruiters{it.role ? ` for ${it.role}` : ""} look for — tick the ones you have
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5" data-testid="peer-skills">
                    {it.skills.map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={!!picked[s]}
                        onClick={() => setPicked((p) => ({ ...p, [s]: !p[s] }))}
                        className={cn("rounded-full border px-2.5 py-0.5 text-[12px]", picked[s] ? "border-primary bg-primary text-white" : "border-border text-foreground hover:border-primary/60")}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={!it.skills.some((s) => picked[s])}
                    onClick={() => onAddPeerSkills?.(it.skills.filter((s) => picked[s]), it.key)}
                    className={cn(btn, "mt-2 bg-primary text-white hover:bg-primary/90 disabled:opacity-50")}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add the ones I ticked
                  </button>
                </div>
              ) : it.kind === "functional" ? (
                <>
                  <p className="min-w-0 flex-1 text-[13px] text-foreground">
                    Your achievements are listed apart from your jobs. Recruiters and ATS read them best as bullets under the job where
                    they happened — move each one under its job on the page (only you know which).
                  </p>
                  <button type="button" className={cn(btn, "border border-border text-foreground hover:bg-muted")} onClick={() => onDismiss(it.key)}>
                    Got it
                  </button>
                </>
              ) : it.kind === "timeline" ? (
                <>
                  <p className="min-w-0 flex-1 text-[13px] text-foreground">
                    <b className="font-semibold">{it.tool.replace(/\b\w/g, (c) => c.toUpperCase())}</b> appears under {it.role.split(" (")[0]}, a job that
                    ended in {it.roleEnded}, but it came out in {it.released}. Recruiters notice this — check the dates or wording.
                  </p>
                  <button type="button" className={cn(btn, "border border-border text-foreground hover:bg-muted")} onClick={() => onDismiss(it.key)}>
                    Checked
                  </button>
                </>
              ) : it.kind === "personal" ? (
                <>
                  <p className="min-w-0 flex-1 text-[13px] text-foreground">
                    Your resume shows your <b className="font-semibold">{it.label}</b>. Recruiters in {it.region} usually don&apos;t expect this, and
                    some screen it out.
                  </p>
                  <button type="button" className={cn(btn, "border border-border text-foreground hover:bg-muted")} onClick={() => onRemovePersonal?.(it)}>
                    Remove
                  </button>
                </>
              ) : it.kind === "suggestion" ? (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      <Sparkles className="h-3 w-3 text-primary" /> Suggested for {it.role.split(" (")[0]}
                    </p>
                    <p className="text-[13px] text-foreground">{it.text}</p>
                  </div>
                  <button type="button" className={cn(btn, "bg-primary text-white hover:bg-primary/90")} onClick={() => onAddSuggestion(it)}>
                    <Plus className="h-3.5 w-3.5" /> Add if true
                  </button>
                </>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Over the page budget — could move out</p>
                    <p className="line-clamp-2 text-[13px] text-foreground">{it.text}</p>
                  </div>
                  <button type="button" className={cn(btn, "border border-border text-foreground hover:bg-muted")} onClick={() => onRemoveLine(it)}>
                    <Scissors className="h-3.5 w-3.5" /> Remove
                  </button>
                </>
              )}
              <button type="button" aria-label="Dismiss" title="Dismiss" className={cn(btn, "text-muted-foreground hover:bg-muted hover:text-foreground")} onClick={() => onDismiss(it.key)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
