"use client";

import { Check, X, AlertTriangle, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { BetaBadge } from "@/components/ui/beta-badge";
import type { ATSCheckResult, ATSCheckStatus } from "@/types/atsReport";
import { isAdvisoryCheck } from "@/types/atsReport";

function StatusIcon({ status }: { status: ATSCheckStatus }) {
  if (status === "pass")
    return <Check className="h-4 w-4 text-green-600 shrink-0 dark:text-green-300" />;
  if (status === "fail")
    return <X className="h-4 w-4 text-red-600 dark:text-[#fd7070] shrink-0" />;
  if (status === "skipped")
    return <Lock className="h-4 w-4 text-muted-foreground shrink-0" />;
  return <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 dark:text-amber-300" />;
}

interface ATSCheckListItemProps {
  check: ATSCheckResult;
  selected: boolean;
  onSelect: () => void;
}

export function ATSCheckListItem({
  check,
  selected,
  onSelect,
}: ATSCheckListItemProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "w-full flex items-start gap-2 px-3 py-2 rounded-lg text-left text-sm transition-colors",
        selected
          ? "bg-primary/10 text-primary"
          : "text-foreground hover:bg-muted/80",
      )}
    >
      <StatusIcon status={check.status} />
      <span className="min-w-0 flex-1 break-words text-left">
        {check.label}
        {check.beta ? <BetaBadge className="ml-1.5 align-middle" /> : null}
      </span>
      {check.locked ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
          <Lock className="h-3 w-3" />
          {check.issueCount} locked
        </span>
      ) : isAdvisoryCheck(check) && check.status !== "skipped" ? (
        <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
          {check.issueCount > 0
            ? `${check.issueCount} tip${check.issueCount !== 1 ? "s" : ""} · optional`
            : "Optional"}
        </span>
      ) : check.status !== "skipped" && check.issueCount > 0 ? (
        <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-[#fd7070]">
          {check.issueCount} issue{check.issueCount !== 1 ? "s" : ""}
        </span>
      ) : check.status === "pass" ? (
        <span className="text-xs text-green-600 dark:text-green-400">No issues</span>
      ) : null}
    </button>
  );
}
