import type { RubricCriterion } from "@/lib/b2b/api";
import { weightShares } from "./rubricModel";

/** Read-only list of a rubric's criteria with weight and share of the total weight. */
export function CriteriaList({ criteria, showDescriptions = true }: { criteria: Pick<RubricCriterion, "label" | "description" | "weight">[]; showDescriptions?: boolean }) {
  const shares = weightShares(criteria);
  return (
    <ol className="space-y-1.5">
      {criteria.map((c, i) => (
        <li key={`${c.label}-${i}`} className="rounded-lg border border-border px-3 py-2 text-[13px]">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <span className="min-w-0 break-words font-medium text-foreground">{c.label}</span>
            <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
              Weight {c.weight} · {shares[i]}%
            </span>
          </div>
          {showDescriptions && c.description ? <p className="mt-0.5 break-words text-[12.5px] leading-relaxed text-muted-foreground">{c.description}</p> : null}
        </li>
      ))}
    </ol>
  );
}
