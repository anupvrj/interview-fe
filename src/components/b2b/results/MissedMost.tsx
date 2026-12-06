import type { AssignmentResultsDto } from "@/lib/b2b/api";
import { CoverageCounts, CoverageLegend } from "./bars";
import { missedMost } from "./display";

/** Questions and topics, most often not covered or not asked first. */
export function MissedMost({ summary }: { summary: AssignmentResultsDto["summary"] }) {
  const items = missedMost(summary);
  if (!items.length) return null;
  return (
    <div className="min-w-0">
      <h3 className="text-[15px] font-semibold text-foreground">What was missed most</h3>
      <p className="mt-0.5 text-[12.5px] text-muted-foreground">Ordered by how many students didn&apos;t cover it or weren&apos;t asked it.</p>
      <div className="mt-3">
        <CoverageLegend />
      </div>
      <ol className="mt-3 space-y-2">
        {items.map((item, i) => (
          <li key={`${item.kind}-${i}`} className="min-w-0 rounded-xl border border-border px-4 py-3">
            <p className="break-words text-[13.5px] text-foreground">
              <span className="mr-2 text-[11.5px] font-medium uppercase tracking-wide text-muted-foreground">{item.kind}</span>
              {item.label}
              {item.required ? <span className="ml-2 text-[12px] font-semibold text-primary">Required</span> : null}
            </p>
            <div className="mt-2">
              <CoverageCounts counts={item.counts} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
