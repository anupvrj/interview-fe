"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Emblem, Mono, type EmblemKind } from "@/components/marketing-2026/primitives";
import { useDashboardTheme } from "@/components/dashboard-theme";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { canAccessInstituteNav } from "@/lib/institute-access";

type InstituteHubCard = {
  href: string;
  /** The institute page it opens; cards for pages this role can't open are hidden. */
  segment: "candidates" | "batches" | "schedules";
  /** Candidate-dashboard Emblem glyph (same icon treatment as "What do you want to rehearse?"). */
  emblem: EmblemKind;
  lead: string;
  rest: string;
  description: string;
  meta: string;
  /** Subtle per-card colour kept for the accent word and the arrow. */
  restText: string;
  cta: string;
};

function buildCards(institutionId: string): InstituteHubCard[] {
  const base = `/dashboard/institute/${institutionId}`;
  return [
    {
      href: `${base}/candidates`,
      segment: "candidates",
      emblem: "peers",
      lead: "Manage",
      rest: "Candidates",
      description: "Invite members, view reports, schedule 1:1 interviews",
      meta: "Students & invites",
      restText: "text-emerald-700 dark:text-emerald-300",
      cta: "text-emerald-600 group-hover:text-emerald-700 dark:text-emerald-400 dark:group-hover:text-emerald-300",
    },
    {
      href: `${base}/batches`,
      segment: "batches",
      emblem: "layers",
      lead: "Organize",
      rest: "Batches",
      description: "Cohorts, rosters, bulk schedule, and run reports",
      meta: "Cohorts & rosters",
      restText: "text-violet-700 dark:text-violet-300",
      cta: "text-violet-600 group-hover:text-violet-700 dark:text-violet-400 dark:group-hover:text-violet-300",
    },
    {
      href: `${base}/schedules`,
      segment: "schedules",
      emblem: "calendar",
      lead: "Scheduled",
      rest: "Interviews",
      description: "AI mock, coding, and system design — batch or individual schedules",
      meta: "Rounds & windows",
      restText: "text-sky-700 dark:text-sky-300",
      cta: "text-sky-600 group-hover:text-sky-700 dark:text-sky-400 dark:group-hover:text-sky-300",
    },
  ];
}

type Props = Readonly<{
  institutionId: string;
}>;

export function InstituteAdminHubCards({ institutionId }: Props) {
  const role = useActiveRole();
  const { theme } = useDashboardTheme();
  const tone = theme === "dark" ? "dark" : "light";
  const cards = buildCards(institutionId).filter((card) => canAccessInstituteNav(role?.profile?.accessRole, card.segment));
  if (cards.length === 0) return null;

  return (
    <section aria-label="Institution admin actions" className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <Link
            key={`${card.href}-${card.rest}`}
            href={card.href}
            className="group flex h-full w-full flex-col rounded-[18px] border border-border bg-card p-5 text-left transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_24px_50px_-30px_rgba(115,103,240,.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <Emblem kind={card.emblem} tone={tone} />
            <h3 className="mt-4 text-[16px] font-bold tracking-tight text-foreground">
              {card.lead} <span className={card.restText}>{card.rest}</span>
            </h3>
            <p className="mt-1 flex-1 text-[13px] leading-relaxed text-muted-foreground">{card.description}</p>
            <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
              <Mono className="text-[11px] text-muted-foreground">{card.meta}</Mono>
              <ArrowRight className={cn("h-4 w-4 transition-transform group-hover:translate-x-1", card.cta)} />
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
