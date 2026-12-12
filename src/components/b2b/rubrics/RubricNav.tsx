"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { BlockedState, Skeleton } from "@/components/b2b/states";
import { useScheduleCaps } from "@/components/b2b/schedule/ScheduleAccess";
import { cn } from "@/lib/utils";

export const SCHEDULE_SECTIONS = ["interviews", "earlier", "rubrics"] as const;
export type ScheduleSection = (typeof SCHEDULE_SECTIONS)[number];

const LABELS: Record<ScheduleSection, string> = { interviews: "Interviews", earlier: "Earlier schedules", rubrics: "Rubrics" };

export const rubricsHref = (institutionId: string) => `/dashboard/institute/${institutionId}/schedules/rubrics`;

/**
 * "Interviews | Earlier schedules | Rubrics" as links (styled like PageTabs). Interviews and Earlier
 * schedules are `?tab=` views of the schedules page and keep its other filters; Rubrics is its own page.
 */
export function ScheduleSectionTabs({ institutionId, value }: { institutionId: string; value: ScheduleSection }) {
  const search = useSearchParams();
  const base = `/dashboard/institute/${institutionId}/schedules`;
  const href = (k: ScheduleSection) => {
    if (k === "rubrics") return rubricsHref(institutionId);
    // From the schedules page keep its filters; from the rubrics page start clean.
    const q = new URLSearchParams(value === "rubrics" ? "" : search.toString());
    if (k === "interviews") q.delete("tab");
    else q.set("tab", k);
    const qs = q.toString();
    return qs ? `${base}?${qs}` : base;
  };
  return (
    <nav aria-label="Schedule sections" className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-background p-1">
      {SCHEDULE_SECTIONS.map((k) => (
        <Link
          key={k}
          href={href(k)}
          replace={k !== "rubrics" && value !== "rubrics"}
          scroll={false}
          aria-current={value === k ? "page" : undefined}
          className={cn(
            "inline-flex h-10 shrink-0 items-center rounded-lg px-4 text-[13.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
            value === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {LABELS[k]}
        </Link>
      ))}
    </nav>
  );
}

/** Renders children only for staff who may create and change rubrics. */
export function ManageRubricsGate({ institutionId, children }: { institutionId: string; children: React.ReactNode }) {
  const { caps, ready } = useScheduleCaps();
  if (!ready) return <Skeleton className="h-[480px] w-full rounded-[18px]" />;
  if (!caps.manageRubrics) {
    return (
      <BlockedState
        tone="neutral"
        title="You can view rubrics, but not create or change them"
        who="Ask your institute admin or interview manager."
        action={
          <Button asChild variant="outline">
            <Link href={rubricsHref(institutionId)}>Back to rubrics</Link>
          </Button>
        }
      />
    );
  }
  return <>{children}</>;
}
