import { StatusBadge } from "@/components/b2b";
import { COVERAGE_STATUSES, type InstitutionAssessment, type CoverageStatus, type Evidence } from "@/lib/b2b/api";
import { ScoreBar } from "./bars";
import { COVERAGE_HELP, coverageBadge } from "./display";
import { EvidenceList } from "./Evidence";

/** Each rubric criterion: score bar, reason and quotes. */
export function CriterionScores({ criteria }: { criteria: InstitutionAssessment["criteria"] }) {
  return (
    <ul className="space-y-4">
      {criteria.map((c) => (
        <li key={c.key} className="min-w-0 rounded-xl border border-border px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 className="min-w-0 break-words text-[14px] font-semibold text-foreground">{c.label}</h3>
            <span className="text-[12px] text-muted-foreground">weight {c.weight}</span>
          </div>
          <ScoreBar label={`${c.label} score`} score={c.score} className="mt-2" />
          {c.status === "insufficient_evidence" ? <p className="mt-1 text-[12.5px] font-medium text-muted-foreground">Not enough evidence to score</p> : null}
          {c.reason ? <p className="mt-2 break-words text-[13px] text-muted-foreground">{c.reason}</p> : null}
          <EvidenceList evidence={c.evidence} />
        </li>
      ))}
    </ul>
  );
}

type Item = { key: string; title: string; meta?: string; status: CoverageStatus; note: string; evidence: Evidence[] };

/** Topics or questions with their coverage status, note and quotes. */
export function CoverageList({ items }: { items: Item[] }) {
  return (
    <ul className="space-y-3">
      {items.map((it) => {
        const b = coverageBadge(it.status);
        return (
          <li key={it.key} className="min-w-0 rounded-xl border border-border px-4 py-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <p className="min-w-0 break-words text-[13.5px] text-foreground">
                {it.title}
                {it.meta ? <span className="ml-2 text-[12px] font-semibold text-primary">{it.meta}</span> : null}
              </p>
              <StatusBadge status={b.status} label={b.label} className="self-start" />
            </div>
            {it.note ? <p className="mt-1.5 break-words text-[13px] text-muted-foreground">{it.note}</p> : null}
            <EvidenceList evidence={it.evidence} />
          </li>
        );
      })}
    </ul>
  );
}

export function topicItems(topics: InstitutionAssessment["topics"]): Item[] {
  return topics.map((t, i) => ({ key: `t${i}`, title: t.name, meta: `${t.depth} · weight ${t.weight}`, status: t.status, note: t.note, evidence: t.evidence }));
}

export function questionItems(questions: InstitutionAssessment["questions"]): Item[] {
  return questions.map((q, i) => ({ key: `q${i}`, title: q.text, meta: q.required ? "Required" : undefined, status: q.status, note: q.note, evidence: q.evidence }));
}

/** What each coverage status means, in plain words. */
export function StatusGuide() {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
      {COVERAGE_STATUSES.map((k) => {
        const b = coverageBadge(k);
        return (
          <div key={k} className="min-w-0">
            <dt>
              <StatusBadge status={b.status} label={b.label} />
            </dt>
            <dd className="mt-1 text-muted-foreground">{COVERAGE_HELP[k]}</dd>
          </div>
        );
      })}
    </dl>
  );
}
