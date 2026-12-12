"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, Suspense } from "react";
import { useUser } from "@clerk/nextjs";
import { useRouter, useSearchParams } from "next/navigation";
import { atsGuestApi, isATSReportV3, resumeApi, userApi, type AtsHistoryEntry } from "@/lib/api";
import { applyPersistedJobMatchScore } from "@/lib/atsReportNormalize";
import { insightsFromAtsReport } from "@/lib/ats-insights";
import { useEntitlements } from "@/hooks/useEntitlements";
import { useResumeAnalysisConfig } from "@/hooks/useResumeAnalysisConfig";
import { TrialUpsellDialog } from "@/components/upsell/TrialUpsellDialog";
import { UpgradeUpsellDialog } from "@/components/upsell/UpgradeUpsellDialog";
import { useUpsellState } from "@/components/upsell/useUpsellState";
import { TEMPLATES_CATALOG } from "@/configs/resume-templates/templates-catalog";
import {
  ATS_RESUME_TEMPLATE_ID,
  applyGuestATSTemplate,
  attachPendingPDF,
  clearPendingATSUpload,
  forgetGuestATSCheck,
  loadGuestATSToken,
  loadPendingATSUpload,
  rerunATSAnalysis,
  runATSAnalysis,
} from "@/lib/atsCheckFlow";
import { ATSReportWorkspace } from "@/components/ats-checker/ATSReportWorkspace";
import { ATSProcessingView, ATS_IMPROVE_STEPS } from "@/components/ats-checker/ATSProcessingView";
import { ATSDashboardUploadView } from "@/components/ats-checker/ATSDashboardUploadView";
import { ATSImproveTemplatePicker } from "@/components/ats-checker/ATSImproveTemplatePicker";
import { renderPdfPages, snapshotPdfFirstPage, type PdfPage, type PdfSnapshot } from "@/lib/pdf-snapshot";
import type { ScanFacts } from "@/lib/atsScanFacts";
import { UNFINISHED_CHECK_MESSAGE, type ATSCheckResult, type ATSIssue, type ATSReportV3 } from "@/types/atsReport";
import { isAxiosError } from "axios";
import { forgetGuestCheck, rememberGuestCheck } from "@/lib/atsGuestState";
import { scoreBucket, track } from "@/lib/analytics/productEvents";
import { resumeRefusalFrom, useResumePolicyGuard } from "@/components/b2b/student/ResumePolicyGuard";
import { ResumeFeatureOffNotice } from "@/components/b2b/student/ResumePolicyNotice";

/** A claim that failed for a reason other than "expired" (network, deploy) is tried again. */
const CLAIM_ATTEMPTS = 3;

type Step = "opening" | "upload" | "processing" | "results" | "improving" | "template";

export default function DashboardATSCheckerPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      }
    >
      <DashboardATSCheckerContent />
    </Suspense>
  );
}

function DashboardATSCheckerContent() {
  const { user, isLoaded } = useUser();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryResumeId = searchParams.get("resumeId");

  const [step, setStep] = useState<Step>(() => (loadGuestATSToken() ? "opening" : "upload"));
  const [uploading, setUploading] = useState(false);
  const [rerunning, setRerunning] = useState(false);
  const [processingStep, setProcessingStep] = useState(0);
  const [report, setReport] = useState<ATSReportV3 | null>(null);
  const { applyToReport } = useResumeAnalysisConfig();
  // Checks Super Admin switched off are hidden, even in a report saved before the switch.
  const shownReport = useMemo(() => (report ? applyToReport(report) : null), [report, applyToReport]);
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [jobDescription, setJobDescription] = useState("");
  const [fileName, setFileName] = useState<string | undefined>();
  const [resumeTitle, setResumeTitle] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  /** The claim keeps failing (not expired): their check is still safe, they can try again. */
  const [claimFailed, setClaimFailed] = useState(false);
  const [claimSlow, setClaimSlow] = useState(false);
  const booted = useRef(false);
  const [improving, setImproving] = useState(false);
  const [improveStep, setImproveStep] = useState(0);
  const [currentTemplateId, setCurrentTemplateId] = useState<string | undefined>();
  const [snapshot, setSnapshot] = useState<PdfSnapshot | null>(null);
  const [facts, setFacts] = useState<ScanFacts | null>(null);
  /** The PDF they just uploaded, as they designed it; a reloaded report shows our rebuild. */
  const [originalPdf, setOriginalPdf] = useState<PdfPage[] | null>(null);
  /** Designs closest to the uploaded resume (for the template step), saved with the resume. */
  const [designMatch, setDesignMatch] = useState<{ order: string[]; closest: string | null } | null>(null);
  /** Past full checks of this resume (progress card); reloaded after each check. */
  const [history, setHistory] = useState<AtsHistoryEntry[]>([]);
  useEffect(() => {
    if (!resumeId || step !== "results") return;
    let cancelled = false;
    void resumeApi.getATSHistory(resumeId).then((h) => !cancelled && setHistory(h), () => {});
    return () => {
      cancelled = true;
    };
  }, [resumeId, step, report]);
  const [templateSource, setTemplateSource] = useState<"improve" | "report">("improve");
  const [trialUpsellOpen, setTrialUpsellOpen] = useState(false);
  const [upgradeUpsellOpen, setUpgradeUpsellOpen] = useState(false);
  const { canUse } = useEntitlements();
  const { needsTrial, getUpgradeTarget, data: entitlements } = useUpsellState();
  // Until the plan has loaded, no lock: the server decides.
  const globalOptimizerEnabled = !entitlements || canUse("oneClickResumeOptimizer");
  const upgradeTarget = getUpgradeTarget("oneClickResumeOptimizer");
  // Institute workspace: the institute decides; no trial or upgrade offers.
  const resumePolicy = useResumePolicyGuard();

  const loadExistingReport = useCallback(async (id: string) => {
    try {
      const resume = await resumeApi.get(id);
      if (resume.atsFeedback && isATSReportV3(resume.atsFeedback)) {
        setReport(
          applyPersistedJobMatchScore(
            resume.atsFeedback,
            resume.jobMatchScore,
          ),
        );
        setResumeId(id);
        setResumeTitle(resume.title);
        setCurrentTemplateId(resume.templateId);
        setDesignMatch(resume.atsScoringContext?.designMatch ?? null);
        setJobDescription(resume.atsScoringContext?.lastJobDescription || "");
        setStep("results");
      } else {
        setStep("upload");
      }
    } catch {
      setStep("upload");
    }
  }, []);

  const executeAnalysis = useCallback(
    async (file: File, jd: string) => {
      if (!user) return;

      setError(null);
      setUploading(true);
      setStep("processing");
      setProcessingStep(0);
      setFileName(file.name);
      setJobDescription(jd);
      setSnapshot(null);
      setFacts(null);
      setOriginalPdf(null);
      void snapshotPdfFirstPage(file).then(setSnapshot);
      void renderPdfPages(file).then(setOriginalPdf);
      const startedAt = Date.now();
      track("ats_resume_uploaded", { signed_in: true, size_kb: Math.round(file.size / 1024), has_jd: Boolean(jd.trim()) });

      try {
        const result = await runATSAnalysis(
          user.id,
          file,
          jd,
          setProcessingStep,
          setFacts,
        );
        void clearPendingATSUpload();
        track("ats_analysis_completed", {
          signed_in: true,
          score_bucket: scoreBucket(result.report.score),
          duration_ms: Date.now() - startedAt,
          reused: Date.now() - startedAt < 4000,
        });
        setReport(result.report);
        setResumeId(result.resumeId);
        setResumeTitle(file.name.replace(/\.pdf$/i, ""));
        // The design closest to their PDF, for the template step. Runs in the background (free reading,
        // one small AI call only when unsure) and is saved, since the PDF itself isn't kept.
        setDesignMatch(null);
        void (async () => {
          try {
            const [{ findClosestDesigns }, templates] = await Promise.all([import("@/lib/resume-style/closestDesign"), resumeApi.getSelectableTemplates()]);
            const match = await findClosestDesigns(file, templates.map((t) => t.id));
            const saved = { order: match.order.slice(0, 60), closest: match.closest };
            setDesignMatch(saved);
            track("resume_design_matched", { matched: Boolean(match.closest), used_ai: match.usedAi, template_id: match.closest ?? "none" });
            await resumeApi.update(result.resumeId, { atsScoringContext: { designMatch: saved } as never });
          } catch {
            /* the template step still works, just without the match */
          }
        })();
        setCurrentTemplateId(ATS_RESUME_TEMPLATE_ID);
        setStep("results");
        router.replace(`/dashboard/ats-checker?resumeId=${result.resumeId}`, {
          scroll: false,
        });
      } catch (err: unknown) {
        const message =
          resumeRefusalFrom(err)?.message ?? (err instanceof Error ? err.message : "Failed to process resume.");
        const status = isAxiosError(err) ? err.response?.status : undefined;
        track("ats_analysis_failed", {
          signed_in: true,
          reason: status === undefined ? (isAxiosError(err) ? "network" : "unknown") : status >= 500 ? "server" : "rejected",
        });
        void clearPendingATSUpload();
        setError(message);
        setStep("upload");
        setResumeId(null);
      } finally {
        setUploading(false);
      }
    },
    [user, router],
  );

  const claimGuestCheck = useCallback(
    async (token: string) => {
      // Already checked: nothing is being analysed, so no scan screen, just the way to the editor.
      setStep("opening");
      setClaimFailed(false);
      setClaimSlow(false);
      // Putting in the AI rewrite and scoring it takes a while; say so instead of spinning.
      const slow = window.setTimeout(() => setClaimSlow(true), 3000);
      const startedAt = Date.now();
      try {
        for (let attempt = 1; ; attempt++) {
          try {
            const { resumeId: claimedId, improved } = await atsGuestApi.claim(token);
            track("ats_claim_completed", { duration_ms: Date.now() - startedAt, improved: Boolean(improved), attempts: attempt });
            void userApi.sendWelcomeSignup("candidate").catch(() => {});
            await attachPendingPDF(claimedId);
            await applyGuestATSTemplate(claimedId);
            await forgetGuestATSCheck();
            router.replace(`/dashboard/resumes/${claimedId}/edit?view=ats`);
            return;
          } catch (err) {
            const expired = isAxiosError(err) && err.response?.status === 404;
            if (expired) {
              track("ats_claim_failed", { reason: "expired" });
              break;
            }
            // Still being put together from before a refresh: keep waiting, it isn't a failure.
            const busy = isAxiosError(err) && err.response?.status === 409 && Date.now() - startedAt < 180_000;
            if (attempt >= CLAIM_ATTEMPTS && !busy) {
              track("ats_claim_failed", { reason: "error" });
              // Keep the token and the PDF: "Try again" (or a refresh) picks up from here.
              setClaimFailed(true);
              return;
            }
            await new Promise((r) => setTimeout(r, 1500 * Math.min(attempt, 3)));
          }
        }
        // Expired: the PDF, when we still have it, is simply checked again. No re-upload.
        const pending = await loadPendingATSUpload();
        // The expired check is gone; its PDF stays until the new check is done.
        forgetGuestCheck();
        if (pending) {
          void executeAnalysis(pending.file, pending.jobDescription);
        } else {
          setError("Your earlier check has expired. Please upload your resume again.");
          setStep("upload");
        }
      } finally {
        window.clearTimeout(slow);
      }
    },
    [router, executeAnalysis],
  );

  useEffect(() => {
    if (isLoaded && user) track("ats_checker_opened", { surface: "dashboard", signed_in: true });
  }, [isLoaded, user]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!user) {
      router.replace(
        `/sign-in?redirect_url=${encodeURIComponent("/dashboard/ats-checker")}`,
      );
      return;
    }
    // Institute workspace: wait for the plan; without the ATS check nothing is loaded, run or claimed.
    if (!resumePolicy.ready || resumePolicy.featureOff.atsCheck) return;

    if (queryResumeId) {
      loadExistingReport(queryResumeId);
      return;
    }

    // Once per visit: a second run (strict mode, a re-render) would claim or analyse twice.
    if (booted.current) return;
    booted.current = true;

    // Signed up for the report of a check they just ran: it's ready, no second wait. From an
    // in-app browser the check arrives in the link (?check=), since storage didn't come along.
    const linkToken = searchParams.get("check");
    if (linkToken && /^[A-Za-z0-9_-]{20,100}$/.test(linkToken) && !loadGuestATSToken()) {
      rememberGuestCheck(linkToken);
    }
    if (linkToken) router.replace("/dashboard/ats-checker", { scroll: false });
    const guestToken = loadGuestATSToken();
    if (guestToken) {
      void claimGuestCheck(guestToken);
      return;
    }

    // A PDF handed over from the public page, or one whose scan a refresh interrupted.
    void loadPendingATSUpload().then((pending) => {
      if (pending) void executeAnalysis(pending.file, pending.jobDescription);
    });
  }, [
    isLoaded,
    user,
    router,
    queryResumeId,
    loadExistingReport,
    executeAnalysis,
    claimGuestCheck,
    resumePolicy.ready,
    resumePolicy.featureOff.atsCheck,
  ]);

  const handleStartAnalysis = async (file: File, jd: string) => {
    await executeAnalysis(file, jd);
  };

  const handleRerun = async () => {
    if (!resumeId || rerunning) return;
    setRerunning(true);
    setError(null);
    setStep("processing");
    setProcessingStep(0);

    const stepTimer = window.setInterval(() => {
      setProcessingStep((s) => Math.min(s + 1, 3));
    }, 900);

    try {
      const updated = await rerunATSAnalysis(resumeId, jobDescription.trim() || undefined);
      track("ats_score_recalculated", { surface: "dashboard", score_bucket: scoreBucket(updated.score), delta: report ? updated.score - report.score : 0 });
      setReport(updated);
      setProcessingStep(3);
      setStep("results");
    } catch (err: unknown) {
      const message =
        resumeRefusalFrom(err)?.message ?? (err instanceof Error ? err.message : "Failed to re-run ATS check.");
      setError(message);
      setStep("results");
    } finally {
      window.clearInterval(stepTimer);
      setRerunning(false);
    }
  };

  const handleImproveScore = async () => {
    if (!resumeId || improving) return;

    const showUpsell = () => {
      if (needsTrial) {
        setTrialUpsellOpen(true);
      } else {
        setUpgradeUpsellOpen(true);
      }
    };
    if (!globalOptimizerEnabled) {
      showUpsell();
      return;
    }

    setImproving(true);
    setTemplateSource("improve");
    setError(null);
    setStep("improving");
    setImproveStep(0);

    const stepTimer = window.setInterval(() => {
      setImproveStep((s) => Math.min(s + 1, ATS_IMPROVE_STEPS.length - 1));
    }, 3500);

    try {
      const jdForOptimize =
        jobDescription.trim().length > 50 ? jobDescription.trim() : undefined;
      const updated = await resumeApi.improveFromATS(resumeId, {
        jobDescription: jdForOptimize,
        matchInsights: report ? insightsFromAtsReport(report) : undefined,
      });
      setCurrentTemplateId(updated.templateId);
      // The words changed, so their original PDF no longer matches the findings.
      setOriginalPdf(null);
      if (updated.atsFeedback && isATSReportV3(updated.atsFeedback)) {
        setReport(
          applyPersistedJobMatchScore(
            updated.atsFeedback,
            updated.jobMatchScore,
          ),
        );
      }
      setImproveStep(ATS_IMPROVE_STEPS.length - 1);
      setStep("template");
    } catch (err: unknown) {
      setStep("results");
      const res = (err as { response?: { status?: number; data?: { upgradePlan?: string } } }).response;
      if (res?.status === 403 && res.data?.upgradePlan && !resumePolicy.institute) {
        showUpsell();
        return;
      }
      const message =
        resumeRefusalFrom(err)?.message ?? (err instanceof Error ? err.message : "Failed to improve resume.");
      setError(message);
    } finally {
      window.clearInterval(stepTimer);
      setImproving(false);
    }
  };

  const handleIgnoreIssue = async (check: ATSCheckResult, issue: ATSIssue) => {
    if (!resumeId) return;
    const updated = await resumeApi.ignoreATSIssue(resumeId, { checkId: check.id, issue });
    if (updated.atsFeedback && isATSReportV3(updated.atsFeedback)) {
      setReport(applyPersistedJobMatchScore(updated.atsFeedback, updated.jobMatchScore));
    }
  };

  const handleRestoreSetAside = async () => {
    if (!resumeId) return;
    const updated = await resumeApi.restoreIgnoredATSIssues(resumeId);
    if (updated.atsFeedback && isATSReportV3(updated.atsFeedback)) {
      setReport(applyPersistedJobMatchScore(updated.atsFeedback, updated.jobMatchScore));
    }
  };

  const handleChooseTemplate = async () => {
    if (!resumeId) return;
    try {
      const resume = await resumeApi.get(resumeId);
      setCurrentTemplateId(resume.templateId);
    } catch {
      /* the picker still works without a current template */
    }
    setTemplateSource("report");
    setStep("template");
  };

  const handleTemplateComplete = (templateId?: string) => {
    if (!resumeId) return;
    router.push(
      `/dashboard/resumes/${resumeId}/edit?view=ats${templateSource === "improve" ? "&improved=1" : ""}${
        templateId ? `&template=${encodeURIComponent(templateId)}` : ""
      }`,
    );
  };

  const handleRunJobMatch = async (jd: string) => {
    if (!resumeId || rerunning) return;

    setRerunning(true);
    setError(null);
    setJobDescription(jd);
    setStep("processing");
    setProcessingStep(0);

    const stepTimer = window.setInterval(() => {
      setProcessingStep((s) => Math.min(s + 1, 3));
    }, 900);

    try {
      const updated = await rerunATSAnalysis(resumeId, jd);
      setReport(updated);
      setProcessingStep(3);
      setStep("results");
    } catch (err: unknown) {
      const message =
        resumeRefusalFrom(err)?.message ?? (err instanceof Error ? err.message : "Failed to run Job Match analysis.");
      setError(message);
      setStep("results");
      throw err instanceof Error ? err : new Error(message);
    } finally {
      window.clearInterval(stepTimer);
      setRerunning(false);
    }
  };

  const handleCheckAnother = () => {
    setOriginalPdf(null);
    setStep("upload");
    setReport(null);
    setResumeId(null);
    setJobDescription("");
    setFileName(undefined);
    setError(null);
    router.replace("/dashboard/ats-checker", { scroll: false });
  };

  if (!isLoaded || !user || !resumePolicy.ready) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  // Institute plan without the ATS check: no upload, report, re-run or claim here.
  if (resumePolicy.featureOff.atsCheck) {
    return <ResumeFeatureOffNotice feature="atsCheck" className="mx-auto mt-6 max-w-2xl" />;
  }

  return (
    <div className="mx-auto w-full max-w-7xl">
      {step === "upload" && (
        <ATSDashboardUploadView
          onStart={handleStartAnalysis}
          uploading={uploading}
          error={error}
        />
      )}

      {step === "opening" && !claimFailed && (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-[15px] font-semibold text-foreground">Opening your resume…</p>
          {claimSlow && (
            <p className="max-w-sm text-[14px] text-muted-foreground">
              Putting the improvements into your resume. Almost there.
            </p>
          )}
        </div>
      )}

      {step === "opening" && claimFailed && (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
          <p className="text-[17px] font-semibold text-foreground">We couldn&apos;t open your report just now</p>
          <p className="max-w-sm text-[14px] text-muted-foreground">
            Your check is saved. Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => {
              const token = loadGuestATSToken();
              if (token) void claimGuestCheck(token);
              else setStep("upload");
            }}
            className="h-11 rounded-xl bg-primary px-5 text-[14px] font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Try again
          </button>
        </div>
      )}

      {step === "processing" && (
        <ATSProcessingView currentStep={processingStep} fileName={fileName} snapshot={snapshot} facts={facts} />
      )}

      {step === "improving" && (
        <ATSProcessingView
          currentStep={improveStep}
          steps={ATS_IMPROVE_STEPS}
          headerLabel="Improving your resume"
        />
      )}

      {step === "template" && resumeId && (
        <ATSImproveTemplatePicker
          resumeId={resumeId}
          currentTemplateId={currentTemplateId}
          designMatch={designMatch}
          source={templateSource}
          onComplete={handleTemplateComplete}
        />
      )}

      {step === "results" && report && resumeId && (
        <ATSReportWorkspace
          report={shownReport ?? report}
          resumeId={resumeId}
          resumeTitle={resumeTitle}
          templateName={TEMPLATES_CATALOG.find((t) => t.id === currentTemplateId)?.name}
          error={error ?? (report.analysisIncomplete ? UNFINISHED_CHECK_MESSAGE : null)}
          improveUnlocked={globalOptimizerEnabled}
          improving={improving}
          rerunning={rerunning}
          onImprove={() => void handleImproveScore()}
          onChooseTemplate={() => void handleChooseTemplate()}
          onIgnoreIssue={handleIgnoreIssue}
          onRestoreSetAside={handleRestoreSetAside}
          originalPdf={originalPdf}
          history={history}
          onRerun={() => void handleRerun()}
          onCheckAnother={handleCheckAnother}
          onRunJobMatch={handleRunJobMatch}
          initialJobDescription={jobDescription}
        />
      )}

      <TrialUpsellDialog
        open={trialUpsellOpen && !resumePolicy.institute}
        onOpenChange={setTrialUpsellOpen}
        variant="feature_locked"
        hasPurchasedTrial={
          entitlements ? !entitlements.canPurchaseTrial : false
        }
      />
      <UpgradeUpsellDialog
        open={upgradeUpsellOpen && !resumePolicy.institute}
        onOpenChange={setUpgradeUpsellOpen}
        title="One-click optimizer"
        description="Apply AI fixes to your entire resume in one click. Included in trial and paid plans."
        targetPlan={upgradeTarget?.plan ?? "general_pass"}
      />
    </div>
  );
}
