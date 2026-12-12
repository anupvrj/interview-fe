"use client";
import { clearNewResumeDraft } from "@/lib/resumeBuilderFlow";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, ArrowUpRight, CalendarClock, Loader2, Plus, X } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { readStoredRole } from "@/lib/roles";
import { cn, getInterviewCreditsUsed } from "@/lib/utils";
import { buildDashboardRecentSessions, type DashboardRecentSessionRow } from "@/lib/dashboard-recent-sessions";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { useInterviewsQuery } from "@/hooks/queries/useInterviewsQuery";
import { useSystemDesignSessionsQuery } from "@/hooks/queries/useSystemDesignSessionsQuery";
import { usePeerBookingsQuery } from "@/hooks/queries/usePeerBookingsQuery";
import { useInterviewSchedulesQuery } from "@/hooks/queries/useInterviewSchedulesQuery";
import { usePracticeLimitsQuery } from "@/hooks/queries/usePracticeLimitsQuery";
import { usePlatformFeatures } from "@/hooks/usePlatformFeatures";
import { useDashboardTheme } from "@/components/dashboard-theme";
import { dashboardChartPrimaryFill } from "@/lib/dashboard-stat-themes";
import { IxOptInNotice } from "@/components/ix-score/IxOptInNotice";
import { PracticeSessionGateDialogs } from "@/components/upsell/PracticeSessionGateDialogs";
import { usePracticeSessionGate } from "@/components/upsell/usePracticeSessionGate";
import { Emblem, Mono, type EmblemKind } from "@/components/marketing-2026/primitives";
import { InterviewCategoryPicker, type ExtraRoundCard } from "./InterviewCategoryPicker";
import { useInterviewCategoriesQuery } from "@/hooks/queries/useInterviewCategoriesQuery";
import { visibleInterviewCategories } from "@/lib/interviewCategories";
import { BlockedState } from "@/components/b2b/states";
import { ChartCard } from "@/components/b2b/ChartCard";
import { ScheduledInterviewList } from "@/components/b2b/student/ScheduledInterviewList";
import { visibleScheduleCount } from "@/components/b2b/student/scheduleDisplay";
import { aiRoundCards, allRoundOffered, institutePractice, selfPracticeOff, withPracticeAllowance, type RoundCard } from "@/components/b2b/student/practiceDisplay";
import type { InterviewTypeKey } from "@/lib/b2b/api";
import { dash2026Scope, EASE, Eyebrow, ScoreRing } from "./ui";

const ONBOARDING_BANNER_DISMISSED_KEY = "dashboard-onboarding-banner-dismissed";
const ROUND_GRID_ID = "interview-rounds";
const DAYS = 14;

const KIND_LABEL: Record<DashboardRecentSessionRow["kind"], string> = {
  screening: "AI interview",
  coding: "Coding round",
  systemDesign: "System design",
  peer: "Peer interview",
};

/**
 * Interview formats besides the AI rounds, shown in the same grid. Hidden per platform feature flags.
 * Their icons differ from the rounds' (Technical Screening has "code", Culture Fit "peers").
 */
const OTHER_ROUNDS: { href: string; featureKey: string; typeKey: InterviewTypeKey | null; emblem: EmblemKind; title: string; d: string; meta: string }[] = [
  { href: "/dashboard/coding-interviews/new", featureKey: "coding_practice", typeKey: "coding_practice", emblem: "layers", title: "Coding round", d: "Timed rounds on curated problem sets, then a voice discussion of your code.", meta: "60 MIN" },
  { href: "/dashboard/system-design/new", featureKey: "system_design", typeKey: "system_design", emblem: "whiteboard", title: "System design", d: "Whiteboard and a voice interviewer on one canvas.", meta: "60 MIN" },
  { href: "/dashboard/peer-interviews/book", featureKey: "peer_booking", typeKey: null, emblem: "calendar", title: "Peer interview", d: "Live mock sessions with verified interviewers.", meta: "LIVE · BOOK A SLOT" },
];

function greeting(d: Date) {
  const h = d.getHours();
  return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function CandidateHome() {
  const { theme } = useDashboardTheme();
  const reduce = useReducedMotion();
  const { user, isLoaded } = useUser();
  const router = useRouter();
  const roleCtx = useActiveRole();
  const profile = roleCtx?.profile ?? null;
  const roleReady = roleCtx?.ready ?? false;
  const { data: interviews = [], isLoading: interviewsLoading } = useInterviewsQuery();
  const { data: systemDesignSessions = [] } = useSystemDesignSessionsQuery();
  const { data: peerBookings = [] } = usePeerBookingsQuery();
  const { data: scheduledInterviews = [] } = useInterviewSchedulesQuery();
  const { data: practice } = usePracticeLimitsQuery();
  const { isNavHrefVisible } = usePlatformFeatures();
  const { startPracticeSession, checkingSubscription, ...practiceGate } = usePracticeSessionGate();
  const profileCompletion = profile?.profileCompletionPercentage ?? 0;

  /** null = not read yet (avoid flash); false = show banner; true = dismissed */
  const [bannerDismissed, setBannerDismissed] = useState<boolean | null>(null);

  const sessions = useMemo(
    () => buildDashboardRecentSessions({ interviews, systemDesignSessions, peerBookings }).sort((a, b) => +new Date(b.sortAt) - +new Date(a.sortAt)),
    [interviews, systemDesignSessions, peerBookings],
  );
  const { data: categoryCatalog } = useInterviewCategoriesQuery();
  // Every interview format in one grid: the all-in-one round (when it's on), the AI rounds, then the rest.
  // In the institute workspace the grid follows the institute's plan and shows what's left to practise.
  const institute = institutePractice(practice);
  const allRound = allRoundOffered(categoryCatalog, practice);
  const aiVisible = isNavHrefVisible("/dashboard/interviews/new", "ai_interview");
  const pickCategory = (id: string) => startPracticeSession("ai", { path: `/dashboard/interviews/new?category=${id}` });
  const roundCards: RoundCard[] = [
    ...(allRound && aiVisible
      ? [{ key: "all-round", typeKey: "all_round" as const, emblem: "voice" as const, title: "All-in-one round", description: "Screening, technical and behavioural questions in one session.", meta: "15–30 MIN", first: true, onClick: () => startPracticeSession("ai", { path: "/dashboard/interviews/new" }) }]
      : []),
    ...(institute && aiVisible ? aiRoundCards(visibleInterviewCategories(categoryCatalog), pickCategory) : []),
    ...OTHER_ROUNDS.filter((r) => isNavHrefVisible(r.href, r.featureKey)).map((r) => ({
      key: r.href, typeKey: r.typeKey, emblem: r.emblem, title: r.title, description: r.d, meta: r.meta, onClick: () => router.push(r.href),
    })),
  ];
  const extraRounds: ExtraRoundCard[] = withPracticeAllowance(roundCards, practice);
  // Personal workspace: the picker draws the AI rounds itself; institute: they're already in extraRounds.
  const showAiRounds = aiVisible && !institute;
  const showRoundGrid = (showAiRounds && visibleInterviewCategories(categoryCatalog).length > 0) || extraRounds.length > 0;
  const resumeVisible = isNavHrefVisible("/dashboard/resumes/new", "resume_builder");
  // With the all-in-one round off, "Start a mock interview" goes to the rounds instead of starting one.
  const startInterview = () => {
    if (allRound) startPracticeSession("ai", { path: "/dashboard/interviews/new" });
    else if (showRoundGrid) document.getElementById(ROUND_GRID_ID)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    else router.push("/dashboard/interviews/new");
  };

  // last 14 days, one row per day
  const daily = useMemo(() => {
    const now = new Date();
    const keys = Array.from({ length: DAYS }, (_, i) => {
      const d = new Date(now);
      d.setDate(now.getDate() - (DAYS - 1 - i));
      return d.toISOString().slice(0, 10);
    });
    const map = new Map(keys.map((day) => [day, { day, sessions: 0, scoreTotal: 0, scored: 0, credits: 0 }]));
    for (const inv of interviews) {
      const row = map.get(new Date(inv.createdAt).toISOString().slice(0, 10));
      if (!row) continue;
      row.sessions += 1;
      const s = inv.report?.overallScore;
      if (typeof s === "number" && Number.isFinite(s)) { row.scored += 1; row.scoreTotal += s; }
      const credits = getInterviewCreditsUsed(inv);
      if (credits != null) row.credits += credits;
    }
    return keys.map((day) => {
      const r = map.get(day)!;
      return {
        ...r,
        label: new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
        avgScore: r.scored ? Math.round(r.scoreTotal / r.scored) : null,
      };
    });
  }, [interviews]);

  const stats = useMemo(() => {
    const completed = interviews.filter((i) => i.status === "completed");
    const scored = completed.map((i) => i.report?.overallScore).filter((s): s is number => typeof s === "number");
    return {
      avg: scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null,
      completedPct: interviews.length ? Math.round((completed.length / interviews.length) * 100) : null,
      activeDays: daily.filter((d) => d.sessions > 0).length,
      credits: daily.reduce((n, d) => n + d.credits, 0),
    };
  }, [interviews, daily]);

  useEffect(() => {
    try {
      setBannerDismissed(sessionStorage.getItem(ONBOARDING_BANNER_DISMISSED_KEY) === "1");
    } catch {
      setBannerDismissed(false);
    }
  }, []);

  useEffect(() => {
    if (!roleReady || !user || !profile) return;
    if (readStoredRole(user.id) === "institution_admin" && profile.institutionId) {
      router.replace(`/dashboard/institute/${String(profile.institutionId)}`);
    }
  }, [roleReady, user, profile, router]);

  if (!isLoaded || !roleReady || (interviewsLoading && interviews.length === 0)) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="text-center">
          <Loader2 className="mx-auto mb-4 h-12 w-12 animate-spin text-primary" />
          <p className="text-muted-foreground">Loading your dashboard...</p>
        </div>
      </div>
    );
  }

  const rise = (delay: number) => ({
    initial: reduce ? false : { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { delay, duration: 0.55, ease: EASE },
  });
  const now = new Date();
  const first = user?.firstName || "there";
  const last = sessions[0];
  const lastHref = last?.reportHref ?? last?.continueHref ?? last?.detailsHref;
  const nextStep = !last
    ? "Your first round is two minutes away. Pick a format below and say your first answer out loud."
    : last.score != null
      ? `Your last round, ${last.title}, scored ${last.score}/100. Run it again while the feedback is fresh.`
      : `Your last round, ${last.title}, is waiting on its report. Open it, or start the next one.`;
  const chartFill = dashboardChartPrimaryFill[theme];
  const axis = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };
  const tooltip = {
    contentStyle: { borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", color: "hsl(var(--foreground))", fontSize: 12 },
    cursor: { fill: "hsl(var(--muted) / .5)" },
  };

  return (
    <div className={cn(dash2026Scope, "mx-auto w-full max-w-7xl space-y-5 lg:space-y-6")}>
      {/* ── Hero: the greeting, the next step, and the last round at a glance */}
      <section className="relative overflow-hidden rounded-[22px] border border-border bg-card">
        <div aria-hidden className="bg-blueprint mask-fade pointer-events-none absolute inset-0 opacity-70" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(40%_60%_at_15%_10%,rgba(115,103,240,.14),transparent_70%),radial-gradient(35%_55%_at_90%_20%,rgba(31,143,255,.10),transparent_70%)]" />
        <div className="relative grid gap-8 p-6 md:p-9 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
          <div>
            <motion.div {...rise(0)}>
              <Eyebrow>{now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" }).toUpperCase()}</Eyebrow>
            </motion.div>
            <motion.h1 {...rise(0.08)} className="text-balance mt-5 text-[34px] font-black leading-[1.02] tracking-[-0.05em] text-foreground sm:text-[44px] xl:text-[52px]">
              {greeting(now)},{" "}
              <span className="bg-gradient-to-r from-[#7367F0] to-[#1F8FFF] bg-clip-text text-transparent">{first}.</span>
            </motion.h1>
            <motion.p {...rise(0.18)} className="text-balance mt-4 max-w-[58ch] text-[15.5px] leading-relaxed text-muted-foreground md:text-[17px]">
              {nextStep}
            </motion.p>
            <motion.div {...rise(0.28)} className="mt-6 flex flex-wrap gap-3">
              <Button
                type="button"
                disabled={checkingSubscription}
                onClick={startInterview}
                className="h-11 rounded-xl px-5 text-[14.5px] shadow-[0_10px_30px_-10px_rgba(115,103,240,.7)] hover:bg-primary/90"
              >
                {checkingSubscription ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Start a mock interview
              </Button>
              {resumeVisible ? (
                <Button asChild variant="outline" className="h-11 rounded-xl px-5 text-[14.5px]">
                  <Link href="/dashboard/resumes/new" onClick={clearNewResumeDraft}>Design Resume <ArrowUpRight className="h-4 w-4" /></Link>
                </Button>
              ) : null}
            </motion.div>
          </div>

          {/* last round card */}
          <motion.div {...rise(0.32)} className="rounded-2xl border border-border bg-background/70 p-5 shadow-[0_24px_50px_-30px_rgba(47,43,61,.45)] backdrop-blur">
            <Mono className="text-[11px] text-muted-foreground">LAST ROUND</Mono>
            {last ? (
              <div className="mt-3 flex items-center gap-4">
                {last.score != null ? (
                  <ScoreRing score={Math.round(last.score)} />
                ) : (
                  <div className="grid size-[112px] shrink-0 place-items-center rounded-full border-2 border-dashed border-border text-center">
                    <Mono className="text-[10.5px] text-muted-foreground">REPORT<br />PENDING</Mono>
                  </div>
                )}
                <div className="min-w-0">
                  <Mono className="text-[10.5px] text-primary">{KIND_LABEL[last.kind].toUpperCase()}</Mono>
                  <p className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug text-foreground">{last.title}</p>
                  <p className="mt-1 text-[12.5px] text-muted-foreground">
                    {new Date(last.sortAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  </p>
                  {lastHref && (
                    <Link href={lastHref} className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline">
                      {last.reportHref ? "Read the report" : "Open"} <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-3 flex items-center gap-4">
                <Emblem kind="spark" tone={theme === "dark" ? "dark" : "light"} />
                <p className="text-[13.5px] leading-snug text-muted-foreground">No rounds yet. Your first score shows up here the moment it&apos;s ready.</p>
              </div>
            )}
          </motion.div>
        </div>

        {/* stats strip */}
        <motion.div {...rise(0.4)} className="relative grid grid-cols-2 divide-border border-t border-border md:grid-cols-4 md:divide-x [&>*:nth-child(-n+2)]:max-md:border-b [&>*:nth-child(odd)]:max-md:border-r">
          {[
            ["Rounds taken", String(sessions.length), "all formats"],
            ["Average score", stats.avg != null ? `${stats.avg}` : "—", stats.avg != null ? "AI interviews, out of 100" : "after your first report"],
            ["Active days", `${stats.activeDays}/${DAYS}`, "last two weeks"],
            ["Completed", stats.completedPct != null ? `${stats.completedPct}%` : "—", "rounds you finished"],
          ].map(([k, v, d]) => (
            <div key={k} className="border-border px-5 py-4 md:px-6">
              <p className="text-[12.5px] text-muted-foreground">{k}</p>
              <Mono className="mt-1 block text-[24px] tracking-tight text-foreground">{v}</Mono>
              <p className="text-[11.5px] text-muted-foreground">{d}</p>
            </div>
          ))}
        </motion.div>
      </section>

      <IxOptInNotice />

      {selfPracticeOff(practice) ? (
        <BlockedState
          tone="neutral"
          title="Self-practice is off"
          description="Your institute has switched off self-practice. Scheduled interviews still appear below."
        />
      ) : null}

      {/* ── Scheduled by an institution */}
      {visibleScheduleCount(scheduledInterviews) > 0 && (
        <section className="rounded-[18px] border border-amber-300/60 bg-card p-5 dark:border-amber-500/30 md:p-6">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300"><CalendarClock className="h-5 w-5" aria-hidden /></span>
            <div>
              <h2 className="text-[18px] font-bold tracking-tight text-foreground">Scheduled interviews</h2>
              <p className="mt-0.5 text-[13.5px] text-muted-foreground">
                Your institution scheduled these for you. Start any time while the window is open. A saved resume is required.
              </p>
            </div>
          </div>
          <ScheduledInterviewList className="mt-4" schedules={scheduledInterviews} timeZone={institute?.timezone} buttonClassName="bg-amber-600 hover:bg-amber-700" />
        </section>
      )}

      {/* ── Profile nudge */}
      {profileCompletion < 100 && bannerDismissed === false && (
        <div className="flex items-center gap-4 rounded-[18px] border border-border bg-card px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="text-[14px] text-foreground">
              <b className="font-semibold">Your profile is {profileCompletion}% done.</b>{" "}
              <span className="text-muted-foreground">The rest helps every round ask about your real work.</span>
            </p>
            <div className="mt-2 h-1.5 max-w-sm overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-gradient-to-r from-[#7367F0] to-[#1F8FFF]" style={{ width: `${profileCompletion}%` }} />
            </div>
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0 rounded-lg"><Link href="/dashboard/profile">Finish profile</Link></Button>
          <button
            type="button"
            aria-label="Dismiss reminder"
            className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            onClick={() => {
              try { sessionStorage.setItem(ONBOARDING_BANNER_DISMISSED_KEY, "1"); } catch { /* ignore */ }
              setBannerDismissed(true);
            }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ── Every interview format: the AI rounds first, then coding, system design and peer */}
      {aiVisible || extraRounds.length ? (
        <InterviewCategoryPicker
          id={ROUND_GRID_ID}
          layout="rows-of-4"
          showAiRounds={showAiRounds}
          disabled={checkingSubscription}
          extraRounds={extraRounds}
          onPick={pickCategory}
        />
      ) : null}

      {/* ── Last 14 days: one measure per chart */}
      <section className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <ChartCard
          eyebrow={`Last ${DAYS} days`}
          title="AI interview sessions"
          height={220}
          actions={<Mono className="text-[13px] text-muted-foreground">{daily.reduce((n, d) => n + d.sessions, 0)} total</Mono>}
          summary={sessionsChartSummary(daily)}
          table={{ headers: ["Day", "Sessions"], rows: daily.map((d) => [d.label, d.sessions]) }}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={daily} margin={{ top: 4, right: 4, left: -24, bottom: 0 }} barCategoryGap="28%">
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
              <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
              <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
              <Tooltip {...tooltip} formatter={(v: number) => [v, "Sessions"]} />
              <Bar dataKey="sessions" name="Sessions" fill={chartFill} radius={[4, 4, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard
          eyebrow={`Last ${DAYS} days`}
          title="Average score"
          height={220}
          actions={<Mono className="text-[13px] text-muted-foreground">out of 100</Mono>}
          summary={scoreChartSummary(daily)}
          table={{ headers: ["Day", "Average score"], rows: daily.filter((d) => d.avgScore != null).map((d) => [d.label, `${d.avgScore} / 100`]) }}
          footer={
            <p className="mt-2 text-[12px] text-muted-foreground">
              {stats.credits > 0 ? <>Credits used in this window: <Mono className="text-foreground">{stats.credits}</Mono></> : "Days without a scored round are skipped."}
            </p>
          }
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={daily} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
              <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
              <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={axis} tickLine={false} axisLine={false} />
              <Tooltip {...tooltip} cursor={{ stroke: "hsl(var(--border))" }} formatter={(v: number) => [`${v}/100`, "Average score"]} />
              <Line type="monotone" dataKey="avgScore" name="Average score" stroke="#1F8FFF" strokeWidth={2} connectNulls dot={{ r: 4, strokeWidth: 2, fill: "hsl(var(--card))" }} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </section>

      <PracticeSessionGateDialogs {...practiceGate} />
    </div>
  );
}

type DailyPoint = { label: string; sessions: number; avgScore: number | null };

/** Text alternative for the sessions bar chart. */
export function sessionsChartSummary(daily: DailyPoint[]): string {
  const total = daily.reduce((n, d) => n + d.sessions, 0);
  if (!total) return `Bar chart: no AI interview sessions in the last ${daily.length} days.`;
  const busiest = daily.reduce((a, b) => (b.sessions > a.sessions ? b : a));
  const active = daily.filter((d) => d.sessions > 0).length;
  return `Bar chart: ${total} AI interview ${total === 1 ? "session" : "sessions"} on ${active} of the last ${daily.length} days; most on ${busiest.label} (${busiest.sessions}).`;
}

/** Text alternative for the average-score line chart. */
export function scoreChartSummary(daily: DailyPoint[]): string {
  const scored = daily.filter((d) => d.avgScore != null) as (DailyPoint & { avgScore: number })[];
  if (!scored.length) return `Line chart: no scored rounds in the last ${daily.length} days.`;
  if (scored.length === 1) return `Line chart: one scored day, ${scored[0].label}, average ${scored[0].avgScore} out of 100.`;
  const first = scored[0];
  const last = scored[scored.length - 1];
  return `Line chart of average score out of 100 on ${scored.length} days: ${first.avgScore} on ${first.label}, ${last.avgScore} on ${last.label}; lowest ${Math.min(...scored.map((d) => d.avgScore))}, highest ${Math.max(...scored.map((d) => d.avgScore))}.`;
}
