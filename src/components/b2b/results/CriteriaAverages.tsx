import type { AssignmentResultsDto } from "@/lib/b2b/api";
import { ScoreBar } from "./bars";

/** Average score per rubric criterion, one bar each. */
export function CriteriaAverages({ criteria }: { criteria: AssignmentResultsDto["summary"]["criteria"] }) {
  if (!criteria.length) return null;
  return (
    <div className="min-w-0">
      <h3 className="text-[15px] font-semibold text-foreground">Average per criterion</h3>
      <p className="mt-0.5 text-[12.5px] text-muted-foreground">Out of 100. Students without enough evidence for a criterion aren&apos;t counted in it.</p>
      <ul className="mt-3 space-y-3">
        {criteria.map((c) => (
          <li key={c.key} className="min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px]">
              <span className="min-w-0 break-words font-medium text-foreground">{c.label}</span>
              <span className="text-[12px] text-muted-foreground">
                weight {c.weight} · scored for {c.scored} {c.scored === 1 ? "student" : "students"}
              </span>
            </div>
            <ScoreBar label={`${c.label} average`} score={c.average} className="mt-1.5" />
          </li>
        ))}
      </ul>
    </div>
  );
}
