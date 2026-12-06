import { SectionCard } from "@/components/b2b";
import { cn } from "@/lib/utils";
import { practiceLine, resumeLine, type ProfilePractice, type ProfileResumeUsage } from "./display";

/** How much of a limit is used, as a single-hue bar; the words beside it always carry the numbers. */
function UsageMeter({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  if (limit == null || limit <= 0) return null;
  const pct = Math.min(100, Math.round((used / limit) * 100));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-valuenow={Math.min(used, limit)}
      aria-valuetext={`${used} of ${limit} used`}
      className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
    >
      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
    </div>
  );
}

function Row({ title, line, muted, meter }: { title: string; line: string; muted?: boolean; meter?: React.ReactNode }) {
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
        <span className="text-[13.5px] font-medium text-foreground">{title}</span>
        <span className={cn("text-[12.5px] sm:text-right", muted ? "text-muted-foreground" : "text-foreground/80")}>{line}</span>
      </div>
      {meter}
    </li>
  );
}

/** What the student has left: practice per interview type and resumes, under the institute's rules. */
export function Allowance({ practice, resumes, timeZone }: { practice: ProfilePractice[]; resumes: ProfileResumeUsage; timeZone: string }) {
  return (
    <SectionCard eyebrow="Allowance" title="What's left" description="Self-practice and resumes under the institute's rules.">
      <ul className="divide-y divide-border" aria-label="Allowance left">
        {practice.length ? (
          practice.map((p) => (
            <Row
              key={p.key}
              title={p.label}
              line={practiceLine(p, timeZone)}
              muted={!p.enabled || !p.allowed}
              meter={p.enabled ? <UsageMeter label={`${p.label} used`} used={p.used} limit={p.limit} /> : null}
            />
          ))
        ) : (
          <li className="pb-3 text-[13px] text-muted-foreground">No self-practice rounds are in the institute plan.</li>
        )}
        <Row title="Resumes" line={resumeLine(resumes)} muted={!resumes.enabled} meter={resumes.enabled ? <UsageMeter label="Resumes used" used={resumes.used} limit={resumes.limit} /> : null} />
      </ul>
    </SectionCard>
  );
}
