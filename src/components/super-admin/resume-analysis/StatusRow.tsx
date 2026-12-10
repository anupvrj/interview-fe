import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { AppSelect } from "@/components/ui/app-select";
import type { AnalysisItemStatus } from "@/lib/api";
import { cn } from "@/lib/utils";
import { STATUS_OPTIONS, reachesEveryone } from "./status";

type StatusRowProps = {
  id: string;
  label: string;
  description?: string;
  /** Small tags after the label (source, weight, …). */
  tags?: ReactNode;
  status: AnalysisItemStatus;
  saving: boolean;
  /** Another row is saving: hold this one still. */
  locked: boolean;
  onChange: (status: AnalysisItemStatus) => void;
};

/** One check or tool with its status picker. */
export function StatusRow({ id, label, description, tags, status, saving, locked, onChange }: StatusRowProps) {
  return (
    <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4" data-testid={`row-${id}`}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("text-sm font-medium", reachesEveryone(status) ? "text-foreground" : "text-muted-foreground")}>
            {label}
          </span>
          {tags}
        </div>
        {description ? <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-label="Saving" /> : null}
        <AppSelect
          id={`status-${id}`}
          value={status}
          onChange={(value) => onChange(value as AnalysisItemStatus)}
          options={STATUS_OPTIONS}
          disabled={saving || locked}
          className="w-full sm:w-[230px]"
        />
      </div>
    </div>
  );
}
