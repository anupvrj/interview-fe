"use client";

import { Building2, Check, ChevronDown, UserRound } from "lucide-react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { readContextCookie, writeContextCookie, type IxContext } from "@/lib/b2b/context";
import { useDashboardDarkClass } from "@/lib/dashboard-portal";
import { cn } from "@/lib/utils";

/**
 * Top-bar switch between a student's personal account and their institute workspace. Shown only
 * to students who have both. Staff switch workspaces with the role switcher instead.
 */
export function ContextSwitch({ className }: { className?: string }) {
  const profile = useActiveRole()?.profile;
  const dark = useDashboardDarkClass();
  const m = profile?.membership;
  if (!profile || !m || m.status !== "active" || m.role !== "student" || !profile.institute || profile.institute.accountStatus !== "active") return null;
  const current: IxContext = (readContextCookie() ?? profile.activeContext ?? "institute") as IxContext;
  const options: { ctx: IxContext; label: string; icon: typeof UserRound }[] = [
    { ctx: "institute", label: profile.institute.name, icon: Building2 },
    { ctx: "personal", label: "Personal", icon: UserRound },
  ];
  // Institute-only students have nothing to switch to.
  if (!m.linkedExistingAccount) return null;
  const active = options.find((o) => o.ctx === current) ?? options[0];
  const switchTo = (ctx: IxContext) => {
    if (ctx === current) return;
    writeContextCookie(ctx);
    window.location.assign("/dashboard");
  };
  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        aria-label={`Workspace: ${active.label}. Switch workspace`}
        className={cn("inline-flex h-9 max-w-[220px] items-center gap-2 rounded-full border border-border bg-card px-3 text-[13px] font-medium text-foreground hover:border-primary/50", className)}
      >
        <active.icon className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="truncate">{active.label}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="end" sideOffset={6} className={cn(dark, "z-[200] min-w-[220px] rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-card")}>
          {options.map((o) => (
            <Dropdown.Item key={o.ctx} onSelect={() => switchTo(o.ctx)} className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13.5px] outline-none data-[highlighted]:bg-muted">
              <o.icon className="size-4 text-primary" aria-hidden />
              <span className="flex-1 truncate">{o.label}</span>
              {o.ctx === current ? <Check className="size-4" aria-hidden /> : null}
            </Dropdown.Item>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
