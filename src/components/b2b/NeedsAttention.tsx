"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronRight, Clock, CreditCard, Mail } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SectionCard } from "@/components/b2b";
import { membersApi, type AnalyticsOverviewDto, type InvitationDto } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";

export type AttentionItem = { key: string; tone: "warn" | "danger" | "info"; icon: LucideIcon; title: string; detail: string; cta: string; href: string };

const STALE_DAYS = 3;

/** What needs the admin today, worked out from data the overview already has plus pending invites. Pure, for tests. */
export function attentionItems(base: string, data: AnalyticsOverviewDto | null, invites: InvitationDto[], opts: { isHead: boolean; canSchedules: boolean }): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (data) {
    const { total, available } = data.adoption.seats;
    if (total > 0 && available / total <= 0.1) {
      items.push({ key: "seats", tone: "warn", icon: CreditCard, title: `${available} student seat${available === 1 ? "" : "s"} left`, detail: `${total - available} of ${total} in use. New invites stop when seats run out.`, cta: opts.isHead ? "See plan" : "Tell your head", href: `${base}/billing` });
    }
    const missed = data.interviews.missed.value ?? 0;
    if (missed > 0 && opts.canSchedules) {
      items.push({ key: "missed", tone: "danger", icon: Clock, title: `${missed} scheduled interview${missed === 1 ? "" : "s"} missed`, detail: "In the last 30 days. Remind students or extend the window.", cta: "Review schedules", href: `${base}/schedules` });
    }
    const { count, limit } = data.adoption.activeBatches;
    if (limit != null && count >= limit && opts.canSchedules) {
      items.push({ key: "batches", tone: "warn", icon: AlertTriangle, title: "Batch limit reached", detail: `${count} of ${limit} active batches. Archive an old batch to create a new one.`, cta: "Open batches", href: `${base}/batches` });
    }
  }
  const cutoff = Date.now() - STALE_DAYS * 86_400_000;
  const stale = invites.filter((i) => i.status === "pending" && new Date(i.lastSentAt || i.createdAt).getTime() < cutoff);
  if (stale.length) {
    const staff = stale.filter((i) => i.role !== "student");
    const students = stale.length - staff.length;
    if (staff.length && opts.isHead) items.push({ key: "staff-invites", tone: "info", icon: Mail, title: `${staff.length} team invite${staff.length === 1 ? "" : "s"} still pending`, detail: `Sent over ${STALE_DAYS} days ago — resend or revoke.`, cta: "Open team", href: `${base}/team` });
    if (students) items.push({ key: "student-invites", tone: "info", icon: Mail, title: `${students} student invite${students === 1 ? "" : "s"} not accepted`, detail: `Sent over ${STALE_DAYS} days ago.`, cta: "Open students", href: `${base}/candidates?tab=invitations` });
  }
  return items;
}

const TONE = {
  warn: "bg-amber-500/14 text-amber-600 dark:text-amber-400",
  danger: "bg-red-500/14 text-red-600 dark:text-red-400",
  info: "bg-primary/12 text-primary",
} as const;

export function NeedsAttention({ institutionId, data, isHead, canSchedules }: { institutionId: string; data: AnalyticsOverviewDto | null; isHead: boolean; canSchedules: boolean }) {
  const base = `/dashboard/institute/${institutionId}`;
  const [invites, setInvites] = useState<InvitationDto[]>([]);
  useEffect(() => {
    membersApi.invitations(institutionId, "pending").then(setInvites).catch(() => setInvites([]));
  }, [institutionId]);
  const items = attentionItems(base, data, invites, { isHead, canSchedules });
  if (!items.length) return null;
  return (
    <SectionCard title="Needs your attention" description={`${items.length} thing${items.length === 1 ? "" : "s"} today. Each link opens the place to fix it.`}>
      <ul className="grid gap-3 md:grid-cols-2">
        {items.map((it) => (
          <li key={it.key}>
            <Link href={it.href} className="group flex h-full items-center gap-3 rounded-[14px] border border-border bg-background px-3.5 py-3.5 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", TONE[it.tone])} aria-hidden>
                <it.icon className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-foreground">{it.title}</span>
                <span className="block text-[12.5px] text-muted-foreground">{it.detail}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-[13px] font-semibold text-primary">
                <span className="hidden sm:inline">{it.cta}</span>
                <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
