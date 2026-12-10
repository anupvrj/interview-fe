import { cn } from "@/lib/utils";

/** "Beta" tag next to a check or tool that Super Admin marked as still being tested. */
export function BetaBadge({ className }: { className?: string }) {
  return (
    <span
      title="Still being tested: results may change."
      className={cn(
        "inline-flex shrink-0 items-center rounded-full bg-amber-500/15 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300",
        className,
      )}
    >
      Beta
    </span>
  );
}
