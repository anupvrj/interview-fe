import { Building2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Calm, muted strip shown in the dashboard header when the account is in an
 * institute-controlled workspace, so students and staff know where they are.
 * Carries a visible text label (not icon-only) plus an sr-only prefix for context.
 */
export function InstituteWorkspaceBadge({
  name,
  className,
  iconOnlyOnPhone,
}: {
  name: string;
  className?: string;
  /** Phones show just the building icon (the name stays for screen readers and as a tooltip). */
  iconOnlyOnPhone?: boolean;
}) {
  return (
    <span
      title={name}
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-border/60 bg-muted/40 px-2 py-1 text-xs font-medium text-muted-foreground",
        className,
      )}
    >
      <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="sr-only">Institute account: </span>
      <span className={cn("truncate", iconOnlyOnPhone && "max-sm:sr-only")}>{name}</span>
    </span>
  );
}
