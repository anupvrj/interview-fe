"use client";

import { ArrowDown, ArrowUp, Eye, EyeOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OverflowMenu } from "@/components/ui/overflow-menu";
import { cn } from "@/lib/utils";

export interface OutlineSection {
  id: string;
  type: string;
  title: string;
  visible: boolean;
  count?: number;
}

/** Section navigator: jump to a section, hide or show it, move it — a map of the whole resume. */
export function OutlinePanel({
  sections,
  activeId,
  onJump,
  onToggle,
  onMove,
  canMove,
  columnOf,
  onDelete,
}: {
  sections: OutlineSection[];
  activeId: string | null;
  onJump: (id: string) => void;
  onToggle: (id: string) => void;
  onMove: (id: string, delta: -1 | 1) => void;
  /** Whether it can move up / down (within its column on two-column designs). */
  canMove?: (id: string) => { up: boolean; down: boolean };
  /** Two-column designs: which column a section is in (moves stay within it). */
  columnOf?: (id: string) => "left" | "right" | null;
  /** Delete the section (asks first). */
  onDelete?: (id: string) => void;
}) {
  const shown = sections.filter((s) => s.visible);
  const hidden = sections.filter((s) => !s.visible);
  const row = (s: OutlineSection, i: number, list: OutlineSection[]) => {
    const fixed = s.type === "personalInfo";
    const can = canMove ? canMove(s.id) : { up: i > 1, down: i < list.length - 1 };
    return (
      <li key={s.id} className={cn("group flex items-center gap-1 rounded-lg pr-1", activeId === s.id ? "bg-primary/10" : "hover:bg-muted")}>
        <button
          type="button"
          onClick={() => s.visible && onJump(s.id)}
          disabled={!s.visible}
          className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left text-sm disabled:cursor-default"
        >
          <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", activeId === s.id ? "bg-primary" : s.visible ? "bg-muted-foreground/50" : "bg-muted-foreground/30")} />
          <span className={cn("truncate", s.visible ? "text-foreground" : "text-muted-foreground")}>{s.title}</span>
          {typeof s.count === "number" && s.visible ? <span className="ml-auto text-[11px] text-muted-foreground">{s.count}</span> : null}
        </button>
        {fixed ? null : s.visible ? (
          // Hover (or keyboard focus) shows Hide and the ⋯ menu; always there on touch screens.
          <span className="flex items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 has-[[data-state=open]]:opacity-100 [@media(hover:none)]:opacity-100">
            <button
              type="button"
              aria-label={`Hide ${s.title}`}
              title="Hide from resume"
              onClick={() => onToggle(s.id)}
              className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
            <OverflowMenu
              label={`More for ${s.title}`}
              groups={[
                [
                  ...(can.up ? [{ label: "Move up", icon: <ArrowUp />, onSelect: () => onMove(s.id, -1) }] : []),
                  ...(can.down ? [{ label: "Move down", icon: <ArrowDown />, onSelect: () => onMove(s.id, 1) }] : []),
                ],
                onDelete ? [{ label: "Delete section", icon: <Trash2 />, danger: true, onSelect: () => onDelete(s.id) }] : [],
              ]}
            />
          </span>
        ) : (
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" aria-label={`Show ${s.title}`} onClick={() => onToggle(s.id)}>
            <Eye className="mr-1 h-3.5 w-3.5" /> Show
          </Button>
        )}
      </li>
    );
  };
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-6 pt-3">
      {columnOf && shown.some((s) => columnOf(s.id)) ? (
        (["top", "left", "right"] as const).map((col) => {
          const list = shown.filter((s) => (columnOf(s.id) ?? "top") === col);
          if (!list.length) return null;
          return (
            <div key={col}>
              {col !== "top" ? (
                <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {col === "left" ? "Left column" : "Right column"}
                </p>
              ) : null}
              <ul className="space-y-0.5">{list.map((s, i) => row(s, i, list))}</ul>
            </div>
          );
        })
      ) : (
        <ul className="space-y-0.5">{shown.map((s, i) => row(s, i, shown))}</ul>
      )}
      {hidden.length ? (
        <div>
          <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Hidden · {hidden.length}</p>
          <ul className="space-y-0.5">{hidden.map((s, i) => row(s, i, hidden))}</ul>
        </div>
      ) : null}
      <p className="px-1 text-[11px] text-muted-foreground">
        Click a section to jump to it. Hidden sections keep their content. Add a section with + Section at the bottom of the left bar.
      </p>
    </div>
  );
}
