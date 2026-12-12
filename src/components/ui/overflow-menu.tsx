"use client";

import { Fragment, type ReactNode } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

export type OverflowMenuItem = {
  label: string;
  onSelect: () => void;
  icon?: ReactNode;
  /** Short hint on the right, e.g. a keyboard shortcut. */
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
};

/** The "⋯" menu: secondary actions that don't need a visible button. Pass groups to get dividers. */
export function OverflowMenu({
  label = "More actions",
  groups,
  align = "end",
  className,
}: {
  label?: string;
  groups: OverflowMenuItem[][];
  align?: "start" | "end";
  className?: string;
}) {
  const shown = groups.filter((g) => g.length);
  if (!shown.length) return null;
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground data-[state=open]:bg-muted",
            className,
          )}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align={align}
          sideOffset={4}
          onClick={(e) => e.stopPropagation()}
          className="z-[70] min-w-[180px] rounded-lg border border-border bg-card p-1 shadow-lg"
        >
          {shown.map((group, gi) => (
            <Fragment key={gi}>
              {gi > 0 ? <Menu.Separator className="my-1 h-px bg-border" /> : null}
              {group.map((it) => (
                <Menu.Item
                  key={it.label}
                  disabled={it.disabled}
                  onSelect={it.onSelect}
                  className={cn(
                    "flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] text-foreground outline-none data-[disabled]:pointer-events-none data-[highlighted]:bg-muted data-[disabled]:opacity-50",
                    it.danger && "text-rose-600 data-[highlighted]:bg-rose-500/10 dark:text-rose-400",
                  )}
                >
                  {it.icon ? <span className="grid h-4 w-4 place-items-center text-muted-foreground [&>svg]:h-3.5 [&>svg]:w-3.5">{it.icon}</span> : null}
                  <span className="flex-1">{it.label}</span>
                  {it.hint ? <span className="text-[11px] text-muted-foreground">{it.hint}</span> : null}
                </Menu.Item>
              ))}
            </Fragment>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
