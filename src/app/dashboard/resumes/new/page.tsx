"use client";

import { track } from "@/lib/analytics/productEvents";
import {
  PROFILE_UPDATED_EVENT,
  RESUME_BUILDER_FLOW_PATH,
  builderFlowSkipsOnboarding,
  claimBuildJob,
  clearNewResumeDraft,
  clearPendingBuildJob,
  markResumeBuilderFlowBuilt,
  readNewResumeDraft,
  readPendingBuildJob,
  saveNewResumeDraft,
  savePendingBuildJob,
} from "@/lib/resumeBuilderFlow";
import { useEffect, useRef, useState } from "react";
import { useAuth, useUser } from "@clerk/nextjs";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { userApi, ResumeTemplate, resumeApi, type Resume } from "@/lib/api";
import { useDashboardInvalidation } from "@/hooks/useDashboardInvalidation";
import { useDropzone } from "react-dropzone";
import { Button } from "@/components/ui/button";
import { safeAppRedirectPath } from "@/lib/post-sign-in-redirect";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ArrowLeft,
  Loader2,
  CheckCircle,
  ArrowRight,
  SkipForward,
  AlertCircle,
  FileText,
  X,
  Linkedin,
  Mic,
} from "lucide-react";
import {
  buildResumeWithMeta,
  LIVE_BUILD_STEPS,
  liveBuildStepIndex,
  buildSectionOrderForExtractedContent,
  getResumeProcessingMessages,
  mapExtractedSectionsToContent,
  normalizeResumeImportContent,
  type BuildResumeImportPayload,
} from "@/lib/resume-data-import";
import { TemplatePreview } from "@/components/TemplatePreview";
import Image from "next/image";
import { dash2026Scope, Eyebrow } from "@/components/dashboard-2026/ui";
import { ResumeBuilderLinkedInForm } from "@/components/resume-builder/ResumeBuilderLinkedInForm";
import { ResumeBuilderPdfDropzone } from "@/components/resume-builder/ResumeBuilderPdfDropzone";
import { ResumeBuilderProcessingView } from "@/components/resume-builder/ResumeBuilderProcessingView";
import { ResumeBuilderChatPanel } from "@/components/resume-builder/ResumeBuilderChatPanel";
import { ResumeBuilderVoicePanel } from "@/components/resume-builder/ResumeBuilderVoicePanel";
import {
  ResumeBuilderChatModeModal,
  type ResumeChatSubMode,
} from "@/components/resume-builder/ResumeBuilderChatModeModal";
import { ResumeBuilderJobDescriptionStep } from "@/components/resume-builder/ResumeBuilderJobDescriptionStep";
import { HackathonResumeStartChoices } from "@/components/resume-builder/HackathonResumeStartChoices";
import { pickHackathonTemplate } from "@/lib/hackathon-resume-template";
import { hackathonSlugFromDashboardPath } from "@/lib/interview-return-to";
import { hackathonApi } from "@/features/hackathon/api";
import { ResumeCreationStepper } from "@/components/resume-builder/ResumeCreationStepper";
import type { ClosestDesigns } from "@/lib/resume-style/closestDesign";
import { describeLayout, findResumeParts } from "@/lib/resume-style/resumeFindings";
import { ResumeEnhanceChoiceDialog } from "@/components/resume-builder/ResumeEnhanceChoiceDialog";
import { trimJobDescriptionForSend } from "@/lib/job-description-limits";
import {
  loadPendingJobCaptureFor,
  normalizeCapturedJob,
} from "@/lib/extension-job-handoff";
import type { ResumeImportSource } from "@/components/resume-builder/ResumeBuilderImportChoiceCards";
import type {
  ChatCollectedProfile,
  JDRequirements,
} from "@/lib/api";
import {
  resumeBuilderFooterActions,
  resumeBuilderHeroCard,
  resumeBuilderOutlineButton,
  resumeBuilderPage,
  resumeBuilderPrimaryButton,
  resumeBuilderFilterPill,
  resumeBuilderFilterPillActive,
  resumeBuilderTemplateCard,
  resumeBuilderTemplateCardSelected,
} from "@/components/resume-builder/resumeBuilderStyles";
import { appCard, appOutlineButton } from "@/lib/app-theme";
import { cn } from "@/lib/utils";
import { extractTextFromPDF } from "@/lib/pdf-utils";
import {
  PDF_RESUME_MAX_BYTES,
  PDF_RESUME_MAX_LABEL,
  pdfRejectionMessage,
  pdfResumeDropzoneAccept,
  pdfResumeFileValidator,
} from "@/lib/pdf-dropzone";
import type { FileRejection } from "react-dropzone";
import { resumeRefusalFrom, useResumePolicyGuard, type ResumeRefusal } from "@/components/b2b/student/ResumePolicyGuard";

const categoryLabels = {
  simple: "Popular",
  modern: "Modern",
  creative: "Creative",
};

type FilterCategory = "all" | "simple" | "modern" | "creative";
type Step = "template" | "import" | "jobDescription" | "processing";
/** Their details first (old resume, LinkedIn, AI chat or sample), then a design: the closest to their old resume first. */
const STEP_ORDER: Step[] = ["import", "template", "jobDescription", "processing"];

/** Stand-in template for the chat/voice session until the design step picks the real one. */
const CHAT_STARTER_TEMPLATE = "royal-indigo";

export default function NewResumePage() {
  const { user, isLoaded } = useUser();
  const router = useRouter();
  const { invalidate } = useDashboardInvalidation();
  const searchParams = useSearchParams();
  /**
   * From the hackathon's "Build my resume": template preselected (skipTemplate), a short
   * start-from-real-details chooser, and no job-description step.
   */
  const quickHackathon = searchParams.get("hk") === "1";
  const forwardReturnTo = (params: URLSearchParams) => {
    const returnTo = safeAppRedirectPath(searchParams.get("returnTo"));
    if (!returnTo) return;
    params.set("returnTo", returnTo);
    const label = searchParams.get("returnLabel");
    if (label) params.set("returnLabel", label.slice(0, 40));
  };
  const resumeEditorPath = (resumeId: string) => {
    const params = new URLSearchParams();
    if (searchParams.get("extensionSync") === "1") params.set("extensionSync", "1");
    forwardReturnTo(params);
    const query = params.toString();
    return query
      ? `/dashboard/resumes/${resumeId}/edit?${query}`
      : `/dashboard/resumes/${resumeId}/edit`;
  };
  // Hackathon: their submitted resume and other resumes, so they can continue instead of
  // starting over.
  const { getToken } = useAuth();
  const hackathonSlug = quickHackathon ? hackathonSlugFromDashboardPath(safeAppRedirectPath(searchParams.get("returnTo"))) : null;
  const hackathonMe = useQuery({
    queryKey: ["hackathon", hackathonSlug, "me", "resume-start"],
    queryFn: () => hackathonApi.me(hackathonSlug!, () => getToken()),
    enabled: Boolean(hackathonSlug),
    staleTime: 30_000,
  });
  const hackathonResumes = useQuery({
    queryKey: ["hackathon", hackathonSlug, "resumes", "resume-start"],
    queryFn: () => hackathonApi.listResumes(hackathonSlug!, () => getToken()),
    enabled: Boolean(hackathonSlug),
    staleTime: 30_000,
  });
  const submittedHackathonResume =
    hackathonMe.data?.resume?.submittedAt ? { ...hackathonMe.data.resume, updatedAt: undefined } : null;
  const newResumeReturnUrl = () => {
    const params = new URLSearchParams();
    forwardReturnTo(params);
    const templateParam = searchParams.get("template");
    const skipTemplate = searchParams.get("skipTemplate");
    if (templateParam && skipTemplate) {
      params.set("template", templateParam);
      params.set("skipTemplate", skipTemplate);
    }
    if (searchParams.get("extensionSync") === "1") {
      params.set("extensionSync", "1");
    }
    if (quickHackathon) params.set("hk", "1");
    const query = params.toString();
    return query ? `/dashboard/resumes/new?${query}` : "/dashboard/resumes/new";
  };
  const [step, setStep] = useState<Step>("import");
  /** Design fixed by the link (hackathon / ?skipTemplate): the design step is skipped. */
  const [templateLocked, setTemplateLocked] = useState(false);
  /** Designs ordered by closeness to the uploaded resume (PDF only). */
  const [closestDesigns, setClosestDesigns] = useState<ClosestDesigns | null>(null);
  /** The closest-design match for the upload is still running (shown in the reading steps). */
  const [matchingDesign, setMatchingDesign] = useState(false);
  /** The user picked a design themselves: don't replace it with the closest match. */
  const [templatePickedByUser, setTemplatePickedByUser] = useState(false);
  const [importSource, setImportSource] = useState<ResumeImportSource | null>(
    null,
  );
  const [linkedinHandle, setLinkedinHandle] = useState<string>("");
  const [templates, setTemplates] = useState<ResumeTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  /** CV already uploaded on the profile (onboarding / hackathon), offered as a one-click import. */
  const [uploadedCv, setUploadedCv] = useState<{ url: string; filename: string } | null>(null);
  const [loadingUploadedCv, setLoadingUploadedCv] = useState(false);
  /** Shown inline when an upload, or building/creating the resume, fails. */
  const [createError, setCreateError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterCategory>("all");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [resumeText, setResumeText] = useState<string>("");
  const [extracting, setExtracting] = useState(false);
  const [showLimitModal, setShowLimitModal] = useState(false);
  const [processingMessageIndex, setProcessingMessageIndex] = useState(0);
  /** Real build step from the server (Resume Writer v2); null while unknown → timed messages. */
  const [liveStep, setLiveStep] = useState<string | null>(null);
  const [pendingImport, setPendingImport] =
    useState<BuildResumeImportPayload | null>(null);
  const [chatProfile, setChatProfile] = useState<ChatCollectedProfile | null>(
    null,
  );
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [chatSubMode, setChatSubMode] = useState<ResumeChatSubMode | null>(null);
  /**
   * The template the chat/voice session starts with. Details come before the design step, so
   * usually nothing is picked yet: a stand-in is used (the session only stores it — the resume is
   * built with the design chosen next). Fixed when the chat opens, so the session isn't restarted.
   */
  const [chatTemplate, setChatTemplate] = useState<string | null>(null);
  const [showChatModeModal, setShowChatModeModal] = useState(false);
  const [jobDescription, setJobDescription] = useState("");
  const [jobFromExtension, setJobFromExtension] = useState(false);
  const [jdRequirements, setJdRequirements] = useState<JDRequirements | null>(
    null,
  );
  const [jdSummary, setJdSummary] = useState<string | null>(null);
  const [analyzingJd, setAnalyzingJd] = useState(false);
  const [enhanceChoiceOpen, setEnhanceChoiceOpen] = useState(false);
  useEffect(() => {
    if (isLoaded) track("resume_builder_opened", { surface: "new", signed_in: Boolean(user) });
  }, [isLoaded, user]);

  // At the plan's resume limit: say so before they spend minutes on the steps, not at the end.
  const [limitReached, setLimitReached] = useState<string | null>(null);
  // Institute workspace: the institute's rules replace the plan limit, and nothing offers an upgrade.
  const resumePolicy = useResumePolicyGuard();
  // Institute plan without the AI writer: only a plain import (no LinkedIn/AI chat, no enhance, no job tailoring).
  const aiOff = resumePolicy.featureOff.aiWriter;
  // Judged once, when the page opens (like the plan check above): the resume made here must not
  // bring the dialog up on the way to the editor.
  const [instituteStop, setInstituteStop] = useState<ResumeRefusal | null | undefined>(undefined);
  useEffect(() => {
    if (instituteStop === undefined && resumePolicy.policy) setInstituteStop(resumePolicy.createBlock);
  }, [instituteStop, resumePolicy.policy, resumePolicy.createBlock]);
  const limitDialog = resumePolicy.institute
    ? instituteStop ? { title: instituteStop.title, text: instituteStop.message } : null
    : limitReached !== null
      ? { title: "Resume limit reached", text: limitReached }
      : null;
  useEffect(() => {
    if (!isLoaded || !user) return;
    let cancelled = false;
    void resumeApi
      .checkResumeLimit()
      .then((limit) => {
        if (!cancelled && !limit.allowed) setLimitReached(limit.reason ?? "You've reached your plan's resume limit.");
      })
      .catch(() => {
        /* the server still enforces it on create */
      });
    return () => {
      cancelled = true;
    };
  }, [isLoaded, user]);


  useEffect(() => {
    const apply = () => {
      const pending = loadPendingJobCaptureFor("resume");
      if (!pending?.jobDescription) return false;
      const normalized = normalizeCapturedJob(pending);
      if (normalized.jobDescription.trim().length < 50) return false;
      setJobDescription(normalized.jobDescription);
      setJobFromExtension(true);
      return true;
    };

    if (apply()) return;

    let ticks = 0;
    const timer = window.setInterval(() => {
      ticks += 1;
      if (apply() || ticks >= 20) {
        window.clearInterval(timer);
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, []);

  // What they've put in so far is still there after a refresh or the browser's Back (this tab only).
  const draftOwner = user ? `${user.id} ${newResumeReturnUrl()}` : null;
  const draft = {
    step: step === "processing" ? "jobDescription" : step,
    importSource,
    linkedinHandle,
    resumeText,
    fileName: resumeText ? uploadedFile?.name : undefined,
    pendingImport,
    chatProfile,
    chatSessionId,
    chatSubMode,
    chatTemplate,
    selectedTemplate,
    templatePickedByUser,
    jobDescription,
  };
  const [draftRead, setDraftRead] = useState(false);
  useEffect(() => {
    if (!draftOwner || draftRead) return;
    setDraftRead(true);
    const saved = readNewResumeDraft<typeof draft>(draftOwner);
    if (!saved) return;
    // Hackathon and sample content: the last step builds by itself, so not straight to it.
    if (saved.step && !quickHackathon && saved.pendingImport?.source !== "dummy") setStep(saved.step);
    if (saved.importSource) setImportSource(saved.importSource);
    if (saved.linkedinHandle) setLinkedinHandle(saved.linkedinHandle);
    if (saved.resumeText && saved.fileName) {
      setResumeText(saved.resumeText);
      setUploadedFile(new File([], saved.fileName, { type: "application/pdf" }));
    }
    if (saved.pendingImport) setPendingImport(saved.pendingImport);
    if (saved.chatProfile) setChatProfile(saved.chatProfile);
    if (saved.chatSessionId) setChatSessionId(saved.chatSessionId);
    if (saved.chatSubMode) setChatSubMode(saved.chatSubMode);
    if (saved.chatTemplate) setChatTemplate(saved.chatTemplate);
    if (saved.selectedTemplate) setSelectedTemplate(saved.selectedTemplate);
    if (saved.templatePickedByUser) setTemplatePickedByUser(true);
    if (saved.jobDescription) setJobDescription((now) => now || saved.jobDescription!);
  }, [draftOwner, draftRead, quickHackathon]);
  const draftJson = JSON.stringify(draft);
  useEffect(() => {
    if (draftOwner && draftRead) saveNewResumeDraft(draftOwner, JSON.parse(draftJson) as object);
  }, [draftOwner, draftRead, draftJson]);

  const processingMessages = getResumeProcessingMessages(
    pendingImport,
    !!(jdRequirements || jobDescription.trim().length > 50),
  );

  useEffect(() => {
    if (step !== "processing") {
      setProcessingMessageIndex(0);
      setLiveStep(null);
      return;
    }
    if (liveStep) return; // real steps drive the view

    setProcessingMessageIndex(0);
    const lastIndex = processingMessages.length - 1;
    const interval = setInterval(() => {
      setProcessingMessageIndex((prev) => {
        if (prev >= lastIndex) {
          clearInterval(interval);
          return prev;
        }
        return prev + 1;
      });
    }, 4000);

    return () => clearInterval(interval);
  }, [step, processingMessages.length, liveStep]);

  useEffect(() => {
    if (isLoaded) {
      if (!user) {
        // User not logged in - redirect to sign-in with return URL
        const returnUrl = newResumeReturnUrl();
        router.push(`/sign-in?redirect_url=${encodeURIComponent(returnUrl)}`);
        return;
      }

      // User is logged in - check onboarding status
      localStorage.setItem("clerk-user-id", user.id);
      checkOnboardingAndLoadTemplates();
    }
  }, [isLoaded, user?.id, router, searchParams]);

  const checkOnboardingAndLoadTemplates = async () => {
    if (!user) return;

    try {
      // From "Build my resume" (sign-up → here): a brand-new account may not have its app user
      // yet, and onboarding waits until the resume is built.
      const builderFlow = builderFlowSkipsOnboarding(window.location.pathname);
      if (builderFlow) {
        await userApi.createOrGetUser(user.id, user.primaryEmailAddress?.emailAddress || "", user.fullName || user.firstName || "User");
      }
      // Check onboarding status
      let profile = await userApi.getMyProfile();
      if (builderFlow && !profile.onboardingCompleted) {
        // Building a resume means they're a candidate: finish onboarding without asking.
        profile = await userApi.completeOnboarding({ name: user.fullName || user.firstName || undefined });
        window.dispatchEvent(new CustomEvent(PROFILE_UPDATED_EVENT, { detail: profile }));
        void userApi.sendWelcomeSignup("candidate").catch(() => undefined);
      }

      if (!profile.onboardingCompleted && !builderFlow) {
        // Onboarding not completed - redirect to onboarding with return URL
        const returnUrl = newResumeReturnUrl();
        localStorage.setItem("resumeBuilderReturnUrl", returnUrl);
        router.push("/onboarding");
        return;
      }

      // Onboarding completed - load templates and check for template param
      loadTemplates();

      // A template Super Admin turned off can't be preselected from a link.
      const { fetchDisabledResumeTemplateIds } = await import(
        "@/lib/resume-template-availability"
      );
      const disabledTemplates = await fetchDisabledResumeTemplateIds();

      // Check URL params to skip template selection
      const templateParam = (quickHackathon && pickHackathonTemplate(disabledTemplates)) || searchParams.get("template");
      const skipTemplate = quickHackathon || searchParams.get("skipTemplate") === "true";
      if (templateParam && skipTemplate && !disabledTemplates.includes(templateParam)) {
        setSelectedTemplate(templateParam);
        setTemplateLocked(true);
      }
    } catch (error) {
      console.error("Error checking onboarding status:", error);
      // If error, still try to load templates
      loadTemplates();
    }
  };

  const loadTemplates = async () => {
    try {
      setLoading(true);
      const data = await resumeApi.getSelectableTemplates();
      setTemplates(data);
    } catch (error) {
      console.error("Error loading templates:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isLoaded || !user) return;
    let cancelled = false;
    userApi
      .getMyResumeUrl()
      .then((cv) => {
        if (!cancelled) setUploadedCv(cv);
      })
      .catch(() => {
        /* 404 = no uploaded CV; nothing to offer */
      });
    return () => {
      cancelled = true;
    };
  }, [isLoaded, user]);

  const importUploadedCv = async () => {
    if (!uploadedCv) return;
    setImportSource("pdf");
    setLoadingUploadedCv(true);
    try {
      // Signed URLs are short-lived: refresh if needed, then hand the file to the normal PDF import.
      const fresh = await userApi.getMyResumeUrl().catch(() => uploadedCv);
      const res = await fetch(fresh.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const file = new File([blob], fresh.filename || "resume.pdf", { type: "application/pdf" });
      await onDrop([file], []);
    } catch (error) {
      console.error("Could not load uploaded CV:", error);
      setCreateError("We couldn't open your uploaded CV. Upload the PDF here instead.");
    } finally {
      setLoadingUploadedCv(false);
    }
  };

  const onDrop = async (
    acceptedFiles: File[],
    fileRejections: FileRejection[],
  ) => {
    setCreateError(null);
    if (fileRejections.length > 0) {
      setCreateError(pdfRejectionMessage(fileRejections[0].errors[0].code));
      return;
    }

    const file = acceptedFiles[0];
    if (!file) return;

    setUploadedFile(file);
    setExtracting(true);
    track("resume_creation_started", { source: "pdf" });

    try {
      // Extract text from PDF
      const text = await extractTextFromPDF(file);
      setResumeText(text);
    } catch (error) {
      console.error("Error extracting PDF:", error);
      setCreateError(
        error instanceof Error && error.message
          ? error.message
          : "We couldn't read this PDF. You can still continue without uploading.",
      );
      setUploadedFile(null);
    } finally {
      setExtracting(false);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: pdfResumeDropzoneAccept,
    maxSize: PDF_RESUME_MAX_BYTES,
    maxFiles: 1,
    validator: pdfResumeFileValidator,
  });

  // Old resume uploaded: work out which of our designs looks most like it (free in the browser;
  // one small AI call only when unsure). Runs while they read the next step; never blocks.
  useEffect(() => {
    // (A file kept over a refresh is only its name.)
    if (!uploadedFile?.size || templates.length === 0 || templateLocked) {
      if (!uploadedFile) setClosestDesigns(null);
      return;
    }
    let cancelled = false;
    setMatchingDesign(true);
    void import("@/lib/resume-style/closestDesign")
      .then(({ findClosestDesigns }) => findClosestDesigns(uploadedFile, templates.map((t) => t.id)))
      .then((result) => {
        if (cancelled) return;
        setClosestDesigns(result);
        track("resume_design_matched", { matched: Boolean(result.closest), used_ai: result.usedAi, template_id: result.closest ?? "none" });
      })
      .catch(() => {
        if (!cancelled) setClosestDesigns(null);
      })
      .finally(() => {
        if (!cancelled) setMatchingDesign(false);
      });
    return () => {
      cancelled = true;
      setMatchingDesign(false);
    };
  }, [uploadedFile, templates, templateLocked]);

  /** Only for a resume built from that upload (not if they switched to LinkedIn or AI chat). */
  const designMatch = pendingImport?.source === "pdf" ? closestDesigns : null;

  // On the design step, the closest design starts selected unless they've picked one.
  useEffect(() => {
    if (step !== "template" || templatePickedByUser || !designMatch?.closest) return;
    setSelectedTemplate(designMatch.closest);
  }, [step, templatePickedByUser, designMatch?.closest]);

  const handleTemplateSelect = (templateId: string) => {
    setSelectedTemplate(templateId);
    setTemplatePickedByUser(true);
    track("resume_template_selected", { template_id: templateId, surface: "new_resume" });
  };

  /** Design chosen: on to the job description (their details are already in). */
  const useTemplateAndContinue = (templateId: string) => {
    setSelectedTemplate(templateId);
    setTemplatePickedByUser(true);
    track("resume_template_selected", { template_id: templateId, surface: "new_resume" });
    setStep(pendingImport ? "jobDescription" : "import");
  };

  /** Their details are in: next the design (skipped when the link fixed it). */
  const proceedToJobDescription = (payload: BuildResumeImportPayload) => {
    setCreateError(null);
    setPendingImport(payload);
    setStep(templateLocked ? "jobDescription" : "template");
  };

  const handleChatReady = (profile: ChatCollectedProfile) => {
    setChatProfile(profile);
    proceedToJobDescription({
      source: "chat",
      templateId: selectedTemplate ?? "",
      chatProfile: profile,
    });
  };

  const handleLinkedInContinue = () => {
    if (!linkedinHandle.trim()) return;
    proceedToJobDescription({
      source: "linkedin",
      templateId: selectedTemplate ?? "",
      linkedinHandle: linkedinHandle.trim(),
    });
  };

  const handlePdfContinue = () => {
    if (!resumeText) return;
    if (aiOff) {
      proceedFromPdfWithEnhance(false);
      return;
    }
    setEnhanceChoiceOpen(true);
  };

  const proceedFromPdfWithEnhance = (enhance: boolean) => {
    if (!resumeText) return;
    proceedToJobDescription({
      source: "pdf",
      templateId: selectedTemplate ?? "",
      resumeText,
      enhance,
    });
  };

  const handleAnalyzeJobDescription = async (jd: string) => {
    try {
      setAnalyzingJd(true);
      const { resumeDataExtractionApi } = await import("@/lib/api");
      const result = await resumeDataExtractionApi.analyzeJobDescription(jd);
      setJdRequirements(result.requirements);
      setJdSummary(result.summary);
      return result.requirements;
    } catch (error) {
      console.error("JD analysis failed:", error);
      return null; // the build reads the job text itself
    } finally {
      setAnalyzingJd(false);
    }
  };

  const handleSkipJobDescription = () => {
    setJobDescription("");
    setJdRequirements(null);
    setJdSummary(null);
    void handleBuildResume("", null);
  };

  // Hackathon, an institute plan without the AI writer, or sample content (nothing of theirs to write
  // for a job yet): no job-description step — build as soon as the import is ready.
  useEffect(() => {
    const sample = pendingImport?.source === "dummy";
    if (!(quickHackathon || aiOff || sample) || step !== "jobDescription" || !pendingImport || creating || createError) return;
    if (sample) void handleBuildResume();
    else handleSkipJobDescription();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickHackathon, aiOff, step, pendingImport, creating, createError]);

  /** Make the resume from a finished build (also used when a reloaded page picks a build up). */
  const finishBuiltResume = async ({
    sections,
    writerMeta,
    templateId,
    jdText,
    source,
  }: {
    sections: Awaited<ReturnType<typeof buildResumeWithMeta>>["sections"];
    writerMeta: Awaited<ReturnType<typeof buildResumeWithMeta>>["writerMeta"];
    templateId: string;
    jdText: string;
    source: string;
  }) => {
    if (!user) return;
      {
        // Both builders report, so the A/B rollout can compare them (edits after build, downloads).
        const num = (v: unknown) => (typeof v === "number" ? v : 0);
        track("resume_ai_build_completed", {
          variant: writerMeta ? "v2" : "current",
          source,
          slots: writerMeta?.slots?.length ?? 0,
          suggestions: writerMeta?.suggestions?.length ?? 0,
          skills_to_confirm: writerMeta?.skillsToConfirm?.length ?? 0,
          kept_original: num(writerMeta?.keptOriginal),
          cost_usd: num(writerMeta?.costUsd),
          ms: num(writerMeta?.ms),
        });
      }

      const { TemplateLoader } = await import("@/lib/templateLoader");
      const templateConfig =
        await TemplateLoader.loadTemplate(templateId);
      const extended = templateConfig.extended;

      const renderingLayout = extended.rendering?.layout;
      const initialLayout = {
        type: (renderingLayout?.type === "header-plus-columns"
          ? "double"
          : renderingLayout?.type || "single") as "single" | "double",
        columnWidths: renderingLayout?.columnWidths || { left: 60, right: 40 },
        padding: extended.style?.padding || {
          top: 10,
          bottom: 10,
          left: 10,
          right: 10,
        },
      };

      const content = mapExtractedSectionsToContent(sections);
      const { reorderSections } = await import("@/lib/sectionOrder");
      // Career-stage order from the writer (fresher: education first), main column only.
      const sectionOrder = reorderSections(
        buildSectionOrderForExtractedContent(extended, content, initialLayout.type) as unknown as Array<{ type: string; column?: string }>,
        (writerMeta as { recommendedOrder?: string[] } | null)?.recommendedOrder,
      ) as unknown as ReturnType<typeof buildSectionOrderForExtractedContent>;

      // From here on it's being saved: a refresh must not build it again.
      clearPendingBuildJob();
      const resume = await resumeApi.create(user.id, {
        templateId: templateId,
        title: "My Resume",
        content,
        sectionOrder,
        layout: initialLayout,
        ...(writerMeta ? { aiBuildMeta: writerMeta } : {}),
        ...(jdText.length > 50
          ? {
              atsScoringContext: {
                lastJobDescription: trimJobDescriptionForSend(jdText),
              },
            }
          : {}),
      });

      clearNewResumeDraft();
      markResumeBuilderFlowBuilt();
      await invalidate(["resumes"]);
      // They went elsewhere while it was built: it's in their list, don't pull them away.
      if (window.location.pathname.startsWith(RESUME_BUILDER_FLOW_PATH)) router.push(resumeEditorPath(resume.resumeId));
  };

  // A build that was running when the page closed or reloaded: pick it up and finish it.
  const resumedJobRef = useRef(false);
  useEffect(() => {
    if (!user || resumedJobRef.current || creating) return;
    const pending = readPendingBuildJob();
    if (!pending) return;
    resumedJobRef.current = true;
    setCreating(true);
    setCreateError(null);
    setStep("processing");
    void (async () => {
      // Another tab (or this one, before they left and came back) may be making it: wait, don't make a second.
      const release = await claimBuildJob(pending.jobId);
      try {
        if (readPendingBuildJob()?.jobId !== pending.jobId) {
          setStep("import");
          return;
        }
        const { pollResumeBuildJob } = await import("@/lib/api");
        const { sections, writerMeta } = await pollResumeBuildJob(pending.jobId, (s) => setLiveStep(s));
        await finishBuiltResume({ sections: sections as never, writerMeta: writerMeta ?? null, templateId: pending.templateId, jdText: pending.jdText, source: pending.source });
      } catch (error) {
        clearPendingBuildJob();
        setStep("import");
        setCreateError(`Couldn't finish your resume: ${error instanceof Error ? error.message : "Please try again."}`);
      } finally {
        release();
        setCreating(false);
      }
    })();
    // finishBuiltResume is re-created each render; the latest one is what we want.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, creating]);

  /** One build at a time: a second call would make a second resume. */
  const buildingRef = useRef(false);
  const handleBuildResume = async (
    jdOverride?: string,
    jdReqOverride?: JDRequirements | null,
  ) => {
    if (!selectedTemplate || !user || !pendingImport || buildingRef.current) return;
    buildingRef.current = true;

    const jdText = jdOverride ?? jobDescription;
    const jdReq = jdReqOverride === undefined ? jdRequirements : jdReqOverride;
    let claim = null as ReturnType<typeof claimBuildJob> | null;

    try {
      setCreating(true);
      setCreateError(null);
      setStep("processing");

      if (pendingImport.source === "dummy") {
        await createResumeWithDummyContent(jdText);
        return;
      }

      const jobContext = { templateId: selectedTemplate, jdText: jdText.trim().length > 50 ? jdText.trim() : "", source: String(pendingImport.source) };
      const { sections, writerMeta } = await buildResumeWithMeta(
        {
          ...pendingImport,
          templateId: selectedTemplate,
          jobDescription: jdText.trim().length > 50 ? jdText.trim() : undefined,
          jdRequirements: jdReq ?? undefined,
        },
        (s) => setLiveStep(s),
        (jobId) => {
          claim = claimBuildJob(jobId);
          savePendingBuildJob({ jobId, ...jobContext, at: Date.now() });
        },
      );
      await finishBuiltResume({ sections, writerMeta, ...jobContext });
    } catch (error: any) {
      console.error("Error building resume:", error);
      clearPendingBuildJob();
      setStep("jobDescription");

      const isLimitError =
        error?.response?.status === 403 &&
        (error?.response?.data?.message || error?.message || "")
          .toLowerCase()
          .includes("resume limit");
      const refusal = resumeRefusalFrom(error);
      if (refusal) {
        setCreateError(refusal.message);
      } else if (isLimitError) {
        setShowLimitModal(true);
      } else {
        setCreateError(
          `Couldn't build your resume: ${
            error?.response?.data?.message ||
            error?.message ||
            "Please try again."
          }`,
        );
      }
    } finally {
      buildingRef.current = false;
      void claim?.then((release) => release());
      setCreating(false);
    }
  };

  const handleSkip = () => {
    proceedToJobDescription({
      source: "dummy",
      templateId: selectedTemplate ?? "",
    });
  };

  const createResumeWithDummyContent = async (jdText?: string) => {
    if (!selectedTemplate || !user) return;

    try {
      setCreating(true);
      setCreateError(null);
      setStep("processing");

      console.log("📋 Loading dummy content from template...");

      // Load dummy content from template (no LLM call needed)
      const { TemplateLoader } = await import("@/lib/templateLoader");
      const dummyContent =
        await TemplateLoader.loadDummyContent(selectedTemplate);

      console.log("✅ Dummy content loaded:", dummyContent);

      // If no template-specific dummy content, use a basic structure.
      // Obvious placeholders on purpose — the download/submit check flags them.
      const contentToUse = normalizeResumeImportContent(
        (dummyContent || {
          personalInfo: {
            fullName: "Your Name",
            email: "your.email@example.com",
            phone: "+00 00000 00000",
            location: "Sample City, Country",
            linkedin: "linkedin.com/in/your-profile",
            github: "github.com/your-username",
            portfolio: "Your Title",
          },
          profileSummary:
            "Sample summary — write 2–3 lines about your experience, your strongest skills and the role you want.",
          experience: [
            {
              position: "Sample Job 1",
              company: "Sample Company 1",
              location: "Sample City, Country",
              startDate: "2021-01",
              endDate: "",
              current: true,
              description: [
                "Sample bullet 1 — describe a key achievement in this role, starting with an action verb.",
                "Sample bullet 2 — describe a project or responsibility you owned and its result.",
              ],
            },
          ],
          education: [
            {
              degree: "Sample Degree 1",
              institution: "Sample University 1",
              location: "Sample City, Country",
              startDate: "2016",
              endDate: "2020",
            },
          ],
          skills: ["Sample Skill 1", "Sample Skill 2", "Sample Skill 3", "Sample Skill 4"],
        }) as Record<string, unknown>,
      );

      // Prepare template config for backend
      const templateConfig =
        await TemplateLoader.loadTemplate(selectedTemplate);
      const extended = templateConfig.extended;

      // Extract layout from extended config
      const renderingLayout = extended.rendering?.layout;
      const initialLayout = {
        type: (renderingLayout?.type === "header-plus-columns"
          ? "double"
          : renderingLayout?.type || "single") as "single" | "double",
        columnWidths: renderingLayout?.columnWidths || { left: 60, right: 40 },
        padding: extended.style?.padding || {
          top: 10,
          bottom: 10,
          left: 10,
          right: 10,
        },
      };

      // Prepare section order with column assignments
      let sectionOrder = extended.defaultSectionOrder || [];
      if (initialLayout.type === "double") {
        const hasColumnAssignment =
          renderingLayout?.columnAssignment &&
          (renderingLayout.columnAssignment.left.length > 0 ||
            renderingLayout.columnAssignment.right.length > 0);

        if (hasColumnAssignment) {
          // Use explicit column assignments from config
          sectionOrder = sectionOrder.map((s) => ({
            ...s,
            column: renderingLayout.columnAssignment?.left.includes(s.id)
              ? ("left" as const)
              : renderingLayout.columnAssignment?.right.includes(s.id)
                ? ("right" as const)
                : ("left" as const),
          }));
        } else {
          // No explicit assignments - use alternating distribution
          // Skip personalInfo (header) - don't assign it a column
          // Distribute remaining sections evenly: 1st→left, 2nd→right, 3rd→left, etc.
          let nonPersonalIndex = 0;
          sectionOrder = sectionOrder.map((s) => {
            if (s.id === "personalInfo") {
              return s; // No column assignment for header
            }
            const column =
              nonPersonalIndex % 2 === 0
                ? ("left" as const)
                : ("right" as const);
            nonPersonalIndex++;
            return { ...s, column };
          });
        }
      }

      // Create resume with dummy content (no API extraction needed)
      const resume = await resumeApi.create(user.id, {
        templateId: selectedTemplate,
        title: "My Resume",
        content: contentToUse,
        sectionOrder,
        layout: initialLayout,
        ...(jdText && jdText.trim().length > 50
          ? { atsScoringContext: { lastJobDescription: jdText.trim() } }
          : {}),
      });

      console.log("✅ Resume created with dummy content:", resume.resumeId);
      clearNewResumeDraft();
      markResumeBuilderFlowBuilt();
      await invalidate(["resumes"]);
      router.push(resumeEditorPath(resume.resumeId));
    } catch (error: any) {
      console.error("❌ Error creating resume with dummy content:", error);

      // Reset step back to import so user can try again
      setStep("jobDescription");
      setPendingImport(
        selectedTemplate
          ? { source: "dummy", templateId: selectedTemplate }
          : null,
      );

      const isLimitError =
        error?.response?.status === 403 &&
        (error?.response?.data?.message || error?.message || "")
          .toLowerCase()
          .includes("resume limit");
      const refusal = resumeRefusalFrom(error);
      if (refusal) {
        setCreateError(refusal.message);
      } else if (isLimitError) {
        setShowLimitModal(true);
      } else {
        setCreateError(
          `Couldn't create your resume: ${
            error?.response?.data?.message ||
            error?.message ||
            "Please try again."
          }`,
        );
      }
    } finally {
      setCreating(false);
    }
  };

  if (!isLoaded || loading) {
    return (
      <div className="flex min-h-[420px] items-center justify-center">
        <div className="text-center">
          <Loader2 className="mx-auto mb-4 h-12 w-12 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading templates…</p>
        </div>
      </div>
    );
  }

  const stepMeta: Record<
    Step,
    { title: string; description: string; badge?: string }
  > = {
    template: {
      badge: "Design",
      title: designMatch?.closest ? "We picked the design closest to your resume." : "Pick a design you like.",
      description: designMatch?.closest
        ? "It's selected and shown first. Every other design is still here, and you can switch any time in the editor."
        : "Switch any time in the editor. Green dot means every ATS we tested read it cleanly.",
    },
    import: {
      badge: "New resume",
      title:
        importSource === "chat"
          ? "Chat with Live AI"
          : importSource === "linkedin"
            ? "Connect your LinkedIn profile"
            : importSource === "pdf"
              ? "Upload your resume PDF"
              : "Bring in what you already have.",
      description:
        importSource === "chat"
          ? "Paste your full profile or answer guided questions. Skip anytime and build with what you have."
          : importSource === "linkedin"
            ? "We’ll fetch your public LinkedIn data and enhance it with AI for recruiters and ATS."
            : importSource === "pdf"
              ? quickHackathon
                ? "Any old resume PDF works — we’ll pull your details into a fresh design."
                : aiOff
                  ? "Upload a PDF to auto-fill sections."
                  : "Upload a PDF to auto-fill sections, then optionally tailor to a target job."
              : aiOff
                ? "Upload an old resume and we fill the sections in for you."
                : "Upload an old resume, import LinkedIn, or build it with AI. We fill the sections in for you.",
    },
    jobDescription: {
      badge: "Target job",
      title: "Paste the job you're going for.",
      description:
        "We write your summary, bullets and skills for that role. Optional: skip it and tailor later.",
    },
    processing: {
      badge: "Almost there",
      title: "Building your resume.",
      description: "Your details are going into the template as a draft you can edit line by line.",
    },
  };

  const processingLabel =
    pendingImport?.source === "linkedin"
      ? linkedinHandle.trim() || "LinkedIn profile"
      : pendingImport?.source === "chat"
        ? "your chat profile"
        : uploadedFile?.name || "your resume";

  const handleImportBack = () => {
    if (importSource) {
      setImportSource(null);
      setUploadedFile(null);
      setResumeText("");
      setChatProfile(null);
      setChatSessionId(null);
      setChatSubMode(null);
      return;
    }
    router.push("/dashboard/resumes");
  };

  const handleJobDescriptionBack = () => {
    setStep(templateLocked ? "import" : "template");
  };

  const currentMeta = stepMeta[step];
  // "Found so far" while an upload is read: its parts (from the text) and its look (from the matcher).
  const uploadParts = resumeText ? findResumeParts(resumeText) : null;
  const uploadLayout = closestDesigns ? describeLayout(closestDesigns.style) : null;
  const closestDesignName = closestDesigns?.closest ? templates.find((t) => t.id === closestDesigns.closest)?.name ?? null : null;
  /** Step 1: the upload is the main action; LinkedIn and AI chat sit underneath for anyone without a PDF. */
  const pdfStep = (
    <ResumeBuilderPdfDropzone
      uploadedFile={uploadedFile}
      extracting={extracting}
      matchingDesign={templateLocked ? null : matchingDesign}
      parts={uploadParts}
      layout={uploadLayout}
      closestName={closestDesignName}
      isDragActive={isDragActive}
      maxSizeLabel={PDF_RESUME_MAX_LABEL}
      getRootProps={getRootProps}
      getInputProps={getInputProps}
      onRemoveFile={() => {
        setUploadedFile(null);
        setResumeText("");
      }}
      footer={
        <div className="space-y-6">
          {!uploadedFile && !quickHackathon && !aiOff ? (
            <div>
              <div className="flex items-center gap-3 text-[13.5px] font-semibold text-foreground/80">
                <span className="h-px flex-1 bg-border" />
                No resume to hand?
                <span className="h-px flex-1 bg-border" />
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    track("resume_creation_started", { source: "linkedin" });
                    setImportSource("linkedin");
                  }}
                  className="group flex min-h-[4.25rem] items-center gap-3 rounded-xl border border-primary/35 bg-primary/[0.07] px-4 py-3 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/70 hover:bg-primary/[0.12] hover:shadow-[0_14px_30px_-18px_rgba(75,63,208,.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-primary/[0.12] dark:hover:bg-primary/20"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#0A66C2] text-white">
                    <Linkedin className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-foreground">Import from LinkedIn</span>
                    <span className="block truncate text-[12.5px] text-foreground/70">Paste your profile link</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    track("resume_creation_started", { source: "chat" });
                    setShowChatModeModal(true);
                  }}
                  className="group flex min-h-[4.25rem] items-center gap-3 rounded-xl border border-primary/35 bg-primary/[0.07] px-4 py-3 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/70 hover:bg-primary/[0.12] hover:shadow-[0_14px_30px_-18px_rgba(75,63,208,.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-primary/[0.12] dark:hover:bg-primary/20"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[#7367F0] to-[#1F8FFF] text-white">
                    <Mic className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-foreground">Build it with AI</span>
                    <span className="block truncate text-[12.5px] text-foreground/70">Answer by chat or voice</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>
            </div>
          ) : null}
          <div className={resumeBuilderFooterActions}>
            <Button variant="outline" className={resumeBuilderOutlineButton} onClick={handleImportBack}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
            <div className="flex flex-col gap-2 sm:flex-row">
              {/* Hackathon: sample data blocks the submit — the chooser keeps a small link instead. */}
              {quickHackathon ? null : (
                <Button
                  variant="ghost"
                  className="h-11 rounded-xl px-4 text-[14px] text-muted-foreground hover:text-foreground"
                  onClick={handleSkip}
                  disabled={creating}
                >
                  <SkipForward className="mr-2 h-4 w-4" />
                  Skip, start with sample content
                </Button>
              )}
              {uploadedFile ? (
                <Button className={resumeBuilderPrimaryButton} onClick={handlePdfContinue} disabled={extracting}>
                  Continue
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      }
    />
  );
  const quickHackathonChooser = quickHackathon && step === "import" && !importSource;

  // Filter templates based on active filter
  const orderedTemplates = designMatch
    ? [...templates].sort((a, b) => designMatch.order.indexOf(a.id) - designMatch.order.indexOf(b.id))
    : templates;
  const filteredTemplates =
    activeFilter === "all"
      ? orderedTemplates
      : orderedTemplates.filter((t) => t.category === activeFilter);

  const filterButtons: { id: FilterCategory; label: string }[] = [
    { id: "all", label: "All" },
    { id: "simple", label: "Popular" },
    { id: "modern", label: "Modern" },
    { id: "creative", label: "Creative" },
  ];

  const selectedTemplateName = templates.find(
    (t) => t.id === selectedTemplate,
  )?.name;

  const stepNumber = Math.max(0, STEP_ORDER.indexOf(step)) + 1;
  const selectedTemplateMeta = templates.find((t) => t.id === selectedTemplate);



  return (
    <div className={cn(dash2026Scope, resumeBuilderPage)}>
      <Dialog open={limitDialog !== null} onOpenChange={(open) => { if (!open) router.push("/dashboard/resumes"); }}>
        <DialogContent className="border border-primary/20 bg-card shadow-xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-foreground">{limitDialog?.title}</DialogTitle>
            <DialogDescription className="pt-1 text-left text-muted-foreground">{limitDialog?.text}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col-reverse gap-2 pt-4 sm:flex-row">
            <Button variant="outline" onClick={() => router.push("/dashboard/resumes")}>Back to my resumes</Button>
            {!resumePolicy.institute && (
              <Button onClick={() => router.push("/dashboard/plan")}>
                Upgrade plan <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {quickHackathonChooser ? (
        <Link href={(quickHackathon && safeAppRedirectPath(searchParams.get("returnTo"))) || "/dashboard/resumes"} className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
      ) : (
        <section className="relative overflow-hidden rounded-[22px] border border-border bg-card">
          <div aria-hidden className="bg-blueprint mask-fade pointer-events-none absolute inset-0 opacity-70" />
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(45%_70%_at_8%_0%,rgba(115,103,240,.13),transparent_70%),radial-gradient(40%_70%_at_95%_20%,rgba(31,143,255,.09),transparent_70%)]" />
          <div className="relative p-6 md:p-8">
            <div className="flex items-center justify-between gap-3">
              <Link href={(quickHackathon && safeAppRedirectPath(searchParams.get("returnTo"))) || "/dashboard/resumes"} className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-muted-foreground transition-colors hover:text-foreground">
                <ArrowLeft className="h-4 w-4" /> {quickHackathon ? "Back" : "Your resumes"}
              </Link>
              {quickHackathon ? null : (
                <span className="font-[family-name:var(--font-geist-mono)] text-[11.5px] text-muted-foreground">STEP {stepNumber} OF {STEP_ORDER.length}</span>
              )}
            </div>
            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
              <div>
                {currentMeta.badge ? <Eyebrow>{currentMeta.badge.toUpperCase()}</Eyebrow> : null}
                <h1 className="text-balance mt-4 text-[30px] font-black leading-[1.04] tracking-[-0.045em] text-foreground md:text-[40px]">
                  {currentMeta.title}
                </h1>
                <p className="text-balance mt-3 max-w-[62ch] text-[15px] leading-relaxed text-muted-foreground md:text-[16px]">
                  {currentMeta.description}
                </p>
              </div>
              {selectedTemplateMeta && step !== "template" ? (
                <div className="flex items-center gap-3 rounded-2xl border border-border bg-background/70 p-2.5 pr-4 backdrop-blur">
                  <div className="relative h-[68px] w-[52px] shrink-0 overflow-hidden rounded-lg border border-border bg-white">
                    {selectedTemplateMeta.preview?.startsWith("/") ? (
                      <Image src={selectedTemplateMeta.preview} alt="" fill sizes="52px" className="object-cover object-top" />
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <p className="font-[family-name:var(--font-geist-mono)] text-[10.5px] text-muted-foreground">TEMPLATE</p>
                    <p className="truncate text-[14px] font-semibold text-foreground">{selectedTemplateMeta.name}</p>
                    {step === "jobDescription" && !templateLocked ? (
                      <button type="button" onClick={() => setStep("template")} className="text-[12.5px] font-medium text-primary hover:underline">Change</button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
          {quickHackathon ? null : (
            <div className="relative border-t border-border px-6 py-4 md:px-8">
              <ResumeCreationStepper currentStep={step} />
            </div>
          )}
        </section>
      )}

      {step === "template" && (
        <>
          <button
            type="button"
            onClick={() => setStep("import")}
            className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Back to your details
          </button>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div role="tablist" aria-label="Template style" className="inline-flex w-fit flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
              {filterButtons.map((filter) => {
                const isActive = activeFilter === filter.id;
                const count =
                  filter.id === "all"
                    ? templates.length
                    : templates.filter((t) => t.category === filter.id).length;
                if (count === 0 && !isActive) return null; // an empty style is just noise
                return (
                  <button
                    key={filter.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveFilter(filter.id)}
                    className={isActive ? resumeBuilderFilterPillActive : resumeBuilderFilterPill}
                  >
                    {filter.label}
                    <span className={cn("ml-1.5 font-[family-name:var(--font-geist-mono)] text-[11px]", isActive ? "text-white/75" : "text-muted-foreground/70")}>{count}</span>
                  </button>
                );
              })}
            </div>
            <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
              ATS optimized: read fully by every ATS we tested. You can switch designs any time in the editor.
            </p>
          </div>

          {filteredTemplates.length > 0 ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {filteredTemplates.map((template) => {
                const isSelected = selectedTemplate === template.id;
                const hasImage = Boolean(template.preview?.startsWith("/resume-template-images/"));
                return (
                  <div
                    key={template.id}
                    className={cn(resumeBuilderTemplateCard, isSelected && resumeBuilderTemplateCardSelected)}
                    onClick={() => handleTemplateSelect(template.id)}
                    onDoubleClick={() => useTemplateAndContinue(template.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleTemplateSelect(template.id);
                      }
                    }}
                    role="button"
                    aria-pressed={isSelected}
                    tabIndex={0}
                  >
                    <div className="relative aspect-[1/1.3] overflow-hidden rounded-xl border border-border bg-white">
                      {hasImage ? (
                        <Image src={template.preview!} alt={`${template.name} template`} fill sizes="(min-width:1280px) 18vw, (min-width:640px) 30vw, 45vw" className="object-cover object-top" />
                      ) : (
                        <div className="pointer-events-none origin-top scale-[.9]"><TemplatePreview template={template} isSelected={false} hideBadges /></div>
                      )}
                      {isSelected ? (
                        <span className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full bg-primary text-white shadow-lg"><CheckCircle className="h-4 w-4" /></span>
                      ) : null}
                      {designMatch?.closest === template.id ? (
                        <span data-testid="closest-design" className="absolute left-2.5 top-2.5 rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg">
                          Closest to your resume
                        </span>
                      ) : null}
                      <div className="absolute inset-x-2.5 bottom-2.5 translate-y-1 opacity-0 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100">
                        <Button
                          type="button"
                          className={cn(resumeBuilderPrimaryButton, "h-9 w-full px-3 text-[13px]")}
                          onClick={(e) => {
                            e.stopPropagation();
                            useTemplateAndContinue(template.id);
                          }}
                        >
                          Use this template
                          <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                    <div className="flex flex-1 flex-col px-1 pb-1 pt-3">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate text-[14.5px] font-semibold text-foreground">{template.name}</h3>
                        <span
                          className={cn("h-2 w-2 shrink-0 rounded-full", template.atsOptimized ? "bg-emerald-500" : "bg-amber-500")}
                          title={template.atsOptimized ? "ATS optimized: every ATS reader we tested picked up all of this design's details." : "Two columns: reads well in most current ATS, but older ones can mix the columns."}
                        />
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-muted-foreground">{template.description}</p>
                      <p className="mt-2 font-[family-name:var(--font-geist-mono)] text-[10.5px] text-muted-foreground/80">
                        {categoryLabels[template.category].toUpperCase()} · {template.atsOptimized ? "ATS OPTIMIZED" : "TWO-COLUMN"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className={cn(resumeBuilderHeroCard, "py-12 text-center")}>
              <p className="text-muted-foreground">{templates.length ? "No templates found in this category." : "We couldn't load the designs."}</p>
              {templates.length ? null : (
                <Button variant="outline" className={cn(resumeBuilderOutlineButton, "mt-4")} onClick={() => void loadTemplates()}>
                  Try again
                </Button>
              )}
            </div>
          )}

          <p className={cn("text-[12.5px] leading-relaxed text-muted-foreground", selectedTemplateMeta && "pb-24")}>
            Applying through Workday, Taleo or iCIMS? Pick a one-column design: older systems can mix two columns together. The editor&apos;s ATS score shows exactly what gets read.
          </p>

          {/* floating continue bar once a template is picked */}
          {selectedTemplateMeta ? (
            <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4 lg:pl-[260px]">
              <div className="pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-2xl border border-border bg-card/95 p-2.5 pl-3 shadow-[0_24px_60px_-24px_rgba(30,20,90,.5)] backdrop-blur-xl">
                <div className="relative h-11 w-[34px] shrink-0 overflow-hidden rounded-md border border-border bg-white">
                  {selectedTemplateMeta.preview?.startsWith("/") ? <Image src={selectedTemplateMeta.preview} alt="" fill sizes="34px" className="object-cover object-top" /> : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-[family-name:var(--font-geist-mono)] text-[10.5px] text-muted-foreground">SELECTED</p>
                  <p className="truncate text-[14px] font-semibold text-foreground">{selectedTemplateMeta.name}</p>
                </div>
                <Button className={resumeBuilderPrimaryButton} onClick={() => useTemplateAndContinue(selectedTemplateMeta.id)}>
                  Continue
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      {(step === "jobDescription" || step === "import") && createError ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1">{createError}</p>
          <button
            type="button"
            onClick={() => setCreateError(null)}
            className="shrink-0 rounded-md p-0.5 opacity-70 transition-opacity hover:opacity-100"
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      ) : null}

      {step === "import" && (
        <div className="space-y-5">
          {quickHackathonChooser ? (
            <HackathonResumeStartChoices
              templateName={selectedTemplateName}
              uploadedCvName={uploadedCv ? uploadedCv.filename || "resume.pdf" : null}
              loadingUploadedCv={loadingUploadedCv || extracting}
              busy={creating}
              onUseUploadedCv={() => void importUploadedCv()}
              onUploadPdf={() => setImportSource("pdf")}
              onTalkToAi={() => setShowChatModeModal(true)}
              onLinkedIn={() => setImportSource("linkedin")}
              onUseSample={handleSkip}
              submitted={submittedHackathonResume}
              resumes={hackathonResumes.data ?? []}
              loadingResumes={Boolean(hackathonSlug) && (hackathonMe.isLoading || hackathonResumes.isLoading)}
              onOpenResume={(resumeId) => router.push(resumeEditorPath(resumeId))}
            />
          ) : null}

          {!importSource && quickHackathon ? null : !importSource ? (
            <>
              {uploadedCv ? (
                <div className="flex flex-col gap-4 rounded-[18px] border border-primary/40 bg-[linear-gradient(120deg,rgba(115,103,240,.08),transparent_60%)] p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-4">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary text-white shadow-[0_12px_26px_-12px_rgba(115,103,240,.8)]">
                      <FileText className="h-5 w-5" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="font-[family-name:var(--font-geist-mono)] text-[10.5px] text-primary">ONE CLICK</p>
                      <p className="text-[15px] font-semibold text-foreground">Use the CV you already uploaded</p>
                      <p className="truncate text-[13px] text-muted-foreground">{uploadedCv.filename}</p>
                    </div>
                  </div>
                  <Button
                    className={resumeBuilderPrimaryButton}
                    onClick={() => void importUploadedCv()}
                    disabled={loadingUploadedCv || extracting}
                  >
                    {loadingUploadedCv ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                    ) : null}
                    Use this CV
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              ) : null}
              {pdfStep}
            </>
          ) : importSource === "chat" ? (
            chatTemplate ? (
              chatSubMode === "voice" ? (
                <ResumeBuilderVoicePanel
                  templateId={chatTemplate}
                  onReady={handleChatReady}
                  onBack={handleImportBack}
                  onSessionCreated={setChatSessionId}
                />
              ) : (
                <ResumeBuilderChatPanel
                  templateId={chatTemplate}
                  onReady={handleChatReady}
                  onBack={handleImportBack}
                  onSessionCreated={setChatSessionId}
                  resumeSessionId={chatSessionId}
                />
              )
            ) : (
              // Never a blank page: if the chat can't open, say so and offer a way back.
              <div role="alert" className="rounded-2xl border border-border bg-card p-6 text-center">
                <p className="text-[15px] font-semibold text-foreground">We couldn&apos;t open the AI chat</p>
                <p className="mt-1 text-sm text-muted-foreground">Go back and pick &quot;Chat&quot; or &quot;Talk&quot; again, or upload your resume instead.</p>
                <Button variant="outline" className={cn(resumeBuilderOutlineButton, "mt-4")} onClick={handleImportBack}>
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back
                </Button>
              </div>
            )
          ) : importSource === "linkedin" ? (
            <ResumeBuilderLinkedInForm
              value={linkedinHandle}
              onChange={setLinkedinHandle}
              onSubmit={handleLinkedInContinue}
              footer={
                <div className={resumeBuilderFooterActions}>
                  <Button
                    variant="outline"
                    className={resumeBuilderOutlineButton}
                    onClick={handleImportBack}
                  >
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back
                  </Button>
                  <Button
                    className={resumeBuilderPrimaryButton}
                    onClick={handleLinkedInContinue}
                    disabled={!linkedinHandle.trim()}
                  >
                    Continue
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              }
            />
          ) : (
            pdfStep
          )}
        </div>
      )}

      {step === "jobDescription" && (
        <ResumeBuilderJobDescriptionStep
          value={jobDescription}
          onChange={setJobDescription}
          jdSummary={jdSummary}
          analyzing={analyzingJd}
          onAnalyze={handleAnalyzeJobDescription}
          onContinueWithJd={(requirements) =>
            void handleBuildResume(jobDescription, requirements ?? jdRequirements)
          }
          onSkip={handleSkipJobDescription}
          onBack={handleJobDescriptionBack}
        />
      )}

      {step === "processing" && (
        <ResumeBuilderProcessingView
          label={processingLabel}
          messageIndex={liveStep ? liveBuildStepIndex(liveStep) : processingMessageIndex}
          messages={liveStep ? LIVE_BUILD_STEPS.map((s) => s.label) : processingMessages}
        />
      )}

      <ResumeEnhanceChoiceDialog
        open={enhanceChoiceOpen && !aiOff}
        onOpenChange={setEnhanceChoiceOpen}
        onSkip={() => proceedFromPdfWithEnhance(false)}
        onEnhance={() => proceedFromPdfWithEnhance(true)}
      />

      <ResumeBuilderChatModeModal
        open={showChatModeModal && !aiOff}
        onOpenChange={setShowChatModeModal}
        onSelect={(mode) => {
          setChatSubMode(mode);
          setChatTemplate(selectedTemplate ?? CHAT_STARTER_TEMPLATE);
          setImportSource("chat");
          setShowChatModeModal(false);
        }}
      />

      <Dialog open={showLimitModal && !resumePolicy.institute} onOpenChange={setShowLimitModal}>
        <DialogContent className={cn(appCard, "sm:max-w-md border-primary/20")}>
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold text-foreground">
              Resume limit reached
            </DialogTitle>
            <DialogDescription className="pt-1 text-left text-muted-foreground">
              You&apos;ve used all the resumes included in your current plan.
              Upgrade to create more resumes and keep building.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col-reverse gap-2 pt-4 sm:flex-row">
            <Button
              variant="outline"
              className={appOutlineButton}
              onClick={() => setShowLimitModal(false)}
            >
              Cancel
            </Button>
            <Button
              className={resumeBuilderPrimaryButton}
              onClick={() => {
                setShowLimitModal(false);
                router.push("/dashboard/plan");
              }}
            >
              Upgrade plan
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
