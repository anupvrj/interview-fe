"use client";

import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useDashboardDarkClass } from "@/lib/dashboard-portal";
import { cn } from "@/lib/utils";
import type { AcademicItem } from "@/lib/b2b/api";

const itemCls = "flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13.5px] outline-none data-[disabled]:cursor-not-allowed data-[highlighted]:bg-muted data-[disabled]:opacity-60";

/** Row actions: Edit · Archive/Restore · Delete (only when nothing uses the item). */
export function RowMenu({
  item,
  deletable,
  onEdit,
  onArchive,
  onRestore,
  onDelete,
}: {
  item: AcademicItem;
  deletable: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const dark = useDashboardDarkClass();
  const reason = "Archive instead — it's in use";
  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        aria-label={`Actions for ${item.name}`}
        className="inline-grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <MoreHorizontal className="size-4" aria-hidden />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="end" sideOffset={4} className={cn(dark, "z-[200] min-w-[200px] rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-card")}>
          <Dropdown.Item onSelect={onEdit} className={itemCls}>
            <Pencil className="size-4 text-muted-foreground" aria-hidden /> Edit
          </Dropdown.Item>
          {item.status === "archived" ? (
            <Dropdown.Item onSelect={onRestore} className={itemCls}>
              <ArchiveRestore className="size-4 text-muted-foreground" aria-hidden /> Restore
            </Dropdown.Item>
          ) : (
            <Dropdown.Item onSelect={onArchive} className={itemCls}>
              <Archive className="size-4 text-muted-foreground" aria-hidden /> Archive
            </Dropdown.Item>
          )}
          <Dropdown.Separator className="my-1 h-px bg-border" />
          <Dropdown.Item onSelect={onDelete} disabled={!deletable} title={deletable ? undefined : reason} className={cn(itemCls, deletable && "text-destructive")}>
            <Trash2 className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0">
              Delete
              {deletable ? null : <span className="block text-[11.5px] text-muted-foreground">{reason}</span>}
            </span>
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
