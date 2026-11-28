import { Badge, type BadgeProps } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** One meaning per colour across the whole B2B portal (text always says the status too). */
const TONE: Record<string, BadgeProps["variant"]> = {
  active: "success",
  completed: "success",
  accepted: "success",
  live: "success",
  passed: "success",
  scheduled: "info",
  invited: "info",
  pending: "info",
  available: "info",
  published: "info",
  in_progress: "warning",
  started: "warning",
  demo: "warning",
  grace: "warning",
  missed: "danger",
  expired: "danger",
  suspended: "danger",
  revoked: "danger",
  failed: "danger",
  cancelled: "neutral",
  draft: "neutral",
  archived: "neutral",
  inactive: "neutral",
  removed: "neutral",
};

const LABEL: Record<string, string> = {
  in_progress: "In progress",
};

export function statusLabel(status: string): string {
  return LABEL[status] ?? status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  return (
    <Badge variant={TONE[status] ?? "neutral"} className={cn("whitespace-nowrap", className)}>
      {label ?? statusLabel(status)}
    </Badge>
  );
}
