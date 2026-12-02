"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertTriangle, CalendarDays, Check, Mail, ReceiptText, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { B2BPage, ErrorState, PageHero, SectionCard, SkeletonRows } from "@/components/b2b";
import { instituteApi, membersApi, type InstitutePolicyDto, type SeatsDto } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";

const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null);
const n = (v: number) => v.toLocaleString("en-IN");

/**
 * Plan & seats: just what an institute needs — seats (total, used, available), the contract period
 * and what it includes. Payment is arranged offline with InterviewTrix, so there's no checkout here.
 */
export default function InstitutePlanUsagePage() {
  const { institutionId } = useParams() as { institutionId: string };
  const [policy, setPolicy] = useState<InstitutePolicyDto | null>(null);
  const [seats, setSeats] = useState<SeatsDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [p, s] = await Promise.all([instituteApi.policy(institutionId), membersApi.seats(institutionId).catch(() => null)]);
      setPolicy(p);
      setSeats(s);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [institutionId]);
  useEffect(() => {
    void load();
  }, [load]);

  const hero = <PageHero eyebrow="Manage" title="Plan" accent="& seats" description="Your seats and what your plan includes. Payment is arranged directly with InterviewTrix." />;
  if (error) return <B2BPage>{hero}<SectionCard><ErrorState message={error} onRetry={() => void load()} /></SectionCard></B2BPage>;
  if (!policy) return <B2BPage>{hero}<SkeletonRows rows={4} /></B2BPage>;

  const { contract, institution, effective } = policy;
  const total = seats?.seats ?? contract.seats;
  const used = seats ? seats.used : policy.usage.students;
  const held = seats?.reserved ?? policy.usage.invitedStudents;
  const available = Math.max(0, total - used - held);
  const pctUsed = total > 0 ? Math.min(100, ((used + held) / total) * 100) : 0;
  const low = total > 0 && available / total <= 0.1;
  const starts = fmtDate(contract.startsAt);
  const ends = fmtDate(contract.endsAt);
  const daysLeft = contract.endsAt ? Math.max(0, Math.ceil((new Date(contract.endsAt).getTime() - Date.now()) / 86_400_000)) : null;
  const mail = `mailto:support@interviewtrix.com?subject=${encodeURIComponent(`Plan / seats — ${institution.name}`)}`;

  const included = [
    ...effective.catalogue.filter((t) => contract.interviewTypes[t.key]?.enabled).map((t) => t.label),
    ...(contract.resume.mode !== "off" ? [contract.resume.mode === "unlimited" ? "Resume builder" : `Resume builder (${contract.resume.limit} per student)`] : []),
    ...(contract.selfPracticeAllowed ? ["Self-practice"] : []),
  ];

  return (
    <B2BPage>
      {hero}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-6">
        {/* Seats */}
        <SectionCard>
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-primary/12 text-primary" aria-hidden><Users className="size-5" /></span>
            <div>
              <h2 className="text-[17px] font-bold tracking-tight text-foreground">Student seats</h2>
              <p className="text-[13px] text-muted-foreground">One seat per student who has joined or been invited.</p>
            </div>
          </div>

          <dl className="mt-6 grid grid-cols-3 gap-3">
            {[
              ["Total", n(total), "text-foreground"],
              ["In use", n(used + held), "text-foreground"],
              ["Available", n(available), low ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"],
            ].map(([k, v, c]) => (
              <div key={k} className="rounded-xl border border-border bg-background px-3.5 py-3">
                <dt className="text-[12px] text-muted-foreground">{k}</dt>
                <dd className={cn("mt-1 font-mono text-[26px] font-medium tabular-nums", c)}>{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-5">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={0} aria-valuemax={total} aria-valuenow={used + held} aria-label={`${Math.round(pctUsed)}% of seats in use`}>
              <div className={cn("h-full rounded-full", low ? "bg-amber-500" : "bg-primary")} style={{ width: `${pctUsed}%` }} />
            </div>
            <p className="mt-2 text-[12.5px] text-muted-foreground">
              {n(used)} joined{held ? ` · ${n(held)} held by pending invites` : ""}
            </p>
          </div>

          {low ? (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-amber-500/12 px-3 py-2.5 text-[13px] text-foreground">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
              Only {n(available)} seat{available === 1 ? "" : "s"} left. New invites stop when seats run out — ask InterviewTrix for more before your next intake.
            </p>
          ) : null}
        </SectionCard>

        {/* Plan */}
        <SectionCard>
          <div className="flex items-start gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-primary/12 text-primary" aria-hidden><CalendarDays className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[17px] font-bold tracking-tight text-foreground">Your plan</h2>
              <p className="text-[13px] text-muted-foreground">{starts && ends ? `${starts} – ${ends}` : ends ? `Renews ${ends}` : "Annual contract"}</p>
            </div>
            <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium", institution.mode === "live" ? "bg-emerald-500/14 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/14 text-amber-700 dark:text-amber-300")}>
              {institution.mode === "live" ? "Active" : "Setting up"}
            </span>
          </div>

          {daysLeft != null ? (
            <p className="mt-4 text-[13px] text-foreground">
              <span className="font-mono text-[20px] font-medium tabular-nums">{daysLeft}</span> <span className="text-muted-foreground">days until renewal</span>
            </p>
          ) : null}

          {included.length ? (
            <div className="mt-4">
              <p className="mb-2 text-[12px] font-medium uppercase tracking-wider text-muted-foreground">Included</p>
              <ul className="flex flex-wrap gap-1.5">
                {included.map((x) => (
                  <li key={x} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[12.5px] text-foreground">
                    <Check className="size-3 text-emerald-600 dark:text-emerald-400" aria-hidden /> {x}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <Link href={`/dashboard/institute/${institutionId}/configuration`} className="mt-4 inline-block text-[13px] font-medium text-primary hover:underline">
            Set limits for your students →
          </Link>
        </SectionCard>
      </div>

      {/* Billing */}
      <SectionCard>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground" aria-hidden><ReceiptText className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold text-foreground">Payment is handled offline</h2>
            <p className="text-[13px] text-muted-foreground">Invoices, renewals and extra seats are arranged directly with your InterviewTrix account manager. Nothing is charged here.</p>
          </div>
          <Button asChild variant="outline" className="h-11 rounded-xl">
            <a href={mail}>
              <Mail className="mr-2 size-4" aria-hidden /> Contact InterviewTrix
            </a>
          </Button>
        </div>
      </SectionCard>
    </B2BPage>
  );
}
