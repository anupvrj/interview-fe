import type { Evidence } from "@/lib/b2b/api";

const SPEAKER: Record<Evidence["speaker"], string> = { candidate: "Student", interviewer: "Interviewer" };

/** Verbatim transcript quotes, each with who said it. */
export function EvidenceList({ evidence }: { evidence: Evidence[] }) {
  if (!evidence.length) return null;
  return (
    <ul className="mt-2 space-y-2" aria-label="Evidence from the transcript">
      {evidence.map((e, i) => (
        <li key={`${e.turnIndex}-${i}`}>
          <figure className="border-l-2 border-primary/40 bg-muted/30 py-1.5 pl-3 pr-2">
            <figcaption className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">{SPEAKER[e.speaker]}</figcaption>
            <blockquote className="mt-0.5 break-words text-[13px] italic text-foreground">&ldquo;{e.quote}&rdquo;</blockquote>
          </figure>
        </li>
      ))}
    </ul>
  );
}
