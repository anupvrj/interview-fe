"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertTriangle, CalendarClock, CreditCard, ExternalLink, FileText, Layers, Mail, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { B2BPage, DataTable, EmptyState, ErrorState, KpiStrip, PageHero, SectionCard, SkeletonRows, type Column } from "@/components/b2b";
import { adminApi } from "@/lib/api";
import { analyticsApi, instituteApi, membersApi, type AnalyticsOverviewDto, type InstitutePolicyDto, type SeatsDto } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";

type Payment = { _id?: string; id?: string; createdAt?: string; paymentType?: string; amount?: number; currency?: string; status?: string; payerName?: string; userEmail?: string; razorpayPaymentId?: string };
const PAYMENT_TYPE_LABEL: Record<string, string> = { credit_purchase: "Credit purchase", renewal: "Renewal", subscription: "Subscription" };
const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");

function monthRange(): { from: string; to: string; resetsOn: string } {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return { from: from.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10), resetsOn: fmtDate(next.toISOString()) };
}

function Meter({ value, max, tone }: { value: number; max: number; tone?: "warn" | "ok" }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={`${pct}% used`}>
      <div className={cn("h-full rounded-full", tone === "warn" ? "bg-amber-500" : "bg-primary")} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Plan & usage: the contract InterviewTrix set, seats, and how much students are using this month. */
export default function InstitutePlanUsagePage() {
  const { institutionId } = useParams() as { institutionId: string };
  const [policy, setPolicy] = useState<InstitutePolicyDto | null>(null);
  const [seats, setSeats] = useState<SeatsDto | null>(null);
  const [usage, setUsage] = useState<AnalyticsOverviewDto | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const range = useMemo(monthRange, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [p, s, u, pay] = await Promise.all([
        instituteApi.policy(institutionId),
        membersApi.seats(institutionId).catch(() => null),
        analyticsApi.overview(institutionId, { from: range.from, to: range.to }).catch(() => null),
        adminApi.getInstitutionPayments(institutionId).catch(() => []),
      ]);
      setPolicy(p);
      setSeats(s);
      setUsage(u);
      setPayments(Array.isArray(pay) ? pay : (pay as { data?: Payment[] })?.data ?? []);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [institutionId, range.from, range.to]);
  useEffect(() => {
    void load();
  }, [load]);

  const hero = <PageHero eyebrow="Manage" title="Plan" accent="& usage" description="What your institute has from InterviewTrix, how much of it students are using, and when it renews." />;
  if (error) return <B2BPage>{hero}<SectionCard><ErrorState message={error} onRetry={() => void load()} /></SectionCard></B2BPage>;
  if (!policy) return <B2BPage>{hero}<SkeletonRows rows={6} /></B2BPage>;

  const { contract, institution } = policy;
  const seatTotal = seats?.seats ?? contract.seats;
  const seatUsed = seats ? seats.used + seats.reserved : policy.usage.students + policy.usage.invitedStudents;
  const seatLeft = Math.max(0, seatTotal - seatUsed);
  const lowSeats = seatTotal > 0 && seatLeft / seatTotal <= 0.1;
  const daysLeft = contract.endsAt ? Math.max(0, Math.ceil((new Date(contract.endsAt).getTime() - Date.now()) / 86_400_000)) : null;
  const scheduledThisMonth = usage?.interviews.scheduled.value ?? null;

  const rows = (usage?.byType ?? []).filter((r) => contract.interviewTypes[r.interviewType]?.enabled);
  const payCols: Column<Payment>[] = [
    { key: "date", header: "Date", cell: (r) => <span className="whitespace-nowrap">{fmtDate(r.createdAt)}</span> },
    { key: "type", header: "Type", hideOnMobile: true, cell: (r) => (r.paymentType && PAYMENT_TYPE_LABEL[r.paymentType]) || r.paymentType || "—" },
    { key: "amount", header: "Amount", cell: (r) => <span className="font-mono tabular-nums">{r.amount != null ? `${Number(r.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })} ${String(r.currency ?? "").toUpperCase()}` : "—"}</span> },
    { key: "status", header: "Status", cell: (r) => <span className="capitalize">{r.status || "—"}</span> },
    {
      key: "receipt",
      header: "",
      align: "right",
      cell: (r) =>
        r.razorpayPaymentId && r.status === "paid" ? (
          <a href={`https://dashboard.razorpay.com/app/payments/${encodeURIComponent(r.razorpayPaymentId)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary hover:underline">
            Receipt <ExternalLink className="size-3.5" aria-hidden />
          </a>
        ) : null,
    },
  ];

  return (
    <B2BPage>
      {hero}

      <KpiStrip
        kpis={[
          { label: "Student seats", value: `${seatUsed.toLocaleString("en-IN")} / ${seatTotal.toLocaleString("en-IN")}`, hint: `${seatLeft.toLocaleString("en-IN")} left`, icon: Users },
          { label: "Active batches", value: `${policy.usage.activeBatches}${contract.maxActiveBatches != null ? ` / ${contract.maxActiveBatches}` : ""}`, hint: contract.maxActiveBatches != null ? "batch limit in your plan" : "no batch limit", icon: Layers },
          { label: "Scheduled this month", value: scheduledThisMonth != null ? `${scheduledThisMonth.toLocaleString("en-IN")}${contract.maxScheduledPerMonth != null ? ` / ${contract.maxScheduledPerMonth.toLocaleString("en-IN")}` : ""}` : "—", hint: `resets ${range.resetsOn}`, icon: CalendarClock },
          { label: "Days left", value: daysLeft != null ? String(daysLeft) : "—", hint: contract.endsAt ? `renews ${fmtDate(contract.endsAt)}` : "no end date", icon: CreditCard },
        ]}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6">
        <SectionCard>
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/12" aria-hidden><CreditCard className="size-5 text-primary" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[22px] font-bold tracking-tight text-foreground">{institution.name}</p>
              <p className="text-[13px] text-muted-foreground">Annual contract · managed by InterviewTrix</p>
            </div>
            <span className={cn("rounded-full px-2.5 py-1 text-[12px] font-medium", institution.mode === "live" ? "bg-emerald-500/14 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/14 text-amber-700 dark:text-amber-300")}>
              {institution.mode === "live" ? "Live" : "Setting up"}
            </span>
          </div>
          <dl className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Started", fmtDate(contract.startsAt)],
              ["Renews", fmtDate(contract.endsAt)],
              ["Self-practice", contract.selfPracticeAllowed ? "Included" : "Scheduled only"],
              ["Resume builder", contract.resume.mode === "off" ? "Not included" : contract.resume.mode === "unlimited" ? "Unlimited" : `${contract.resume.limit} per student`],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-border bg-background px-3.5 py-3">
                <dt className="text-[11.5px] font-medium uppercase tracking-wider text-muted-foreground">{k}</dt>
                <dd className="mt-1 text-[14px] font-semibold text-foreground">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild variant="outline" className="h-10 rounded-xl">
              <a href={`mailto:${policy.institution.contactEmail ? "" : ""}support@interviewtrix.com?subject=${encodeURIComponent(`Plan question — ${institution.name}`)}`}>
                <Mail className="mr-2 size-4" aria-hidden /> Contact InterviewTrix
              </a>
            </Button>
            <Button asChild variant="ghost" className="h-10 rounded-xl">
              <Link href={`/dashboard/institute/${institutionId}/configuration`}>
                <FileText className="mr-2 size-4" aria-hidden /> Your limits
              </Link>
            </Button>
          </div>
        </SectionCard>

        <SectionCard title="Student seats">
          <p className="flex items-baseline gap-2">
            <span className="font-mono text-[36px] font-medium tabular-nums text-foreground">{seatUsed.toLocaleString("en-IN")}</span>
            <span className="text-[14px] text-muted-foreground">/ {seatTotal.toLocaleString("en-IN")} used</span>
          </p>
          <div className="mt-3"><Meter value={seatUsed} max={seatTotal} tone={lowSeats ? "warn" : "ok"} /></div>
          {seats?.reserved ? <p className="mt-2 text-[12.5px] text-muted-foreground">{seats.reserved} held by pending invites.</p> : null}
          {lowSeats ? (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-500/12 px-3 py-2.5 text-[12.5px] text-foreground">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
              {seatLeft} seat{seatLeft === 1 ? "" : "s"} left. New invites stop at {seatTotal} — ask InterviewTrix for more before your next intake.
            </p>
          ) : null}
        </SectionCard>
      </div>

      <SectionCard title="Interview usage this month" description={`Scheduled interviews and self-practice started since ${fmtDate(range.from)}. Resets ${range.resetsOn}.`}>
        {!usage ? (
          <EmptyState title="Usage isn't available right now" description="Try again in a moment." />
        ) : !rows.length ? (
          <EmptyState title="No interviews yet this month" description="Usage appears here as students start interviews." />
        ) : (
          <div className="overflow-hidden rounded-[14px] border border-border">
            <div className="hidden grid-cols-[minmax(0,1.4fr)_120px_120px_minmax(0,1fr)] gap-4 bg-muted/60 px-4 py-2.5 text-[11.5px] font-medium uppercase tracking-wider text-muted-foreground md:grid">
              <span>Interview type</span>
              <span>Started</span>
              <span>Completed</span>
              <span>Completion</span>
            </div>
            <ul>
              {rows.map((r) => {
                const rate = r.started ? r.completed / r.started : 0;
                return (
                  <li key={r.interviewType} className="grid grid-cols-2 items-center gap-x-4 gap-y-2 border-t border-border px-4 py-3 first:border-t-0 md:grid-cols-[minmax(0,1.4fr)_120px_120px_minmax(0,1fr)]">
                    <span className="col-span-2 text-[14px] font-semibold text-foreground md:col-span-1">{r.label}</span>
                    <span className="font-mono text-[13.5px] tabular-nums text-foreground"><span className="text-muted-foreground md:hidden">Started </span>{r.started.toLocaleString("en-IN")}</span>
                    <span className="font-mono text-[13.5px] tabular-nums text-foreground"><span className="text-muted-foreground md:hidden">Completed </span>{r.completed.toLocaleString("en-IN")}</span>
                    <span className="col-span-2 flex items-center gap-3 md:col-span-1">
                      <Meter value={r.completed} max={Math.max(1, r.started)} />
                      <span className="w-10 shrink-0 text-right text-[12.5px] text-muted-foreground">{Math.round(rate * 100)}%</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {usage ? (
          <p className="mt-3 text-[12.5px] text-muted-foreground">
            Self-practice: {(usage.interviews.selfPractice.value ?? 0).toLocaleString("en-IN")} · Resumes created: {(usage.resumes.created.value ?? 0).toLocaleString("en-IN")}
          </p>
        ) : null}
      </SectionCard>

      <SectionCard title="Payments" description="Charges to your institute's billing account. Student subscriptions are not listed here.">
        <DataTable rows={payments} columns={payCols} rowKey={(r) => String(r._id ?? r.id ?? r.createdAt)} caption="Institute payments" empty={<EmptyState icon={CreditCard} title="No payments recorded" description="Your plan is billed by InterviewTrix. Payments made from this account show up here." />} />
      </SectionCard>
    </B2BPage>
  );
}
