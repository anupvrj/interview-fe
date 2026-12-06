"use client";

import type { LucideIcon } from "lucide-react";
import { AlertTriangle, Inbox, Lock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Empty list/page: icon tile, title, one-line reason and the next action. */
export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("px-5 py-12 text-center", className)}>
      <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
        <Icon className="size-6" aria-hidden />
      </div>
      <h3 className="mt-4 text-[17px] font-bold tracking-tight text-foreground">{title}</h3>
      {description ? <p className="mx-auto mt-1.5 max-w-md text-[13.5px] text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

/**
 * Something isn't available: says what, why, and who can change it. Used for limits, switched-off
 * features and missing permissions.
 */
export function BlockedState({
  title,
  description,
  who,
  action,
  className,
  tone = "amber",
}: {
  title: string;
  description?: React.ReactNode;
  /** e.g. "Ask your placement office" or "Contact InterviewTrix to raise the limit". */
  who?: string;
  action?: React.ReactNode;
  className?: string;
  tone?: "amber" | "neutral";
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col gap-3 rounded-[18px] border p-4 sm:flex-row sm:items-start",
        tone === "amber"
          ? "border-amber-300/60 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-500/5"
          : "border-border bg-muted/30",
        className,
      )}
    >
      <Lock className={cn("mt-0.5 size-5 shrink-0", tone === "amber" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold text-foreground">{title}</p>
        {description ? <div className="mt-0.5 text-[13px] text-muted-foreground">{description}</div> : null}
        {who ? <p className="mt-1 text-[12.5px] font-medium text-foreground/80">{who}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/** A load failed: message and a retry button. */
export function ErrorState({ message, onRetry, className }: { message?: string; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("px-5 py-10 text-center", className)}>
      <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-destructive/10 text-destructive">
        <AlertTriangle className="size-5" aria-hidden />
      </div>
      <p className="mt-3 text-[15px] font-semibold text-foreground">We couldn&apos;t load this</p>
      <p className="mx-auto mt-1 max-w-md text-[13px] text-muted-foreground">{message || "Please check your connection and try again."}</p>
      {onRetry ? (
        <Button variant="outline" className="mt-4 h-10 rounded-xl" onClick={onRetry}>
          <RefreshCw className="mr-2 size-4" aria-hidden /> Try again
        </Button>
      ) : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-md bg-muted", className)} />;
}

/** Placeholder rows for a table/list while it loads. */
export function SkeletonRows({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-2", className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full rounded-xl" />
      ))}
    </div>
  );
}
