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
import { AlertCircle, ArrowLeft, ArrowRight, Loader2, X } from "lucide-react";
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
import { HackathonResumeStartChoices } from "@/components/resume-builder/HackathonResumeStartChoices";
import { pickHackathonTemplate } from "@/lib/hackathon-resume-template";
import { hackathonSlugFromDashboardPath } from "@/lib/interview-return-to";
import { hackathonApi } from "@/features/hackathon/api";
import { FlowFrame } from "@/components/resume-builder/new-resume/parts";
import {
  AiModeStep,
  DropOverlay,
  LinkedInStep,
  ProfileCvStep,
  ReadingStep,
  StartStep,
  UnreadablePdfStep,
} from "@/components/resume-builder/new-resume/StartSteps";
import { BuildingStep, CheckStep, MIN_JOB_CHARS } from "@/components/resume-builder/new-resume/CheckStep";
import type { ClosestDesigns } from "@/lib/resume-style/closestDesign";
import { findResumeParts } from "@/lib/resume-style/resumeFindings";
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
  resumeBuilderOutlineButton,
  resumeBuilderPage,
  resumeBuilderPrimaryButton,
} from "@/components/resume-builder/resumeBuilderStyles";
import { appCard, appOutlineButton } from "@/lib/app-theme";
import { cn } from "@/lib/utils";
import { extractTextFromPDF, PdfHasNoTextError } from "@/lib/pdf-utils";
import {
  PDF_RESUME_MAX_BYTES,
  PDF_RESUME_MAX_LABEL,
  pdfRejectionMessage,
  pdfResumeDropzoneAccept,
  pdfResumeFileValidator,
} from "@/lib/pdf-dropzone";
import type { FileRejection } from "react-dropzone";
import { resumeRefusalFrom, useResumePolicyGuard, type ResumeRefusal } from "@/components/b2b/student/ResumePolicyGuard";

/**
 * "import": how they want to start (old resume, LinkedIn, AI, or a sample), one thing on screen at
 * a time. "check": everything filled in, change a line or just build. Then the build itself.
 */
type Step = "import" | "check" | "processing";

/** The design when nothing says otherwise: no old resume to match, or the sample. */
const DEFAULT_TEMPLATE = "classic";

/** Stand-in template for the chat/voice session (it only stores it; the resume is built with the one on the check step). */
const CHAT_STARTER_TEMPLATE = "royal-indigo";

/** A job's name until (or unless) the AI has read it: its first line, when that looks like a title. */
function jobNameFrom(text: string): string {
  const line = text.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  return line && line.length <= 70 ? line : "Your target job";
}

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
  /** Design fixed by the link (hackathon / ?skipTemplate): shown on the check step, not changed there. */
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
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [resumeText, setResumeText] = useState<string>("");
  const [extracting, setExtracting] = useState(false);
  /** The PDF we couldn't read ("scan": it has no text), shown with other ways to go on. */
  const [unreadable, setUnreadable] = useState<{ name: string; scan: boolean } | null>(null);
  /** Rewrite the uploaded text with AI (on unless they turn it off), or keep it word for word. */
  const [enhance, setEnhance] = useState(true);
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
  /** The template the chat/voice session starts with: fixed when it opens, so the session isn't restarted. */
  const [chatTemplate, setChatTemplate] = useState<string | null>(null);
  const [showChatModeModal, setShowChatModeModal] = useState(false);
  const [jobDescription, setJobDescription] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [readingJob, setReadingJob] = useState(false);
  /** The AI's reading of the job post, started when it's added so the build needn't wait (one per post). */
  const jobReading = useRef<{ text: string; requirements: Promise<JDRequirements | null> } | null>(null);
  /** The build runs on the server: closing the page doesn't stop it. */
  const [canComeBack, setCanComeBack] = useState(false);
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
      setJobTitle(normalized.title || jobNameFrom(normalized.jobDescription));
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

  /** Only for a resume built from that upload (not if they switched to LinkedIn or AI chat). */
  const designMatch = pendingImport?.source === "pdf" ? closestDesigns : null;
  const offered = (id: string | null | undefined) => (templates.some((t) => t.id === id) ? id! : null);
  /** The design in use: the link's, the one they picked, the closest to their old resume, or Classic. */
  const designFixed = templateLocked && (templates.length === 0 || offered(selectedTemplate) !== null);
  const templateId = designFixed
    ? selectedTemplate
    : (templatePickedByUser ? offered(selectedTemplate) : null) ??
      offered(designMatch?.closest) ??
      offered(selectedTemplate) ??
      offered(DEFAULT_TEMPLATE) ??
      templates[0]?.id ??
      null;
  /** The job to fit the resume to. Not with the hackathon, nor an institute without the AI writer. */
  const job = !quickHackathon && !aiOff && jobDescription.trim().length > MIN_JOB_CHARS ? jobDescription.trim() : "";

  // What they've put in so far is still there after a refresh or the browser's Back (this tab only).
  const draftOwner = user ? `${user.id} ${newResumeReturnUrl()}` : null;
  const draft = {
    step: step !== "import" && pendingImport ? "check" : "import",
    importSource,
    linkedinHandle,
    resumeText,
    fileName: resumeText ? uploadedFile?.name : undefined,
    pendingImport,
    chatProfile,
    chatSessionId,
    chatSubMode,
    chatTemplate,
    selectedTemplate: templateId ?? selectedTemplate,
    templatePickedByUser,
    enhance,
    jobDescription,
    jobTitle,
  };
  const [draftRead, setDraftRead] = useState(false);
  useEffect(() => {
    if (!draftOwner || draftRead) return;
    setDraftRead(true);
    const saved = readNewResumeDraft<typeof draft>(draftOwner);
    if (!saved) return;
    // Hackathon: the last step builds by itself, so not straight to it.
    if (saved.step === "check" && !quickHackathon) setStep("check");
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
    if (saved.enhance === false) setEnhance(false);
    if (saved.jobDescription) {
      setJobDescription((now) => now || saved.jobDescription!);
      setJobTitle((now) => now || saved.jobTitle || jobNameFrom(saved.jobDescription!));
    }
  }, [draftOwner, draftRead, quickHackathon]);
  const draftJson = JSON.stringify(draft);
  useEffect(() => {
    if (draftOwner && draftRead) saveNewResumeDraft(draftOwner, JSON.parse(draftJson) as object);
  }, [draftOwner, draftRead, draftJson]);

  const processingMessages = getResumeProcessingMessages(
    pendingImport,
    Boolean(job),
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

  /** Which PDF is being read: going back, or choosing another one, leaves the earlier read behind. */
  const readRun = useRef(0);

  const importUploadedCv = async () => {
    if (!uploadedCv) return;
    const run = ++readRun.current;
    setImportSource("pdf");
    setCreateError(null);
    setLoadingUploadedCv(true);
    try {
      // Signed URLs are short-lived: refresh if needed, then hand the file to the normal PDF import.
      const fresh = await userApi.getMyResumeUrl().catch(() => uploadedCv);
      const res = await fetch(fresh.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (run !== readRun.current) return;
      const file = new File([blob], fresh.filename || "resume.pdf", { type: "application/pdf" });
      await onDrop([file], []);
    } catch (error) {
      console.error("Could not load uploaded CV:", error);
      if (run === readRun.current) setCreateError("We couldn't open your uploaded CV. Choose the PDF from your device instead.");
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

    const run = ++readRun.current;
    setImportSource("pdf");
    setUnreadable(null);
    setResumeText("");
    setUploadedFile(file);
    setExtracting(true);
    track("resume_creation_started", { source: "pdf" });

    try {
      // Extract text from PDF
      const text = await extractTextFromPDF(file);
      if (run === readRun.current) setResumeText(text);
    } catch (error) {
      console.error("Error extracting PDF:", error);
      if (run !== readRun.current) return;
      if (quickHackathon) {
        setCreateError(
          error instanceof Error && error.message
            ? error.message
            : "We couldn't read this PDF. You can still continue without uploading.",
        );
      } else {
        setUnreadable({ name: file.name, scan: error instanceof PdfHasNoTextError });
      }
      setUploadedFile(null);
    } finally {
      if (run === readRun.current) setExtracting(false);
    }
  };

  /** Leave the details as they were before this way of starting. */
  const dropUpload = () => {
    readRun.current += 1;
    setExtracting(false);
    setUploadedFile(null);
    setUnreadable(null);
    setResumeText("");
  };

  // The whole page takes a dropped PDF while they choose how to start (the hackathon has its own box).
  const canDrop = step === "import" && !uploadedFile && !chatSubMode && !creating && !loadingUploadedCv;
  const { getRootProps, getInputProps, isDragActive, open: openFilePicker } = useDropzone({
    onDrop,
    accept: pdfResumeDropzoneAccept,
    maxSize: PDF_RESUME_MAX_BYTES,
    maxFiles: 1,
    validator: pdfResumeFileValidator,
    ...(quickHackathon ? {} : { noClick: true, noKeyboard: true, disabled: !canDrop }),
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

  const pickTemplate = (id: string) => {
    setSelectedTemplate(id);
    setTemplatePickedByUser(true);
    track("resume_template_selected", { template_id: id, surface: "new_resume" });
  };

  /** Their details are in: next, check and build. */
  const detailsReady = (payload: BuildResumeImportPayload) => {
    setCreateError(null);
    setPendingImport(payload);
    setStep("check");
  };

  const handleChatReady = (profile: ChatCollectedProfile) => {
    setChatProfile(profile);
    detailsReady({
      source: "chat",
      templateId: templateId ?? "",
      chatProfile: profile,
    });
  };

  const handleLinkedInContinue = (handle: string) => {
    const name = handle.trim();
    if (!name) return;
    setLinkedinHandle(name);
    detailsReady({
      source: "linkedin",
      templateId: templateId ?? "",
      linkedinHandle: name,
    });
  };

  const proceedFromPdf = (improveWording: boolean) => {
    if (!resumeText) return;
    setEnhance(improveWording);
    detailsReady({
      source: "pdf",
      templateId: templateId ?? "",
      resumeText,
      enhance: !aiOff && improveWording,
    });
  };

  const readJobPost = (text: string) => {
    const requirements = (async () => {
      try {
        const { resumeDataExtractionApi } = await import("@/lib/api");
        return (await resumeDataExtractionApi.analyzeJobDescription(trimJobDescriptionForSend(text))).requirements;
      } catch (error) {
        console.error("JD analysis failed:", error);
        return null; // the build reads the job text itself
      }
    })();
    const reading = { text, requirements };
    jobReading.current = reading;
    setReadingJob(true);
    void requirements.then((found) => {
      if (jobReading.current !== reading) return; // changed or removed since
      if (found?.jobTitle?.trim()) setJobTitle(found.jobTitle.trim());
      setReadingJob(false);
    });
    return reading;
  };

  const addJobPost = (text: string) => {
    setJobDescription(text);
    if (jobReading.current?.text === text.trim()) return;
    setJobTitle(jobNameFrom(text));
    readJobPost(text.trim());
  };

  const removeJobPost = () => {
    jobReading.current = null;
    setReadingJob(false);
    setJobDescription("");
    setJobTitle("");
  };

  // Hackathon: design and job aren't asked, so it builds as soon as the import is ready. Once per
  // import: after a failure, the check step has the button to try again.
  const autoBuilt = useRef<BuildResumeImportPayload | null>(null);
  useEffect(() => {
    if (!quickHackathon || step !== "check" || !pendingImport || autoBuilt.current === pendingImport) return;
    autoBuilt.current = pendingImport;
    void handleBuildResume(pendingImport);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickHackathon, step, pendingImport]);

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
    setCanComeBack(true);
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
        setStep("check"); // (their details are still there; without them this is the start)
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
  const handleBuildResume = async (payload: BuildResumeImportPayload) => {
    if (!templateId || !user || buildingRef.current) return;
    buildingRef.current = true;
    let claim = null as ReturnType<typeof claimBuildJob> | null;

    try {
      setCreating(true);
      setCreateError(null);
      setCanComeBack(false);
      setPendingImport(payload);
      setStep("processing");
      track("resume_template_selected", { template_id: templateId, surface: "new_resume" });

      const jdRequirements = job ? await (jobReading.current?.text === job ? jobReading.current : readJobPost(job)).requirements : null;
      const jobContext = { templateId, jdText: job, source: String(payload.source) };
      const { sections, writerMeta } = await buildResumeWithMeta(
        {
          ...payload,
          templateId,
          jobDescription: job || undefined,
          jdRequirements: jdRequirements ?? undefined,
        },
        (s) => setLiveStep(s),
        (jobId) => {
          claim = claimBuildJob(jobId);
          savePendingBuildJob({ jobId, ...jobContext, at: Date.now() });
          setCanComeBack(true);
        },
      );
      await finishBuiltResume({ sections, writerMeta, ...jobContext });
    } catch (error: any) {
      console.error("Error building resume:", error);
      clearPendingBuildJob();
      setStep("check");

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

  /** The sample resume: straight to the editor. */
  const handleUseSample = async () => {
    if (!user || buildingRef.current) return;
    if (!templateId) {
      setCreateError("We couldn't load the designs. Please try again.");
      void loadTemplates();
      return;
    }
    buildingRef.current = true;

    try {
      setCreating(true);
      setCreateError(null);
      setCanComeBack(false);
      setPendingImport(null);
      setStep("processing");

      console.log("📋 Loading dummy content from template...");

      // Load dummy content from template (no LLM call needed)
      const { TemplateLoader } = await import("@/lib/templateLoader");
      const dummyContent =
        await TemplateLoader.loadDummyContent(templateId);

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
        await TemplateLoader.loadTemplate(templateId);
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
        templateId,
        title: "My Resume",
        content: contentToUse,
        sectionOrder,
        layout: initialLayout,
        ...(job ? { atsScoringContext: { lastJobDescription: job } } : {}),
      });

      console.log("✅ Resume created with dummy content:", resume.resumeId);
      clearNewResumeDraft();
      markResumeBuilderFlowBuilt();
      await invalidate(["resumes"]);
      router.push(resumeEditorPath(resume.resumeId));
    } catch (error: any) {
      console.error("❌ Error creating resume with dummy content:", error);

      setStep("import");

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
      buildingRef.current = false;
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

  const selectedTemplateMeta = templates.find((t) => t.id === templateId) ?? null;
  /** Nothing to check without their details (a build from an earlier visit that failed): back to the start. */
  const view: Step = step === "check" && !pendingImport ? "import" : step;

  const processingLabel =
    pendingImport?.source === "linkedin"
      ? linkedinHandle.trim() || "LinkedIn profile"
      : pendingImport?.source === "chat"
        ? "your chat profile"
        : uploadedFile?.name || "your resume";

  const orderedTemplates = designMatch
    ? [...templates].sort((a, b) => designMatch.order.indexOf(a.id) - designMatch.order.indexOf(b.id))
    : templates;

  /** On the screens where they choose how to start: the file picker behind "Choose a PDF", and the drop target. */
  const dropZone = (
    <>
      <input {...getInputProps()} aria-label="Resume PDF" />
      {isDragActive ? <DropOverlay /> : null}
    </>
  );

  const errorBanner = createError ? (
    <div
      role="alert"
      className={cn(
        "mb-4 flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive",
        !quickHackathon && "mx-auto max-w-[560px]",
      )}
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
  ) : null;

  const openAiChat = (mode: ResumeChatSubMode) => {
    setChatSubMode(mode);
    setChatTemplate(selectedTemplate ?? CHAT_STARTER_TEMPLATE);
    setImportSource("chat");
    setShowChatModeModal(false);
  };

  /** The AI chat or the call with Ava, the same in both journeys. */
  const aiPanel = (onBack: () => void) =>
    chatSubMode === "voice" ? (
      <ResumeBuilderVoicePanel
        templateId={chatTemplate ?? CHAT_STARTER_TEMPLATE}
        onReady={handleChatReady}
        onBack={onBack}
        onSessionCreated={setChatSessionId}
        inPage={!quickHackathon}
      />
    ) : (
      <ResumeBuilderChatPanel
        templateId={chatTemplate ?? CHAT_STARTER_TEMPLATE}
        onReady={handleChatReady}
        onBack={onBack}
        onSessionCreated={setChatSessionId}
        inPage={!quickHackathon}
        resumeSessionId={chatSessionId}
      />
    );

  /** The create-resume journey: one thing on screen at a time, then "Check and build". */
  function newResumeScreens() {
    const toStart = () => {
      setCreateError(null);
      setImportSource(null);
      setChatSubMode(null);
      dropUpload();
      setLoadingUploadedCv(false);
    };
    const toLinkedIn = () => {
      toStart();
      track("resume_creation_started", { source: "linkedin" });
      setImportSource("linkedin");
    };
    const toAi = () => {
      toStart();
      track("resume_creation_started", { source: "chat" });
      setImportSource("chat");
    };

    if (view === "processing") {
      const sample = pendingImport === null && !canComeBack;
      // The server says which step it's on, once it has started: the first one until then. LinkedIn
      // (and a server that doesn't say, after a while) goes by the clock.
      const live = canComeBack || Boolean(liveStep) || (pendingImport?.source !== "linkedin" && processingMessageIndex < 3);
      const labels = sample ? ["Getting the sample ready"] : live ? LIVE_BUILD_STEPS.slice(0, -1).map((s) => s.label) : processingMessages;
      return (
        <FlowFrame step={3} title={sample ? "Opening a sample resume" : "Building your resume"} subtitle="It opens by itself when it's ready.">
          <BuildingStep
            labels={labels}
            current={sample ? 0 : live ? liveBuildStepIndex(liveStep ?? "reading") : processingMessageIndex}
            template={selectedTemplateMeta}
            canComeBack={canComeBack}
          />
        </FlowFrame>
      );
    }

    if (view === "check" && pendingImport) {
      const fromPdf = pendingImport.source === "pdf";
      const found = fromPdf ? findResumeParts(pendingImport.resumeText ?? "").length : 0;
      const closest = designMatch?.closest === templateId;
      const back = () => {
        setCreateError(null);
        // A finished chat can't be reopened: back to the choice, where its answers can still be used.
        if (pendingImport.source === "chat") setChatSubMode(null);
        if (fromPdf) toStart();
        setStep("import");
      };
      return (
        <FlowFrame
          step={2}
          title="Check and build"
          subtitle={fromPdf ? "We filled this in for you. Change anything, or just build." : "Change anything, or just build."}
          subtitleOnPhone={false}
          onBack={back}
        >
          {errorBanner}
          <CheckStep
            source={fromPdf ? "pdf" : pendingImport.source === "linkedin" ? "linkedin" : "chat"}
            sourceTitle={fromPdf ? uploadedFile?.name || "Your resume" : pendingImport.source === "linkedin" ? pendingImport.linkedinHandle || "LinkedIn" : "Your answers"}
            sourceHint={
              fromPdf
                ? found
                  ? `${found} ${found === 1 ? "section" : "sections"} found`
                  : "We read your text"
                : pendingImport.source === "linkedin"
                  ? "From your LinkedIn profile"
                  : chatSubMode === "voice"
                    ? "From your call with Ava"
                    : "From your chat"
            }
            onChangeSource={back}
            enhance={fromPdf && !aiOff ? enhance : null}
            onEnhanceChange={setEnhance}
            templates={orderedTemplates}
            template={selectedTemplateMeta}
            designHint={
              designFixed
                ? "The design you picked"
                : closest
                  ? "The closest one to your old resume"
                  : fromPdf && matchingDesign && !templatePickedByUser
                    ? "Finding the closest to your old resume…"
                    : "You can change it any time"
            }
            designFixed={designFixed}
            closestFirst={Boolean(designMatch?.closest)}
            onPickTemplate={pickTemplate}
            onReloadTemplates={() => void loadTemplates()}
            job={quickHackathon || aiOff ? null : { text: job, title: jobTitle, reading: readingJob }}
            onUseJob={addJobPost}
            onRemoveJob={removeJobPost}
            busy={creating}
            onBuild={() => void handleBuildResume(fromPdf ? { ...pendingImport, enhance: !aiOff && enhance } : pendingImport)}
          />
        </FlowFrame>
      );
    }

    if (importSource === "linkedin" && !aiOff) {
      return (
        <FlowFrame step={1} title="Import from LinkedIn" subtitle="Paste your public profile link." onBack={toStart}>
          {errorBanner}
          <LinkedInStep value={linkedinHandle} onChange={setLinkedinHandle} onSubmit={handleLinkedInContinue} />
          {dropZone}
        </FlowFrame>
      );
    }

    if (importSource === "chat" && !aiOff) {
      const toModes = () => {
        // The typed chat goes on where it was if they come back to it.
        if (chatSubMode !== "text") setChatSessionId(null);
        setChatSubMode(null);
      };
      return chatSubMode ? (
        <FlowFrame step={1} title={chatSubMode === "voice" ? "Talk to Ava" : "Type in chat"} subtitle="Skip anything you like, and build with what you have." subtitleOnPhone={false} onBack={toModes}>
          <div className="mx-auto max-w-[860px]">{aiPanel(toModes)}</div>
        </FlowFrame>
      ) : (
        <FlowFrame step={1} title="Build it with AI" subtitle="How do you want to answer?" onBack={toStart}>
          {errorBanner}
          <AiModeStep onSelect={openAiChat} onUseAnswers={chatProfile ? () => handleChatReady(chatProfile) : undefined} />
          {dropZone}
        </FlowFrame>
      );
    }

    if (importSource === "pdf" && uploadedFile) {
      return (
        <FlowFrame step={1} title="Reading your resume" subtitle="It moves on by itself." onBack={toStart}>
          <ReadingStep
            key={`${uploadedFile.name}-${uploadedFile.lastModified}`}
            fileName={uploadedFile.name}
            fileSize={uploadedFile.size}
            reading={extracting}
            sections={findResumeParts(resumeText).length}
            matching={designFixed ? null : matchingDesign}
            onDone={() => proceedFromPdf(enhance)}
          />
        </FlowFrame>
      );
    }

    if (importSource === "pdf" && unreadable) {
      return (
        <FlowFrame step={1} title="We couldn't read this PDF" subtitle={unreadable.scan ? "It may be a photo or a scan." : "Try it once more, or choose another one."} onBack={toStart}>
          {errorBanner}
          <UnreadablePdfStep
            name={unreadable.name}
            hint={unreadable.scan ? "No text found" : "It didn't open"}
            onChooseAnother={openFilePicker}
            onLinkedIn={aiOff ? undefined : toLinkedIn}
            onAi={aiOff ? undefined : toAi}
          />
          {dropZone}
        </FlowFrame>
      );
    }

    if (importSource === "pdf" && uploadedCv) {
      return (
        <FlowFrame step={1} title="Use the CV you have?" subtitle="It's already on your profile." onBack={toStart}>
          {errorBanner}
          <ProfileCvStep name={uploadedCv.filename || "resume.pdf"} busy={loadingUploadedCv} onUse={() => void importUploadedCv()} onChooseAnother={openFilePicker} />
          {dropZone}
        </FlowFrame>
      );
    }

    return (
      <FlowFrame
        step={1}
        title="How do you want to start?"
        subtitle="Pick one. You check everything before we build it."
        subtitleOnPhone={false}
        backLabel="Your resumes"
        onBack={() => router.push("/dashboard/resumes")}
      >
        {errorBanner}
        <StartStep
          aiOff={aiOff}
          busy={creating}
          onUpload={() => (uploadedCv ? setImportSource("pdf") : openFilePicker())}
          onLinkedIn={toLinkedIn}
          onAi={toAi}
          onSample={() => void handleUseSample()}
        />
        {dropZone}
      </FlowFrame>
    );
  }

  /** From the hackathon: its own short chooser, then the same import as ever, and it builds by itself. */
  function hackathonScreens() {
    const back = () => {
      if (importSource) {
        setImportSource(null);
        dropUpload();
        setChatProfile(null);
        setChatSessionId(null);
        setChatSubMode(null);
        return;
      }
      router.push("/dashboard/resumes");
    };
    const backHref = safeAppRedirectPath(searchParams.get("returnTo")) || "/dashboard/resumes";

    if (view === "import" && !importSource) {
      return (
        <>
          <Link href={backHref} className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          {errorBanner}
          <HackathonResumeStartChoices
            templateName={selectedTemplateMeta?.name}
            uploadedCvName={uploadedCv ? uploadedCv.filename || "resume.pdf" : null}
            loadingUploadedCv={loadingUploadedCv || extracting}
            busy={creating}
            onUseUploadedCv={() => void importUploadedCv()}
            onUploadPdf={() => setImportSource("pdf")}
            onTalkToAi={() => setShowChatModeModal(true)}
            onLinkedIn={() => setImportSource("linkedin")}
            onUseSample={() => void handleUseSample()}
            submitted={submittedHackathonResume}
            resumes={hackathonResumes.data ?? []}
            loadingResumes={Boolean(hackathonSlug) && (hackathonMe.isLoading || hackathonResumes.isLoading)}
            onOpenResume={(resumeId) => router.push(resumeEditorPath(resumeId))}
          />
          <ResumeBuilderChatModeModal open={showChatModeModal && !aiOff} onOpenChange={setShowChatModeModal} onSelect={openAiChat} />
        </>
      );
    }

    const heading =
      view === "processing"
        ? { badge: "Almost there", title: "Building your resume.", description: "Your details are going into the template as a draft you can edit line by line." }
        : importSource === "chat"
          ? { badge: "New resume", title: "Chat with Live AI", description: "Paste your full profile or answer guided questions. Skip anytime and build with what you have." }
          : importSource === "linkedin"
            ? { badge: "New resume", title: "Connect your LinkedIn profile", description: "We’ll fetch your public LinkedIn data and enhance it with AI for recruiters and ATS." }
            : { badge: "New resume", title: "Upload your resume PDF", description: "Any old resume PDF works — we’ll pull your details into a fresh design." };
    const backButton = (
      <Button variant="outline" className={resumeBuilderOutlineButton} onClick={back}>
        <ArrowLeft className="mr-2 h-4 w-4" />
        Back
      </Button>
    );

    return (
      <>
        <section className="relative overflow-hidden rounded-[22px] border border-border bg-card">
          <div aria-hidden className="bg-blueprint mask-fade pointer-events-none absolute inset-0 opacity-70" />
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(45%_70%_at_8%_0%,rgba(115,103,240,.13),transparent_70%),radial-gradient(40%_70%_at_95%_20%,rgba(31,143,255,.09),transparent_70%)]" />
          <div className="relative p-6 md:p-8">
            <Link href={backHref} className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-muted-foreground transition-colors hover:text-foreground">
              <ArrowLeft className="h-4 w-4" /> Back
            </Link>
            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
              <div>
                <Eyebrow>{heading.badge.toUpperCase()}</Eyebrow>
                <h1 className="text-balance mt-4 text-[30px] font-black leading-[1.04] tracking-[-0.045em] text-foreground md:text-[40px]">
                  {heading.title}
                </h1>
                <p className="text-balance mt-3 max-w-[62ch] text-[15px] leading-relaxed text-muted-foreground md:text-[16px]">
                  {heading.description}
                </p>
              </div>
              {selectedTemplateMeta ? (
                <div className="flex items-center gap-3 rounded-2xl border border-border bg-background/70 p-2.5 pr-4 backdrop-blur">
                  <div className="relative h-[68px] w-[52px] shrink-0 overflow-hidden rounded-lg border border-border bg-white">
                    {selectedTemplateMeta.preview?.startsWith("/") ? (
                      <Image src={selectedTemplateMeta.preview} alt="" fill sizes="52px" className="object-cover object-top" />
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <p className="font-[family-name:var(--font-geist-mono)] text-[10.5px] text-muted-foreground">TEMPLATE</p>
                    <p className="truncate text-[14px] font-semibold text-foreground">{selectedTemplateMeta.name}</p>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </section>

        {view === "processing" ? (
          <ResumeBuilderProcessingView
            label={processingLabel}
            messageIndex={liveStep ? liveBuildStepIndex(liveStep) : processingMessageIndex}
            messages={liveStep ? LIVE_BUILD_STEPS.map((s) => s.label) : processingMessages}
          />
        ) : (
          <>
            {errorBanner}
            {importSource === "chat" ? (
              aiPanel(back)
            ) : importSource === "linkedin" ? (
              <ResumeBuilderLinkedInForm
                value={linkedinHandle}
                onChange={setLinkedinHandle}
                onSubmit={() => handleLinkedInContinue(linkedinHandle)}
                footer={
                  <div className={resumeBuilderFooterActions}>
                    {backButton}
                    <Button className={resumeBuilderPrimaryButton} onClick={() => handleLinkedInContinue(linkedinHandle)} disabled={!linkedinHandle.trim()}>
                      Continue
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  </div>
                }
              />
            ) : (
              <ResumeBuilderPdfDropzone
                uploadedFile={uploadedFile}
                extracting={extracting}
                parts={resumeText ? findResumeParts(resumeText) : null}
                isDragActive={isDragActive}
                maxSizeLabel={PDF_RESUME_MAX_LABEL}
                getRootProps={getRootProps}
                getInputProps={getInputProps}
                onRemoveFile={dropUpload}
                footer={
                  <div className={resumeBuilderFooterActions}>
                    {backButton}
                    {uploadedFile ? (
                      <Button className={resumeBuilderPrimaryButton} onClick={() => (aiOff ? proceedFromPdf(false) : setEnhanceChoiceOpen(true))} disabled={extracting}>
                        Continue
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                }
              />
            )}
          </>
        )}
        <ResumeEnhanceChoiceDialog
          open={enhanceChoiceOpen && !aiOff}
          onOpenChange={setEnhanceChoiceOpen}
          onSkip={() => proceedFromPdf(false)}
          onEnhance={() => proceedFromPdf(true)}
        />
      </>
    );
  }

  return (
    <div {...(quickHackathon ? {} : getRootProps())} className={cn(dash2026Scope, resumeBuilderPage, !quickHackathon && "min-h-[calc(100svh-9rem)]")}>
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

      {quickHackathon && view !== "check" ? hackathonScreens() : newResumeScreens()}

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
