"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import { CalendarClock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { interviewApi } from "@/lib/api";
import { useInterviewsQuery } from "@/hooks/queries/useInterviewsQuery";
import { useInterviewSchedulesQuery } from "@/hooks/queries/useInterviewSchedulesQuery";
import { useDashboardInvalidation } from "@/hooks/useDashboardInvalidation";
import { usePracticeLimitsQuery } from "@/hooks/queries/usePracticeLimitsQuery";
import { cn, sumInterviewCreditsUsed } from "@/lib/utils";
import { filterInterviewsByType } from "@/lib/interview-kind";
import { RecentInterviewsList } from "@/components/dashboard/RecentInterviewsList";
import { PracticeSessionGateDialogs } from "@/components/upsell/PracticeSessionGateDialogs";
import { PracticeLockedGate } from "@/components/upsell/PracticeLockedGate";
import { usePracticeSessionGate } from "@/components/upsell/usePracticeSessionGate";
import { Mono } from "@/components/marketing-2026/primitives";
import { dash2026Scope } from "./ui";
import { ListHeader, PracticeHero } from "./PracticeHero";
import { InterviewCategoryPicker } from "./InterviewCategoryPicker";
import { useInterviewCategoriesQuery } from "@/hooks/queries/useInterviewCategoriesQuery";
import { visibleInterviewCategories } from "@/lib/interviewCategories";
import { BlockedState } from "@/components/b2b/states";
import { ScheduledInterviewList } from "@/components/b2b/student/ScheduledInterviewList";
import { visibleScheduleCount } from "@/components/b2b/student/scheduleDisplay";
import { aiRoundCards, allRoundOffered, institutePractice, selfPracticeOff, withPracticeAllowance } from "@/components/b2b/student/practiceDisplay";

const ITEMS_PER_PAGE = 10;
const ROUND_GRID_ID = "interview-rounds";

export function InterviewsHome() {
  const { user, isLoaded } = useUser();
  const { data: interviews = [], isLoading: interviewsLoading } = useInterviewsQuery();
  const { data: scheduled = [], isLoading: schedulesLoading } = useInterviewSchedulesQuery();
  const { invalidate } = useDashboardInvalidation();
  const [currentPage, setCurrentPage] = useState(1);
  const [listTab, setListTab] = useState<"history" | "scheduled">("history");
  const [videoUnavailableOpen, setVideoUnavailableOpen] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const { startPracticeSession, checkingSubscription, canUse, showTrialUpsell, entitlementsLoading, ...practiceGate } = usePracticeSessionGate();
  const { data: categoryCatalog } = useInterviewCategoriesQuery();
  const { data: practice } = usePracticeLimitsQuery();

  useEffect(() => {
    if (isLoaded && user) localStorage.setItem("clerk-user-id", user.id);
  }, [isLoaded, user]);

  const screening = useMemo(() => filterInterviewsByType(interviews, "screening"), [interviews]);
  const byDate = useMemo(() => [...screening].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)), [screening]);

  const handleConfirmDeleteInterview = async () => {
    if (!deleteConfirmId) return;
    setDeleteBusy(true);
    try {
      await interviewApi.deleteDraftOrActive(deleteConfirmId);
      toast.success("Interview deleted");
      setDeleteConfirmId(null);
      await invalidate(["interviews", "entitlements"]);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message || "Could not delete interview";
      toast.error(msg);
    } finally {
      setDeleteBusy(false);
    }
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (!isLoaded || ((interviewsLoading || schedulesLoading) && interviews.length === 0 && scheduled.length === 0)) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="text-center">
          <Loader2 className="mx-auto mb-4 h-12 w-12 animate-spin text-primary" />
          <p className="text-muted-foreground">Loading your interviews...</p>
        </div>
      </div>
    );
  }

  const completed = screening.filter((i) => i.status === "completed").length;
  const scored = byDate.filter((i) => i.report?.overallScore);
  const avg = scored.length ? Math.round(scored.reduce((n, i) => n + (i.report?.overallScore || 0), 0) / scored.length) : null;
  const credits = sumInterviewCreditsUsed(screening);
  const locked = !entitlementsLoading && !canUse("aiMockInterview");
  const lastScored = scored[0];
  const trend = scored.slice(0, 10).reverse().map((i) => Math.round(i.report!.overallScore));
  const pickCategory = (id: string) => startPracticeSession("ai", { path: `/dashboard/interviews/new?category=${id}` });
  // Institute workspace: only the rounds in the institute's plan, with what's left to practise.
  const institute = institutePractice(practice);
  const instituteRounds = institute ? withPracticeAllowance(aiRoundCards(visibleInterviewCategories(categoryCatalog), pickCategory), practice) : [];
  const roundGridShown = !locked && (institute ? instituteRounds.length : visibleInterviewCategories(categoryCatalog).length) > 0;
  // The all-in-one interview is off: "Start an interview" takes you to the rounds below, or to the
  // setup page (which explains why) when there are none to show.
  const startNew = () => {
    if (!allRoundOffered(categoryCatalog, practice) && roundGridShown) document.getElementById(ROUND_GRID_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
    else startPracticeSession("ai", { path: "/dashboard/interviews/new" });
  };
  const scheduledCount = visibleScheduleCount(scheduled);
  const scheduledSection = scheduledCount === 0 ? (
    <div className="px-5 py-14 text-center">
      <span className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary"><CalendarClock className="h-7 w-7" aria-hidden /></span>
      <h3 className="text-[17px] font-bold tracking-tight text-foreground">No scheduled interviews</h3>
      <p className="mx-auto mt-1.5 max-w-md text-[13.5px] text-muted-foreground">
        When your school schedules a round, the role, the window and a start button show up here. Same scoring as your own practice.
      </p>
    </div>
  ) : (
    <ScheduledInterviewList className="p-5 md:p-6" schedules={scheduled} timeZone={institute?.timezone} />
  );

  return (
    <div className={cn(dash2026Scope, "mx-auto w-full max-w-7xl space-y-5 lg:space-y-6")}>
      <PracticeHero
        eyebrow="AI INTERVIEW PRACTICE"
        title="Say it out loud."
        accent="Then read what to fix."
        description="A voice interviewer asks the questions that role and company really ask, follows up when you go vague, and scores every answer."
        startLabel="Start an interview"
        onStart={startNew}
        starting={checkingSubscription}
        links={[{ label: "Coding round", href: "/dashboard/coding-interviews" }, { label: "Peer interview", href: "/dashboard/peer-interviews" }]}
        last={lastScored ? {
          score: Math.round(lastScored.report!.overallScore),
          title: lastScored.metadata.role,
          meta: `${lastScored.metadata.targetCompany ? `${lastScored.metadata.targetCompany} · ` : ""}${new Date(lastScored.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`,
          href: `/dashboard/interviews/${lastScored.interviewId}/report`,
        } : null}
        trend={trend}
        emptyLast="No scored round yet. Your first report lands here, with the score and the answers that cost you points."
        stats={[
          ["Interviews", String(screening.length), "screening rounds"],
          ["Average score", avg != null ? String(avg) : "—", avg != null ? `${scored.length} scored, out of 100` : "after your first report"],
          ["Completed", String(completed), "finished with a report"],
          ["Credits used", String(credits), "from billed sessions"],
        ]}
      />

      {selfPracticeOff(practice) ? (
        <BlockedState
          tone="neutral"
          title="Self-practice is off"
          description="Your institute has switched off self-practice. Scheduled interviews still appear below."
        />
      ) : null}

      {locked ? null : (
        <InterviewCategoryPicker
          id={ROUND_GRID_ID}
          disabled={checkingSubscription}
          showAiRounds={!institute}
          extraRounds={instituteRounds}
          onPick={pickCategory}
        />
      )}

      {locked ? (
        <>
          <PracticeLockedGate type="ai" showTrialUpsell={showTrialUpsell} />
          {/* Scheduled interviews are set by the institute, so they show even without a personal plan. */}
          {scheduledCount > 0 ? (
            <section className="overflow-hidden rounded-[22px] border border-border bg-card">
              <ListHeader eyebrow="SCHEDULED FOR YOU" title={`${scheduledCount} scheduled by your institution.`} description="Start any time while the window is open. A saved resume is required." />
              {scheduledSection}
            </section>
          ) : null}
        </>
      ) : (
        <section className="overflow-hidden rounded-[22px] border border-border bg-card">
          <ListHeader
            eyebrow={listTab === "history" ? "YOUR ROUNDS" : "SCHEDULED FOR YOU"}
            title={listTab === "history"
              ? screening.length === 0 ? "Nothing here yet." : `${screening.length} round${screening.length === 1 ? "" : "s"}, newest first.`
              : scheduledCount === 0 ? "Nothing scheduled." : `${scheduledCount} scheduled by your institution.`}
            description={listTab === "history"
              ? "Scores, recordings and reports for every screening round."
              : "Start any time while the window is open. A saved resume is required."}
          >
            <div role="tablist" aria-label="Interview list sections" className="inline-flex w-fit gap-1 rounded-xl border border-border bg-background p-1">
              {([
                ["history", "History", screening.length],
                ["scheduled", "Scheduled", scheduledCount],
              ] as const).map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={listTab === id}
                  onClick={() => { setListTab(id); setCurrentPage(1); }}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-[13.5px] font-medium transition-colors",
                    listTab === id ? "bg-primary text-white shadow-[0_6px_16px_-8px_rgba(115,103,240,.8)]" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {id === "scheduled" ? <CalendarClock className="h-4 w-4" /> : null}
                  {label}
                  <Mono className={cn("text-[11px]", listTab === id ? "text-primary-foreground" : "text-muted-foreground")}>{count}</Mono>
                </button>
              ))}
            </div>
          </ListHeader>

          {listTab === "history" ? (
            <RecentInterviewsList
              interviews={screening}
              currentPage={currentPage}
              itemsPerPage={ITEMS_PER_PAGE}
              onPageChange={handlePageChange}
              onVideoUnavailable={() => setVideoUnavailableOpen(true)}
              onDelete={setDeleteConfirmId}
              emptyDescription={
                <>
                  Run your first round with a role and company in mind. When you want the full loop, add a{" "}
                  <Link href="/dashboard/peer-interviews" className="font-medium text-primary underline-offset-2 hover:underline">peer interview</Link>{" "}
                  or a{" "}
                  <Link href="/dashboard/coding-interviews" className="font-medium text-primary underline-offset-2 hover:underline">coding round</Link>.
                </>
              }
            />
          ) : (
            scheduledSection
          )}
        </section>
      )}

      <Dialog open={!!deleteConfirmId} onOpenChange={(open) => { if (!open) setDeleteConfirmId(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this interview?</DialogTitle>
            <DialogDescription>This removes the session and any recording stored for it from our systems. You cannot undo this.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => setDeleteConfirmId(null)} disabled={deleteBusy}>Cancel</Button>
            <Button type="button" variant="destructive" disabled={deleteBusy} onClick={() => void handleConfirmDeleteInterview()}>
              {deleteBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={videoUnavailableOpen} onOpenChange={setVideoUnavailableOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>No video available</DialogTitle>
            <DialogDescription>This interview does not have a recording, or the video could not be loaded. If you just finished the interview, try again in a few minutes.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" onClick={() => setVideoUnavailableOpen(false)}>OK</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <PracticeSessionGateDialogs {...practiceGate} />
    </div>
  );
}
