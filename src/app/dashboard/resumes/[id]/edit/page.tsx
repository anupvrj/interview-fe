"use client";
import { sectionDesignOf, supportsListDesigns, withSectionDesign } from "@/lib/resume-section-designs";

import {
  useEffect,
  useLayoutEffect,
  useState,
  useCallback,
  useRef,
  useMemo,
  type SetStateAction,
} from "react";
import "@/styles/mercury-template.css";
import { useAuth, useUser } from "@clerk/nextjs";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useParams, useSearchParams, usePathname } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { IconTooltipButton } from "@/components/ui/icon-tooltip-button";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CircleHelp,
  Download,
  Loader2,
  CheckCircle2,
  Eye,
  X,
  Check,
  Upload,
  Undo2,
  Redo2,
  History,
  Link2,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import {
  Resume,
  ResumeTemplate,
  resumeApi,
  apiClient,
  rememberResumeRevision,
  RESUME_CONFLICT_EVENT,
  type ResumeConflictDetail,
} from "@/lib/api";
import {
  normalizeExperienceList,
} from "@/lib/resume-date-utils";
import {
  ensureResumePersonalInfo,
  normalizeProjectsList,
} from "@/lib/resume-data-import";
import { isATSReportV3, UNFINISHED_CHECK_MESSAGE } from "@/types/atsReport";
import { readDoneCards, saveDoneCards } from "@/lib/atsDoneCards";
import { insightsFromAtsReport } from "@/lib/ats-insights";
import { ResumePreview, type ResumePreviewHandle } from "@/components/ResumePreview";
import { getExtendedTemplate } from "@/lib/templateConfigs";
import { getTemplateStyle } from "@/lib/templateRenderer";
import { resumeEditorFormArea, resumeEditorPage } from "@/components/resume-editor/resumeEditorStyles";
import { cn } from "@/lib/utils";
import { appPrimaryButton } from "@/lib/app-theme";
import { safeAppRedirectPath } from "@/lib/post-sign-in-redirect";
import { isHackathonTrialContextFromUrl } from "@/lib/hackathon-trial-suppress";
import { hackathonSlugFromDashboardPath, resumeHackathonReturnTo } from "@/lib/interview-return-to";
import { eventTargets, hackathonApi, toHackathonError } from "@/features/hackathon/api";
import { hackathonKeys } from "@/features/hackathon/hooks";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { compileResumePdfFromPreviewContainer } from "@/lib/compile-resume-pdf-from-dom";
import { nextFrames } from "@/lib/next-frames";
import { OverflowMenu } from "@/components/ui/overflow-menu";
import { ChromeIcon } from "@/components/chrome-extension/ChromeIcon";
import {
  getChromeExtensionHref,
  isExternalChromeExtensionHref,
} from "@/components/chrome-extension/AddToChromeButton";
import {
  downloadPdfFromUrl,
  fetchPdfBlobFromUrl,
  resumePdfFilenameFromResume,
  resumeTitleFromDownload,
  sanitizeDownloadFilename,
  sanitizePdfFilename,
  triggerBlobDownload,
} from "@/lib/download-pdf";
import {
  ensureExtensionSession,
  loadExtensionAttachSession,
  notifyExtensionResumeCompiled,
  pingInterviewTrixExtension,
  requestLastScannedJob,
} from "@/lib/extension-resume-sync";
import { MIN_JOB_DESCRIPTION_CHARS, tailoredCopyTitle } from "@/lib/extension-job-handoff";
import { trimJobDescriptionForSend } from "@/lib/job-description-limits";
import { ExtensionSyncedDialog } from "@/components/chrome-extension/ExtensionSyncedDialog";
import {
  mergeLayoutPaddingWithTemplateStyle,
  resolveLayoutPaddingMm,
} from "@/lib/resume-page-dimensions";
import { TrialUpsellDialog } from "@/components/upsell/TrialUpsellDialog";
import { PlaceholderDataDialog } from "@/components/resume-editor/PlaceholderDataDialog";
import { CanvasEditProvider, type CanvasEditApi } from "@/components/resume-canvas/CanvasEditContext";
import {
  CanvasInteractionLayer,
  type CanvasFocus,
  type CanvasInteractionHandlers,
  type CanvasSectionRef,
} from "@/components/resume-canvas/CanvasInteractionLayer";
import { StudioSidebar, StudioTabBar, type CanvasPanel, type StudioProps } from "@/components/resume-canvas/CanvasChrome";
import { fieldUnchangedSinceFocus } from "@/components/resume-canvas/Editable";
import { AddSectionDialog, ADDABLE_SECTIONS } from "@/components/resume-canvas/AddSectionDialog";
import { TemplatesPanel } from "@/components/resume-canvas/TemplatesPanel";
import { ShareLinkDialog } from "@/components/resume-canvas/ShareLinkDialog";
import { parseTags, serialiseTags } from "@/components/resume-canvas/TagListPopover";
import { FixMistakesPanel, buildFixItems, findingsOnText, fixMarks, placeholderFindingsToIssues, withoutSetAside, type FixItem } from "@/components/resume-canvas/FixMistakesPanel";
import { reportPage, reportPageText, type ReportPage } from "@/components/resume-canvas/reportPage";
import { AtsIssuePeekBar } from "@/components/resume-canvas/AtsIssuePeekBar";
import { SampleTextNotice } from "@/components/resume-canvas/SampleTextNotice";
import { EditorGuide, type EditorGuideHandle } from "@/components/resume-canvas/guide/EditorGuide";
import { guideHasContact, guideHasContent } from "@/components/resume-canvas/guide/guideChecklist";
import { TailorPanel } from "@/components/resume-canvas/TailorPanel";
import { keywordOnResume, partialJobKeywords, resumePlainText } from "@/components/resume-canvas/jobKeywords";
import { OutlinePanel } from "@/components/resume-canvas/OutlinePanel";
import { VersionHistoryDialog } from "@/components/resume-canvas/VersionHistoryDialog";
import { DownloadDialog } from "@/components/resume-canvas/DownloadDialog";
import { TemplateTryOn } from "@/components/resume-canvas/TemplateTryOn";
import { atsPlainText } from "@/components/resume-canvas/atsPlainText";
import { summaryVisible, visibleResumeContent } from "@/lib/resume-visible-content";
import type { CanvasMark } from "@/components/resume-canvas/CanvasInteractionLayer";
import { TEXT_SIZE_MAX, TEXT_SIZE_MIN } from "@/components/resume-canvas/RichTextToolbar";
import { type AiBlock, type AiScope, type AiTarget } from "@/components/resume-canvas/AiAssistPanel";
import { AiAssistPopover, type AiAssistAnchor } from "@/components/resume-canvas/AiAssistPopover";
import { rebuildLike } from "@/lib/aiFormat";
import { WhatsLeftCard } from "@/components/resume-canvas/WhatsLeftCard";
import { TellUsAboutYouDialog } from "@/components/resume-canvas/TellUsAboutYouDialog";
import { CoverLetterDialog } from "@/components/resume-canvas/CoverLetterDialog";
import { PanelHeader } from "@/components/resume-canvas/PanelHeader";
import { StylePanel } from "@/components/resume-canvas/StylePanel";
import { PeerSkillsCard } from "@/components/resume-canvas/PeerSkillsCard";
import { dateOfBirthForStorage } from "@/lib/dateOfBirth";
import { CommandPalette, type PaletteAction } from "@/components/resume-canvas/CommandPalette";
import { explainChanges, reviewTitle, type AiChange } from "@/lib/aiChangeReasons";
import { nextFitStep } from "@/lib/fitLayout";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { track } from "@/lib/analytics/productEvents";
import { addLine, addLineTo, bulletsOf, entryNamed, fillSlot, personalFieldsToClear, removeLine, roleForQuote, whatsLeft } from "@/lib/aiBuildMetaApply";
import type { SkillPlacementApi } from "@/components/resume-canvas/SkillPlacementBox";
import { linesBefore, linesOf, normaliseSpaces, selectedLines, selectionInLine, type SelectedLines } from "@/lib/aiSelection";
import {
  addEntry,
  changedTextLines,
  deleteEntry,
  duplicateEntry,
  entryNames,
  escapeHtmlText,
  entryDates,
  getAtPath,
  isEntrySection,
  moveEntry,
  setAtPath,
  withEntryDates,
  withEntryNames,
} from "@/components/resume-canvas/canvasOps";

import {
  fetchResumePlaceholderIssues,
  type ResumePlaceholderIssue,
} from "@/lib/resume-placeholder-check";
import { useEntitlements } from "@/hooks/useEntitlements";
import { useDashboardInvalidation } from "@/hooks/useDashboardInvalidation";
import { applyAtsIssueFixToResume } from "@/lib/atsIssueApply";
import { applySuggestion, lineContaining, looseText, replaceLines, textAtLocation, type SuggestionAt } from "@/lib/suggestionApply";
import { moveSectionWithinColumn, organizeSectionColumns, sectionMoveBounds } from "@/lib/sectionLayout";
import { fetchTemplateCssForPdf, serializeResumePagesHtml } from "@/lib/resume-pdf-export";
import { waitForResumePaginationSettled } from "@/lib/wait-for-resume-pagination";
import { clearEditorDraft, readEditorDraft, readEditorPlace, saveEditorDraft, saveEditorPlace, type EditorPlace } from "@/lib/editorDraft";
import { AUTH_LOST_EVENT, resumeRevisionFor } from "@/lib/api";
import type { AtsParseResult } from "@/lib/api";
import { flashAppliedChange } from "@/components/resume-canvas/flashAppliedChange";
import {
  resolveSectionColumn,
  toSectionOrderPayload,
  type SectionWithColumn,
} from "@/lib/sectionColumnUtils";
import { keepSectionOrder } from "@/lib/keepSectionOrder";
import { ProfilePictureCropper } from "@/components/ProfilePictureCropper";
import { PersonalDetailsDialog } from "@/components/resume-canvas/PersonalDetailsDialog";
import { ImportResumeDialog } from "@/components/resume-editor/ImportResumeDialog";
import { RearrangeSectionsDialog } from "@/components/resume-editor/RearrangeSectionsDialog";
import { ResumeEditorTitle } from "@/components/resume-editor/ResumeEditorTitle";
import { TemplateStyleLoader } from "@/components/TemplateStyleLoader";
import {
  canDeleteEmptyResumePage,
  isEmptyResumePageBand,
} from "@/lib/resume-page-delete";
import type { ResumePaginationSnapshot } from "@/components/PaginatedPreview";
import { buildResumeTemplateApplication, resumeInDesign } from "@/lib/applyResumeTemplate";
import { fillMissingArrangement } from "@/lib/fillMissingArrangement";
import { revertAiChanges, type ResumeWords } from "@/lib/revertAiChanges";
import { debugResumePagination } from "@/lib/debug-resume-pagination";
import { useResumeEditorHistory } from "@/hooks/useResumeEditorHistory";
import { useResumeSaveQueue } from "@/hooks/useResumeSaveQueue";
import { typedField, withCustomSection, withFieldValue, withSummary } from "@/lib/pageField";
import { useMobileResumeEditor } from "@/hooks/useMobileResumeEditor";
import { useResumeEditorTabs } from "@/hooks/useResumeEditorTabs";
import { useResumeAnalysisConfig } from "@/hooks/useResumeAnalysisConfig";
import { applyResumeEditorSnapshot, type ResumeEditorLayout, type ResumeEditorSnapshot } from "@/lib/resume-editor-history";
import { featureOffMessage, resumeRefusalFrom, useResumePolicyGuard, type ResumeFeature } from "@/components/b2b/student/ResumePolicyGuard";
import { ResumeFeatureGate, ResumeFeatureOffNotice } from "@/components/b2b/student/ResumePolicyNotice";

interface Section {
  id: string;
  type:
    | "personalInfo"
    | "profileSummary"
    | "experience"
    | "education"
    | "skills"
    | "projects"
    | "achievements"
    | "languages"
    | "certificates"
    | "interests"
    | "courses"
    | "awards"
    | "organisations"
    | "publications"
    | "references"
    | "declaration"
    | "spacer"
    | "custom";
  title: string;
  visible: boolean;
  expanded: boolean;
  column?: "left" | "right";
}

/** What carries on after the sample-text check. */
type PreflightAction = "download" | "docx" | "txt" | "share" | "hackathon";

/** The resume before / after an AI rewrite, for "Undo all". */
type AiReviewSnapshot = ResumeWords & { sections: Section[] };

function withFirstVisibleExpanded(sections: Section[]): Section[] {
  let expandedAssigned = false;
  return sections.map((s) => {
    if (s.visible && !expandedAssigned) {
      expandedAssigned = true;
      return { ...s, expanded: true };
    }
    return { ...s, expanded: false };
  });
}

/**
 * Coerce an experience/project description (string or array) into HTML suitable
 * for the rich-text editor. Mirrors ResumeRenderer: a single array element that
 * is already a list (<ul>/<ol>) is passed through as-is, so tailored content
 * stored as ["<ul>...</ul>"] is not wrapped into invalid `<p><ul>...</ul></p>`.
 */
function descriptionToEditorHtml(description: unknown): string {
  if (typeof description === "string") return description;
  if (Array.isArray(description)) {
    const items = description.map((d) => String(d).trim()).filter(Boolean);
    if (items.length === 0) return "";
    if (
      items.length === 1 &&
      (/<ul[\s>]/i.test(items[0]) || /<ol[\s>]/i.test(items[0]))
    ) {
      return items[0];
    }
    return items.map((item) => `<p>${item}</p>`).join("");
  }
  return description == null ? "" : String(description);
}

/** Plain text of a stored rich-text field (for AI rewrites). */
function htmlToPlainText(html: string): string {
  return html.replace(/<\/(p|li|div)>|<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

/** A short key for a long text (which full check a stored list belongs to). */
function textHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}



/** Phones: zoom for reading an ATS issue picked from the report (the fitted page is ~40%). */
const MOBILE_ISSUE_ZOOM = 85;
export default function EditResumePage() {
  const { user, isLoaded } = useUser();
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const params = useParams();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const suppressHackathonTrial = isHackathonTrialContextFromUrl(pathname, searchParams);
  const resumeId = params.id as string;
  const wantsExtensionSync = searchParams.get("extensionSync") === "1";
  const queryReturnTo = safeAppRedirectPath(searchParams.get("returnTo"));
  // Opened from the hackathon before (this browser): keep offering "Submit to Hackathon".
  const [rememberedReturnTo, setRememberedReturnTo] = useState<string | null>(null);
  useEffect(() => {
    setRememberedReturnTo(resumeHackathonReturnTo(resumeId, queryReturnTo));
  }, [resumeId, queryReturnTo]);
  const resumeReturnTo = queryReturnTo ?? rememberedReturnTo;
  const returnsToHackathon = Boolean(hackathonSlugFromDashboardPath(resumeReturnTo));
  const resumeReturnLabel =
    searchParams.get("returnLabel")?.slice(0, 40) || (returnsToHackathon ? "Hackathon" : "previous page");
  const [savingAndReturning, setSavingAndReturning] = useState(false);
  /** Which part of "Save and return" is running, so the button doesn't say "Creating PDF" throughout. */
  const [saveReturnPhase, setSaveReturnPhase] = useState<"pdf" | "submit" | "done">("pdf");
  /** Save and return stopped at a step: say which, offer Retry (the user stays in the editor). */
  const [saveReturnError, setSaveReturnError] = useState<string | null>(null);

  const [mounted, setMounted] = useState(false);
  const [resume, setResumeState] = useState<Resume | null>(null);
  const [template, setTemplate] = useState<ResumeTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [pdfFailed, setPdfFailed] = useState(false);
  /**
   * Sample data found before Download / Share / "Save and return to Hackathon".
   */
  const [preflight, setPreflight] = useState<{
    issues: ResumePlaceholderIssue[];
    action: PreflightAction;
    /** "Remove sample entries" preview: undefined while loading, null when unavailable. */
    cleanup?: Awaited<ReturnType<typeof resumeApi.cleanupPlaceholders>> | null;
  } | null>(null);
  /** After "Remove samples & submit/download": carry on once the cleaned resume has rendered. */
  const [continueAfterCleanup, setContinueAfterCleanup] = useState<PreflightAction | null>(null);
  const [extensionSyncState, setExtensionSyncState] = useState<
    "idle" | "syncing" | "synced" | "error" | "missing-extension"
  >("idle");
  const [trialUpsellOpen, setTrialUpsellOpen] = useState(false);
  const [syncDialogOpen, setSyncDialogOpen] = useState(false);
  const { canUse, data: entitlements } = useEntitlements();
  // Institute workspace: the institute's AI features instead of the personal plan, never an upsell.
  const resumePolicy = useResumePolicyGuard();
  const aiOff = resumePolicy.featureOff.aiWriter;
  const { invalidate } = useDashboardInvalidation();
  const atsOff = resumePolicy.featureOff.atsCheck;
  // Super Admin switches for single ATS checks and the tools inside the ATS / Job match tabs.
  const { isFeatureOn: editorFeatureOn, betaTools, applyToReport } = useResumeAnalysisConfig();
  const [refreshingATS, setRefreshingATS] = useState(false);
  const [displayAtsScore, setDisplayAtsScore] = useState<number | null>(null);
  /** This visit, the ATS findings have been worked out on the resume as it is. */
  const [findingsFresh, setFindingsFresh] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  // Set when a save was refused because another tab/device saved this resume first.
  const [saveConflict, setSaveConflict] = useState<ResumeConflictDetail | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const previewRef = useRef<ResumePreviewHandle>(null);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [layout, setLayoutState] = useState<{
    type: "single" | "double";
    columnWidths: { left: number; right: number };
    padding?: { top: number; bottom: number; left: number; right: number };
    fontSize?: {
      heading?: number;
      subheading?: number;
      body?: number;
      small?: number;
      sectionHeader?: number;
    };
    fontFamily?: string;
    dismissedEmptyTrailingPages?: number;
    dateFormat?: string;
    /** Per-section designs picked on the page ({ skills: "columns-3" }). */
    sectionDesigns?: Record<string, string>;
    columnWidthsSet?: boolean;
  } | null>(null);

  // Effective typography: template defaults merged with layout overrides (for Layout UI)
  const effectiveTypography = useMemo(() => {
    if (!template || !layout) return null;
    const base = getTemplateStyle(getExtendedTemplate(template));
    return {
      fontSize: {
        heading: layout.fontSize?.heading ?? base.fontSize.heading,
        subheading: layout.fontSize?.subheading ?? base.fontSize.subheading,
        body: layout.fontSize?.body ?? base.fontSize.body,
        small: layout.fontSize?.small ?? base.fontSize.small,
        sectionHeader:
          layout.fontSize?.sectionHeader ?? base.sectionHeader.fontSize,
      },
      fontFamily: layout.fontFamily ?? base.fontFamily,
    };
  }, [template, layout]);

  const FONT_FAMILY_OPTIONS = [
    { value: "Arial, sans-serif", label: "Arial" },
    { value: "Georgia, serif", label: "Georgia" },
    { value: "Times New Roman, serif", label: "Times New Roman" },
    { value: "'Zilla Slab', serif", label: "Zilla Slab" },
    { value: "'Open Sans', sans-serif", label: "Open Sans" },
    { value: "'Lato', sans-serif", label: "Lato" },
    { value: "'Roboto', sans-serif", label: "Roboto" },
    { value: "'Source Sans 3', sans-serif", label: "Source Sans 3" },
    { value: "'Merriweather', serif", label: "Merriweather" },
    { value: "'PT Sans', sans-serif", label: "PT Sans" },
  ];

  const fontFamilyOptions = useMemo(() => {
    const current = effectiveTypography?.fontFamily;
    if (!current) return FONT_FAMILY_OPTIONS;
    if (FONT_FAMILY_OPTIONS.some((opt) => opt.value === current)) {
      return FONT_FAMILY_OPTIONS;
    }
    const shortLabel =
      current
        .split(",")[0]
        ?.replace(/^['"]|['"]$/g, "")
        .trim() || "Custom";
    // The template's own stack ("'Zilla Slab', 'Roboto Slab', …") is the same font as the
    // listed one: reuse that entry instead of listing it twice.
    if (FONT_FAMILY_OPTIONS.some((opt) => opt.label === shortLabel)) {
      return FONT_FAMILY_OPTIONS.map((opt) => (opt.label === shortLabel ? { ...opt, value: current } : opt));
    }
    return [{ value: current, label: shortLabel }, ...FONT_FAMILY_OPTIONS];
  }, [effectiveTypography?.fontFamily]);

  const selectedFontFamily = useMemo(() => {
    const current = effectiveTypography?.fontFamily;
    if (!current) return FONT_FAMILY_OPTIONS[0].value;
    const exact = fontFamilyOptions.find((opt) => opt.value === current);
    return exact?.value ?? FONT_FAMILY_OPTIONS[0].value;
  }, [effectiveTypography?.fontFamily, fontFamilyOptions]);

  /** Keep preview/PDF aligned when template state updates before resume syncs from API. */
  const previewResume = useMemo(() => {
    if (!resume || !template) return resume;
    if (resume.templateId === template.id) return resume;
    return { ...resume, templateId: template.id };
  }, [resume, template]);

  // Initialize sections as empty - will be populated from database
  const [sections, setSectionsState] = useState<Section[]>([]);
  const [viewMode, setViewMode] = useState<"edit" | "ats">("edit");
  const { isMobile } = useMobileResumeEditor();
  const [canvasPanel, setCanvasPanel] = useState<CanvasPanel | null>(null);
  /** ATS score, Job match and AI Coach can each be switched off by a super admin (or the institute). */
  const editorTabs = useResumeEditorTabs(resumePolicy.featureOff.jobMatch);
  const [canvasFocus, setCanvasFocus] = useState<CanvasFocus | null>(null);
  const [addSectionAfter, setAddSectionAfter] = useState<{ afterId: string | null } | null>(null);
  /** True while the PDF is captured from the page, so it gets plain (non-editable) markup. */
  const [pdfCapture, setPdfCapture] = useState(false);
  /** A download has started but not copied the page yet: leaving waits for that (about a second). */
  const pdfNeedsPage = useRef(false);
  const leftEditor = useRef(false);
  useEffect(() => {
    leftEditor.current = false;
    return () => {
      leftEditor.current = true;
      // The list they go back to shows this resume's new name, score and picture.
      void invalidate(["resumes"]);
    };
  }, [invalidate]);
  const [sharing, setSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  /** Template being previewed with this resume before applying it. */
  const [tryOnTemplate, setTryOnTemplate] = useState<ResumeTemplate | null>(null);
  const [downloadDialogOpen, setDownloadDialogOpen] = useState(false);
  /** File name picked in the download dialog (used by the next PDF compile). */
  const downloadFilenameRef = useRef<string | null>(null);
  /** File name for a Word / plain-text copy. */
  const copyNameRef = useRef("");
  /** Score panel: issues fixed/ignored this session, and the one picked to show on the page. */
  const [fixResolved, setFixResolved] = useState<Set<string>>(() => new Set());
  const [activeMarkIds, setActiveMarkIds] = useState<string[]>([]);
  const activeMarkId = activeMarkIds[activeMarkIds.length - 1] ?? null;
  /** First-run editor guide (tour, setup checklist, beacons). */
  const guideRef = useRef<EditorGuideHandle>(null);
  /** Sample text still on the resume (live check — the same one downloads and submits use). */
  const [livePlaceholders, setLivePlaceholders] = useState<ResumePlaceholderIssue[]>([]);
  const guideHasSample = livePlaceholders.length > 0;
  /** Hackathon guide: the event's ATS goal. */
  const [guideAtsTarget, setGuideAtsTarget] = useState<number | null>(null);
  /** Phones: the ATS issue being shown on the page while the sheet steps aside. */
  const [peekId, setPeekId] = useState<string | null>(null);
  /** AI tailoring under review: what the resume looked like before, and the lines it changed. */
  const [aiReview, setAiReview] = useState<{
    before: AiReviewSnapshot;
    /** Right after the rewrite: what differs from it now is the user's. */
    after: AiReviewSnapshot;
    lines: string[];
    /** Each change with the line it replaced and why (computed from the text). */
    changes?: AiChange[];
    /** Rewritten for a job, not just improved. */
    forJob?: boolean;
  } | null>(null);
  const [aiReviewListOpen, setAiReviewListOpen] = useState(false);
  /** Job match: keywords the user marked as not relevant for this job. */
  const [excludedKeywords, setExcludedKeywords] = useState<Set<string>>(() => new Set());
  const [aiTarget, setAiTarget] = useState<AiTarget | null>(null);
  /** On-page AI Coach chat (replaces the left-rail AI panel). */
  const [aiAssistOpen, setAiAssistOpen] = useState(false);
  const [aiAssistAnchor, setAiAssistAnchor] = useState<AiAssistAnchor | null>(null);
  /** Live DOM node to float under (tracks scroll). */
  const [aiAssistAnchorEl, setAiAssistAnchorEl] = useState<HTMLElement | null>(null);
  const [canvasNotice, setCanvasNotice] = useState<string | null>(null);
  const canvasNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const canvasRootRef = useRef<HTMLDivElement>(null);
  // Delete section dialog state
  const [changingTemplate, setChangingTemplate] = useState(false);
  const [importResumeOpen, setImportResumeOpen] = useState(false);
  const [rearrangeSectionsOpen, setRearrangeSectionsOpen] = useState(false);
  const [matchingJob, setMatchingJob] = useState(false);
  // Remembers the JD last used to tailor this session so reopening the dialog
  // reflects the latest input instead of the stale creation-time JD.
  const [lastMatchedJd, setLastMatchedJd] = useState<string | null>(null);
  // Confirmation before the (irreversible-after-reload) overwrite tailoring.
  const [confirmMatchOpen, setConfirmMatchOpen] = useState(false);
  /** "Rewrite for this job": a new copy (recommended) or this resume. */
  const [tailorTarget, setTailorTarget] = useState<"copy" | "update">("copy");
  /** Where "Rewrite for this job" goes: a copy, unless the institute allows no new resumes. */
  const chosenTailorTarget = resumePolicy.createBlock ? "update" : tailorTarget;
  const [pendingMatchJd, setPendingMatchJd] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [sectionToDelete, setSectionToDelete] = useState<{
    id: string;
    title: string;
    type: string;
  } | null>(null);
  const [pageDeleteDialogOpen, setPageDeleteDialogOpen] = useState(false);
  const [pendingPageDelete, setPendingPageDelete] = useState<{
    pageNumber: number;
  } | null>(null);
  const paginationSnapshotRef = useRef<ResumePaginationSnapshot>({
    pages: [],
    rawPages: [],
    pageUnits: [],
    measureRoot: null,
    isCalculated: false,
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (mounted && isLoaded && user && resumeId) {
      localStorage.setItem("clerk-user-id", user.id);
      void ensureExtensionSession();
      loadResume();
    }
  }, [mounted, isLoaded, user, resumeId]);

  const viewParam = searchParams.get("view");
  useEffect(() => {
    if (viewParam === "ats") {
      setViewMode("ats");
      // A ?view=ats link means "show me the ATS check": open its panel on the canvas too.
      setCanvasPanel((current) => current ?? "fix");
    } else if (viewParam === "job") {
      // From the report's "Job keywords": the job match panel with its keyword table.
      setCanvasPanel("tailor");
    }
  }, [viewParam]);

  /** The person has left the editor: what finishes after that must not navigate. */
  const leftRef = useRef(false);
  useEffect(() => {
    leftRef.current = false;
    return () => {
      leftRef.current = true;
    };
  }, []);

  const resumeRef = useRef(resume);
  const layoutRef = useRef(layout);
  const sectionsRef = useRef(sections);

  useEffect(() => {
    resumeRef.current = resume;
  }, [resume]);

  useEffect(() => {
    layoutRef.current = layout;
  }, [layout]);

  useEffect(() => {
    sectionsRef.current = sections;
  }, [sections]);

  const loadingRef = useRef(loading);
  loadingRef.current = loading;
  /** The page field being typed in: its words reach `resume` only when the caret leaves it. */
  const typingFieldRef = useRef<HTMLElement | null>(null);

  /** The resume as it is right now, words still being typed included. */
  const readForSave = useCallback(() => {
    const current = resumeRef.current;
    const currentLayout = layoutRef.current;
    const currentSections = sectionsRef.current;
    if (loadingRef.current || !current || !currentLayout || currentSections.length === 0) return null;
    if (typingFieldRef.current && !typingFieldRef.current.isConnected) typingFieldRef.current = null;
    return { resume: current, sections: currentSections, layout: currentLayout, typed: typedField(typingFieldRef.current) };
  }, []);
  type EditorSave = NonNullable<ReturnType<typeof readForSave>>;
  const withTypedWords = (save: EditorSave) =>
    save.typed ? withFieldValue(save.resume, save.sections, save.typed.path, save.typed.value) : save;

  // Every save goes through one queue (see useResumeSaveQueue).
  const { queue: saveQueue, status: saveStatus } = useResumeSaveQueue<EditorSave>(resumeId, {
    read: readForSave,
    // Scores and reports change `resume` too, but aren't saved from here.
    same: (a, b) =>
      (["title", "templateId", "content", "profileSummary", "aiBuildMeta"] as const).every((k) => a.resume[k] === b.resume[k]) &&
      a.sections === b.sections &&
      a.layout === b.layout &&
      a.typed?.path === b.typed?.path &&
      a.typed?.value === b.typed?.value,
    send: async (save, extras) => {
      const { resume: current, sections: currentSections } = withTypedWords(save);
      // Under its own id: by the time this runs the route may show another resume.
      await resumeApi.update(current.resumeId, {
        title: current.title,
        templateId: current.templateId,
        content: current.content,
        profileSummary: current.profileSummary,
        sectionOrder: toSectionOrderPayload(currentSections),
        layout: save.layout,
        ...(current.aiBuildMeta ? { aiBuildMeta: current.aiBuildMeta } : {}),
        ...extras,
      });
    },
    // Another tab saved first: the conflict banner takes over.
    isConflict: (error) => {
      const response = (error as { response?: { status?: number; data?: { code?: string } } })?.response;
      return response?.status === 409 && response.data?.code === "RESUME_CHANGED_ELSEWHERE";
    },
    onSaved: () => {
      setLastSaved(new Date());
      // The last save lands after the list has opened. Asked twice: the first may only wait for
      // an answer already on its way, from before this save.
      if (leftEditor.current) void invalidate(["resumes"]).then(() => invalidate(["resumes"]));
    },
  });
  const hasChanges = saveStatus.dirty;
  const autoSaving = saveStatus.saving;
  const setHasChanges = useCallback(
    (changed: boolean) => (changed ? saveQueue.markDirty() : saveQueue.markSaved()),
    [saveQueue],
  );
  const markResumeDirty = useCallback(() => saveQueue.markDirty(), [saveQueue]);

  const editorHistory = useResumeEditorHistory();
  const isApplyingHistoryRef = useRef(false);
  const suppressHistoryRef = useRef(false);
  const historyTransactionDepthRef = useRef(0);
  const contentEditHistoryPendingRef = useRef(false);
  const contentEditHistoryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const getEditorSnapshot = useCallback(() => {
    const currentResume = resumeRef.current;
    const currentLayout = layoutRef.current;
    const currentSections = sectionsRef.current;
    if (!currentResume || !currentLayout) {
      throw new Error("Resume editor snapshot is not ready");
    }
    return {
      resume: currentResume,
      sections: currentSections,
      layout: currentLayout as ResumeEditorLayout,
    };
  }, []);

  const shouldRecordHistory = useCallback(() => {
    return (
      !isApplyingHistoryRef.current &&
      !suppressHistoryRef.current &&
      historyTransactionDepthRef.current === 0 &&
      !!resumeRef.current &&
      !!layoutRef.current
    );
  }, []);

  const recordImmediateHistory = useCallback(() => {
    if (!shouldRecordHistory()) return;
    editorHistory.record(getEditorSnapshot());
  }, [editorHistory, getEditorSnapshot, shouldRecordHistory]);

  const recordDebouncedHistory = useCallback(() => {
    if (!shouldRecordHistory()) return;
    if (!contentEditHistoryPendingRef.current) {
      recordImmediateHistory();
      contentEditHistoryPendingRef.current = true;
    }
    if (contentEditHistoryTimerRef.current) {
      clearTimeout(contentEditHistoryTimerRef.current);
    }
    contentEditHistoryTimerRef.current = setTimeout(() => {
      contentEditHistoryPendingRef.current = false;
      contentEditHistoryTimerRef.current = null;
    }, 800);
  }, [recordImmediateHistory, shouldRecordHistory]);

  /**
   * Add / move / duplicate / delete is one undo step of its own: never folded into the typing
   * just before it (the field commits on blur first), and the update right after it doesn't
   * record a second step.
   */
  const recordStepHistory = useCallback(() => {
    if (contentEditHistoryTimerRef.current) clearTimeout(contentEditHistoryTimerRef.current);
    contentEditHistoryPendingRef.current = false;
    recordImmediateHistory();
    contentEditHistoryPendingRef.current = true;
    contentEditHistoryTimerRef.current = setTimeout(() => {
      contentEditHistoryPendingRef.current = false;
      contentEditHistoryTimerRef.current = null;
    }, 0);
  }, [recordImmediateHistory]);

  const beginHistoryTransaction = useCallback(() => {
    if (historyTransactionDepthRef.current === 0) {
      recordImmediateHistory();
    }
    historyTransactionDepthRef.current += 1;
  }, [recordImmediateHistory]);

  const endHistoryTransaction = useCallback(() => {
    historyTransactionDepthRef.current = Math.max(
      0,
      historyTransactionDepthRef.current - 1,
    );
  }, []);

  const setResume = useCallback(
    (action: SetStateAction<Resume | null>) => {
      recordDebouncedHistory();
      setResumeState(action);
    },
    [recordDebouncedHistory],
  );

  const setSections = useCallback(
    (action: SetStateAction<Section[]>) => {
      if (shouldRecordHistory()) {
        recordImmediateHistory();
      }
      setSectionsState(action);
    },
    [recordImmediateHistory, shouldRecordHistory],
  );

  const setLayout = useCallback(
    (action: SetStateAction<typeof layout>) => {
      if (shouldRecordHistory()) {
        recordImmediateHistory();
      }
      setLayoutState(action);
    },
    [recordImmediateHistory, shouldRecordHistory],
  );

  const invalidateAtsScoreDisplay = useCallback(() => {
    setDisplayAtsScore(null);
  }, []);

  const syncAtsScoreDisplayFromResume = useCallback((resumeData: Resume | null) => {
    // The server says when the resume has changed since that score.
    setDisplayAtsScore(
      resumeData && typeof resumeData.atsScore === "number" && resumeData.atsScoreCurrent !== false
        ? resumeData.atsScore
        : null,
    );
  }, []);

  const bumpPreviewKey = useCallback((reason: string) => {
    // A remount replaces the canvas scroller; bring the user back to where they were
    // once the re-paginated pages are tall enough (undo/redo, photo upload…).
    const top = document.querySelector<HTMLElement>(".rx-canvas-scroll")?.scrollTop ?? 0;
    setPreviewKey((prev) => {
      const next = prev + 1;
      debugResumePagination("previewKey:bump", { reason, next });
      return next;
    });
    if (top > 0) {
      let frames = 0;
      let settled = 0;
      const restore = () => {
        const el = document.querySelector<HTMLElement>(".rx-canvas-scroll");
        if (el && el.scrollHeight - el.clientHeight >= top - 1) {
          if (Math.abs(el.scrollTop - top) > 2) el.scrollTop = top;
          // Hold it a few frames: the new scroller can replace the old one late.
          if (++settled >= 8) return;
        }
        if (++frames < 150) requestAnimationFrame(restore);
      };
      requestAnimationFrame(restore);
    }
  }, []);

  const handleRearrangeDialogOpenChange = useCallback((open: boolean) => {
    setRearrangeSectionsOpen(open);
  }, []);

  /** The designs shown this visit: an undo past "Use this design" needs the old one. */
  const templatesSeenRef = useRef(new Map<string, ResumeTemplate>());
  if (template) templatesSeenRef.current.set(template.id, template);

  const applyEditorSnapshot = useCallback(
    (snapshot: ResumeEditorSnapshot) => {
      const current = resumeRef.current;
      if (!current) return;
      isApplyingHistoryRef.current = true;
      const restored = applyResumeEditorSnapshot(current, snapshot);
      setResumeState(restored);
      setSectionsState(snapshot.sections as Section[]);
      setLayoutState(snapshot.layout);
      resumeRef.current = restored;
      sectionsRef.current = snapshot.sections as Section[];
      layoutRef.current = snapshot.layout;
      setHasChanges(true);
      invalidateAtsScoreDisplay();
      const design = templatesSeenRef.current.get(restored.templateId);
      if (design && restored.templateId !== current.templateId) {
        setTemplate(design);
        bumpPreviewKey("undoTemplate");
      }
      // Otherwise no remount: the pages update in place (a remount blanked the whole canvas on
      // every undo / redo and lost the scroll position).
      requestAnimationFrame(() => {
        isApplyingHistoryRef.current = false;
      });
    },
    [bumpPreviewKey, invalidateAtsScoreDisplay, setHasChanges],
  );

  const handleUndo = useCallback(() => {
    try {
      const snapshot = editorHistory.undo(getEditorSnapshot());
      if (snapshot) applyEditorSnapshot(snapshot);
    } catch {
      // Snapshot not ready yet.
    }
  }, [applyEditorSnapshot, editorHistory, getEditorSnapshot]);

  const handleRedo = useCallback(() => {
    try {
      const snapshot = editorHistory.redo(getEditorSnapshot());
      if (snapshot) applyEditorSnapshot(snapshot);
    } catch {
      // Snapshot not ready yet.
    }
  }, [applyEditorSnapshot, editorHistory, getEditorSnapshot]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;
      const target = event.target as HTMLElement | null;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      // In a page field with nothing typed yet (like the one "Add item below" just focused),
      // undo/redo is the editor's. Once something is typed, the browser undoes the typing.
      const pageField =
        target?.isContentEditable && target.closest(".resume-page")
          ? (target.closest("[data-rx-path]") as HTMLElement | null)
          : null;
      if (pageField && fieldUnchangedSinceFocus(pageField)) {
        pageField.blur();
      } else if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        handleUndo();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRedo, handleUndo]);

  // ---- Never lose work to a reload: local copy of unsaved edits, and where you were. ----
  const restoredDraftRef = useRef(false);
  const writeDraft = useCallback(() => {
    const save = readForSave();
    if (!save) return;
    const { resume: current, sections: currentSections } = withTypedWords(save);
    // The editable parts only (reports and scores come from the server).
    const { atsFeedback: _feedback, atsScoringContext: _context, ...editable } = current as Resume & { atsScoringContext?: unknown };
    void _feedback;
    void _context;
    saveEditorDraft(current.resumeId, {
      revision: resumeRevisionFor(current.resumeId) ?? current.revision ?? null,
      resume: editable,
      sections: currentSections,
      layout: save.layout,
    });
  }, [readForSave]);
  useEffect(() => {
    // While loading, the copy from last time hasn't been looked at yet: leave it.
    if (!resumeId || !resume || loading) return;
    if (!hasChanges) {
      clearEditorDraft(resumeId);
      return;
    }
    const timer = window.setTimeout(writeDraft, 400);
    return () => window.clearTimeout(timer);
  }, [resumeId, resume, sections, layout, hasChanges, loading, writeDraft]);

  // Words being typed on the page count as unsaved from the first key, not only once the caret
  // leaves the field: they go up with the next save and into the local copy. The page itself
  // isn't touched (a re-render under the caret could move it).
  useEffect(() => {
    let draftTimer: number | null = null;
    const onInput = (event: Event) => {
      const field = (event.target as HTMLElement | null)?.closest?.<HTMLElement>(".resume-page [data-rx-path]");
      if (!field) return;
      typingFieldRef.current = field;
      saveQueue.markDirty();
      draftTimer ??= window.setTimeout(() => {
        draftTimer = null;
        writeDraft();
      }, 1000);
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!typingFieldRef.current || event.target !== typingFieldRef.current) return;
      typingFieldRef.current = null;
      // Escape put the old words back: the ones saved while typing go too.
      saveQueue.markDirty();
    };
    document.addEventListener("input", onInput);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      if (draftTimer !== null) window.clearTimeout(draftTimer);
      document.removeEventListener("input", onInput);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, [saveQueue, writeDraft]);

  // Leaving: keep a local copy and send what's unsaved (the queue does the same when the editor
  // closes), and warn before a reload/close.
  useEffect(() => {
    const keep = () => {
      writeDraft();
      saveQueue.flush();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!saveQueue.isDirty) return;
      keep();
      event.preventDefault();
      event.returnValue = "";
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && saveQueue.isDirty) keep();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [saveQueue, writeDraft]);
  // The editor is closing (Back, a link): the page is still there to read here.
  useLayoutEffect(
    () => () => {
      if (saveQueue.isDirty) writeDraft();
    },
    [saveQueue, writeDraft, resumeId],
  );

  const resolveSaveConflict = async (choice: "mine" | "theirs") => {
    const conflict = saveConflict;
    if (!conflict) return;
    if (choice === "theirs") {
      saveQueue.markSaved();
      saveQueue.resume();
      clearEditorDraft(resumeId);
      setSaveConflict(null);
      await loadResume();
      return;
    }
    // Overwrite: base the save on the revision we were refused against.
    if (conflict.latest) rememberResumeRevision(conflict.latest);
    setSaveConflict(null);
    saveQueue.resume();
    try {
      await saveQueue.saveNow();
    } catch (error) {
      console.error("Saving over the newer version failed:", error);
    }
  };

  /** Everything so far is saved, the words being typed included; rejects if that can't be done. */
  const ensureResumePersisted = useCallback(async () => {
    // Put any in-progress page field into the resume first (its blur does that).
    const active = document.activeElement as HTMLElement | null;
    if (active?.isContentEditable && active.closest(".resume-page")) active.blur();
    // Let React and the refs catch up (frames don't run in a hidden tab, hence the timer).
    await nextFrames();
    await saveQueue.saveNow();
  }, [saveQueue]);

  const applyAtsReportUpdate = useCallback((updatedResume: Resume) => {
    setResumeState((prev) =>
      prev
        ? {
            ...prev,
            atsScore: updatedResume.atsScore,
            atsFeedback: updatedResume.atsFeedback,
            jobMatchScore: updatedResume.jobMatchScore,
            jobMatchFeedback: updatedResume.jobMatchFeedback,
            atsImprovementMeta: updatedResume.atsImprovementMeta,
            atsScoringContext:
              updatedResume.atsScoringContext ?? prev.atsScoringContext,
          }
        : prev,
    );
  }, []);

  /** What an ATS check reads. */
  const checkedParts = useCallback(() => {
    const current = resumeRef.current;
    return [
      current?.content,
      current?.profileSummary,
      sectionsRef.current.filter((s) => s.visible !== false).map((s) => s.id).join(),
    ];
  }, []);
  /** A full check came back; `read`: the resume when it started. Edited meanwhile: its score is already old. */
  const applyFullCheck = useCallback(
    (updated: Resume, read: ReturnType<typeof checkedParts>) => {
      const now = checkedParts();
      const edited = read.some((part, i) => part !== now[i]) || typedField(typingFieldRef.current) !== null;
      applyAtsReportUpdate(updated);
      setFindingsFresh(true);
      // (The AI was down: the number is the last check's, or too low.)
      const unfinished = isATSReportV3(updated.atsFeedback) && updated.atsFeedback.analysisIncomplete === true;
      syncAtsScoreDisplayFromResume(edited || unfinished ? null : updated);
      if (unfinished) showCanvasNotice(UNFINISHED_CHECK_MESSAGE);
    },
    // showCanvasNotice never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [applyAtsReportUpdate, checkedParts, syncAtsScoreDisplayFromResume],
  );

  // Thumbnails are rendered on the server after saves (page 1, as the PDF draws it). The editor
  // used to screenshot the page in the browser (html2canvas) after every autosave.

  useEffect(() => {
    const onConflict = (event: Event) => {
      const detail = (event as CustomEvent<ResumeConflictDetail>).detail;
      if (detail.resumeId !== resumeId) return;
      saveQueue.pause(new Error("This resume was changed in another tab."));
      setSaveConflict(detail);
    };
    window.addEventListener(RESUME_CONFLICT_EVENT, onConflict);
    return () => window.removeEventListener(RESUME_CONFLICT_EVENT, onConflict);
  }, [resumeId, saveQueue]);

  const loadResume = async () => {
    try {
      debugResumePagination("loadResume:start", { resumeId });
      setLoading(true);
      loadingRef.current = true;
      suppressHistoryRef.current = true;
      setFindingsFresh(false);
      refreshedOnOpenRef.current = null;
      const resumeData = await resumeApi.get(resumeId);
      /** Something missing was filled in: saved with the rest, once loaded. */
      let repaired = false;

      // Normalize profileSummary - check multiple locations
      if (!resumeData.profileSummary) {
        // Check content.profileSummary
        if ((resumeData.content as any).profileSummary) {
          resumeData.profileSummary = (
            resumeData.content as any
          ).profileSummary;
        }
        // Check sections array
        else {
          const profileSection = (resumeData.content as any).sections?.find(
            (s: any) => s.type === "profileSummary",
          );
          if (profileSection?.content) {
            resumeData.profileSummary = profileSection.content;
          }
        }
      }

      // Ensure customSections is properly initialized
      if (!resumeData.content.customSections) {
        resumeData.content.customSections = [];
      }

      if (Array.isArray(resumeData.content.experience)) {
        resumeData.content.experience = normalizeExperienceList(
          resumeData.content.experience,
        ) as Resume["content"]["experience"];
      }

      ensureResumePersonalInfo(
        resumeData.content as unknown as Record<string, unknown>,
      );

      // Degree and field of study stay separate (the page joins them for display). Merging
      // the field into the degree here re-saved every resume on open and emptied the field.
      rememberResumeRevision(resumeData);
      setResumeState(resumeData);
      syncAtsScoreDisplayFromResume(resumeData);

      // Load template CSS + config before preview renders
      if (resumeData.templateId) {
        const { TemplateLoader } = await import("@/lib/templateLoader");
        await TemplateLoader.loadTemplate(resumeData.templateId);
      }

      // Load template by templateId first to get padding configuration
      const templateList = await resumeApi.getTemplates();
      const foundTemplate = templateList.find(
        (t) => t.id === resumeData.templateId,
      );

      // Set template immediately so it's available when sections are initialized
      if (foundTemplate) {
        setTemplate(foundTemplate);
      }

      // Fill in what the saved layout lacks (e.g. clean-slate incorrectly persisted as
      // single-column). The user's own order, margins and column widths stay.
      if (foundTemplate) {
        try {
          const design = await buildResumeTemplateApplication(
            resumeData.templateId,
            {
              content: resumeData.content,
              sectionOrder: resumeData.sectionOrder,
            },
          );
          const filled = fillMissingArrangement(resumeData, design);
          resumeData.layout = filled.layout;
          resumeData.sectionOrder = filled.sectionOrder;
          repaired = filled.changed;
        } catch (error) {
          console.error("Could not verify template layout:", error);
        }
      }

      // Load layout from database or use default
      if (resumeData.layout) {
        // For Mercury template, ensure 20mm left/right padding
        const defaultPadding =
          resumeData.templateId === "mercury"
            ? { top: 20, bottom: 20, left: 20, right: 20 }
            : { top: 8, bottom: 8, left: 8, right: 8 };

        setLayout({
          type: resumeData.layout.type || "single",
          columnWidths: resumeData.layout.columnWidths || {
            left: 60,
            right: 40,
          },
          padding: resumeData.layout.padding || defaultPadding,
          fontSize: (
            resumeData.layout as {
              fontSize?: {
                heading?: number;
                subheading?: number;
                body?: number;
                small?: number;
                sectionHeader?: number;
              };
            }
          ).fontSize,
          fontFamily: (resumeData.layout as { fontFamily?: string }).fontFamily,
          dismissedEmptyTrailingPages:
            (resumeData.layout as { dismissedEmptyTrailingPages?: number })
              .dismissedEmptyTrailingPages ?? 0,
          dateFormat: resumeData.layout.dateFormat,
          // Kept, or the next save would wipe the designs picked on the page.
          sectionDesigns: resumeData.layout.sectionDesigns,
          columnWidthsSet: resumeData.layout.columnWidthsSet,
        });

      } else {
        // Set default layout if not provided
        const defaultPadding =
          resumeData.templateId === "mercury"
            ? { top: 20, bottom: 20, left: 20, right: 20 }
            : { top: 8, bottom: 8, left: 8, right: 8 };

        setLayout({
          type: "single",
          columnWidths: { left: 60, right: 40 },
          padding: defaultPadding,
          fontSize: undefined,
          fontFamily: undefined,
        });
      }

      // Load section order from database or use default
      if (resumeData.sectionOrder && resumeData.sectionOrder.length > 0) {
        const loadedSections = withFirstVisibleExpanded(
          resumeData.sectionOrder.map((s) => ({
            ...s,
            expanded: false,
          })) as Section[],
        );

        // Ensure all custom sections in sectionOrder have corresponding entries in customSections
        const customSections = resumeData.content.customSections || [];
        const customSectionIds = new Set(
          customSections.map((cs: any) => cs.id),
        );

        const missingCustomSections = loadedSections
          .filter((s) => s.type === "custom" && !customSectionIds.has(s.id))
          .map((s) => ({
            id: s.id,
            title: s.title,
            content: "", // Initialize with empty content
          }));

        if (missingCustomSections.length > 0) {
          // Update resume data to include missing custom sections
          resumeData.content.customSections = [
            ...customSections,
            ...missingCustomSections,
          ];
          setResumeState(resumeData);

          repaired = true;
        } else {
          // All custom sections exist, ensure resume state has the latest customSections
          console.log(
            "✅ All custom sections found in database:",
            customSections,
          );
          // Update resume state to ensure customSections are preserved
          // Use a single update to ensure both resume and sections are in sync
          setResumeState((prevResume) => {
            if (!prevResume) {
              return {
                ...resumeData,
                content: {
                  ...resumeData.content,
                  customSections: customSections,
                },
              };
            }
            return {
              ...prevResume,
              content: {
                ...prevResume.content,
                customSections: customSections, // Ensure customSections are preserved from database
              },
            };
          });
        }

        // Set sections after resume state is updated to ensure they're in sync
        setSections(loadedSections);
      } else {
        // Initialize template-specific default sections if not in database
        const getDefaultSections = (): Section[] => {
          // Get extended template configuration
          if (foundTemplate) {
            const extendedTemplate = getExtendedTemplate(foundTemplate);

            // Check if template has specific default section order
            if (extendedTemplate.defaultSectionOrder) {
              return withFirstVisibleExpanded(
                extendedTemplate.defaultSectionOrder.map((section) => ({
                  ...section,
                  type: section.type as Section["type"],
                  expanded: false,
                })),
              );
            }
          }

          // Fallback to generic default sections
          return withFirstVisibleExpanded([
            {
              id: "personalInfo",
              type: "personalInfo",
              title: "Personal Information",
              visible: true,
              expanded: false,
            },
            {
              id: "profileSummary",
              type: "profileSummary",
              title: "Profile Summary",
              visible: true,
              expanded: false,
            },
            {
              id: "experience",
              type: "experience",
              title: "Experience",
              visible: true,
              expanded: false,
            },
            {
              id: "education",
              type: "education",
              title: "Education",
              visible: true,
              expanded: false,
            },
            {
              id: "skills",
              type: "skills",
              title: "Skills",
              visible: true,
              expanded: false,
            },
            {
              id: "projects",
              type: "projects",
              title: "Projects",
              visible: false,
              expanded: false,
            },
            {
              id: "languages",
              type: "languages",
              title: "Languages",
              visible: false,
              expanded: false,
            },
            {
              id: "certificates",
              type: "certificates",
              title: "Certificates",
              visible: false,
              expanded: false,
            },
            {
              id: "awards",
              type: "awards",
              title: "Awards",
              visible: false,
              expanded: false,
            },
            {
              id: "achievements",
              type: "achievements",
              title: "Achievements",
              visible: false,
              expanded: false,
            },
            {
              id: "interests",
              type: "interests",
              title: "Interests",
              visible: false,
              expanded: false,
            },
            {
              id: "courses",
              type: "courses",
              title: "Courses",
              visible: false,
              expanded: false,
            },
            {
              id: "organisations",
              type: "organisations",
              title: "Organisations",
              visible: false,
              expanded: false,
            },
            {
              id: "publications",
              type: "publications",
              title: "Publications",
              visible: false,
              expanded: false,
            },
            {
              id: "references",
              type: "references",
              title: "References",
              visible: false,
              expanded: false,
            },
            {
              id: "declaration",
              type: "declaration",
              title: "Declaration",
              visible: false,
              expanded: false,
            },
          ]);
        };

        setSections(getDefaultSections());
      }

      // Unsaved edits from before a reload / crash: put them back if the server copy is the
      // one they were made on (a newer save elsewhere wins).
      const draft = readEditorDraft<Resume, Section[], typeof layout>(resumeId);
      if (draft) {
        if (draft.revision !== null && draft.revision === (resumeData.revision ?? null)) {
          const restored = {
            ...resumeData,
            ...draft.resume,
            revision: resumeData.revision,
            atsFeedback: resumeData.atsFeedback,
            atsScore: resumeData.atsScore,
            atsIgnoredIssues: resumeData.atsIgnoredIssues,
            // The saved score was for the text before these edits.
            atsScoreCurrent: false,
          } as Resume;
          setResumeState(restored);
          resumeRef.current = restored;
          syncAtsScoreDisplayFromResume(restored);
          if (Array.isArray(draft.sections) && draft.sections.length) setSectionsState(draft.sections);
          if (draft.layout) setLayoutState(draft.layout);
          setHasChanges(true);
          restoredDraftRef.current = true;
        } else {
          clearEditorDraft(resumeId);
        }
      }
      if (repaired) setHasChanges(true);

      // Single remount after resume, template, layout, and sections are applied (avoids triple bump).
      bumpPreviewKey("loadResume:complete");
    } catch (error) {
      console.error("Error loading resume:", error);
      alert("Failed to load resume. Please try again.");
      router.push("/dashboard/resumes");
    } finally {
      suppressHistoryRef.current = false;
      editorHistory.clear();
      setLoading(false);
    }
  };

  /**
   * How ATS read the resume as it is now: save, then send the same plain page HTML + template
   * CSS as Export; the server builds that PDF in memory and reads it like ATS parsers do.
   */
  const checkAtsParse = async (): Promise<AtsParseResult> => {
    if (!resumeId) throw new Error("No resume");
    await ensureResumePersisted();
    const templateId = template?.id ?? resumeRef.current?.templateId ?? resume?.templateId ?? "classic";
    const containerId = `resume-preview-container-${resumeId}`;
    (document.activeElement as HTMLElement | null)?.blur?.();
    setPdfCapture(true);
    await nextFrames();
    previewRef.current?.resetPreview({ remount: "local", resetZoom: false, keepScroll: true });
    await nextFrames();
    try {
      await waitForResumePaginationSettled(containerId);
      const container = document.getElementById(containerId);
      const pages = Array.from(
        container?.querySelector(".flex.flex-col.items-center")?.querySelectorAll<HTMLElement>(".resume-page") ?? [],
      );
      if (!pages.length) throw new Error("Preview not ready");
      const [htmlContent, templateCSS] = [serializeResumePagesHtml(pages), await fetchTemplateCssForPdf(templateId)];
      return await resumeApi.atsParsePreview(resumeId, htmlContent, templateCSS);
    } finally {
      setPdfCapture(false);
      requestAnimationFrame(() => previewRef.current?.resetPreview({ remount: "local", resetZoom: false, keepScroll: true }));
    }
  };

  const compileCurrentPdfFromPreview = async () => {
    const templateId =
      template?.id ??
      resumeRef.current?.templateId ??
      resume?.templateId ??
      "classic";
    const pdfTemplate =
      template ??
      ({
        id: templateId,
      } as ResumeTemplate);
    const pdfPadding = resolveLayoutPaddingMm(
      mergeLayoutPaddingWithTemplateStyle(
        resume?.layout?.padding ?? layout?.padding,
        getTemplateStyle(getExtendedTemplate(pdfTemplate)).padding,
      ),
    );
    const filename = downloadFilenameRef.current || resumePdfFilenameFromResume(resume);
    // Capture plain markup: turn on-page editing off while the PDF is made.
    (document.activeElement as HTMLElement | null)?.blur?.();
    setPdfCapture(true);
    await nextFrames();
    // Placeholders for empty fields are gone now; paginate the plain page again.
    previewRef.current?.resetPreview({ remount: "local", resetZoom: false, keepScroll: true });
    await nextFrames();
    // Once copied, the page is theirs again: editing works while the server makes the PDF.
    let released = false;
    const releasePage = () => {
      if (released) return;
      released = true;
      pdfNeedsPage.current = false;
      setPdfCapture(false);
      requestAnimationFrame(() => previewRef.current?.resetPreview({ remount: "local", resetZoom: false, keepScroll: true }));
    };
    try {
      const compiled = await compileResumePdfFromPreviewContainer({
        resumeId,
        templateId,
        previewContainerId: `resume-preview-container-${resumeId}`,
        padding: pdfPadding,
        onCaptured: releasePage,
      });
      return { ...compiled, filename };
    } finally {
      releasePage();
    }
  };

  const syncCompiledPdfToExtension = async (
    blob: Blob,
    filename: string,
    options?: { openDialog?: boolean },
  ): Promise<boolean> => {
    setExtensionSyncState("syncing");
    const session = loadExtensionAttachSession(resumeId);
    const result = await notifyExtensionResumeCompiled({
      resumeId,
      title: resume?.title || "Resume",
      fileName: filename,
      blob,
      sourceUrl: session?.sourceUrl,
    });
    if (result.ok) {
      if (options?.openDialog !== false) {
        setExtensionSyncState("synced");
        setSyncDialogOpen(true);
      }
      return true;
    }
    if (result.error === "no_extension") {
      setExtensionSyncState("missing-extension");
      return false;
    }
    setExtensionSyncState("error");
    return false;
  };

  const resolveJobDescriptionForChromeSync = async (): Promise<{
    jobDescription: string;
    title?: string;
    company?: string;
  } | null> => {
    const ready = (value?: string | null): value is string =>
      typeof value === "string" &&
      value.trim().length >= MIN_JOB_DESCRIPTION_CHARS;

    const localJd = ready(lastMatchedJd)
      ? (lastMatchedJd as string)
      : resumeRef.current?.atsScoringContext?.lastJobDescription;
    if (ready(localJd)) {
      return {
        jobDescription: trimJobDescriptionForSend(localJd),
      };
    }

    try {
      const { loadPendingJobCapture } = await import(
        "@/lib/extension-job-handoff"
      );
      const capture = loadPendingJobCapture();
      if (ready(capture?.jobDescription)) {
        return {
          jobDescription: trimJobDescriptionForSend(capture!.jobDescription),
          title: capture!.title,
          company: capture!.company,
        };
      }
    } catch {
      /* ignore */
    }

    const lastScan = await requestLastScannedJob(800);
    if (ready(lastScan?.jobDescription)) {
      return {
        jobDescription: trimJobDescriptionForSend(lastScan!.jobDescription),
        title: lastScan!.title,
        company: lastScan!.company,
      };
    }

    return null;
  };

  const rematchAfterChromeSync = async (job: {
    jobDescription: string;
    title?: string;
    company?: string;
  }) => {
    try {
      setRefreshingATS(true);
      try {
        const read = checkedParts();
        const scored = await resumeApi.recalculateATS(resumeId, {
          jobDescription: job.jobDescription,
          rawPdfText: resumeRef.current?.atsScoringContext?.rawPdfText,
        });
        applyFullCheck(scored, read);
      } catch (error) {
        console.error("Failed to rematch ATS after Chrome sync:", error);
        alert(resumeRefusalFrom(error)?.message ?? "Failed to check ATS score. Please try again.");
      }
    } finally {
      setRefreshingATS(false);
    }
  };

  const handleSyncResumeWithChrome = async () => {
    if (!resume || extensionSyncState === "syncing") return;

    const installed = await pingInterviewTrixExtension();
    if (!installed) {
      setExtensionSyncState("missing-extension");
      const href = getChromeExtensionHref();
      if (isExternalChromeExtensionHref(href)) {
        window.open(href, "_blank", "noopener,noreferrer");
      } else {
        router.push(href);
      }
      return;
    }

    try {
      setExtensionSyncState("syncing");
      await ensureResumePersisted();

      if (!resumeRef.current?.isDefault) {
        try {
          await saveQueue.runExclusive(() => resumeApi.update(resumeId, { isDefault: true }));
          setResumeState((prev) =>
            prev ? { ...prev, isDefault: true } : prev,
          );
          if (resumeRef.current) {
            resumeRef.current = { ...resumeRef.current, isDefault: true };
          }
        } catch (error) {
          console.error("Failed to set default resume for Chrome sync:", error);
        }
      }

      const compiled = await compileCurrentPdfFromPreview();
      const blob =
        compiled.blob ??
        (compiled.downloadUrl
          ? await fetchPdfBlobFromUrl(compiled.downloadUrl)
          : null);
      if (!blob) {
        setExtensionSyncState("error");
        return;
      }

      const pushed = await syncCompiledPdfToExtension(blob, compiled.filename, {
        openDialog: false,
      });
      if (!pushed) return;

      setExtensionSyncState("synced");
      setSyncDialogOpen(true);

      void resolveJobDescriptionForChromeSync().then((job) => {
        if (job) void rematchAfterChromeSync(job);
      });
    } catch (error) {
      console.error("Failed to sync resume with Chrome:", error);
      setExtensionSyncState("error");
    } finally {
      setExtensionSyncState((prev) => (prev === "syncing" ? "error" : prev));
    }
  };

  /** ← goes back to the hackathon for hackathon resumes (saving first), else to My resumes. */
  const backHref = returnsToHackathon && resumeReturnTo ? resumeReturnTo : "/dashboard/resumes";
  const onBackClick = (event: React.MouseEvent) => {
    const saveFirst = returnsToHackathon && Boolean(resumeReturnTo);
    if (!saveFirst && !pdfNeedsPage.current) return;
    event.preventDefault();
    void (async () => {
      // The PDF is copied from this page; gone too soon, the download was lost without a word.
      for (let i = 0; i < 80 && pdfNeedsPage.current; i += 1) await new Promise((resolve) => setTimeout(resolve, 50));
      if (saveFirst) await ensureResumePersisted().catch((error) => console.error("Save before leaving failed:", error));
      router.push(backHref);
    })();
  };

  /** Sample-data check dialog; also works out what "Remove sample entries" could clean up. */
  const openPreflight = (issues: ResumePlaceholderIssue[], action: PreflightAction) => {
    setPreflight({ issues, action, cleanup: issues.length > 0 ? undefined : null });
    const content = resumeRef.current?.content;
    if (!issues.length || !content) return;
    resumeApi
      .cleanupPlaceholders(content)
      .then((cleanup) => setPreflight((prev) => (prev && prev.action === action ? { ...prev, cleanup } : prev)))
      .catch(() => setPreflight((prev) => (prev && prev.action === action ? { ...prev, cleanup: null } : prev)));
  };

  /** The summary is kept beside the content too: a sample one goes from both. */
  const withoutSamples = (from: Resume, content: Resume["content"]): Resume => ({
    ...from,
    content,
    profileSummary: (content as { profileSummary?: string }).profileSummary ?? from.profileSummary,
  });

  const removeSampleEntries = () => {
    const current = resumeRef.current;
    const cleanup = preflight?.cleanup;
    const action = preflight?.action;
    if (!current || !cleanup || !action) return;
    // Same path as other whole-resume changes: one undo step brings the samples back.
    handleResumeImported(withoutSamples(current, cleanup.content), { keepArrangement: true });
    if (cleanup.remaining.length === 0) {
      setPreflight(null);
      setContinueAfterCleanup(action);
    } else {
      // Only the user's own details are left: show just those.
      setPreflight({ issues: cleanup.remaining, action, cleanup: null });
    }
  };

  /** Notice → Remove samples: same cleanup as at submit, applied right away (undoable). */
  const [removingSamples, setRemovingSamples] = useState(false);
  const removeSamplesNow = async () => {
    const current = resumeRef.current;
    if (!current || removingSamples) return;
    setRemovingSamples(true);
    try {
      const cleanup = await resumeApi.cleanupPlaceholders(current.content);
      if (cleanup.removed.length) {
        // Edited while the server was working it out: those edits win.
        if (resumeRef.current?.content !== current.content) {
          showCanvasNotice("Your resume changed meanwhile — press Remove samples again.");
          return;
        }
        handleResumeImported(withoutSamples(current, cleanup.content), { keepArrangement: true });
      }
      const left = cleanup.remaining.length;
      showCanvasNotice(
        cleanup.removed.length
          ? `Removed ${cleanup.removed.length} sample ${cleanup.removed.length === 1 ? "item" : "items"} — Undo brings ${cleanup.removed.length === 1 ? "it" : "them"} back.${left ? " Now type your own name / email." : ""}`
          : "Nothing to remove automatically — type your own details where it's marked.",
      );
      if (left) showSampleText();
    } catch {
      showCanvasNotice("Couldn't remove the samples right now — try again.");
    } finally {
      setRemovingSamples(false);
    }
  };
  /** Notice → Show me: the ATS list on the first sample item (phones: on the page). */
  const showSampleText = () => {
    const first = fixGroups.flatMap((g) => g.items).find((i) => i.check.id === "placeholderValues" && !fixResolved.has(i.id));
    if (canvasPanel !== "fix") openCanvasPanel("fix");
    if (!first) return;
    pickMark(first.id);
    if (isMobile) {
      setPeekId(first.id);
      previewRef.current?.zoomAtLeast(MOBILE_ISSUE_ZOOM);
    }
  };

  const handleSaveAndReturn = async () => {
    if (!resume || !resumeReturnTo || savingAndReturning) return;
    // The hackathon rejects sample data server-side; say so before compiling the PDF.
    if (hackathonSlugFromDashboardPath(resumeReturnTo)) {
      const issues = await fetchResumePlaceholderIssues(resume.content);
      if (issues.length > 0) {
        openPreflight(issues, "hackathon");
        return;
      }
    }
    await saveAndReturnNow();
  };

  useEffect(() => {
    if (!continueAfterCleanup || !resume) return;
    const action = continueAfterCleanup;
    setContinueAfterCleanup(null);
    // Let the preview render the cleaned resume (the PDF is made from it) before continuing.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        continuePreflight(action);
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [continueAfterCleanup, resume]);

  // Keep the sample-text check live as they edit (panel list, page marks, notice, guide).
  // Only sections on the page count: sample data in a switched-off section can't be seen or fixed.
  useEffect(() => {
    if (!resume?.content) return;
    const content = visibleResumeContent(resume.content, sections, resume.templateId);
    let cancelled = false;
    const t = window.setTimeout(() => {
      void fetchResumePlaceholderIssues(content).then((issues) => {
        if (!cancelled) setLivePlaceholders(issues);
      });
    }, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [resume?.content, resume?.templateId, sections]);

  useEffect(() => {
    const slug = hackathonSlugFromDashboardPath(resumeReturnTo);
    if (!slug) return;
    let cancelled = false;
    hackathonApi
      .getPublic(slug)
      .then((pub) => {
        if (!cancelled) setGuideAtsTarget(eventTargets(pub).atsScore);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [resumeReturnTo]);

  /**
   * Save and return: save → the server makes the text PDF and uploads it to S3 → (hackathon)
   * submit it, which stores that uploaded PDF as the submission → only then go back. Any step
   * failing keeps the user here with a pop-up to retry (no screenshot PDF, no silent skip).
   */
  const saveAndReturnNow = async () => {
    if (!resume || !resumeReturnTo || savingAndReturning) return;
    setSaveReturnError(null);
    setSaveReturnPhase("pdf");
    setSavingAndReturning(true);
    const slug = hackathonSlugFromDashboardPath(resumeReturnTo);
    let step: "save" | "pdf" | "submit" = "save";
    try {
      // The PDF is compiled from the live preview, so it must be on screen.
      const previewId = `resume-preview-container-${resumeId}`;
      for (let i = 0; i < 20 && !document.getElementById(previewId); i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      await ensureResumePersisted();
      step = "pdf";
      await compileCurrentPdfFromPreview();
      let returnUrl = resumeReturnTo;
      if (slug) {
        // The ATS score is worked out after the submit; the board shows it when it's ready.
        step = "submit";
        setSaveReturnPhase("submit");
        try {
          await hackathonApi.submitResume(slug, () => getToken(), resumeId);
          guideRef.current?.milestone("exported");
          // Not on screen here, so refetch it now ("all"); otherwise the board opens on the old data.
          await queryClient.invalidateQueries({ queryKey: hackathonKeys.me(slug), refetchType: "all" });
          // Back on the board, show the new score with "Complete Challenge".
          returnUrl = `${resumeReturnTo}${resumeReturnTo.includes("?") ? "&" : "?"}resumeScore=1`;
        } catch (syncError) {
          // Challenge already completed: the resume is locked and nothing needs submitting.
          if (toHackathonError(syncError).code !== "RESUME_LOCKED") throw syncError;
        }
      }
      // Show the tick for a moment, then go back.
      setSaveReturnPhase("done");
      await new Promise((resolve) => setTimeout(resolve, 900));
      router.push(returnUrl);
    } catch (error) {
      console.error(`Save and return failed (${step}):`, error);
      const hk = step === "submit" ? toHackathonError(error) : null;
      setSaveReturnError(
        step === "save"
          ? "We couldn't save your latest changes. Check your connection and try again."
          : step === "pdf"
            ? "We couldn't create and upload the PDF of your resume. Your changes are saved — try again."
            : hk?.status === 401
              ? "You're signed out. Sign in again in another tab, then retry — your resume and PDF are saved."
              : hk?.message || "Your PDF is saved, but we couldn't submit it to the hackathon. Try again.",
      );
      setSavingAndReturning(false);
    }
  };

  /** How the resume looked in each design it has worn since the editor opened. */
  const wornDesignsRef = useRef(new Map<string, { layout: Resume["layout"] | null; sections: Section[] }>());
  /** This resume in a design: what "Use this design" gives, and what its preview shows. */
  const inDesign = async (design: ResumeTemplate) => {
    const now = { layout: layoutRef.current as Resume["layout"] | null, sections: sectionsRef.current as Section[] };
    const current = resumeRef.current ?? resume!;
    if (design.id === current.templateId && now.layout) return { layout: now.layout, sections: now.sections };
    return resumeInDesign(design, { content: current.content, ...now }, wornDesignsRef.current.get(`${resumeId}:${design.id}`));
  };

  const handleChangeTemplate = async (newTemplateId: string) => {
    if (!resume || newTemplateId === resume.templateId) {
      return;
    }

    try {
      setChangingTemplate(true);
      // Words still being typed come along; then the page is locked until the design is on.
      await ensureResumePersisted();
      // Fresh check: a template Super Admin just turned off would make every later save fail.
      const availability = await import("@/lib/resume-template-availability");
      availability.forgetResumeTemplateAvailability();
      const disabledTemplates = await availability.fetchDisabledResumeTemplateIds();
      if (disabledTemplates.includes(newTemplateId)) {
        alert("This template is no longer available. Please pick another template.");
        return;
      }
      const templateList = await resumeApi.getTemplates();
      const newTemplate = templateList.find((t) => t.id === newTemplateId);
      if (!newTemplate) {
        alert("Template not found. Please try again.");
        return;
      }

      const { TemplateLoader } = await import("@/lib/templateLoader");
      await TemplateLoader.loadTemplate(newTemplateId);

      const current = resumeRef.current ?? resume;
      const { layout: nextLayout, sections: inNewDesign } = await inDesign(newTemplate);
      wornDesignsRef.current.set(`${resumeId}:${current.templateId}`, { layout: layoutRef.current, sections: sectionsRef.current as Section[] });
      const nextSections = withFirstVisibleExpanded(inNewDesign);
      const sectionOrderData = toSectionOrderPayload(nextSections) as NonNullable<Resume["sectionOrder"]>;

      await saveQueue.saveNow({
        templateId: newTemplateId,
        sectionOrder: sectionOrderData,
        layout: nextLayout,
        pdfS3Key: "",
      });
      const updatedResume: Resume = {
        ...(resumeRef.current ?? current),
        templateId: newTemplateId,
        layout: nextLayout,
        sectionOrder: sectionOrderData,
        pdfS3Key: undefined,
      };

      // History snapshotting is best-effort — never let it fail the (already
      // persisted) template change.
      try {
        recordImmediateHistory();
      } catch (historyError) {
        console.warn(
          "Skipped history snapshot during template change:",
          historyError,
        );
      }
      suppressHistoryRef.current = true;

      setTemplate(newTemplate);
      setLayoutState(nextLayout as typeof layout);
      setSectionsState(nextSections);
      setResumeState(updatedResume);
      suppressHistoryRef.current = false;
      resumeRef.current = updatedResume;
      layoutRef.current = nextLayout as typeof layout;
      sectionsRef.current = nextSections;

      bumpPreviewKey("templateChange");
    } catch (error: any) {
      const serverMessage = error?.response?.data?.message;
      console.error("Error changing template:", {
        newTemplateId,
        status: error?.response?.status,
        serverMessage,
        error,
      });
      alert(
        serverMessage
          ? `Failed to change template: ${serverMessage}`
          : "Failed to change template. Please try again.",
      );
    } finally {
      setChangingTemplate(false);
    }
  };

  const handleResumeImported = (
    updatedResume: Resume,
    /** Only the words are new: the section order and layout stay as they are now, and it still needs saving. */
    { keepArrangement = false }: { keepArrangement?: boolean } = {},
  ) => {
    recordImmediateHistory();
    suppressHistoryRef.current = true;

    if (Array.isArray(updatedResume.content.experience)) {
      updatedResume.content.experience = normalizeExperienceList(
        updatedResume.content.experience,
      ) as Resume["content"]["experience"];
    }

    if (Array.isArray(updatedResume.content.projects)) {
      updatedResume.content.projects = normalizeProjectsList(
        updatedResume.content.projects,
      ) as Resume["content"]["projects"];
    }

    ensureResumePersonalInfo(
      updatedResume.content as unknown as Record<string, unknown>,
    );

    setResumeState(updatedResume);
    resumeRef.current = updatedResume;

    if (!keepArrangement && updatedResume.sectionOrder?.length) {
      const loadedSections = withFirstVisibleExpanded(
        updatedResume.sectionOrder.map((s) => ({
          ...s,
          expanded: false,
        })) as Section[],
      );
      setSectionsState(loadedSections);
      sectionsRef.current = loadedSections;
    }

    if (!keepArrangement && updatedResume.layout) {
      setLayoutState(updatedResume.layout as typeof layout);
      layoutRef.current = updatedResume.layout as typeof layout;
    }

    suppressHistoryRef.current = false;

    setHasChanges(keepArrangement);
    if (!keepArrangement) setLastSaved(new Date());
    invalidateAtsScoreDisplay();
    bumpPreviewKey("importResume");
  };

  // Step 1: user submits the JD -> ask whether to tailor a copy (default) or this resume.
  const handleRequestMatchJobDescription = (jobDescription: string) => {
    setPendingMatchJd(jobDescription);
    setTailorTarget("copy");
    setConfirmMatchOpen(true);
  };

  /** An AI rewrite changes the words, not the person's section order. */
  const ownOrderAfterRewrite = (rewritten: Resume["sectionOrder"]) =>
    toSectionOrderPayload(keepSectionOrder(sectionsRef.current as Section[], rewritten as Section[] | undefined)) as Resume["sectionOrder"];

  /** Tailor a copy for this job: the master resume stays as it is; the copy opens. */
  const handleTailorCopy = async (jobDescription: string) => {
    if (!resume) return;
    const stop = resumePolicy.createBlock?.message ?? (aiOff ? featureOffMessage("aiWriter") : null);
    if (stop) {
      showCanvasNotice(stop);
      return;
    }
    setLastMatchedJd(jobDescription);
    let copyId: string | null = null;
    let tailored = false;
    try {
      setMatchingJob(true);
      await ensureResumePersisted();
      const matchInsights = isATSReportV3(resume.atsFeedback) ? insightsFromAtsReport(resume.atsFeedback) : undefined;
      // The rewrite first (it saves nothing): if it fails, no copy was made and no resume slot is used.
      const result = await resumeApi.tailorToJobDescription(resumeId, { jobDescription, matchInsights });
      const others = await resumeApi.list(resume.userId).catch(() => []);
      const copy = await resumeApi.duplicate(resumeId, tailoredCopyTitle(resume.title, others.map((r) => r.title)));
      copyId = copy.resumeId;
      await resumeApi.update(copy.resumeId, {
        content: result.content,
        profileSummary: result.profileSummary,
        sectionOrder: ownOrderAfterRewrite(result.sectionOrder),
        atsScoringContext: { lastJobDescription: jobDescription },
        pdfS3Key: "",
        ...(result.aiBuildMeta ? { aiBuildMeta: result.aiBuildMeta } : {}),
      });
      tailored = true;
      try {
        await resumeApi.recalculateATS(copy.resumeId, { jobDescription });
      } catch {
        /* the copy is saved; its score refreshes on open */
      }
      track("resume_duplicated", { surface: "tailor_copy" });
      await invalidate(["resumes"]);
      // Left meanwhile: the copy is in their list, don't pull them back.
      if (!leftRef.current) router.push(`/dashboard/resumes/${copy.resumeId}/edit`);
    } catch (error: any) {
      // A copy that never got tailored isn't what they asked for (and counts against a limit).
      if (copyId && !tailored) {
        await resumeApi.delete(copyId).catch(() => undefined);
        void invalidate(["resumes"]);
      }
      const serverMessage = error?.response?.data?.message;
      console.error("Error tailoring a copy:", { status: error?.response?.status, serverMessage, error });
      const refusal = resumeRefusalFrom(error);
      alert(refusal ? refusal.message : serverMessage ? `Couldn't make the tailored copy: ${serverMessage}` : "Couldn't make the tailored copy. Please try again.");
    } finally {
      setMatchingJob(false);
    }
  };

  const aiReviewSnapshot = (from: Resume): AiReviewSnapshot => ({
    content: from.content,
    profileSummary: from.profileSummary,
    sections: sectionsRef.current as Section[],
  });

  // Step 2: confirmed -> run the tailoring/overwrite.
  const handleMatchJobDescription = async (jobDescription: string) => {
    if (!resume) return;

    // Remember this input so the dialog reflects it on reopen (overrides the
    // stale creation-time JD), even if the request below fails.
    setLastMatchedJd(jobDescription);

    try {
      setMatchingJob(true);
      // Words still being typed come along; then the page is locked until the rewrite is in.
      await ensureResumePersisted();
      const current = resumeRef.current ?? resume;
      const before = aiReviewSnapshot(current);
      const matchInsights = isATSReportV3(current.atsFeedback)
        ? insightsFromAtsReport(current.atsFeedback)
        : undefined;
      const updatedResume = await saveQueue.runExclusive(async (): Promise<Resume> => {
        const result = await resumeApi.tailorToJobDescription(resumeId, {
          jobDescription,
          matchInsights,
        });

        // Persist the tailored content plus the JD used, so a reload reflects the
        // latest job description (and ATS re-checks use it). Merge to keep any
        // retained rawPdfText.
        const nextAtsContext = {
          ...current.atsScoringContext,
          lastJobDescription: jobDescription,
        };
        await resumeApi.update(resumeId, {
          content: result.content,
          profileSummary: result.profileSummary,
          sectionOrder: ownOrderAfterRewrite(result.sectionOrder),
          atsScoringContext: nextAtsContext,
          pdfS3Key: "",
          ...(result.aiBuildMeta ? { aiBuildMeta: result.aiBuildMeta } : {}),
        });

        try {
          return await resumeApi.recalculateATS(resumeId, {
            jobDescription,
          });
        } catch {
          /* tailored content is saved; score can refresh via Check ATS */
        }
        return {
          ...current,
          ...(result.aiBuildMeta ? { aiBuildMeta: result.aiBuildMeta } : {}),
          content: result.content,
          profileSummary: result.profileSummary ?? current.profileSummary,
          sectionOrder: ownOrderAfterRewrite(result.sectionOrder),
          layout: layoutRef.current ?? current.layout,
          atsScoringContext: nextAtsContext,
          pdfS3Key: undefined,
        };
      });

      handleResumeImported(updatedResume);
      // Show what AI changed (orange) so the user can approve or undo it.
      const after = aiReviewSnapshot(resumeRef.current ?? updatedResume);
      const lines = changedTextLines(
        { ...before.content, profileSummary: before.profileSummary },
        { ...after.content, profileSummary: after.profileSummary },
      );
      const changes = explainChanges(
        { content: before.content as unknown as Record<string, unknown>, profileSummary: before.profileSummary },
        { content: after.content as unknown as Record<string, unknown>, profileSummary: after.profileSummary },
        jobDescription,
      );
      setAiReview(lines.length || changes.length ? { before, after, lines, changes, forJob: true } : null);
    } catch (error: any) {
      const serverMessage = error?.response?.data?.message;
      console.error("Error tailoring resume to job description:", {
        status: error?.response?.status,
        serverMessage,
        error,
      });
      alert(
        serverMessage
          ? `Failed to tailor resume: ${serverMessage}`
          : "Failed to tailor resume to the job description. Please try again.",
      );
    } finally {
      setMatchingJob(false);
    }
  };

  const handleSectionsRearranged = (reordered: SectionWithColumn[]) => {
    beginHistoryTransaction();
    try {
      const withExpanded: Section[] = reordered.map((section) => {
        const existing = sections.find((item) => item.id === section.id);
        if (!existing) {
          return {
            id: section.id,
            type: section.type as Section["type"],
            title: section.title,
            visible: section.visible,
            expanded: false,
            column: section.column,
          };
        }
        return {
          ...existing,
          title: section.title,
          visible: section.visible,
          column: section.column,
        };
      });

      setSectionsState(withExpanded);
      sectionsRef.current = withExpanded;
      setLayout((prev) =>
        prev
          ? { ...prev, dismissedEmptyTrailingPages: 0 }
          : prev,
      );
      setHasChanges(true);
    } finally {
      endHistoryTransaction();
    }
  };

  const [coverLetterOpen, setCoverLetterOpen] = useState(false);
  /** ✦ Section AI: the section (or one entry) being written/rewritten. */
  /**
   * The AI panel's "whole block": a section (or one job / project / degree of it) to write when
   * empty or rewrite when filled. Built from the saved resume, so it is what the page shows.
   */
  const [aiBlock, setAiBlock] = useState<AiBlock | null>(null);
  const [aiScope, setAiScope] = useState<AiScope>("line");
  /** What the block's fields held when it was read, and after the last version went in (stale check). */
  const aiBlockBaseRef = useRef<{ fields: Record<number, string>; applied: Record<number, string> | null }>({ fields: {}, applied: null });
  const aiBlockFieldOf = (type: string, sectionId: string, index: number): string => {
    const c = (resumeRef.current?.content ?? {}) as unknown as Record<string, unknown>;
    const raw = (v: unknown) => (Array.isArray(v) ? v.join("\n") : String(v ?? ""));
    if (type === "profileSummary") return raw(resumeRef.current?.profileSummary ?? c.profileSummary);
    if (type === "skills") return JSON.stringify(c.skills ?? "");
    if (type === "custom") return raw(((c.customSections as Array<Record<string, unknown>>) ?? []).find((x) => x.id === sectionId)?.content);
    return raw(((c[type] as Array<Record<string, unknown>>) ?? [])[index]?.description);
  };
  const aiBlockContext = (current: Resume): AiBlock["context"] => {
    const brief = (current.aiBuildMeta as { brief?: { roleFamily?: string; seniority?: string; industry?: string; targetTitle?: string } } | undefined)?.brief;
    return {
      roleFamily: brief?.roleFamily,
      seniority: brief?.seniority,
      industry: brief?.industry,
      targetRole: brief?.targetTitle || current.content.personalInfo?.portfolio,
    };
  };
  const buildAiBlock = (sectionId: string, entryIndex: number | null, quiet = false): AiBlock | null => {
    const current = resumeRef.current;
    const section = sections.find((s) => s.id === sectionId);
    if (!current || !section) return null;
    const c = current.content as unknown as Record<string, unknown>;
    const type = section.type as string;
    const list = (k: string) => (Array.isArray(c[k]) ? (c[k] as Array<Record<string, unknown>>) : []);
    const join = (...v: unknown[]) => v.map((x) => String(x ?? "").trim()).filter(Boolean).join(" at ");
    let entries: AiBlock["entries"] = [];
    // The summary goes paragraph by paragraph, so a two-paragraph summary comes back as two.
    if (type === "profileSummary") entries = [{ index: 0, title: "Summary", lines: bulletsOf(current.profileSummary ?? c.profileSummary) }];
    else if (type === "skills") {
      const sk = c.skills as unknown;
      const names = Array.isArray(sk) ? sk.map((x) => (typeof x === "string" ? x : String((x as { name?: string })?.name ?? ""))) : String(sk ?? "").replace(/<[^>]+>/g, ",").split(/[,|•\n]+/);
      entries = [{ index: 0, title: "Skills", lines: names.map((n) => n.trim()).filter(Boolean) }];
    } else if (type === "experience") entries = list("experience").map((e, i) => ({ index: i, title: join(e.position, e.company), lines: bulletsOf(e.description) }));
    else if (type === "projects") entries = list("projects").map((p, i) => ({ index: i, title: String(p.name ?? `Project ${i + 1}`), lines: bulletsOf(p.description) }));
    else if (type === "education") entries = list("education").map((e, i) => ({ index: i, title: join([e.degree, e.field].filter(Boolean).join(" in "), e.institution), lines: bulletsOf(e.description) }));
    else if (type === "custom") {
      const cs = list("customSections").find((x) => x.id === sectionId);
      entries = [{ index: 0, title: String(cs?.title ?? section.title ?? "Section"), lines: bulletsOf(cs?.content) }];
    } else {
      if (!quiet) showCanvasNotice("AI writing isn't available for this section yet — try Summary, Experience, Projects, Skills or Education.");
      return null;
    }
    if (entryIndex !== null && entries.length > 1) entries = entries.filter((e) => e.index === entryIndex);
    if (!entries.length) {
      if (!quiet) showCanvasNotice("Add an entry first (＋), then AI can write it.");
      return null;
    }
    const title = String(section.title ?? type);
    const label =
      entries.length === 1
        ? ["profileSummary", "skills", "custom"].includes(type)
          ? type === "profileSummary" ? "summary" : title
          : entries[0].title || title
        : `${title} (${entries.length})`;
    aiBlockBaseRef.current = { fields: Object.fromEntries(entries.map((e) => [e.index, aiBlockFieldOf(type, sectionId, e.index)])), applied: null };
    return {
      sectionId,
      sectionType: type,
      sectionTitle: title,
      label,
      entries,
      context: aiBlockContext(current),
      resumeText: resumeRawText,
      requestId: Date.now(),
    };
  };
  /** Several lines selected in one field: only they are rewritten, whatever else the field holds. */
  const buildSelectedBlock = (path: string, picked: SelectedLines): AiBlock | null => {
    const current = resumeRef.current;
    if (!current) return null;
    const [key, index] = path.split(".");
    const type = path === "@profileSummary" ? "profileSummary" : path.startsWith("@custom:") ? "custom" : key;
    const section = sections.find((s) => (type === "custom" ? s.id === path.slice("@custom:".length) : s.type === type));
    const list = (current.content as unknown as Record<string, unknown>)[key];
    const item = (Array.isArray(list) ? list[Number(index)] : undefined) as Record<string, unknown> | undefined;
    const title = [item?.position ?? item?.degree ?? item?.name ?? item?.title, item?.company ?? item?.institution].filter(Boolean).join(" at ");
    const sectionTitle = String(section?.title ?? type);
    return {
      sectionId: section?.id ?? type,
      sectionType: type,
      sectionTitle,
      label: title || sectionTitle,
      entries: [{ index: 0, title: title || sectionTitle, lines: picked.lines }],
      context: aiBlockContext(current),
      resumeText: resumeRawText,
      requestId: Date.now(),
      part: { path, ...picked },
    };
  };
  /** Opens the on-page AI Coach chat. Set via ref after lastRichFieldRef exists (see below). */
  const openAiAssistRef = useRef<() => void>(() => undefined);
  const openAiAssist = useCallback(() => openAiAssistRef.current(), []);

  /** Item menu / command palette "Write or rewrite with AI": whole section/entry in the on-page chat. */
  const openSectionAi = (sectionId: string, entryIndex: number | null) => {
    if (aiOff) {
      showCanvasNotice(featureOffMessage("aiWriter"));
      return;
    }
    flushCanvasEdit(); // save what was typed first: the block is read from the saved text
    const block = buildAiBlock(sectionId, entryIndex);
    if (!block) return;
    setAiBlock(block);
    setAiScope("block");
    openAiAssist();
  };
  /**
   * Put a chosen version in, shaped like what was there: a numbered list stays numbered, bullets
   * stay bullets, paragraphs stay paragraphs, and bold / links go back on the words still there.
   * Refused if the field changed since it was read (typing meanwhile must never be overwritten).
   * One undo step.
   */
  const applyAiBlock = (block: AiBlock, result: Array<{ index: number; lines: string[] }>): boolean => {
    const current = resumeRef.current;
    if (!current) return false;
    if (block.part) return applySelectedLines(block, block.part, result[0]?.lines ?? []);
    const type = block.sectionType;
    const base = aiBlockBaseRef.current;
    const changed = result.some((r) => {
      const now = aiBlockFieldOf(type, block.sectionId, r.index);
      return now !== base.fields[r.index] && now !== base.applied?.[r.index];
    });
    if (changed) {
      showCanvasNotice("This part changed since AI read it. Press Refine again to work on the new text.");
      return false;
    }
    const c = current.content as unknown as Record<string, unknown>;
    const first = result[0];
    if (type === "profileSummary") {
      const before = String(current.profileSummary ?? c.profileSummary ?? "");
      const paragraphs = block.entries[0]?.lines.length ?? 0;
      // Several paragraphs in, the same number back: keep them; otherwise one paragraph.
      const lines = paragraphs > 1 && first.lines.length === paragraphs ? first.lines : [first.lines.join(" ")];
      updateContent({ profileSummary: rebuildLike(before, lines, "paragraphs") } as Partial<Resume["content"]>);
    } else if (type === "skills") updateContent({ skills: first.lines } as Partial<Resume["content"]>);
    else if (type === "custom") {
      const cs = ((c.customSections as Array<Record<string, unknown>>) ?? []).map((x) =>
        x.id === block.sectionId ? { ...x, content: rebuildLike(String(x.content ?? ""), first.lines, "ul") } : x,
      );
      updateContent({ customSections: cs } as Partial<Resume["content"]>);
    } else {
      const key = type as "experience" | "projects" | "education";
      const next = [...((c[key] as Array<Record<string, unknown>>) ?? [])];
      for (const r of result) {
        if (!next[r.index]) continue;
        const d = next[r.index].description;
        next[r.index] = { ...next[r.index], description: rebuildLike(descriptionToEditorHtml(d), r.lines, "ul") };
      }
      updateContent({ [key]: next } as Partial<Resume["content"]>);
      flashAppliedChange({ path: `${key}.${first.index}.description`, index: 0 }, first.lines[0] ?? "");
    }
    aiBlockBaseRef.current = { ...base, applied: Object.fromEntries(result.map((r) => [r.index, aiBlockFieldOf(type, block.sectionId, r.index)])) };
    track("resume_ai_enhancement_applied", { kind: `section_${type}` });
    return true;
  };
  /** The options put in for the selected lines, last one first: another can take its place, also after an undo. */
  const putInLinesRef = useRef<{ requestId?: number; said: string[][] }>({ said: [] });
  /** Put the rewritten lines where the selected ones are. Found by their words: refused if those changed. */
  const applySelectedLines = (block: AiBlock, part: NonNullable<AiBlock["part"]>, lines: string[]): boolean => {
    const current = resumeRef.current;
    if (!current) return false;
    const said = putInLinesRef.current.requestId === block.requestId ? putInLinesRef.current.said : [];
    let done: ReturnType<typeof replaceLines> = null;
    for (const was of [...said, part.lines]) done ??= replaceLines(current, part, was, lines);
    if (!done) {
      showCanvasNotice("These lines changed since AI read them. Select them and press Refine again.");
      return false;
    }
    putInOneStep(done.resume);
    putInLinesRef.current = { requestId: block.requestId, said: [lines, ...said] };
    flashAppliedChange({ path: part.path, index: done.from }, lines[0] ?? "");
    track("resume_ai_enhancement_applied", { kind: `section_${block.sectionType}_lines` });
    return true;
  };
  /** Which section / entry a rich field belongs to ("experience.2.description" → that job). */
  const blockForPath = (path: string): AiBlock | null => {
    if (path === "@profileSummary" || path === "profileSummary") {
      const s = sections.find((x) => x.type === "profileSummary");
      return s ? buildAiBlock(s.id, null, true) : null;
    }
    const m = /^(experience|projects|education)\.(\d+)\./.exec(path);
    if (m) {
      const s = sections.find((x) => x.type === m[1]);
      return s ? buildAiBlock(s.id, Number(m[2]), true) : null;
    }
    return path.startsWith("@custom:") ? buildAiBlock(path.slice("@custom:".length), null, true) : null;
  };

  /** Little or nothing real to improve: ask the person (questions / voice / paste) instead. */
  const [tellUsOpen, setTellUsOpen] = useState(false);
  const resumeIsThin = (() => {
    const c = (resume?.content ?? {}) as unknown as Record<string, unknown>;
    const text = [resume?.profileSummary ?? c.profileSummary, ...(Array.isArray(c.experience) ? (c.experience as Array<Record<string, unknown>>).map((e) => e.description) : []), ...(Array.isArray(c.projects) ? (c.projects as Array<Record<string, unknown>>).map((p) => p.description) : [])]
      .map((v) => (Array.isArray(v) ? v.join(" ") : String(v ?? "")))
      .join(" ")
      .replace(/<[^>]+>/g, " ");
    const words = text.split(/\s+/).filter((w) => /[a-z]/i.test(w)).length;
    return words < 60;
  })();
  const [confirmTellUsOpen, setConfirmTellUsOpen] = useState(false);
  /** It writes a whole new resume: ask first when there's one to lose. */
  const openTellUs = () => (resumeIsThin ? setTellUsOpen(true) : setConfirmTellUsOpen(true));
  /** "Fix all with AI": the server rewrites against the ATS findings; every change is then reviewable. */
  const [fixingAll, setFixingAll] = useState(false);
  /**
   * An AI rewrite or a new design is on its way and will replace what's on the page: no editing
   * until it's in (anything typed meanwhile would be lost).
   */
  const pageLock = fixingAll
    ? "Rewriting your resume…"
    : matchingJob
      ? "Rewriting your resume for this job…"
      : changingTemplate
        ? "Applying the design…"
        : null;
  const pageLocked = pageLock !== null;
  useEffect(() => {
    if (!pageLocked) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const onKeyDown = (event: KeyboardEvent) => {
      // Reload, copy… still work; undo and redo don't.
      if ((event.metaKey || event.ctrlKey) && !["z", "y"].includes(event.key.toLowerCase())) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [pageLocked]);
  const handleFixAllWithAi = async () => {
    const current = resumeRef.current;
    if (!current || !resumeId || fixingAll) return;
    if (aiOff) {
      showCanvasNotice(featureOffMessage("aiWriter"));
      return;
    }
    // Nothing real to improve yet: get the facts first.
    if (resumeIsThin) {
      setTellUsOpen(true);
      return;
    }
    // The one-click optimizer is a plan feature (same as "Improve with AI" on the ATS page).
    // (Until the plan has loaded, the server decides.)
    if (entitlements && !canUse("oneClickResumeOptimizer")) {
      if (!resumePolicy.institute) setTrialUpsellOpen(true);
      return;
    }
    const scoreBefore = typeof current.atsScore === "number" ? current.atsScore : null;
    try {
      setFixingAll(true);
      // Words still being typed come along; then the page is locked until the rewrite is in.
      await ensureResumePersisted();
      const before = aiReviewSnapshot(resumeRef.current ?? current);
      const updated = await saveQueue.runExclusive(() => resumeApi.improveFromATS(resumeId, { fixFindings: true }));
      const sectionOrder = ownOrderAfterRewrite(updated.sectionOrder);
      const reordered = sectionOrder?.map((s) => s.id).join() !== updated.sectionOrder?.map((s) => s.id).join();
      handleResumeImported({ ...updated, sectionOrder });
      // The server saved its own order: save theirs back.
      if (reordered) setHasChanges(true);
      const after = aiReviewSnapshot(resumeRef.current ?? updated);
      setDisplayAtsScore(typeof updated.atsScore === "number" ? updated.atsScore : null);
      setFindingsFresh(true);
      const placedSkills = (updated.aiBuildMeta?.skillsPlaced ?? []) as { skill: string; text: string }[];
      const changes = explainChanges(
        { content: before.content as unknown as Record<string, unknown>, profileSummary: before.profileSummary },
        { content: after.content as unknown as Record<string, unknown>, profileSummary: after.profileSummary },
      ).map((c) => {
        const placed = placedSkills.find((p) => p.text.trim() === c.after.trim());
        return placed ? { ...c, reason: `Shows "${placed.skill}" from your Skills in the work where you used it.` } : c;
      });
      setAiReview(changes.length ? { before, after, lines: changes.map((c) => c.after).filter(Boolean), changes } : null);
      track("resume_ai_enhancement_applied", { kind: "fix_all" });
      showCanvasNotice(
        scoreBefore !== null && typeof updated.atsScore === "number"
          ? `Fixed with AI: ${scoreBefore} → ${updated.atsScore}. Review the changes above; undo any you don't want.`
          : "Fixed with AI. Review the changes above; undo any you don't want.",
      );
    } catch (error) {
      const res = (error as { response?: { status?: number; data?: { message?: string; upgradePlan?: string } } })?.response;
      if (res?.status === 403 && res.data?.upgradePlan && !resumePolicy.institute) {
        setTrialUpsellOpen(true);
        return;
      }
      const message = res?.data?.message;
      showCanvasNotice(message ? `Couldn't fix with AI: ${message}` : "Couldn't fix with AI right now. Try again in a moment.");
    } finally {
      setFixingAll(false);
    }
  };

  const handleCheckATS = async () => {
    const current = resumeRef.current;
    if (!current || !resumeId) return;
    if (atsOff) {
      showCanvasNotice(featureOffMessage("atsCheck"));
      return;
    }

    try {
      setRefreshingATS(true);

      await ensureResumePersisted();

      const read = checkedParts();
      const updatedResume = await resumeApi.recalculateATS(resumeId, {
        jobDescription: current.atsScoringContext?.lastJobDescription,
        rawPdfText: current.atsScoringContext?.rawPdfText,
      });

      applyFullCheck(updatedResume, read);

      if (searchParams.get("improved") && !leftRef.current) {
        const params = new URLSearchParams(searchParams.toString());
        params.delete("improved");
        const query = params.toString();
        router.replace(
          query
            ? `/dashboard/resumes/${resumeId}/edit?${query}`
            : `/dashboard/resumes/${resumeId}/edit`,
          { scroll: false },
        );
      }
    } catch (error) {
      console.error("Error checking ATS score:", error);
      alert(resumeRefusalFrom(error)?.message ?? "Failed to check ATS score. Please try again.");
    } finally {
      setRefreshingATS(false);
    }
  };

  const handleRunJobMatch = async (jobDescription: string) => {
    const current = resumeRef.current;
    if (!current || !resumeId) return;

    try {
      setRefreshingATS(true);

      await ensureResumePersisted();

      const read = checkedParts();
      const updatedResume = await resumeApi.recalculateATS(resumeId, {
        jobDescription,
        rawPdfText: current.atsScoringContext?.rawPdfText,
      });

      applyFullCheck(updatedResume, read);
      // The comparison checks the resume again too: say so if that moved its score.
      if (typeof current.atsScore === "number" && typeof updatedResume.atsScore === "number" && current.atsScore !== updatedResume.atsScore) {
        showCanvasNotice(`Your ATS score was checked again too: ${current.atsScore} → ${updatedResume.atsScore}.`);
      }
    } catch (error) {
      console.error("Error running Job Match analysis:", error);
      throw error instanceof Error
        ? error
        : new Error("Failed to run Job Match analysis. Please try again.");
    } finally {
      setRefreshingATS(false);
    }
  };

  /** A heading typo ("Expereince"): section titles live in the layout, not the content. Set below. */
  const applyFixToSectionTitleRef = useRef<((original: string, improved: string) => boolean) | null>(null);
  const handleApplyAtsIssueFix = useCallback(
    (original: string, improved: string, phrase?: string) => {
      const current = resumeRef.current;
      if (!current) return false;
      const next = applyAtsIssueFixToResume(current, original, improved, phrase);
      if (!next) {
        // Not word for word on one line (quoted loosely, or across two lines the AI read as
        // one): the suggestion matcher finds the line(s) and replaces them as one undo step.
        if (/\s/.test(original.trim()) && applySuggestionInEditorRef.current?.({ original, improved })) return true;
        return applyFixToSectionTitleRef.current?.(original, improved) ?? false;
      }
      // Record the undo step BEFORE moving the ref: the history snapshot reads resumeRef.
      setResume(next);
      resumeRef.current = next;
      setHasChanges(true);
      invalidateAtsScoreDisplay();
      return true;
    },
    [],
  );

  /** An AI change to the resume, as its own undo step: end any typing burst, snapshot, then change. */
  const putInOneStep = (next: Resume) => {
    if (contentEditHistoryTimerRef.current) clearTimeout(contentEditHistoryTimerRef.current);
    contentEditHistoryTimerRef.current = null;
    contentEditHistoryPendingRef.current = false;
    recordImmediateHistory();
    suppressHistoryRef.current = true;
    setResumeState(next);
    resumeRef.current = next;
    suppressHistoryRef.current = false;
    setHasChanges(true);
    invalidateAtsScoreDisplay();
  };
  /**
   * Put an AI / ATS suggestion into one bullet: found by location when known, matched
   * loosely otherwise, never replacing a whole field. One undo step; the change is then
   * scrolled to and flashed green. Returns where it went (null: nothing changed).
   */
  const applySuggestionInEditor = useCallback(
    ({
      original,
      improved,
      at,
      occurrence,
    }: {
      original: string;
      improved: string;
      at?: SuggestionAt | null;
      occurrence?: number;
    }): SuggestionAt | null => {
      const current = resumeRef.current;
      if (!current) return null;
      const result = applySuggestion(current, { original, improved, at, occurrence });
      if (!result) return null;
      putInOneStep(result.resume);
      flashAppliedChange(result.at, improved);
      return result.at;
    },
    // invalidateAtsScoreDisplay / recordImmediateHistory are stable for this editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const applySuggestionInEditorRef = useRef(applySuggestionInEditor);
  applySuggestionInEditorRef.current = applySuggestionInEditor;

  /** Drop one skill name from the Skills section (array, CSV string, or HTML list). */
  const removeSkillFromContent = useCallback((skill: string) => {
    const current = resumeRef.current;
    if (!current) return;
    const needle = skill.trim().toLowerCase();
    if (!needle) return;
    const skills = current.content.skills as unknown;
    let next: unknown = skills;
    if (Array.isArray(skills)) {
      next = skills.filter((s) => !(typeof s === "string" && s.trim().toLowerCase() === needle));
    } else if (typeof skills === "string" && /<\/li>/i.test(skills)) {
      next = skills.replace(new RegExp(`<li[^>]*>\\s*${skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*</li>`, "gi"), "");
    } else if (typeof skills === "string") {
      next = skills
        .split(/[,;\n|]+/)
        .map((s) => s.trim())
        .filter((s) => s && s.toLowerCase() !== needle)
        .join(", ");
    }
    updateContent({ skills: next } as Partial<Resume["content"]>);
  }, []);

  /** Orphan skills → the jobs/projects as they are now, and how to put a placement in. */
  const skillPlacementApi: SkillPlacementApi = {
    entries: () => {
      const c = (resumeRef.current?.content ?? {}) as unknown as Record<string, unknown>;
      const list = (k: string) => (Array.isArray(c[k]) ? (c[k] as Array<Record<string, unknown>>) : []);
      return [
        ...list("experience").map((e, index) => ({
          section: "experience" as const,
          index,
          title: [e.position, e.company].filter(Boolean).join(" at "),
          bullets: bulletsOf(e.description),
        })),
        ...list("projects").map((p, index) => ({ section: "projects" as const, index, title: String(p.name ?? "Project"), bullets: bulletsOf(p.description) })),
      ].filter((e) => e.title);
    },
    vocabulary: () => JSON.stringify(resumeRef.current?.content ?? {}).toLowerCase().replace(/<[^>]+>/g, " "),
    targetRole: resume?.content.personalInfo?.portfolio,
    cacheKey: resumeId ?? undefined,
    removeSkill: async (skill) => {
      removeSkillFromContent(skill);
      if (resumeId) {
        try {
          const updated = await resumeApi.ignoreATSIssue(resumeId, {
            checkId: "skillEvidence",
            issue: { title: "Skills not shown in your work", description: "", excerpt: skill } as import("@/types/atsReport").ATSIssue,
            skills: [skill],
          });
          setResumeState((prev) =>
            prev
              ? { ...prev, atsScore: updated.atsScore, atsFeedback: updated.atsFeedback, atsIgnoredIssues: updated.atsIgnoredIssues }
              : prev,
          );
        } catch {
          /* skill already removed from content; report catches up on next check */
        }
      }
      showCanvasNotice(`Removed “${skill}” from Skills.`);
    },
    ignoreSkill: async (skill) => {
      if (!resumeId) return;
      const updated = await resumeApi.ignoreATSIssue(resumeId, {
        checkId: "skillEvidence",
        issue: { title: "Skills not shown in your work", description: "", excerpt: skill } as import("@/types/atsReport").ATSIssue,
        skills: [skill],
      });
      setResumeState((prev) => (prev ? { ...prev, atsScore: updated.atsScore, atsFeedback: updated.atsFeedback, atsIgnoredIssues: updated.atsIgnoredIssues } : prev));
      showCanvasNotice(`Keeping “${skill}” in Skills — we won't flag it as unproven again.`);
    },
    rewrite: (place) => {
      const current = resumeRef.current;
      const entry = current && entryNamed(current.content, place.section, place.index, place.entryTitle);
      const at =
        entry === null
          ? null
          : applySuggestionInEditor({
              original: place.original ?? "",
              improved: place.text,
              at: { path: `${place.section}.${entry}.description`, index: place.bulletIndex ?? null },
            });
      if (!at) showCanvasNotice("That line has changed since — edit it on the page instead.");
      return at;
    },
    add: (place) => {
      const current = resumeRef.current;
      if (!current) return null;
      const entry = entryNamed(current.content, place.section, place.index, place.entryTitle);
      if (entry === null) {
        showCanvasNotice("Couldn't find that job on your resume — it may have changed. Add the line on the page instead.");
        return null;
      }
      const next = addLine(current.content, place.section, entry, place.text);
      const lines = bulletsOf(((next as unknown as Record<string, unknown>)[place.section] as Array<Record<string, unknown>>)[entry]?.description);
      const at = { path: `${place.section}.${entry}.description`, index: lines.length - 1 };
      recordImmediateHistory();
      suppressHistoryRef.current = true;
      const updated = { ...current, content: next };
      setResumeState(updated);
      resumeRef.current = updated;
      suppressHistoryRef.current = false;
      markResumeDirty();
      invalidateAtsScoreDisplay();
      flashAppliedChange(at, place.text);
      return at;
    },
    onUndo: handleUndo,
  };

  /**
   * A suggestion from this finding went in: that wording is settled for the AI's line checks,
   * so the next full check doesn't flag it all over again (editing it later lifts that).
   */
  const recordFixedLine = useCallback(
    async (findings: Pick<FixItem, "check" | "issue">[], text: string) => {
      const line = text.trim();
      if (!resumeId || !line) return;
      try {
        // Saved first: a line the server doesn't have yet counted as "set aside", not as fixed.
        await ensureResumePersisted();
        for (const { check, issue } of findings) {
          if (looseText(issue.excerpt ?? "") === looseText(line)) continue; // back to the old words
          const updated = await resumeApi.ignoreATSIssue(resumeId, { checkId: check.id, issue, reason: "fixed", line });
          // The list and the findings, not the score (only a full check moves that).
          setResumeState((prev) =>
            prev
              ? {
                  ...prev,
                  atsIgnoredIssues: updated.atsIgnoredIssues,
                  ...(typedField(typingFieldRef.current) ? {} : { atsFeedback: updated.atsFeedback }),
                }
              : prev,
          );
        }
      } catch (error) {
        console.warn("Couldn't record the fix:", error);
      }
    },
    [resumeId, ensureResumePersisted],
  );

  const handleIgnoreATSIssue = useCallback(
    async (
      check: import("@/types/atsReport").ATSCheckResult,
      issue: import("@/types/atsReport").ATSIssue,
      /** The whole line the finding is about: a later check that rewords it still matches. */
      line?: string,
    ) => {
      if (!resumeId) return;
      const updated = await resumeApi.ignoreATSIssue(resumeId, {
        checkId: check.id,
        issue,
        ...(line ? { line } : {}),
      });
      setResumeState((prev) =>
        prev
          ? {
              ...prev,
              atsScore: updated.atsScore,
              atsFeedback: updated.atsFeedback,
              atsIgnoredIssues: updated.atsIgnoredIssues,
            }
          : prev,
      );
    },
    [resumeId],
  );

  // After each save, refresh ATS *findings* without the AI (fixed cards drop). The
  // headline score stays on the last full check until "Re-check" — never
  // treat this patched pass as a new verified score.
  // (Never in an institute workspace without the ATS check: the server would refuse it.)
  const hasAtsReport = !atsOff && !!resume?.atsFeedback && isATSReportV3(resume.atsFeedback);
  useEffect(() => {
    if (!lastSaved || !resumeId || !hasAtsReport || refreshingATS || !editorTabs.ats) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      // Mid-typing the page is left alone; leaving the field saves again, and that refreshes.
      if (typedField(typingFieldRef.current)) return;
      try {
        let rescored = await resumeApi.rescoreATS(resumeId);
        // Skipped because another write landed at the same moment: try once more.
        if (!rescored && !cancelled) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          if (!cancelled) rescored = await resumeApi.rescoreATS(resumeId);
        }
        if (cancelled || !rescored) return;
        // Findings only — keep atsScore / displayAtsScore frozen (stale until full check).
        setResumeState((prev) =>
          prev ? { ...prev, atsFeedback: rescored.atsFeedback } : prev,
        );
        setFindingsFresh(true);
      } catch {
        // Not critical: the panel keeps the last report and "Run check again" still works.
      }
    }, 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lastSaved, resumeId, hasAtsReport, refreshingATS, editorTabs.ats]);

  // On opening, refresh the findings once (no AI): lines fixed just before leaving go, and
  // sample text a report from before that check doesn't know about shows up. The score stays.
  // (Unsaved edits: their save does it, above.)
  const refreshedOnOpenRef = useRef<string | null>(null);
  useEffect(() => {
    if (loading || hasChanges || !resumeId || !hasAtsReport || refreshingATS || !editorTabs.ats) return;
    if (refreshedOnOpenRef.current === resumeId || typedField(typingFieldRef.current)) return;
    let cancelled = false;
    void resumeApi
      .rescoreATS(resumeId)
      .then((rescored) => {
        if (cancelled) return;
        refreshedOnOpenRef.current = resumeId;
        if (!rescored) return;
        setResumeState((prev) => (prev ? { ...prev, atsFeedback: rescored.atsFeedback } : prev));
        setFindingsFresh(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [loading, hasChanges, resumeId, hasAtsReport, refreshingATS, editorTabs.ats]);

  const handleDownload = async () => {
    // (Until the plan has loaded, the server decides.)
    if (entitlements && !canUse("resumeDownload") && !suppressHackathonTrial && !resumePolicy.institute) {
      setTrialUpsellOpen(true);
      return;
    }
    // Resumes seeded with "Skip & use defaults" keep placeholders the user may have missed.
    if (downloading) return;
    setDownloading(true); // button shows busy while the server check runs
    pdfNeedsPage.current = true;
    // Only what the PDF will show: sample data left in a switched-off section isn't printed.
    const issues = await fetchResumePlaceholderIssues(resume ? visibleResumeContent(resume.content, sections, resume.templateId) : undefined);
    if (issues.length > 0) {
      setDownloading(false);
      pdfNeedsPage.current = false;
      openPreflight(issues, "download");
      return;
    }
    await downloadPdf();
  };

  /** The resume takes the name of its file, so "My Resume" in the list becomes the one they downloaded. */
  const nameLikeFile = (fileName: string) => {
    const title = resumeTitleFromDownload(resumeRef.current, fileName);
    if (!title) return;
    setResume((prev) => (prev ? { ...prev, title } : prev));
    setHasChanges(true);
  };

  const downloadPdf = async () => {
    // Shown on every dashboard page, so it is clear the download goes on after leaving the editor.
    const notice = toast.loading("Preparing your PDF…", {
      description: "You can keep working. It downloads by itself.",
      position: isMobile ? "top-center" : "bottom-right",
    });
    try {
      setDownloading(true);
      pdfNeedsPage.current = true;
      // Before the PDF: it belongs to the resume as saved now.
      nameLikeFile(downloadFilenameRef.current || resumePdfFilenameFromResume(resumeRef.current));
      await ensureResumePersisted();
      debugResumePagination("download:start", { resumeId, zoomLevel });

      const compiled = await compileCurrentPdfFromPreview();
      if (compiled.blob) {
        triggerBlobDownload(compiled.blob, compiled.filename);
      } else if (compiled.downloadUrl) {
        await downloadPdfFromUrl(compiled.downloadUrl, compiled.filename);
      }
      toast.success("Your PDF has downloaded", { id: notice, description: undefined });
      guideRef.current?.milestone("exported");
    } catch (error: unknown) {
      console.error("Error generating PDF:", error);
      if (leftEditor.current) {
        toast.error("Couldn't make your PDF", { id: notice, description: "Open the resume and press Download again." });
        return;
      }
      toast.dismiss(notice);
      const err = error as {
        response?: { status?: number; data?: { gate?: string } };
      };
      if (err.response?.status === 403 && !suppressHackathonTrial && !resumePolicy.institute) {
        setTrialUpsellOpen(true);
        return;
      }
      setPdfFailed(true);
    } finally {
      pdfNeedsPage.current = false;
      setDownloading(false);
    }
  };

  // Sent here by the list: the resume has changed since its last PDF, so make the new one.
  const downloadOnOpen = useRef(searchParams.get("download") === "1");
  useEffect(() => {
    if (loading || !resume || !template || !downloadOnOpen.current) return;
    downloadOnOpen.current = false;
    const url = new URL(window.location.href);
    url.searchParams.delete("download");
    window.history.replaceState(null, "", url);
    void (async () => {
      // The PDF is made from the page, so let it show first.
      for (let i = 0; i < 20 && !document.getElementById(`resume-preview-container-${resumeId}`); i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      await downloadPdf();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, resume, template]);

  const updateContent = (updates: Partial<Resume["content"]>) => {
    // The latest resume, not this render's copy: two updates in one tick (a field committing on
    // blur, then "add item") used to overwrite each other — the typed text was lost.
    const base = resumeRef.current ?? resume;
    if (!base) return;

    recordDebouncedHistory();

    debugResumePagination("updateContent", {
      resumeId: base.resumeId,
      keys: Object.keys(updates),
      customSectionsInUpdate: updates.customSections?.length ?? null,
    });

    // `customSections` is always the full list: merging it into the old one brought deleted
    // sections back.
    const mergedContent = { ...base.content, ...updates };
    // The summary is stored twice (the page prints one, the checks read the other).
    const summary = (updates as { profileSummary?: unknown }).profileSummary;

    const next: Resume = {
      ...base,
      content: mergedContent,
      ...(typeof summary === "string" ? { profileSummary: summary } : {}),
    };
    resumeRef.current = next;
    setResumeState(next);
    markResumeDirty();
    invalidateAtsScoreDisplay();
  };

  const performSectionDelete = useCallback(
    (sectionId: string): boolean => {
      const section = sections.find((s) => s.id === sectionId);

      if (!section || section.type === "personalInfo") {
        return false;
      }

      beginHistoryTransaction();
      try {
        const isMultipleAllowed =
          section.type === "spacer" || section.type === "custom";

        if (!isMultipleAllowed) {
          setSectionsState((prev) =>
            prev.map((s) =>
              s.id === sectionId
                ? { ...s, visible: false, expanded: false }
                : s,
            ),
          );
        } else {
          const currentResume = resumeRef.current;
          if (section.type === "custom" && currentResume) {
            const updatedCustomSections =
              currentResume.content.customSections?.filter(
                (cs: { id: string }) => cs.id !== sectionId,
              ) || [];
            updateContent({
              customSections: updatedCustomSections,
            });
          }
          setSectionsState((prev) => prev.filter((s) => s.id !== sectionId));
        }

        setHasChanges(true);
        setLayout((prev) =>
          prev
            ? { ...prev, dismissedEmptyTrailingPages: 0 }
            : prev,
        );
        return true;
      } finally {
        endHistoryTransaction();
      }
    },
    [
      beginHistoryTransaction,
      endHistoryTransaction,
      sections,
      setLayout,
      updateContent,
    ],
  );

  const performEmptyPageDelete = useCallback(
    (pageNumber: number) => {
      const { pages, rawPages, measureRoot } = paginationSnapshotRef.current;
      const pageBands = pages.length > 0 ? pages : rawPages;
      const page = pageBands.find((entry) => entry.pageNumber === pageNumber);
      if (
        !page ||
        !measureRoot ||
        !isEmptyResumePageBand(measureRoot, page)
      ) {
        return false;
      }

      beginHistoryTransaction();
      try {
        setLayout((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            dismissedEmptyTrailingPages:
              (prev.dismissedEmptyTrailingPages ?? 0) + 1,
          };
        });
        setHasChanges(true);
        bumpPreviewKey("deleteEmptyPage");
        return true;
      } finally {
        endHistoryTransaction();
      }
    },
    [beginHistoryTransaction, bumpPreviewKey, endHistoryTransaction, setLayout],
  );

  const requestPageDelete = useCallback((payload: { pageNumber: number }) => {
    const { pages, rawPages, measureRoot } = paginationSnapshotRef.current;
    const pageBands = pages.length > 0 ? pages : rawPages;
    if (
      !canDeleteEmptyResumePage(measureRoot, payload.pageNumber, pageBands)
    ) {
      return;
    }

    setPendingPageDelete({ pageNumber: payload.pageNumber });
    setPageDeleteDialogOpen(true);
  }, []);

  const handlePaginationSnapshot = useCallback(
    (snapshot: ResumePaginationSnapshot) => {
      paginationSnapshotRef.current = snapshot;
    },
    [],
  );

  const handleConfirmPageDelete = () => {
    if (!pendingPageDelete) return;
    performEmptyPageDelete(pendingPageDelete.pageNumber);
    setPendingPageDelete(null);
  };

  const handlePreviewPageDelete = useCallback(
    (payload: { pageNumber: number; totalPages: number }) => {
      requestPageDelete({ pageNumber: payload.pageNumber });
    },
    [requestPageDelete],
  );

  const handlePreviewRefresh = useCallback(() => {
    bumpPreviewKey("previewRefresh");
  }, [bumpPreviewKey]);

  const handleConfirmDelete = () => {
    if (!sectionToDelete) return;

    const essentialSections = ["personalInfo", "experience", "education"];

    if (essentialSections.includes(sectionToDelete.type)) {
      setDeleteDialogOpen(false);
      setSectionToDelete(null);
      return;
    }

    performSectionDelete(sectionToDelete.id);
    setDeleteDialogOpen(false);
    setSectionToDelete(null);
  };

  const updateSectionTitle = useCallback(
    (sectionId: string, title: string) => {
      const section = sections.find((s) => s.id === sectionId);
      const trimmed = title.trim();
      if (!section || !trimmed || trimmed === section.title) return;

      beginHistoryTransaction();
      try {
        setSectionsState((prev) =>
          prev.map((s) =>
            s.id === sectionId ? { ...s, title: trimmed } : s,
          ),
        );

        const currentResume = resumeRef.current ?? resume;
        if (section.type === "custom" && currentResume) {
          const currentCustomSections = currentResume.content.customSections || [];
          const existingIndex = currentCustomSections.findIndex(
            (cs: { id: string }) => cs.id === sectionId,
          );

          let updatedCustomSections;
          if (existingIndex >= 0) {
            updatedCustomSections = [...currentCustomSections];
            updatedCustomSections[existingIndex] = {
              ...updatedCustomSections[existingIndex],
              title: trimmed,
            };
          } else {
            updatedCustomSections = [
              ...currentCustomSections,
              {
                id: sectionId,
                title: trimmed,
                content: "",
              },
            ];
          }

          updateContent({
            customSections: updatedCustomSections,
          });
        }

        setHasChanges(true);
      } finally {
        endHistoryTransaction();
      }
    },
    [
      beginHistoryTransaction,
      endHistoryTransaction,
      resume,
      sections,
      updateContent,
    ],
  );
  applyFixToSectionTitleRef.current = (original, improved) => {
    const word = original.trim();
    if (!word) return false;
    const re = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    const hit = sections.find((sec) => sec.visible !== false && re.test(sec.title ?? ""));
    if (!hit) return false;
    updateSectionTitle(hit.id, hit.title.replace(re, improved));
    return true;
  };

  const canvasPhotoInputRef = useRef<HTMLInputElement>(null);
  const [cropperOpen, setCropperOpen] = useState(false);
  /** "Contact & personal details" is open (starting in that field). */
  const [personalDetails, setPersonalDetails] = useState<{ focusField?: string } | null>(null);
  const [imageToCrop, setImageToCrop] = useState<string | null>(null);

  // ── On-canvas editor ────────────────────────────────────────────────────
  const canvasSectionRefs = useMemo<CanvasSectionRef[]>(
    () => sections.filter((s) => s.visible).map((s) => ({ id: s.id, type: s.type, title: s.title })),
    [sections],
  );
  const canvasEntryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of sections) {
      const list = (resume?.content as Record<string, unknown> | undefined)?.[s.type];
      if (Array.isArray(list)) counts[s.id] = list.length;
    }
    return counts;
  }, [sections, resume?.content]);

  const savedAtsReport = resume?.atsFeedback && isATSReportV3(resume.atsFeedback) ? resume.atsFeedback : null;
  // Switched-off checks are hidden at once, even in a report saved before the switch.
  const atsReportV3 = useMemo(() => (savedAtsReport ? applyToReport(savedAtsReport) : null), [savedAtsReport, applyToReport]);
  // Authoritative score = last full check only. Edits clear displayAtsScore; fast rescore
  // must not restore it, so the ring stays frozen and the panel stays "needs recheck".
  const lastFullAtsScore =
    typeof resume?.atsScore === "number" && Number.isFinite(resume.atsScore) ? resume.atsScore : null;
  const atsScoreStale = displayAtsScore === null && lastFullAtsScore !== null;
  const shownAtsScore = displayAtsScore ?? lastFullAtsScore;
  // A fresh AI read replaces the session's fixed/done list. Not the re-score after every save
  // (it keeps analyzedText): that brought cards marked done back a few seconds later.
  const atsReadText = atsReportV3?.analyzedText;
  // …and survives a reload until then (cards marked done came back on every refresh).
  const doneKey = resumeId && atsReadText ? `rx-ats-done:${resumeId}:${textHash(atsReadText)}` : null;
  const doneLoading = useRef(false);
  /** Of those, the ones only set aside: "Show them" brings these back. */
  const setAsideIds = useRef<Set<string>>(new Set());
  useEffect(() => {
    const saved = readDoneCards(doneKey);
    doneLoading.current = true; // the save below still sees the old list this time round
    setAsideIds.current = new Set(saved.aside);
    setFixResolved(new Set(saved.done));
    setActiveMarkIds([]);
  }, [doneKey]);
  useEffect(() => {
    if (doneLoading.current) {
      doneLoading.current = false;
      return;
    }
    if (doneKey) saveDoneCards(doneKey, fixResolved, setAsideIds.current);
  }, [doneKey, fixResolved]);
  // The text the page shows (switched-off sections left out), so findings match what is on it.
  const resumeRawText = useMemo(
    () =>
      resumePlainText([
        visibleResumeContent(resume?.content, sections, resume?.templateId),
        summaryVisible(sections) ? resume?.profileSummary : "",
      ]),
    [resume?.content, resume?.profileSummary, resume?.templateId, sections],
  );
  const resumeText = useMemo(() => resumeRawText.toLowerCase(), [resumeRawText]);
  // With the section headings: a typo can be in one.
  const pageText = useMemo(
    () => [resumeRawText, ...sections.filter((s) => s.visible !== false).map((s) => s.title)].join("\n"),
    [resumeRawText, sections],
  );
  const reportPageRef = useRef<ReportPage | null>(null);
  reportPageRef.current = reportPage(reportPageRef.current, loading ? null : atsReportV3, pageText);
  const reportText = reportPageText(reportPageRef.current, findingsFresh || resume?.atsScoreCurrent === true);
  // Suggestion types the user switched off in this resume's ATS panel (remembered in this browser).
  const hiddenGroupsKey = `rx-ats-hidden-groups:${resumeId}`;
  const [hiddenFixGroups, setHiddenFixGroups] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    try {
      setHiddenFixGroups(new Set(JSON.parse(window.localStorage.getItem(hiddenGroupsKey) ?? "[]") as string[]));
    } catch {
      setHiddenFixGroups(new Set());
    }
  }, [hiddenGroupsKey]);
  const updateHiddenFixGroups = useCallback(
    (next: Set<string>) => {
      setHiddenFixGroups(next);
      try {
        window.localStorage.setItem(hiddenGroupsKey, JSON.stringify([...next]));
      } catch {
        /* private mode */
      }
    },
    [hiddenGroupsKey],
  );
  const ignoredIssues = resume?.atsIgnoredIssues;
  const livePlaceholderIssues = useMemo(
    () => withoutSetAside(placeholderFindingsToIssues(livePlaceholders), ignoredIssues),
    [livePlaceholders, ignoredIssues],
  );
  const allFixGroups = useMemo(
    () => buildFixItems(atsReportV3, pageText, livePlaceholderIssues, undefined, reportText, ignoredIssues),
    [atsReportV3, pageText, livePlaceholderIssues, reportText, ignoredIssues],
  );
  const fixGroups = useMemo(
    () => allFixGroups.map((g) => (hiddenFixGroups.has(g.title) ? { ...g, items: [] } : g)),
    [allFixGroups, hiddenFixGroups],
  );
  // Keywords on the page now: the report's matches plus any "missing" ones added since.
  const matchedKeywords = useMemo(() => {
    const feedback = resume?.jobMatchFeedback;
    if (!feedback) return undefined;
    const extra = [...feedback.missingSkills, ...partialJobKeywords(atsReportV3)].filter((k) => keywordOnResume(k, resumeText));
    return [...new Set([...feedback.matchedSkills, ...extra])];
  }, [resume?.jobMatchFeedback, atsReportV3, resumeText]);
  const canvasMarks = useMemo<CanvasMark[]>(() => {
    const aiMarks: CanvasMark[] = (aiReview?.lines ?? []).map((line, i) => ({ id: `ai:${i}`, text: line, tone: "ai" }));
    // Reviewing AI changes with the ATS panel open: its findings show too, on top.
    if (canvasPanel === "fix" && editorTabs.ats) return [...aiMarks, ...fixMarks(fixGroups, fixResolved)];
    if (aiMarks.length) return aiMarks;
    if (!editorTabs.ats) {
      // No ATS tab: only the job keywords while tailoring.
      return canvasPanel === "tailor"
        ? (matchedKeywords ?? [])
            .filter((k) => !excludedKeywords.has(k))
            .map((k) => ({ id: `kw:${k}`, text: k, tone: "keyword" as const, wholeWord: true }))
        : [];
    }
    // Typos and sample text stay marked on the page even with the panel closed.
    if (!canvasPanel || canvasPanel === "outline" || canvasPanel === "design") {
      return fixMarks(
        fixGroups.map((g) => ({
          ...g,
          items: g.items.filter((i) => (i.check.id === "spellingGrammar" && i.wordFix) || i.check.id === "placeholderValues"),
        })),
        fixResolved,
      );
    }
    if (canvasPanel === "tailor") {
      // Job keywords already on the resume, highlighted green while tailoring.
      return (matchedKeywords ?? [])
        .filter((k) => !excludedKeywords.has(k))
        .map((k) => ({ id: `kw:${k}`, text: k, tone: "keyword" as const, wholeWord: true }));
    }
    return [];
  }, [aiReview, canvasPanel, fixGroups, fixResolved, matchedKeywords, excludedKeywords, editorTabs.ats]);

  /** What the ATS check found in the text Refine is open on: the AI works on that too. */
  const aiFindings = useMemo(() => {
    if (!aiAssistOpen || !editorTabs.ats) return [];
    const lines = aiScope === "block" && aiBlock ? aiBlock.entries.flatMap((e) => e.lines) : aiTarget ? [aiTarget.selection?.text ?? aiTarget.text] : [];
    return findingsOnText(fixGroups, fixResolved, lines, activeMarkId);
  }, [aiAssistOpen, editorTabs.ats, aiScope, aiBlock, aiTarget, fixGroups, fixResolved, activeMarkId]);

  // Phones: the peek bar steps through the issues marked on the page.
  const issueMarks = useMemo(() => canvasMarks.filter((m) => m.tone !== "ai"), [canvasMarks]);
  const peekIndex = peekId ? issueMarks.findIndex((m) => m.id === peekId) : -1;
  const peekActive = isMobile && canvasPanel === "fix" && peekIndex >= 0;
  const peekItem = useMemo(
    () => (peekIndex >= 0 ? fixGroups.flatMap((g) => g.items).find((i) => i.id === issueMarks[peekIndex].id) ?? null : null),
    [fixGroups, issueMarks, peekIndex],
  );
  // Panel closed or switched, or the issue was fixed / dismissed: back to normal.
  useEffect(() => {
    if (peekId && (canvasPanel !== "fix" || !isMobile || peekIndex < 0)) setPeekId(null);
  }, [peekId, canvasPanel, isMobile, peekIndex]);
  /**
   * Select an issue (re-runs page + card scroll). Cmd/Ctrl/Shift+click toggles multi-select
   * so several findings stay highlighted on the page at once.
   */
  const pickMark = useCallback((id: string, opts?: { toggle?: boolean }) => {
    if (opts?.toggle) {
      setActiveMarkIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
      return;
    }
    // Clear then set so re-clicking the same card still re-scrolls the page/card.
    setActiveMarkIds([]);
    requestAnimationFrame(() => setActiveMarkIds([id]));
  }, []);

  const rejectAiReview = () => {
    const current = resumeRef.current;
    if (!aiReview || !current) return;
    const { before, after } = aiReview;
    setAiReview(null);
    const { kept, ...words } = revertAiChanges(before, after, current);
    const sectionsNow = sectionsRef.current;
    handleResumeImported({ ...current, ...words }, { keepArrangement: true });
    // The rewrite may have moved sections too.
    const order = (list: typeof sectionsNow) => JSON.stringify(toSectionOrderPayload(list));
    if (order(sectionsNow) === order(after.sections) && order(after.sections) !== order(before.sections)) {
      setSectionsState(before.sections);
      sectionsRef.current = before.sections;
    }
    showCanvasNotice(
      kept
        ? `Undone, except ${kept === 1 ? "one place" : `${kept} places`} you edited after the rewrite — ${kept === 1 ? "that stays" : "those stay"} as you left ${kept === 1 ? "it" : "them"}.`
        : "The AI's changes are undone. Anything you changed yourself is still there.",
    );
  };

  /** Undo one AI change: its line goes back to what it was. */
  const undoAiChange = (change: AiChange) => {
    if (!change.before || !change.after) return;
    const where = applySuggestionInEditor({ original: change.after, improved: change.before });
    if (!where) {
      showCanvasNotice("That line has changed since — edit it on the page instead.");
      return;
    }
    setAiReview((prev) => {
      if (!prev) return prev;
      const changes = (prev.changes ?? []).filter((c) => c !== change);
      const lines = prev.lines.filter((l) => l !== change.after);
      // Taken out by us, not edited by the user: "Undo all" mustn't see it as theirs.
      const without = applySuggestion(prev.after as unknown as Resume, { original: change.after, improved: change.before ?? "" })?.resume;
      const after = without ? { ...prev.after, content: without.content, profileSummary: without.profileSummary } : prev.after;
      return lines.length || changes.length ? { ...prev, after, lines, changes } : null;
    });
    showCanvasNotice("That line is back to your version.");
  };

  /** "I have this skill" from the keyword table: append it to Skills (the user's own claim). */
  const addSkillFromJob = (skill: string) => {
    // The latest, not this render's: several skills are added in one go.
    const current = resumeRef.current?.content.skills as unknown;
    let next: unknown;
    if (Array.isArray(current)) {
      if (current.some((s) => typeof s === "string" && s.toLowerCase() === skill.toLowerCase())) return;
      next = [...current, skill];
    } else if (typeof current === "string" && /<\/ul>/i.test(current)) {
      next = current.replace(/<\/ul>(?![\s\S]*<\/ul>)/i, `<li>${escapeHtmlText(skill)}</li></ul>`);
    } else if (typeof current === "string" && /<\/p>\s*$/i.test(current)) {
      next = current.replace(/<\/p>\s*$/i, `, ${escapeHtmlText(skill)}</p>`);
    } else if (typeof current === "string" && current.trim()) {
      next = `${current.trim()}, ${skill}`;
    } else if (current && typeof current === "object") {
      const { tags, shape } = parseTags(current);
      if (tags.some((t) => t.toLowerCase() === skill.toLowerCase())) return;
      next = serialiseTags([...tags, skill], shape, current);
    } else {
      next = [skill];
    }
    updateContent({ skills: next } as Partial<Resume["content"]>);
    showCanvasNotice(`Added “${skill}” to Skills.`);
  };
  /** "What's left for you": the items, and marking one done (saved with the resume). */
  const hasTargetJob = Boolean((lastMatchedJd ?? resume?.atsScoringContext?.lastJobDescription)?.trim());
  const whatsLeftItems = useMemo(
    () => (resume?.aiBuildMeta ? whatsLeft(resume.content, resume.aiBuildMeta, { hasJob: hasTargetJob }) : []),
    [resume?.content, resume?.aiBuildMeta, hasTargetJob],
  );
  // Skills recruiters for this role usually look for: a checklist inside the ATS score panel.
  const peerSkills = useMemo(() => {
    if (!editorFeatureOn("peerSkills")) return null;
    const report = atsReportV3;
    const peer = report ? Object.values(report.categories ?? {}).flatMap((c) => c?.checks ?? []).find((c) => c.id === "peerBenchmarking") : undefined;
    const dismissed = new Set(resume?.aiBuildMeta?.dismissed ?? []);
    if (!report || !peer || dismissed.has("peerskills")) return null;
    const role = report.inferredProfile?.targetRole;
    // Only the AI's list for this role is shown; a failed AI call (or a report from before)
    // asks for a re-run instead of showing a generic list.
    if (peer.meta?.benchmarkSource !== "ai") return { skills: [], role, unavailable: true };
    const live = JSON.stringify(resume?.content ?? {}).toLowerCase();
    const missing = (peer.meta.benchmarkSkills ?? [])
      .filter((s) => !s.present && !live.includes(s.name.toLowerCase()))
      .map((s) => ({ name: s.name, type: s.type }))
      .slice(0, 12);
    return missing.length ? { skills: missing, role, unavailable: false } : null;
  }, [resume?.content, resume?.aiBuildMeta, atsReportV3, editorFeatureOn]);
  // An AI-built resume opens with its score: run the check once, on first open.
  const autoAtsRanRef = useRef(false);
  useEffect(() => {
    if (autoAtsRanRef.current || atsOff || !editorTabs.ats || loading || !resume?.aiBuildMeta || resume.atsFeedback || refreshingATS) return;
    if (!layout || sections.length === 0) return;
    autoAtsRanRef.current = true;
    void handleCheckATS();
    // handleCheckATS is re-created each render; the latest one is what we want.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atsOff, editorTabs.ats, loading, resume?.aiBuildMeta, resume?.atsFeedback, refreshingATS, layout, sections.length]);
  // Opened with no report (a new resume): sample text and "What's left" sit above the page. They
  // stay there when that check ends, so nothing jumps under the pointer; the next time a panel
  // opens or closes they move into the ATS panel.
  const [todosStayAbove, setTodosStayAbove] = useState(false);
  const opensWithoutReport = !!resume && !resume.atsFeedback;
  useEffect(() => {
    if (opensWithoutReport) setTodosStayAbove(true);
  }, [opensWithoutReport]);
  useEffect(() => {
    if (resumeRef.current?.atsFeedback) setTodosStayAbove(false);
  }, [canvasPanel]);
  // Fit an AI-built resume to its page budget with layout first (margins, then text size), once.
  const fitRanRef = useRef(false);
  useEffect(() => {
    const budget = resume?.aiBuildMeta?.pageBudget;
    if (fitRanRef.current || loading || !budget || resume?.aiBuildMeta?.fitDone || !layout || !template) return;
    fitRanRef.current = true;
    const base = getTemplateStyle(getExtendedTemplate(template));
    const baseTypo = {
      heading: base.fontSize.heading,
      subheading: base.fontSize.subheading,
      body: base.fontSize.body,
      small: base.fontSize.small,
      sectionHeader: base.sectionHeader.fontSize,
    };
    const basePadding = layout.padding ?? base.padding;
    const countPages = () =>
      Array.from(document.querySelectorAll<HTMLElement>(`#resume-preview-container-${resumeId} .resume-page`)).filter((el) => el.getClientRects().length > 0).length;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const markDone = (changed: boolean) => {
      setResume((prev) => (prev?.aiBuildMeta ? { ...prev, aiBuildMeta: { ...prev.aiBuildMeta, fitDone: true } } : prev));
      setHasChanges(true);
      if (changed) showCanvasNotice(`Tightened margins and text size to fit ${budget} page${budget > 1 ? "s" : ""}. Undo puts them back.`);
    };
    void (async () => {
      await wait(1500);
      let pages = countPages();
      if (!pages || pages <= budget) return markDone(false);
      let cur = layout;
      let changed = false;
      for (let i = 0; i < 14 && pages > budget; i++) {
        const next = nextFitStep(cur, baseTypo, basePadding);
        if (!next) break;
        cur = next;
        changed = true;
        setLayout(next);
        await wait(800);
        pages = countPages();
      }
      markDone(changed);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, resume?.aiBuildMeta?.pageBudget, resume?.aiBuildMeta?.fitDone, layout, template]);

  const markWhatsLeftDone = (key: string, action: "done" | "dismissed" = "done") => {
    track("resume_whats_left_action", { kind: key.split(":")[0], action });
    setResume((prev) => {
      if (!prev) return prev;
      const meta = prev.aiBuildMeta ?? {};
      const dismissed = [...new Set([...(meta.dismissed ?? []), key])];
      return { ...prev, aiBuildMeta: { ...meta, dismissed } };
    });
    setHasChanges(true);
  };
  const applyBuiltContent = (next: Resume["content"] | null, key: string, notice: string, { done = true }: { done?: boolean } = {}) => {
    const base = resumeRef.current;
    if (!base || !next) {
      showCanvasNotice("That part of your resume has changed since — edit it on the page instead.");
      markWhatsLeftDone(key);
      return;
    }
    const changed = Object.fromEntries(
      Object.entries(next).filter(([k, v]) => (base.content as Record<string, unknown>)[k] !== v),
    ) as Partial<Resume["content"]>;
    updateContent(changed);
    if (done) markWhatsLeftDone(key);
    showCanvasNotice(notice);
  };

  const resolveFix = (item: FixItem) => {
    guideRef.current?.milestone("fixed");
    return setFixResolved((prev) => {
      const next = new Set(prev);
      next.add(item.id);
      return next;
    });
  };

  /** "Show them": every finding set aside comes back to the list, the score unchanged. */
  const restoreSetAside = useCallback(async () => {
    if (!resumeId) return;
    const updated = await resumeApi.restoreIgnoredATSIssues(resumeId);
    setResumeState((prev) =>
      prev
        ? { ...prev, atsScore: updated.atsScore, atsFeedback: updated.atsFeedback, atsIgnoredIssues: updated.atsIgnoredIssues }
        : prev,
    );
    // Only cards set aside come back; applied fixes stay off the list.
    const back = setAsideIds.current;
    setAsideIds.current = new Set();
    setFixResolved((prev) => new Set([...prev].filter((id) => !back.has(id))));
  }, [resumeId]);

  /** "Mark done" and "Dismiss": off the list, saved so it stays off after a reload. The score holds. */
  const setFindingAside = (item: FixItem) => {
    setAsideIds.current.add(item.id);
    resolveFix(item);
    // Saved with the whole line it's about, so a later check that words it differently stays set aside.
    const quote = item.quote || item.issue.excerpt || "";
    const line = quote && resumeRef.current ? lineContaining(resumeRef.current, quote) ?? undefined : undefined;
    handleIgnoreATSIssue(item.check, item.issue, line).catch(() => {
      // Not saved: bring the card back so the list matches the report.
      setAsideIds.current.delete(item.id);
      setFixResolved((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      showCanvasNotice("Couldn't update that. Check your connection and try again.");
    });
  };

  // Undo/delete can remove what is focused; leave focus mode instead of outlining nothing.
  useEffect(() => {
    if (!canvasFocus) return;
    const stillThere =
      canvasSectionRefs.some((s) => s.id === canvasFocus.sectionId) &&
      (canvasFocus.index === null || canvasFocus.index < (canvasEntryCounts[canvasFocus.sectionId] ?? 0));
    if (!stillThere) setCanvasFocus(null);
  }, [canvasFocus, canvasSectionRefs, canvasEntryCounts]);

  const showCanvasNotice = useCallback((message: string) => {
    setCanvasNotice(message);
    if (canvasNoticeTimerRef.current) clearTimeout(canvasNoticeTimerRef.current);
    canvasNoticeTimerRef.current = setTimeout(() => setCanvasNotice(null), 3200);
  }, []);

  // Restored unsaved edits on load: say so (they save on their own).
  useEffect(() => {
    if (loading || !restoredDraftRef.current) return;
    restoredDraftRef.current = false;
    showCanvasNotice("Restored your unsaved changes.");
  }, [loading, showCanvasNotice]);

  // Signed out and the quiet retry didn't help: keep the page and the work; tell them how to continue.
  useEffect(() => {
    const onLost = () =>
      showCanvasNotice("You're signed out. Sign in again in another tab — your changes stay here and save once you're back.");
    window.addEventListener(AUTH_LOST_EVENT, onLost);
    return () => window.removeEventListener(AUTH_LOST_EVENT, onLost);
  }, [showCanvasNotice]);

  // Where you were (scroll, open panel, selected item, field with the caret), per tab, so a
  // reload brings you back to the same spot.
  const placeRestoredRef = useRef(false);
  useEffect(() => {
    if (!resumeId || loading || placeRestoredRef.current) return;
    placeRestoredRef.current = true;
    const place = readEditorPlace(resumeId);
    if (!place) return;
    // A link to the ATS check (Improve now) wins over the panel that was open last time.
    if (searchParams.get("view") === "ats" && place.panel !== "fix") return;
    if (searchParams.get("view") === "job") return;
    // Reopen the panel the way opening it does: the ATS panel needs the ATS view. ("details", the
    // old form, is gone.)
    if (place.panel === "fix") {
      setCanvasPanel("fix");
      setViewMode("ats");
    } else if (place.panel && place.panel !== "details") {
      setCanvasPanel(place.panel as CanvasPanel);
    }
    if (place.focus) setCanvasFocus(place.focus);
    let tries = 0;
    const restore = () => {
      const scroller = document.querySelector<HTMLElement>(".rx-canvas-scroll");
      const pagesReady = !!document.querySelector(".resume-page");
      if (!scroller || !pagesReady || scroller.scrollHeight < place.scrollTop + scroller.clientHeight / 2) {
        if (tries++ < 60) window.setTimeout(restore, 100);
        return;
      }
      scroller.scrollTop = place.scrollTop;
    };
    restore();
  }, [resumeId, loading]);

  useEffect(() => {
    if (!resumeId || loading) return;
    let frame = 0;
    const remember = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const active = document.activeElement as HTMLElement | null;
        const place: EditorPlace = {
          scrollTop: document.querySelector<HTMLElement>(".rx-canvas-scroll")?.scrollTop ?? 0,
          panel: canvasPanel,
          focus: canvasFocus ? { sectionId: canvasFocus.sectionId, index: canvasFocus.index ?? null } : null,
          field: active?.closest(".resume-page") ? active.getAttribute("data-rx-path") : null,
        };
        saveEditorPlace(resumeId, place);
      });
    };
    remember();
    const scroller = document.querySelector<HTMLElement>(".rx-canvas-scroll");
    scroller?.addEventListener("scroll", remember, { passive: true });
    document.addEventListener("focusin", remember);
    return () => {
      cancelAnimationFrame(frame);
      scroller?.removeEventListener("scroll", remember);
      document.removeEventListener("focusin", remember);
    };
    // previewKey: the scroller is remounted on some changes; listen on the new one.
  }, [resumeId, loading, canvasPanel, canvasFocus, previewKey]);

  const closeCanvasPanel = useCallback(() => {
    setCanvasPanel(null);
    setViewMode("edit");
  }, []);

  const openCanvasPanel = useCallback(
    (panel: CanvasPanel) => {
      if (!editorTabs.isPanelOn(panel)) return; // switched off for this account
      // AI Coach is on-page only (no left-rail tab).
      if (panel === "ai") {
        openAiAssist();
        return;
      }
      if (panel === canvasPanel) {
        closeCanvasPanel();
        return;
      }
      setCanvasPanel(panel);
      if (panel === "fix") {
        setViewMode("ats");
        if (!resume?.atsFeedback && !refreshingATS && !atsOff) void handleCheckATS();
      } else {
        setViewMode("edit");
      }
    },
    // handleCheckATS is re-created each render; the latest one is what we want.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canvasPanel, closeCanvasPanel, resume?.atsFeedback, refreshingATS, atsOff, editorTabs, openAiAssist],
  );

  // A tab switched off while open, or opened from a link / the last visit: close it.
  useEffect(() => {
    if (canvasPanel && !editorTabs.isPanelOn(canvasPanel)) closeCanvasPanel();
    else if (!editorTabs.ats && viewMode === "ats") setViewMode("edit");
  }, [canvasPanel, editorTabs, viewMode, closeCanvasPanel]);

  const commitCanvasField = useCallback(
    (path: string, value: string) => {
      const current = resumeRef.current ?? resume;
      if (!current) return;
      if (path === "@profileSummary") {
        // content.profileSummary is the copy the sample-text check reads: keep both in step
        // (as atsIssueApply / suggestionApply do), or the old summary is flagged until reload.
        setResume((prev) => {
          if (!prev) return prev;
          const content = prev.content as Resume["content"] & { profileSummary?: unknown };
          const next = {
            ...prev,
            profileSummary: value,
            content: (typeof content.profileSummary === "string" ? { ...content, profileSummary: value } : prev.content) as Resume["content"],
          };
          resumeRef.current = next;
          return next;
        });
        markResumeDirty();
        invalidateAtsScoreDisplay();
        return;
      }
      if (path.startsWith("@section:")) {
        updateSectionTitle(path.slice("@section:".length), value);
        return;
      }
      if (path.startsWith("@custom:")) {
        const id = path.slice("@custom:".length);
        const customSections = withCustomSection(current.content.customSections, sections, id, value);
        if (customSections) updateContent({ customSections });
        return;
      }
      if (path === "personalInfo.dateOfBirth") value = dateOfBirthForStorage(value);
      const key = path.split(".")[0] as keyof Resume["content"];
      const next = setAtPath(current.content as unknown as Record<string, unknown>, path, value);
      updateContent({ [key]: next[key] } as Partial<Resume["content"]>);
    },
    // updateContent/updateSectionTitle close over the latest resume each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resume, sections, setResume, invalidateAtsScoreDisplay],
  );

  // The bullet / summary under the caret in a rich field (and, with `withSelection`, the words
  // selected in it), for the AI assistant.
  const readAiTarget = useCallback((path: string, element: HTMLElement, withSelection: boolean): AiTarget | null => {
    const selection = window.getSelection();
    const node = selection?.anchorNode ?? null;
    const kind: AiTarget["kind"] = path === "@profileSummary" ? "summary" : "bullet";
    // A bullet is the list item (or line, for descriptions stored as paragraphs) under the caret.
    const inField = !!node && element.contains(node);
    // Caret no longer in a bullet field (a tap blurred it): which bullet is unknown, and the
    // whole field is never the answer — the caller falls back to the last line it knew.
    if (!inField && kind === "bullet") return null;
    const line = inField ? (node instanceof Element ? node : node?.parentElement)?.closest("li, p") : null;
    const bullet = kind === "bullet" && line && line !== element && element.contains(line) ? line : null;
    const scope = bullet ?? element;
    const lines = linesOf(scope);
    // A bullet broken with Shift+Enter: the line the caret is on.
    const ownLine = kind === "bullet" && lines.length > 1 && selection && inField;
    const text =
      (ownLine && normaliseSpaces(lines[linesBefore(scope, node!, selection.anchorOffset).length - 1] ?? "")) ||
      normaliseSpaces(lines.join(" "));
    if (!text) return null;
    const [section, index] = path.split(".");
    const entry = (resumeRef.current?.content as Record<string, unknown> | undefined)?.[section];
    const item = Array.isArray(entry) ? (entry[Number(index)] as Record<string, unknown> | undefined) : undefined;
    // Which bullet of the field (by position in the saved data, not the DOM node: the page
    // re-renders after every change, and a stale node once made "put in" overwrite the field).
    const blocks = bullet ? Array.from(element.querySelectorAll(bullet.tagName.toLowerCase())) : [];
    const bulletIndex = bullet ? blocks.indexOf(bullet) : -1;
    // Words selected inside that one line: only they get reworded (a selection across lines
    // means the whole line).
    let span: AiTarget["selection"];
    if (withSelection && selection && selection.rangeCount && !selection.isCollapsed && inField) {
      const range = selection.getRangeAt(0);
      if (scope.contains(range.startContainer) && scope.contains(range.endContainer)) {
        const before = linesBefore(scope, range.startContainer, range.startOffset);
        const picked = linesOf(range.cloneContents());
        if (!ownLine) span = selectionInLine(text, before.join(" "), picked.join(" ")) ?? undefined;
        else if (picked.length === 1) span = selectionInLine(text, before[before.length - 1], picked[0]) ?? undefined;
      }
    }
    return {
      path,
      kind,
      text,
      role: typeof item?.position === "string" ? item.position : typeof item?.name === "string" ? item.name : undefined,
      company: typeof item?.company === "string" ? item.company : undefined,
      at: { path, index: bulletIndex >= 0 ? bulletIndex : null },
      ...(span ? { selection: span } : {}),
    };
  }, []);

  /** The rich field last focused on the page (the phone "AI" chip can blur it before its tap lands). */
  const lastRichFieldRef = useRef<{ path: string; element: HTMLElement } | null>(null);
  openAiAssistRef.current = () => {
    const last = lastRichFieldRef.current;
    const el = last?.element;
    let node: HTMLElement | null = null;
    let anchor: AiAssistAnchor | null = null;
    if (el?.isConnected) {
      const sel = window.getSelection();
      const anchorNode = sel?.anchorNode ?? null;
      // Prefer the bullet/paragraph under the caret so the chat floats with that line.
      const line =
        anchorNode && el.contains(anchorNode)
          ? ((anchorNode instanceof Element ? anchorNode : anchorNode.parentElement)?.closest("li, p") as HTMLElement | null)
          : null;
      node = line && el.contains(line) ? line : el;
      if (sel && sel.rangeCount && !sel.isCollapsed && el.contains(sel.anchorNode)) {
        const r = sel.getRangeAt(0).getBoundingClientRect();
        if (r.width || r.height) anchor = { top: r.top, left: r.left, width: r.width, height: r.height };
      }
      if (!anchor) {
        const r = node.getBoundingClientRect();
        anchor = { top: r.top, left: r.left, width: r.width, height: r.height };
      }
    } else {
      const sectionEl = canvasRootRef.current?.querySelector<HTMLElement>(".resume-page [data-section]");
      if (sectionEl) {
        node = sectionEl;
        const r = sectionEl.getBoundingClientRect();
        anchor = { top: r.top, left: r.left, width: r.width, height: Math.min(r.height, 48) };
      }
    }
    setAiAssistAnchorEl(node);
    setAiAssistAnchor(anchor);
    setAiAssistOpen(true);
    setCanvasPanel((p) => (p === "ai" ? null : p));
  };
  // Another line clicked while the Refine bar is open: "Whole …" means the job that line is in.
  useEffect(() => {
    const block = aiAssistOpen && aiScope === "line" && aiTarget ? blockForPath(aiTarget.path) : null;
    if (block) setAiBlock(block);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiTarget?.path]);
  const aiTargetRef = useRef(aiTarget);
  aiTargetRef.current = aiTarget;

  /** The lines selected last in that field: on a phone the tap on "AI" can clear the selection first. */
  const lastPickedRef = useRef<SelectedLines | null>(null);
  /**
   * While the Refine bar is open it follows the page: select several lines and it works on those,
   * put the caret in one and it works on that one.
   */
  const followSelectionRef = useRef<(path: string) => void>(() => undefined);
  followSelectionRef.current = (path) => {
    if (!aiAssistOpen) return;
    const picked = lastPickedRef.current;
    if (picked) {
      const now = aiScope === "block" ? aiBlock?.part : undefined;
      if (now?.path === path && now.from === picked.from && now.lines.join("\n") === picked.lines.join("\n")) return;
      const block = buildSelectedBlock(path, picked);
      if (!block) return;
      setAiBlock(block);
      setAiScope("block");
    } else if (aiScope === "block" && aiTargetRef.current?.path === path) {
      setAiBlock(blockForPath(path));
      setAiScope("line");
    }
  };

  // Track the bullet / summary the caret is in, for the AI assistant.
  const handleCanvasFieldFocus = useCallback((path: string, element: HTMLElement) => {
    if (!element.hasAttribute("data-rx-rich")) return;
    lastRichFieldRef.current = { path, element };
    const pickTarget = () => {
      const next = readAiTarget(path, element, false);
      if (!next) return;
      // Same line: keep what the "AI" button picked (its selected words), so moving the caret
      // or putting an option in doesn't wipe the options on screen.
      setAiTarget((prev) =>
        prev && prev.at.path === next.at.path && prev.at.index === next.at.index
          ? { ...next, selection: prev.selection, requestId: prev.requestId }
          : next,
      );
    };
    let settled = 0;
    const onSelection = () => {
      if (document.activeElement !== element) return;
      pickTarget();
      const selection = window.getSelection();
      lastPickedRef.current = selection?.rangeCount ? selectedLines(element, selection.getRangeAt(0)) : null;
      // Once the drag has stopped, not at every line it passes.
      window.clearTimeout(settled);
      settled = window.setTimeout(() => {
        if (document.activeElement === element) followSelectionRef.current(path);
      }, 200);
    };
    lastPickedRef.current = null;
    onSelection();
    document.addEventListener("selectionchange", onSelection);
    element.addEventListener("blur", () => document.removeEventListener("selectionchange", onSelection), { once: true });
  }, [readAiTarget]);
  const commitCanvasFieldRef = useRef(commitCanvasField);
  commitCanvasFieldRef.current = commitCanvasField;

  const canvasEditApi = useMemo<CanvasEditApi | null>(
    () =>
      !pdfCapture
        ? {
            commitField: (path, value) => commitCanvasFieldRef.current(path, value),
            commitSectionTitle: (id, title) => updateSectionTitle(id, title),
            onFieldFocus: handleCanvasFieldFocus,
            focus: canvasFocus
              ? {
                  sectionId: canvasFocus.sectionId,
                  sectionType: sections.find((s) => s.id === canvasFocus.sectionId)?.type ?? "",
                  index: canvasFocus.index,
                }
              : null,
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pdfCapture, handleCanvasFieldFocus, canvasFocus, sections],
  );

  const sectionTypeOf = (sectionId: string) => sections.find((s) => s.id === sectionId)?.type ?? "";

  /** Upload a cropped photo and put it on the resume. */
  const uploadCroppedPhoto = async (croppedImageUrl: string) => {
    if (!resume) return;
    try {
      const blob = await (await fetch(croppedImageUrl)).blob();
      const formData = new FormData();
      formData.append("file", blob, "profile-picture.jpg");
      // It changes the resume on the server: not at the same time as a save.
      const uploadResponse = await saveQueue.runExclusive(() =>
        apiClient.post<{
          success: boolean;
          message: string;
          data: { profilePictureUrl: string };
        }>(`/resumes/${resume.resumeId}/profile-picture`, formData),
      );
      const profilePictureUrl = uploadResponse.data.success ? uploadResponse.data.data?.profilePictureUrl : undefined;
      if (!profilePictureUrl) return;
      setResume((prevResume) =>
        prevResume
          ? {
              ...prevResume,
              content: {
                ...prevResume.content,
                personalInfo: { ...prevResume.content.personalInfo, profilePicture: profilePictureUrl },
              },
            }
          : prevResume,
      );
      // Give S3 a moment, then re-render so the new image loads.
      setTimeout(() => bumpPreviewKey("profilePicture:upload-delay500"), 500);
      setHasChanges(true);
    } catch (error) {
      console.error("Error uploading cropped profile picture:", error);
      alert("Failed to upload profile picture. Please try again.");
    }
  };

  const openPhotoPicker = () => canvasPhotoInputRef.current?.click();

  const onPhotoFilePicked = (file: File | undefined) => {
    if (!file || !resume) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      setImageToCrop(event.target?.result as string);
      setCropperOpen(true);
    };
    reader.readAsDataURL(file);
  };

  const removePhoto = () => {
    const current = resumeRef.current ?? resume;
    if (!current) return;
    updateContent({ personalInfo: { ...current.content.personalInfo, profilePicture: "" } });
  };

  /** Commit what's being typed on the page (its blur saves it) before acting on the list around it. */
  const flushCanvasEdit = () => {
    const active = document.activeElement as HTMLElement | null;
    if (active?.isContentEditable && active.closest(".resume-page")) active.blur();
  };
  const latestContent = () => (resumeRef.current ?? resume)?.content as unknown as Record<string, unknown> | undefined;

  const openPersonalDetails = (focusField?: string) => {
    flushCanvasEdit();
    setPersonalDetails({ focusField });
  };

  const canvasHandlers: CanvasInteractionHandlers = {
    onAddEntry: (sectionId, afterIndex) => {
      const type = sectionTypeOf(sectionId);
      flushCanvasEdit();
      const current = latestContent();
      if (!current || !isEntrySection(type)) return;
      recordStepHistory();
      const { content, index } = addEntry(current, type, afterIndex ?? undefined);
      updateContent({ [type]: content[type] } as Partial<Resume["content"]>);
      setCanvasFocus({ sectionId, index });
      // Type straight into the new entry (its sample text gets selected on focus). Wait until
      // the page shows one more entry: before that, "${type}.${index}" is still the item that
      // used to sit there, and the caret landed in it instead of the new one.
      const shownEntries = () =>
        new Set(
          Array.from(document.querySelectorAll<HTMLElement>(`.resume-page [data-rx-path^="${type}."][contenteditable]`))
            .filter((el) => el.getClientRects().length > 0)
            .map((el) => el.dataset.rxPath?.split(".")[1]),
        ).size;
      const entriesBefore = shownEntries();
      let tries = 0;
      const focusNew = () => {
        const field =
          shownEntries() > entriesBefore
            ? Array.from(
                document.querySelectorAll<HTMLElement>(`.resume-page [data-rx-path^="${type}.${index}."][contenteditable]`),
              ).find((el) => el.getClientRects().length > 0)
            : undefined;
        if (field) field.focus();
        else if (tries++ < 60) requestAnimationFrame(focusNew);
      };
      requestAnimationFrame(focusNew);
    },
    onMoveEntry: (sectionId, index, delta) => {
      const type = sectionTypeOf(sectionId);
      flushCanvasEdit();
      const current = latestContent();
      if (!current || !isEntrySection(type)) return;
      recordStepHistory();
      const next = moveEntry(current, type, index, delta);
      updateContent({ [type]: next[type] } as Partial<Resume["content"]>);
      setCanvasFocus({ sectionId, index: index + delta });
    },
    onDuplicateEntry: (sectionId, index) => {
      const type = sectionTypeOf(sectionId);
      flushCanvasEdit();
      const current = latestContent();
      if (!current || !isEntrySection(type)) return;
      recordStepHistory();
      const next = duplicateEntry(current, type, index);
      updateContent({ [type]: next[type] } as Partial<Resume["content"]>);
      setCanvasFocus({ sectionId, index: index + 1 });
    },
    onDeleteEntry: (sectionId, index) => {
      const type = sectionTypeOf(sectionId);
      flushCanvasEdit();
      const current = latestContent();
      if (!current || !isEntrySection(type)) return;
      recordStepHistory();
      const next = deleteEntry(current, type, index);
      updateContent({ [type]: next[type] } as Partial<Resume["content"]>);
      setCanvasFocus(null);
      showCanvasNotice("Entry deleted — press Ctrl/⌘ Z to undo.");
    },
    onMoveSection: (sectionId, delta) => {
      // Within its column: in two-column designs the next section in the list may be in the
      // other column, and swapping with it either did nothing visible or jumped columns.
      if (!template) return;
      const next = moveSectionWithinColumn(sections, sectionId, delta, layout?.type, template);
      if (!next) return;
      setSections(next as Section[]);
      setHasChanges(true);
    },
    canMoveSection: (sectionId) =>
      template ? sectionMoveBounds(sections, sectionId, layout?.type, template) : { up: false, down: false },
    onHideSection: (sectionId) => {
      flushCanvasEdit();
      setSections((prev) => prev.map((s) => (s.id === sectionId ? { ...s, visible: false } : s)));
      setHasChanges(true);
      setCanvasFocus(null);
      showCanvasNotice("Section hidden — add it back from + Section.");
    },
    onDeleteSection: (sectionId) => {
      const section = sections.find((s) => s.id === sectionId);
      if (!section) return;
      setCanvasFocus(null);
      setSectionToDelete({ id: section.id, type: section.type, title: section.title } as never);
      setDeleteDialogOpen(true);
    },
    onOpenDetails: () => openPersonalDetails(),
    onSectionAi: editorTabs.aiCoach ? (sectionId, entryIndex) => openSectionAi(sectionId, entryIndex) : undefined,
    textSize: effectiveTypography?.fontSize.body,
    onTextSize:
      effectiveTypography && layout
        ? (delta) => {
            const next = Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, effectiveTypography.fontSize.body + delta * 0.5));
            if (next === effectiveTypography.fontSize.body) return;
            setLayout({ ...layout, fontSize: { ...layout.fontSize, body: next } });
            setHasChanges(true);
          }
        : undefined,
    onAskAi: !editorTabs.aiCoach ? undefined : () => {
      // The line under the caret (or the words selected in it), read before anything blurs,
      // and the whole field / job it sits in. An empty line or field: help writing it.
      const last = lastRichFieldRef.current;
      if (!last || !last.element.isConnected) {
        showCanvasNotice("Click into a bullet point or your summary first.");
        return;
      }
      const known = aiTargetRef.current;
      const target = readAiTarget(last.path, last.element, true) ?? (known?.path === last.path ? { ...known, selection: undefined } : null);
      // More than one line selected: those, all of them and nothing else.
      const selection = window.getSelection();
      const picked =
        selection?.rangeCount && last.element.contains(selection.anchorNode) ? selectedLines(last.element, selection.getRangeAt(0)) : lastPickedRef.current;
      flushCanvasEdit(); // save what was typed, so the rewrite starts from the saved line
      const part = picked ? buildSelectedBlock(last.path, picked) : null;
      if (part) {
        if (target) setAiTarget({ ...target, selection: undefined, requestId: Date.now() });
        setAiBlock(part);
        setAiScope("block");
        openAiAssist();
        return;
      }
      const block = blockForPath(last.path);
      if (!target && !block) {
        showCanvasNotice("Write a few words in this line first, then ask AI to improve them.");
        return;
      }
      if (target) setAiTarget({ ...target, requestId: Date.now() });
      setAiBlock(block);
      // Nothing written here yet (or no single line to work on): write the whole field.
      setAiScope(target && target.text.trim() ? "line" : "block");
      openAiAssist();
    },
    canDesignSection: (sectionId) => supportsListDesigns(sectionTypeOf(sectionId), template?.id),
    getSectionDesign: (sectionId) => sectionDesignOf(layout, sectionId),
    onSetSectionDesign: (sectionId, design) => {
      setLayout((prev) => withSectionDesign(prev ?? ({ type: "single" } as NonNullable<typeof prev>), sectionId, design));
      setHasChanges(true);
    },
    onAddSectionAfter: (sectionId) => setAddSectionAfter({ afterId: sectionId }),
    onNotice: showCanvasNotice,
    getDates: (entryPath) => {
      // One date ("certificates.0.issueDate"): it is the value itself.
      if (entryPath.split(".").length === 3) {
        const value = getAtPath(resume?.content, entryPath);
        return { startDate: typeof value === "string" ? value : "", endDate: "", current: false };
      }
      return entryDates(getAtPath(resume?.content, entryPath));
    },
    getLevel: (entryPath) => {
      const entry = getAtPath(resume?.content, entryPath) as { level?: unknown; proficiency?: unknown } | undefined;
      const n = Number(entry?.level || entry?.proficiency);
      return Number.isFinite(n) && n >= 1 && n <= 5 ? Math.round(n) : null;
    },
    onSetLevel: (entryPath, level) => {
      const current = resumeRef.current ?? resume;
      if (!current) return;
      const entry = getAtPath(current.content, entryPath);
      if (!entry || typeof entry !== "object") return;
      // The number is the level everywhere; a word in proficiency would otherwise still show.
      let next = setAtPath(current.content as unknown as Record<string, unknown>, `${entryPath}.level`, level ?? 0);
      next = setAtPath(next, `${entryPath}.proficiency`, "");
      const key = entryPath.split(".")[0] as keyof Resume["content"];
      updateContent({ [key]: next[key] } as Partial<Resume["content"]>);
    },
    getField: (path) => {
      const value = getAtPath((resumeRef.current ?? resume)?.content, path);
      return typeof value === "string" ? value : "";
    },
    onSetField: (path, value) => commitCanvasFieldRef.current(path, value),
    onChangePhoto: openPhotoPicker,
    onRemovePhoto: removePhoto,
    getTags: (sectionType) => {
      const content = (resume?.content ?? {}) as Record<string, unknown>;
      return isEntrySection(sectionType) ? entryNames(content, sectionType) : parseTags(content[sectionType]).tags;
    },
    onSetTags: (sectionType, tags) => {
      const current = resumeRef.current ?? resume;
      if (!current) return;
      const content = current.content as unknown as Record<string, unknown>;
      if (isEntrySection(sectionType)) {
        updateContent({ [sectionType]: withEntryNames(content, sectionType, tags)[sectionType] } as Partial<Resume["content"]>);
        return;
      }
      const { shape } = parseTags(content[sectionType]);
      updateContent({ [sectionType]: serialiseTags(tags, shape, content[sectionType]) } as Partial<Resume["content"]>);
    },
    onSetDates: (entryPath, dates) => {
      const current = resumeRef.current ?? resume;
      if (!current) return;
      if (entryPath.split(".").length === 3) {
        const key = entryPath.split(".")[0] as keyof Resume["content"];
        const next = setAtPath(current.content as unknown as Record<string, unknown>, entryPath, dates.startDate);
        updateContent({ [key]: next[key] } as Partial<Resume["content"]>);
        return;
      }
      const entry = getAtPath(current.content, entryPath);
      if (!entry || typeof entry !== "object") return;
      const next = withEntryDates(current.content as unknown as Record<string, unknown>, entryPath, dates);
      const key = entryPath.split(".")[0] as keyof Resume["content"];
      updateContent({ [key]: next[key] } as Partial<Resume["content"]>);
    },
  };

  /** Add (or re-show) a section from the canvas, placed after `afterId`, seeded so it is visible on the page. */
  const addCanvasSection = (type: string, afterId: string | null) => {
    if (!resume) return;
    beginHistoryTransaction();
    try {
      const existing = type === "custom" ? undefined : sections.find((s) => s.type === type);
      const sectionId = existing?.id ?? `${type}_${Date.now()}`;
      const titles: Record<string, string> = Object.fromEntries(ADDABLE_SECTIONS.map((s) => [s.type, s.label]));
      const after = afterId ? sections.find((s) => s.id === afterId) : undefined;
      // Already on the page: just go to it, don't move it.
      if (!existing?.visible) setSectionsState((prev) => {
        const without = prev.filter((s) => s.id !== sectionId);
        const base = {
          ...(existing ?? { id: sectionId, type: type as Section["type"], title: titles[type] ?? "New Section", expanded: false }),
          visible: true,
        } as Section;
        // Two-column designs: a section with no column is "repaired" on the next load, which
        // used to reset the whole order. Next to the section it was inserted after, else where
        // the design puts this kind of section.
        const column =
          after?.column ??
          resolveSectionColumn({ ...base, column: undefined }, { layoutType: layoutRef.current?.type, template, visibleSections: without });
        const section: Section = (column ? { ...base, column } : base) as Section;
        const at = after ? without.findIndex((s) => s.id === after.id) + 1 : without.length;
        return [...without.slice(0, at), section, ...without.slice(at)];
      });
      const content = resume.content as unknown as Record<string, unknown>;
      if (type === "custom") {
        updateContent({
          customSections: [
            ...((resumeRef.current ?? resume).content.customSections || []),
            { id: sectionId, title: titles.custom, content: "<ul><li>Sample — add a point here.</li></ul>" },
          ],
        });
      } else if (type === "profileSummary") {
        if (!resume.profileSummary) setResume((prev) => (prev ? { ...prev, profileSummary: "" } : prev));
      } else if (isEntrySection(type) && !(Array.isArray(content[type]) && (content[type] as unknown[]).length)) {
        const { content: next } = addEntry(content, type);
        updateContent({ [type]: next[type] } as Partial<Resume["content"]>);
      }
      if (!existing?.visible) setHasChanges(true);
      setCanvasFocus({ sectionId, index: isEntrySection(type) ? 0 : null });
      // Bring the new section into view once pagination has placed it on a page.
      let attempts = 0;
      const reveal = () => {
        const target = Array.from(
          canvasRootRef.current?.querySelectorAll<HTMLElement>(`.resume-page [data-section="${CSS.escape(sectionId)}"]`) ?? [],
        ).find((el) => el.getClientRects().length > 0);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
        else if (attempts++ < 12) setTimeout(reveal, 150);
      };
      setTimeout(reveal, 200);
    } finally {
      endHistoryTransaction();
    }
  };

  /** Word, plain text and share link: the same sample-text check as the PDF. */
  const stopForSampleText = async (action: PreflightAction) => {
    const issues = await fetchResumePlaceholderIssues(resume ? visibleResumeContent(resume.content, sections, resume.templateId) : undefined);
    if (issues.length === 0) return false;
    setDownloadDialogOpen(false);
    openPreflight(issues, action);
    return true;
  };
  const downloadDocx = async () => {
    if (!resume) return;
    const { buildResumeDocx, docxStyleFrom } = await import("@/lib/resume-docx");
    // The design on screen now (template + Style-panel changes), not the one the resume started with.
    const look = template && layout ? docxStyleFrom(getTemplateStyle(getExtendedTemplate(template)), layout) : undefined;
    const blob = await buildResumeDocx({ ...resume, layout: layout ?? resume.layout, sectionOrder: sections, templateId: template?.id ?? resume.templateId }, look);
    triggerBlobDownload(blob, `${sanitizePdfFilename(copyNameRef.current).replace(/\.pdf$/i, "")}.docx`);
    nameLikeFile(copyNameRef.current);
    setDownloadDialogOpen(false);
  };
  const downloadTxt = async () => {
    // Plain text of the finished page (editing off, so no empty-field hints).
    setPdfCapture(true);
    await nextFrames();
    try {
      const pages = Array.from(
        document.querySelectorAll<HTMLElement>(`#resume-preview-container-${resumeId} .resume-page`),
      );
      const text = atsPlainText(pages);
      const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
      triggerBlobDownload(blob, sanitizeDownloadFilename(copyNameRef.current, "txt"));
      nameLikeFile(copyNameRef.current);
      setDownloadDialogOpen(false);
    } finally {
      setPdfCapture(false);
    }
  };
  /** Carry on after the sample-text check. */
  const continuePreflight = (action: PreflightAction) => {
    if (action === "hackathon") void saveAndReturnNow();
    else if (action === "share") void createShareLink();
    else if (action === "docx") void downloadDocx().catch(() => showCanvasNotice("Couldn't make the Word file. Please try again."));
    else if (action === "txt") void downloadTxt();
    else void downloadPdf();
  };

  const handleShareLink = async () => {
    if (sharing) return;
    setSharing(true);
    if (await stopForSampleText("share")) {
      setSharing(false);
      return;
    }
    await createShareLink();
  };

  const createShareLink = async () => {
    setSharing(true);
    try {
      await ensureResumePersisted();
      // A fresh PDF so the link shows what is on screen now.
      await compileCurrentPdfFromPreview();
      const { url } = await resumeApi.createShareLink(resumeId);
      setShareUrl(url);
    } catch (error) {
      console.error("Share link failed:", error);
      showCanvasNotice("Couldn't create a share link. Please try again.");
    } finally {
      setSharing(false);
    }
  };

  const canvasPanelTitle =
    canvasPanel === "outline"
      ? "Outline"
      : canvasPanel === "fix"
        ? "ATS score"
        : canvasPanel === "tailor"
          ? "Job match"
          : canvasPanel === "templates"
            ? "Templates"
            : canvasPanel === "design"
              ? "Designs"
              : "";
  const studioProps: StudioProps = {
    activePanel: canvasPanel,
    onPanel: (panel) => openCanvasPanel(panel),
    onReorder: () => setRearrangeSectionsOpen(true),
    reorderDisabled: !layout || sections.length === 0,
    onAddSection: () => setAddSectionAfter({ afterId: null }),
    atsScore: shownAtsScore,
    checkingAts: refreshingATS,
    jobMatchScore: resume?.jobMatchScore ?? null,
    tailoring: matchingJob,
    todoCount: resume?.atsFeedback && editorTabs.ats ? (livePlaceholderIssues.length > 0 ? 1 : 0) + (tryOnTemplate ? 0 : whatsLeftItems.length) : 0,
    hiddenPanels: editorTabs.hiddenPanels,
  };
  const sidePanelOpen = canvasPanel === "fix" || canvasPanel === "design";



  if (
    !mounted ||
    !isLoaded ||
    loading ||
    !resume ||
    !layout ||
    sections.length === 0
  ) {
    return (
      <div
        className="flex items-center justify-center min-h-screen"
        suppressHydrationWarning
      >
        <div className="text-center">
          <Loader2 className="mx-auto mb-4 h-12 w-12 animate-spin text-primary" />
          <p className="text-muted-foreground">Loading resume...</p>
        </div>
      </div>
    );
  }

  const openVersions = () => {
    // Save pending edits first so they become part of the timeline.
    void ensureResumePersisted()
      .catch((error) => console.error("Save before versions failed:", error))
      .finally(() => setHistoryOpen(true));
  };

  /**
   * Sample text and "What's left for you" live in the ATS score panel (under the score), not
   * above the page. Before the first check there is no panel report, so they stay above the page.
   */
  const renderTodos = (inPanel: boolean) => (
    <>
      {livePlaceholderIssues.length > 0 ? (
        <SampleTextNotice
          inPanel={inPanel}
          count={livePlaceholderIssues.length}
          cap={atsReportV3?.scoreCap}
          score={shownAtsScore}
          examples={livePlaceholderIssues.map((i) => i.excerpt ?? "").filter(Boolean)}
          removing={removingSamples}
          compact={isMobile && !inPanel}
          onShow={showSampleText}
          onRemove={() => void removeSamplesNow()}
          onTellUs={aiOff ? undefined : openTellUs}
        />
      ) : null}
      {whatsLeftItems.length > 0 && !tryOnTemplate ? (
        <WhatsLeftCard
          inPanel={inPanel}
          items={whatsLeftItems}
          compact={isMobile && !inPanel}
          onFillSlot={(it, value) =>
            // Off the list by itself once the line has no blanks left.
            applyBuiltContent(fillSlot(resume.content, it.path, it.text, value, it.line), it.key, "Number added.", { done: false })
          }
          onConfirmSkill={(skill, key) => {
            addSkillFromJob(skill);
            markWhatsLeftDone(key);
          }}
          onAddSuggestion={(it) =>
            applyBuiltContent(addLineTo(resume.content, "experience", it.roleIndex, it.role, it.text), it.key, "Line added — edit it on the page to make it yours.")
          }
          onRemoveLine={(it) => applyBuiltContent(removeLine(resume.content, it.path, it.text), it.key, "Line removed. Undo brings it back.")}
          onEditContact={openPersonalDetails}
          onDismiss={(key) => markWhatsLeftDone(key, "dismissed")}
          onAddPeerSkills={(skills, key) => {
            for (const s of skills) addSkillFromJob(s);
            markWhatsLeftDone(key);
            showCanvasNotice(`Added ${skills.join(", ")} to Skills. The ATS panel shows where to prove ${skills.length > 1 ? "them" : "it"} in your work.`);
          }}
          onAddSkillLine={(it) =>
            applyBuiltContent(addLineTo(resume.content, it.section, it.index, it.entryTitle, it.text), it.key, `Added — your ${it.skill} now shows in your work.`)
          }
          onRemovePersonal={(it) => {
            const cleared = Object.fromEntries(personalFieldsToClear(it.fields).map((f) => [f, ""]));
            updateContent({ personalInfo: { ...resume.content.personalInfo, ...cleared } });
            markWhatsLeftDone(it.key);
            showCanvasNotice(`Removed your ${it.label}. Undo puts it back.`);
          }}
        />
      ) : null}
    </>
  );
  const todosInPanel = Boolean(resume?.atsFeedback) && editorTabs.ats && !todosStayAbove;
  return (
    <div className={resumeEditorPage} suppressHydrationWarning>
      {/* Phones on the canvas get a pinned "Submit to Hackathon" bar at the bottom instead. */}
      {resumeReturnTo && !(isMobile && returnsToHackathon) ? (
        <div className="flex flex-col gap-2 border-b border-border bg-primary/5 px-4 py-2.5 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>
            {returnsToHackathon
              ? "Done? Submit this resume to the Hackathon — you can update it later."
              : `When your resume is ready, save it and go back to the ${resumeReturnLabel}.`}
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSaveAndReturn()}
            disabled={savingAndReturning || autoSaving}
            className={cn(appPrimaryButton, "w-full sm:w-auto")}
          >
            {savingAndReturning ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {saveReturnPhase === "submit" ? "Submitting…" : "Creating PDF…"}
              </>
            ) : returnsToHackathon ? (
              "Submit to Hackathon"
            ) : (
              `Save and return to ${resumeReturnLabel}`
            )}
          </Button>
        </div>
      ) : null}
      {!todosInPanel && !(isMobile && canvasPanel) ? renderTodos(false) : null}
      {extensionSyncState !== "idle" ? (
        <div className="relative border-b border-border bg-primary/5 px-4 py-2 pr-10 text-center text-sm text-foreground md:text-left">
          {extensionSyncState !== "syncing" ? (
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setExtensionSyncState("idle")}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
          {extensionSyncState === "syncing"
            ? "Syncing this resume with Chrome…"
            : null}
          {extensionSyncState === "synced"
            ? "Synced to Chrome — return to the job tab and click Auto Fill."
            : null}
          {extensionSyncState === "missing-extension"
            ? "Install or enable the InterviewTrix Chrome extension to sync this resume."
            : null}
          {extensionSyncState === "error"
            ? "Couldn’t sync this resume to Chrome. Stay on this page a moment and try Sync Resume with Chrome again."
            : null}
        </div>
      ) : wantsExtensionSync || loadExtensionAttachSession(resumeId) ? (
        <div className="border-b border-border bg-muted/40 px-4 py-2 text-center text-sm text-muted-foreground md:text-left">
          Resume tailored. Click Sync Resume with Chrome when you want this PDF in the extension.
        </div>
      ) : null}
      <div className="flex items-center gap-1.5 border-b border-border bg-background px-2 py-1.5 md:gap-3 md:px-4 md:py-2">
        <Link href={backHref} onClick={onBackClick} className="shrink-0" data-editor-back>
          <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={returnsToHackathon ? "Back to Hackathon" : "Back to resumes"}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div className="min-w-0 flex-1 md:flex md:items-center md:gap-3">
          <div className="min-w-0 md:max-w-[360px]">
            <ResumeEditorTitle
              compact
              value={resume.title}
              onChange={(title) => {
                setResume({ ...resume, title });
                setHasChanges(true);
              }}
            />
          </div>
          <p className="flex min-w-0 items-center truncate text-[11px] text-muted-foreground md:text-xs">
            {autoSaving ? (
              <>
                <Loader2 className="mr-1 h-3 w-3 shrink-0 animate-spin" />
                Saving…
              </>
            ) : saveStatus.failed ? (
              <span role="status" className="text-amber-700 dark:text-amber-300">Not saved yet. Trying again…</span>
            ) : hasChanges ? (
              "Unsaved changes"
            ) : lastSaved ? (
              <>
                <Check className="mr-1 h-3 w-3 text-emerald-600" />
                Saved
              </>
            ) : (
              " "
            )}
          </p>
        </div>
        <IconTooltipButton onClick={handleUndo} variant="ghost" label="Undo (Ctrl/⌘ Z)" disabled={!editorHistory.canUndo}>
          <Undo2 className="h-4 w-4" />
        </IconTooltipButton>
        <IconTooltipButton
          onClick={handleRedo}
          variant="ghost"
          label="Redo (Ctrl/⌘ Shift Z)"
          disabled={!editorHistory.canRedo}
        >
          <Redo2 className="h-4 w-4" />
        </IconTooltipButton>
        <span className="mx-0.5 hidden h-5 w-px bg-border md:block" aria-hidden />
        <IconTooltipButton onClick={openVersions} variant="ghost" label="Versions" className="hidden md:inline-flex">
          <History className="h-4 w-4" />
        </IconTooltipButton>
        <IconTooltipButton onClick={() => previewRef.current?.openPdfPreview()} variant="ghost" label="Preview">
          <Eye className="h-4 w-4" />
        </IconTooltipButton>
        <IconTooltipButton onClick={() => void handleShareLink()} variant="ghost" label="Share link" disabled={sharing} className="hidden md:inline-flex">
          {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
        </IconTooltipButton>
        {/* Less-used tools live under ⋯ (phones: no room for Versions and Share; the tour is in the setup checklist). */}
        <OverflowMenu
          label="More"
          className="h-8 w-8"
          groups={[
            isMobile
              ? [
                  { label: "Versions", icon: <History className="h-4 w-4" />, onSelect: openVersions },
                  { label: "Share link", icon: <Link2 className="h-4 w-4" />, onSelect: () => void handleShareLink(), disabled: sharing },
                ]
              : [],
            [
              {
                label: "Import resume data",
                icon: <Upload className="h-4 w-4" />,
                onSelect: () => setImportResumeOpen(true),
                disabled: refreshingATS || autoSaving || changingTemplate,
              },
              ...(isMobile
                ? []
                : [
                    {
                      label: extensionSyncState === "syncing" ? "Syncing with Chrome…" : "Sync Resume with Chrome",
                      icon: <ChromeIcon className="h-4 w-4" />,
                      onSelect: () => void handleSyncResumeWithChrome(),
                      disabled: extensionSyncState === "syncing" || autoSaving || changingTemplate,
                    },
                  ]),
            ],
            isMobile ? [] : [{ label: "Take the tour", icon: <CircleHelp className="h-4 w-4" />, onSelect: () => guideRef.current?.startTour() }],
          ]}
        />
        <Button
          type="button"
          size="sm"
          onClick={() => setDownloadDialogOpen(true)}
          disabled={downloading}
          aria-label={downloading ? "Preparing…" : "Download"}
          className={cn(appPrimaryButton, "h-8 shrink-0 px-2.5 md:px-3.5")}
        >
          {downloading ? <Loader2 className="h-4 w-4 animate-spin md:mr-1.5" /> : <Download className="h-4 w-4 md:mr-1.5" />}
          <span className="hidden md:inline">{downloading ? "Preparing…" : "Download"}</span>
        </Button>
      </div>
      {/* Main Content: mobile = live preview canvas; md+ = side-by-side */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        {!isMobile ? <StudioSidebar {...studioProps} /> : null}
        {isMobile && canvasPanel && !tryOnTemplate && !peekActive ? (
          <button type="button" aria-label="Close panel" className="fixed inset-0 z-50 bg-black/30" onClick={closeCanvasPanel} />
        ) : null}
        {/* ATS score / Designs — a bottom sheet on phones, else docked beside the page. The sheets
            share the pop-ups' z-50, so a pop-up (later in the page) opens on top of them. */}
        <div
          className={cn(
            sidePanelOpen && !peekActive
              ? isMobile
                ? "fixed inset-x-0 bottom-0 z-50 flex max-h-[80dvh] min-h-0 flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card shadow-2xl"
                : "resume-editor-fields flex min-h-0 w-[360px] shrink-0 flex-col overflow-hidden border-r border-border bg-card"
              : "hidden",
          )}
        >
          <PanelHeader
            title={canvasPanelTitle}
            onClose={closeCanvasPanel}
            help={
              canvasPanel === "fix" && viewMode === "ats" && !isMobile && !!resume?.atsFeedback ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground"
                  onClick={() => guideRef.current?.startAtsTour()}
                  aria-label="How does this work?"
                  title="How does this work?"
                >
                  <CircleHelp className="h-4 w-4" />
                </Button>
              ) : null
            }
          />
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y">
          {viewMode === "ats" && resume.atsFeedback ? (
            <ResumeFeatureGate feature="atsCheck" className="m-4">
              <FixMistakesPanel
                top={todosInPanel ? renderTodos(true) : null}
                liveText={pageText}
                reportText={reportText}
                livePlaceholders={livePlaceholderIssues}
                ignoredIssues={ignoredIssues}
                onUndo={handleUndo}
                onApplyRewrite={(item, text, previous, fixed) => {
                  // What this card put in before, or (that was undone) the line it's about.
                  const at =
                    (previous && applySuggestionInEditor({ original: previous.text, improved: text, at: previous.at })) ||
                    applySuggestionInEditor({
                      original: item.quote || item.issue.excerpt || "",
                      improved: text,
                      at: previous?.at ?? null,
                      // The 2nd card for a sentence that repeats (same bullet in two jobs) is about the 2nd copy.
                      occurrence: Number(/#(\d+)(?:~next)?$/.exec(item.id)?.[1] ?? 1),
                    });
                  if (!at) showCanvasNotice("Couldn't find that line on your resume — it may have changed. Edit it on the page instead.");
                  else if (fixed) void recordFixedLine([item], text);
                  return at;
                }}
                onDone={setFindingAside}
                lineOf={(quote) => (resumeRef.current ? lineContaining(resumeRef.current, quote) : null)}
                roleOf={(quote) => (resumeRef.current ? roleForQuote(resumeRef.current.content, quote) : null)}
                onAddRoleLine={aiOff ? undefined : (role, text) => {
                  const base = resumeRef.current;
                  if (!base) return false;
                  const at = entryNamed(base.content, role.section, role.index, [role.title, role.company].join(" "));
                  if (at === null) {
                    showCanvasNotice("Couldn't find that job on your resume — it may have changed. Add the line on the page instead.");
                    return false;
                  }
                  const list = (addLine(base.content, role.section, at, text) as Record<string, unknown>)[role.section];
                  updateContent({ [role.section]: list } as Partial<Resume["content"]>);
                  flashAppliedChange({ path: `${role.section}.${at}.description`, index: role.lines.length }, text);
                  showCanvasNotice(`Added a line under ${role.title}. Undo takes it out.`);
                  return true;
                }}
                onCheckAtsParse={editorFeatureOn("atsParsePreview") ? checkAtsParse : undefined}
                onAddSkill={addSkillFromJob}
                hiddenGroups={hiddenFixGroups}
                onHiddenGroupsChange={updateHiddenFixGroups}
                report={atsReportV3}
                score={shownAtsScore}
                checking={refreshingATS}
                edited={atsScoreStale}
                resolved={fixResolved}
                activeId={activeMarkId}
                activeIds={activeMarkIds}
                onLocate={(id, opts) => {
                  pickMark(id, opts);
                  // Phones: the sheet covers the page, so step aside to show the marked text,
                  // zoomed in enough to read it (the page is fitted to the screen, ~40%).
                  if (isMobile && !opts?.toggle) {
                    setPeekId(id);
                    previewRef.current?.zoomAtLeast(MOBILE_ISSUE_ZOOM);
                  }
                }}
                onApply={(item, improved) => {
                  // `quote` is the exact text to replace (a typo's single word, not its whole phrase).
                  const ok = handleApplyAtsIssueFix(item.quote || item.issue.excerpt || "", improved, item.wordFix ? item.issue.excerpt : undefined);
                  if (ok) resolveFix(item);
                  else showCanvasNotice("Couldn't find that text on your resume — it may have changed already.");
                  return ok;
                }}
                onIgnore={setFindingAside}
                onRestoreSetAside={restoreSetAside}
                improvedFrom={resume.atsImprovementMeta?.previousScore}
                onRecheck={handleCheckATS}
                onFixAll={aiOff || !editorFeatureOn("fixAllWithAi") ? undefined : () => void handleFixAllWithAi()}
                fixAllLocked={!!entitlements && !canUse("oneClickResumeOptimizer")}
                skillPlacement={aiOff || !editorFeatureOn("skillPlacement") ? undefined : skillPlacementApi}
                fixingAll={fixingAll}
                onTailor={aiOff || !editorTabs.jobMatch ? undefined : () => openCanvasPanel("tailor")}
                aiOff={aiOff || !editorFeatureOn("aiRewritesOnTips")}
                betaTools={betaTools}
                targetRole={resume.content.personalInfo?.portfolio}
                extra={
                  peerSkills ? (
                    <PeerSkillsCard
                      beta={betaTools.has("peerSkills")}
                      skills={peerSkills.skills}
                      role={peerSkills.role}
                      unavailable={peerSkills.unavailable}
                      rerunning={refreshingATS}
                      onRerun={() => void handleCheckATS()}
                      onDismiss={() => markWhatsLeftDone("peerskills", "dismissed")}
                      onAdd={(skills) => {
                        for (const s of skills) addSkillFromJob(s);
                        markWhatsLeftDone("peerskills");
                        showCanvasNotice(`Added ${skills.join(", ")} to Skills. The checks below show where to prove ${skills.length > 1 ? "them" : "it"} in your work.`);
                      }}
                    />
                  ) : null
                }
              />
            </ResumeFeatureGate>
          ) : viewMode === "ats" ? (
            <div className="p-6 text-center text-muted-foreground">
              {atsOff ? (
                <ResumeFeatureOffNotice feature="atsCheck" className="text-left" />
              ) : refreshingATS ? (
                <p className="flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Checking your resume…
                </p>
              ) : (
                <div className="space-y-3">
                  <p>Get a grade and a list of fixes for this resume.</p>
                  <Button type="button" size="sm" onClick={handleCheckATS} disabled={autoSaving}>
                    Check my resume
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className={cn(resumeEditorFormArea, isMobile && "pb-10")}>
              {canvasPanel === "design" && layout && effectiveTypography && template ? (
                <StylePanel
                  typography={effectiveTypography}
                  defaultSizes={(() => {
                    const base = getTemplateStyle(getExtendedTemplate(template));
                    return {
                      heading: base.fontSize.heading,
                      subheading: base.fontSize.subheading,
                      body: base.fontSize.body,
                      small: base.fontSize.small,
                      sectionHeader: base.sectionHeader.fontSize,
                    };
                  })()}
                  fontFamilyOptions={fontFamilyOptions}
                  selectedFontFamily={selectedFontFamily}
                  padding={resolveLayoutPaddingMm(layout.padding)}
                  twoColumn={layout.type === "double"}
                  columnWidths={layout.columnWidths}
                  dateFormat={layout.dateFormat ?? "auto"}
                  onChange={(patch) => {
                    setLayout({ ...layout, ...patch } as typeof layout);
                    setHasChanges(true);
                  }}
                />
              ) : null}
            </div>
          )}
          </div>
        </div>

        {canvasPanel === "templates" || canvasPanel === "tailor" || canvasPanel === "outline" ? (
          <div
            className={
              isMobile
                ? cn(
                    "fixed inset-x-0 bottom-0 z-50 flex max-h-[80dvh] min-h-0 flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card shadow-2xl",
                    // A full-screen template preview is open on top: step out of its way.
                    tryOnTemplate && "hidden",
                  )
                : "flex min-h-0 w-[360px] shrink-0 flex-col overflow-hidden border-r border-border bg-card"
            }
          >
            <PanelHeader title={canvasPanelTitle} onClose={closeCanvasPanel} />
            {canvasPanel === "outline" ? (
              <OutlinePanel
                sections={sections.map((s) => ({ id: s.id, type: s.type, title: s.title, visible: s.visible, count: canvasEntryCounts[s.id] }))}
                activeId={canvasFocus?.sectionId ?? null}
                onJump={(id) => {
                  setCanvasFocus({ sectionId: id, index: null });
                  const target = Array.from(
                    canvasRootRef.current?.querySelectorAll<HTMLElement>(`.resume-page [data-section="${CSS.escape(id)}"]`) ?? [],
                  ).find((el) => el.getClientRects().length > 0);
                  target?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                onToggle={(id) => {
                  setSections((prev) => prev.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)));
                  setHasChanges(true);
                }}
                onMove={(id, delta) => canvasHandlers.onMoveSection(id, delta)}
                canMove={(id) => canvasHandlers.canMoveSection?.(id) ?? { up: false, down: false }}
                columnOf={(id) => {
                  if (!template) return null;
                  const cols = organizeSectionColumns(sections, layout?.type, template);
                  if (!cols.isDouble) return null;
                  return cols.left.some((x) => x.id === id) ? "left" : cols.right.some((x) => x.id === id) ? "right" : null;
                }}
                onDelete={(id) => canvasHandlers.onDeleteSection(id)}
              />
            ) : canvasPanel === "tailor" ? (
              <div className="min-h-0 flex-1 overflow-y-auto">
                <ResumeFeatureGate feature="aiWriter" className="m-4">
                  <TailorPanel
                    resumeText={resumeText}
                    report={atsReportV3}
                    onShowCheck={!editorTabs.ats ? undefined : (checkId) => {
                      // Jump into the ATS panel on that check's first open finding.
                      const target = fixGroups
                        .flatMap((g) => g.items)
                        .find((item) => item.check.id === checkId && !item.incomplete && !fixResolved.has(item.id));
                      openCanvasPanel("fix");
                      setActiveMarkIds([]);
                      if (target) requestAnimationFrame(() => setActiveMarkIds([target.id]));
                    }}
                    summaryText={htmlToPlainText(resume.profileSummary ?? "")}
                    onApplySummary={
                      editorFeatureOn("tailorSummary")
                        ? (text) => commitCanvasFieldRef.current?.("@profileSummary", `<p>${escapeHtmlText(text)}</p>`)
                        : undefined
                    }
                    targetRole={resume.content.personalInfo?.portfolio}
                    jobDescription={lastMatchedJd ?? resume.atsScoringContext?.lastJobDescription ?? ""}
                    match={resume.jobMatchFeedback ?? null}
                    score={resume.jobMatchScore ?? null}
                    stale={atsScoreStale}
                    running={refreshingATS}
                    tailoring={matchingJob}
                    excluded={excludedKeywords}
                    onToggleExclude={(keyword) =>
                      setExcludedKeywords((prev) => {
                        const next = new Set(prev);
                        if (next.has(keyword)) next.delete(keyword);
                        else next.add(keyword);
                        return next;
                      })
                    }
                    onCheck={(jd) => {
                      const sameJob = jd === (lastMatchedJd ?? resume.atsScoringContext?.lastJobDescription ?? "").trim();
                      setLastMatchedJd(jd);
                      if (!sameJob) setExcludedKeywords(new Set());
                      // A failure is shown under the job box by the panel (the pasted text stays).
                      return handleRunJobMatch(jd);
                    }}
                    onUndo={handleUndo}
                    onTailor={editorFeatureOn("rewriteForJob") ? (jd) => handleRequestMatchJobDescription(jd) : undefined}
                    onAddSkill={addSkillFromJob}
                    betaTools={betaTools}
                  />
                </ResumeFeatureGate>
              </div>
            ) : canvasPanel === "templates" ? (
              <TemplatesPanel
                currentTemplateId={resume.templateId}
                onSelectTemplate={handleChangeTemplate}
                applying={changingTemplate}
                onPreview={setTryOnTemplate}
              />
            ) : null}
          </div>
        ) : null}

        {/* Preview — full canvas on mobile */}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 p-0">
            {template && previewResume ? (
              <>
                <TemplateStyleLoader templateId={template.id} />
                <CanvasEditProvider value={canvasEditApi}>
                <ResumePreview
                ref={previewRef}
                key={`resume-preview-${previewKey}`}
                resume={previewResume}
                template={template}
                sections={sections}
                layout={layout || undefined}
                zoomLevel={zoomLevel}
                onZoomChange={setZoomLevel}
                compact={isMobile}
                onPageDelete={handlePreviewPageDelete}
                onPaginationSnapshot={handlePaginationSnapshot}
                onRefresh={handlePreviewRefresh}
                canvasMode
                overlayRootRef={canvasRootRef}
                overlay={
                  canvasEditApi ? (
                    <CanvasInteractionLayer
                      rootRef={canvasRootRef}
                      sections={canvasSectionRefs}
                      entryCounts={canvasEntryCounts}
                      focus={canvasFocus}
                      onFocusChange={setCanvasFocus}
                      handlers={canvasHandlers}
                      isMobile={isMobile}
                      revision={previewResume}
                      marks={canvasMarks}
                      activeMarkId={activeMarkId}
                      activeMarkIds={activeMarkIds}
                      onMarkClick={(id, tone, event) => {
                        const toggle = !!(event && (event.metaKey || event.ctrlKey || event.shiftKey));
                        if (tone === "ai") {
                          // An AI change: open the list of changes on it.
                          setAiReviewListOpen(true);
                          pickMark(id, { toggle });
                          return;
                        }
                        if (tone === "keyword") return;
                        // A click to type must not open a panel (it moves the page): the tip's
                        // "See the fix" and the rail do that.
                        if (canvasPanel === "fix") pickMark(id, { toggle });
                      }}
                      onMarkOpen={(id) => {
                        if (canvasPanel !== "fix") openCanvasPanel("fix");
                        pickMark(id);
                      }}
                    />
                  ) : null
                }
              />
                </CanvasEditProvider>
                {saveConflict ? (
                  <div role="alert" className="absolute inset-x-0 top-3 z-40 flex justify-center px-3">
                    <div className="flex w-full max-w-xl flex-wrap items-center gap-2 rounded-2xl border border-amber-300 bg-background/95 px-4 py-2.5 shadow-xl backdrop-blur dark:border-amber-800">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                      <span className="min-w-0 flex-1 text-sm text-foreground">
                        <span className="font-semibold">This resume was changed in another tab</span>
                        <span className="block text-xs text-muted-foreground">Saving is paused so neither copy is lost.</span>
                      </span>
                      <div className="ml-auto flex gap-2">
                        <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => void resolveSaveConflict("mine")}>
                          Keep my version
                        </Button>
                        <Button type="button" size="sm" className="h-8" onClick={() => void resolveSaveConflict("theirs")}>
                          <RefreshCw className="h-3.5 w-3.5" /> Load the newer one
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : null}
                {aiReview ? (
                  <div className="absolute inset-x-0 top-3 z-30 flex justify-center px-3">
                    <div className="w-full max-w-xl rounded-2xl border border-indigo-200 bg-background/95 shadow-xl backdrop-blur dark:border-indigo-900">
                      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                        <Sparkles className="h-4 w-4 shrink-0 text-indigo-500" />
                        <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">
                          {reviewTitle(aiReview)}
                          <span className="block text-xs font-normal text-muted-foreground">Marked with a dashed underline on the page.</span>
                        </span>
                        <div className="ml-auto flex gap-1.5">
                          <Button type="button" size="sm" variant="ghost" className="h-8 px-2.5" aria-expanded={aiReviewListOpen} onClick={() => setAiReviewListOpen((v) => !v)}>
                            <Eye className="h-3.5 w-3.5" /> {aiReviewListOpen ? "Hide changes" : "See changes"}
                          </Button>
                          <Button type="button" size="sm" variant="outline" className="h-8 px-2.5" onClick={rejectAiReview}>
                            <Undo2 className="h-3.5 w-3.5" /> Undo all
                          </Button>
                          <Button type="button" size="sm" className="h-8 px-2.5" onClick={() => setAiReview(null)}>
                            <Check className="h-3.5 w-3.5" /> Keep all
                          </Button>
                        </div>
                      </div>
                      {aiReviewListOpen ? (
                        <ol data-testid="ai-review-changes" className="max-h-72 space-y-2 overflow-y-auto border-t border-border px-4 py-2 text-xs">
                          {(aiReview.changes?.length ? aiReview.changes : aiReview.lines.map((after) => ({ path: "", after, reason: "" }) as AiChange)).map((change, i) => (
                            <li key={`${change.path}:${i}`} className="flex items-start gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!change.after) return;
                                  const at = aiReview.lines.indexOf(change.after);
                                  setActiveMarkIds([]);
                                  requestAnimationFrame(() => setActiveMarkIds([`ai:${at >= 0 ? at : i}`]));
                                }}
                                className="min-w-0 flex-1 text-left"
                              >
                                <span className="line-clamp-2 text-foreground">{i + 1}. {change.after || "Taken out:"}</span>
                                {change.reason && change.after ? <span className="mt-0.5 block text-[11px] text-indigo-600 dark:text-indigo-300">Why: {change.reason}</span> : null}
                                {change.before ? <span className={`mt-0.5 block text-[11px] text-muted-foreground line-through ${change.after ? "truncate" : ""}`}>{change.before}</span> : null}
                              </button>
                              {change.before && change.after ? (
                                <button
                                  type="button"
                                  onClick={() => undoAiChange(change)}
                                  className="shrink-0 rounded-md border border-border px-2 py-0.5 text-[11px] font-semibold text-foreground hover:bg-muted"
                                >
                                  Undo
                                </button>
                              ) : null}
                            </li>
                          ))}
                        </ol>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                {canvasNotice ? (
                  <div
                    role="status"
                    className="pointer-events-none fixed bottom-20 left-1/2 z-[70] -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg"
                  >
                    {canvasNotice}
                  </div>
                ) : null}
              </>
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                <Loader2 className="w-6 h-6 animate-spin mr-2" />
                Loading template...
              </div>
            )}
          </div>
        </div>
      </div>

      {peekActive && peekItem ? (
        <AtsIssuePeekBar
          title={peekItem.issue.title || "ATS issue"}
          tone={peekItem.tone}
          index={peekIndex}
          total={issueMarks.length}
          onPrev={() => {
            const id = issueMarks[peekIndex - 1]?.id;
            if (!id) return;
            setPeekId(id);
            pickMark(id);
          }}
          onNext={() => {
            const id = issueMarks[peekIndex + 1]?.id;
            if (!id) return;
            setPeekId(id);
            pickMark(id);
          }}
          onShowList={() => {
            const id = peekId;
            setPeekId(null);
            // Re-select so the list scrolls its card into view once it's shown again.
            if (id) pickMark(id);
          }}
        />
      ) : null}
      {isMobile && returnsToHackathon && !peekActive ? (
        <div data-editor-bottom-bar className="flex shrink-0 items-center gap-3 border-t border-border bg-card px-3 py-2">
          <p className="min-w-0 flex-1 text-xs leading-snug text-muted-foreground">
            <span className="block font-semibold text-foreground">Hackathon resume</span>
            Submit when ready — you can update it later.
          </p>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSaveAndReturn()}
            disabled={savingAndReturning || autoSaving}
            className={cn(appPrimaryButton, "h-10 shrink-0 rounded-full px-4")}
          >
            {savingAndReturning ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                {saveReturnPhase === "submit" ? "Submitting…" : "Saving…"}
              </>
            ) : (
              <>
                Submit to Hackathon
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </>
            )}
          </Button>
        </div>
      ) : null}
      {isMobile ? <StudioTabBar {...studioProps} /> : null}
      <EditorGuide
        ref={guideRef}
        userId={user?.id ?? null}
        firstName={user?.firstName ?? null}
        isMobile={isMobile}
        active={Boolean(resume && template) && !tryOnTemplate && !saveConflict}
        resumeIsNew={Boolean(resume?.createdAt) && Date.now() - new Date(resume!.createdAt).getTime() < 24 * 60 * 60 * 1000}
        hackathon={returnsToHackathon}
        hasContact={guideHasContact(resume?.content)}
        hasContent={guideHasContent(resume?.content)}
        atsChecked={resume?.atsScore != null}
        hasSample={guideHasSample}
        atsTarget={guideAtsTarget}
        openPanel={canvasPanel}
        hiddenPanels={editorTabs.hiddenPanels}
        atsPanelReady={canvasPanel === "fix" && Boolean(resume?.atsFeedback)}
        onOpenPanel={(panel) => {
          if (canvasPanel !== panel) openCanvasPanel(panel); // open only — never toggle it shut
        }}
      />
      <input
        ref={canvasPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          onPhotoFilePicked(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {imageToCrop ? (
        <ProfilePictureCropper
          open={cropperOpen}
          onOpenChange={(open) => {
            setCropperOpen(open);
            if (!open) setImageToCrop(null);
          }}
          imageSrc={imageToCrop}
          onCropComplete={uploadCroppedPhoto}
        />
      ) : null}
      {resume ? (
        <TemplateTryOn
          resume={resume}
          inDesign={inDesign}
          template={tryOnTemplate}
          currentTemplateId={resume.templateId}
          compact={isMobile}
          applying={changingTemplate}
          onApply={(id) => void handleChangeTemplate(id)}
          onClose={() => setTryOnTemplate(null)}
        />
      ) : null}
      <ShareLinkDialog url={shareUrl} onOpenChange={(open) => !open && setShareUrl(null)} />
      <DownloadDialog
        open={downloadDialogOpen}
        onOpenChange={setDownloadDialogOpen}
        onCoverLetter={() => {
          setDownloadDialogOpen(false);
          setCoverLetterOpen(true);
        }}
        defaultName={resumePdfFilenameFromResume(resume).replace(/\.pdf$/i, "")}
        downloadingPdf={downloading}
        onPdf={(name) => {
          downloadFilenameRef.current = sanitizePdfFilename(name);
          setDownloadDialogOpen(false);
          void handleDownload();
        }}
        onDocx={async (name) => {
          copyNameRef.current = name;
          if (!(await stopForSampleText("docx"))) await downloadDocx();
        }}
        onTxt={async (name) => {
          copyNameRef.current = name;
          if (!(await stopForSampleText("txt"))) await downloadTxt();
        }}
      />
      {resume && template ? (
        <VersionHistoryDialog
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          resume={resume}
          template={template}
          onRestored={(restored, asCopy) => {
            if (asCopy) {
              router.push(`/dashboard/resumes/${restored.resumeId}/edit`);
              return;
            }
            void (async () => {
              // A version saved on another design brings that design back too.
              if (restored.templateId && restored.templateId !== template.id) {
                const { TemplateLoader } = await import("@/lib/templateLoader");
                await TemplateLoader.loadTemplate(restored.templateId);
                const next = (await resumeApi.getTemplates()).find((t) => t.id === restored.templateId);
                if (next) setTemplate(next);
              }
              handleResumeImported(restored);
              showCanvasNotice("Version restored. The version before it is in History too.");
            })();
          }}
        />
      ) : null}
      <AddSectionDialog
        open={addSectionAfter !== null}
        onOpenChange={(open) => {
          if (!open) setAddSectionAfter(null);
        }}
        usedTypes={new Set(sections.filter((s) => s.visible).flatMap((s) => [s.type, (s.title ?? "").trim().toLowerCase()]))}
        onAdd={(type) => addCanvasSection(type, addSectionAfter?.afterId ?? null)}
      />
      {pageLock ? (
        <div className="fixed inset-0 z-[65] grid cursor-progress place-items-center bg-background/60 px-6 backdrop-blur-[1px]" role="status" aria-live="polite">
          <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 shadow-lg">
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" aria-hidden />
            <p className="text-sm font-semibold text-foreground">
              {pageLock}
              {changingTemplate ? null : (
                <span className="block text-xs font-normal text-muted-foreground">About a minute. You can edit again when it&apos;s done.</span>
              )}
            </p>
          </div>
        </div>
      ) : null}
      {/* Save and return: cover the editor while the PDF is made (the preview switches to its
          print version for a moment), then a tick before going back. */}
      {savingAndReturning ? (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/60 px-6" role="status" aria-live="polite">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card px-6 py-8 text-center shadow-lg">
            {saveReturnPhase === "done" ? (
              <>
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-500/15 text-emerald-500">
                  <CheckCircle2 className="h-8 w-8" aria-hidden />
                </span>
                <p className="mt-4 text-base font-semibold text-foreground">
                  {returnsToHackathon ? "Resume submitted" : "Resume saved"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {returnsToHackathon ? "Redirecting to the hackathon challenge page…" : `Taking you back to ${resumeReturnLabel || "where you were"}…`}
                </p>
              </>
            ) : (
              <>
                <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" aria-hidden />
                <p className="mt-4 text-base font-semibold text-foreground">
                  {saveReturnPhase === "submit" ? "Submitting your resume…" : "Creating your PDF…"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {returnsToHackathon
                    ? `Step ${saveReturnPhase === "submit" ? 2 : 1} of 2 · Please keep this page open.`
                    : "Please keep this page open."}
                </p>
              </>
            )}
          </div>
        </div>
      ) : null}
      <ConfirmationDialog
        open={confirmTellUsOpen}
        onOpenChange={setConfirmTellUsOpen}
        title="Write a new resume?"
        description="This replaces what's on your resume now. You can bring it back with Undo."
        confirmText="Continue"
        onConfirm={() => setTellUsOpen(true)}
      />
      <ConfirmationDialog
        open={pdfFailed}
        onOpenChange={setPdfFailed}
        title="Couldn't make your PDF"
        description="Something went wrong on our side. Your resume is safe. Please try again."
        confirmText="Try again"
        cancelText="Not now"
        onConfirm={() => {
          setPdfFailed(false);
          void downloadPdf();
        }}
      />
      <ConfirmationDialog
        open={saveReturnError !== null}
        onOpenChange={(open) => {
          if (!open) setSaveReturnError(null);
        }}
        title={returnsToHackathon ? "Couldn't submit to the hackathon" : "Couldn't finish saving"}
        description={saveReturnError ?? ""}
        confirmText="Retry"
        cancelText="Stay here"
        onConfirm={() => {
          setSaveReturnError(null);
          void saveAndReturnNow();
        }}
      />
      <Dialog
        open={confirmMatchOpen && !aiOff}
        onOpenChange={(open) => {
          if (matchingJob) return;
          setConfirmMatchOpen(open);
          if (!open) setPendingMatchJd(null);
        }}
      >
        <DialogContent className="max-w-md" data-testid="tailor-choice">
          <DialogHeader>
            <DialogTitle>Rewrite for this job</DialogTitle>
            <DialogDescription>
              AI rewrites your summary, skills, experience and projects for this job, using only what&apos;s already in your resume.
            </DialogDescription>
          </DialogHeader>
          <div role="radiogroup" aria-label="Where the rewrite goes" className="space-y-2 pt-1">
            {(
              [
                { id: "copy", title: "Make a tailored copy", note: "This resume stays as your main one. The new copy opens.", recommended: true },
                { id: "update", title: "Change this resume", note: "Rewrites this resume. You can undo from version history.", recommended: false },
              ] as const
            ).map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={chosenTailorTarget === c.id}
                disabled={c.id === "copy" && Boolean(resumePolicy.createBlock)}
                onClick={() => setTailorTarget(c.id)}
                className={cn(
                  "flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                  chosenTailorTarget === c.id ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "border-border hover:border-primary/50",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border",
                    chosenTailorTarget === c.id ? "border-primary" : "border-muted-foreground/50",
                  )}
                >
                  {chosenTailorTarget === c.id ? <span className="h-2 w-2 rounded-full bg-primary" /> : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    {c.title}
                    {c.recommended ? (
                      <span className="rounded-full bg-emerald-50 px-1.5 py-px text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        Recommended
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {c.id === "copy" && resumePolicy.createBlock ? resumePolicy.createBlock.message : c.note}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => {
                setConfirmMatchOpen(false);
                setPendingMatchJd(null);
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                const jd = pendingMatchJd;
                setConfirmMatchOpen(false);
                setPendingMatchJd(null);
                if (!jd) return;
                if (chosenTailorTarget === "copy") void handleTailorCopy(jd);
                else void handleMatchJobDescription(jd);
              }}
            >
              <Sparkles className="mr-1.5 h-4 w-4" />
              {chosenTailorTarget === "copy" ? "Make the copy" : "Change this resume"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {resume ? (
        <CoverLetterDialog
          open={coverLetterOpen}
          onOpenChange={setCoverLetterOpen}
          resumeText={resumeRawText}
          name={resume.content.personalInfo?.fullName}
          defaultJobDescription={lastMatchedJd ?? resume.atsScoringContext?.lastJobDescription}
          defaultRole={atsReportV3?.jobMatch?.jobTitle || resume.content.personalInfo?.portfolio}
          defaultCompany={atsReportV3?.jobMatch?.companyName}
        />
      ) : null}
      {editorTabs.aiCoach && !aiOff ? (
        <AiAssistPopover
          open={aiAssistOpen}
          onClose={() => {
            setAiAssistOpen(false);
            setAiAssistAnchorEl(null);
          }}
          anchorEl={aiAssistAnchorEl}
          anchor={aiAssistAnchor}
          isMobile={isMobile}
          panelProps={{
            onApply: (text, at, original) => {
              const where = applySuggestionInEditor({ original, improved: text, at });
              if (!where) showCanvasNotice("Couldn't put that in — the line may have changed. Click the bullet again and retry.");
              return where;
            },
            onUndo: handleUndo,
            textAt: (at) => textAtLocation(resume, at),
            liveText: resumeText,
            target: aiTarget,
            block: aiBlock,
            scope: aiScope,
            onScope: (next) => {
              if (next === "block" && aiBlock) {
                setAiBlock(
                  buildAiBlock(aiBlock.sectionId, aiBlock.entries.length === 1 ? aiBlock.entries[0].index : null, true) ??
                    aiBlock,
                );
              }
              setAiScope(next);
            },
            onApplyBlock: applyAiBlock,
            findings: aiFindings,
            onFindingsFixed: (items, line) => void recordFixedLine(items, line),
            targetRole: resume?.content.personalInfo?.portfolio,
            evidence: resume?.aiBuildMeta?.evidence,
            onTailor: editorTabs.jobMatch ? () => openCanvasPanel("tailor") : undefined,
            onFixMistakes: editorTabs.ats ? () => openCanvasPanel("fix") : undefined,
          }}
        />
      ) : null}
      {resume ? (
        <CommandPalette
          actions={(() => {
            const sectionOf = (type: string) => sections.find((s) => s.type === type && s.visible !== false);
            const acts: PaletteAction[] = [
              { id: "fix-all", label: "Fix all with AI", hint: "ATS score", group: "Improve", keywords: "improve ats score", run: () => void handleFixAllWithAi() },
              { id: "check", label: "Check ATS score", hint: "ATS score", group: "Improve", keywords: "rescore run check", run: () => openCanvasPanel("fix") },
              { id: "tailor", label: "Tailor to a job post", hint: "Job match", group: "Improve", keywords: "job match keywords", run: () => openCanvasPanel("tailor") },
              {
                id: "coach",
                label: "Refine a line",
                hint: "AI",
                group: "Improve",
                keywords: "ai coach rewrite bullet reword",
                run: () => {
                  const last = lastRichFieldRef.current;
                  if (!last || !last.element.isConnected) {
                    showCanvasNotice("Click into a bullet point or your summary first, then run Refine a line.");
                    return;
                  }
                  canvasHandlers.onAskAi?.();
                },
              },
              { id: "tell-us", label: "Tell us about your work", hint: "Questions or voice", group: "Write", keywords: "voice talk chat paste build questions", run: openTellUs },
              { id: "cover", label: "Write a cover letter", hint: "Opens a dialog", group: "Write", keywords: "cover letter application", run: () => setCoverLetterOpen(true) },
              { id: "design", label: "Change template", hint: "Templates", group: "Look", keywords: "template layout", run: () => openCanvasPanel("templates") },
              { id: "style", label: "Fonts, sizes, margins", hint: "Designs", group: "Look", keywords: "style font spacing", run: () => openCanvasPanel("design") },
              { id: "download", label: "Download", hint: "PDF, Word, TXT", group: "Export", keywords: "export pdf docx word txt", run: () => setDownloadDialogOpen(true) },
            ];
            for (const [type, label] of [["profileSummary", "summary"], ["experience", "experience"], ["projects", "projects"], ["skills", "skills"], ["education", "education"]] as const) {
              const s = sectionOf(type);
              if (s) acts.splice(2, 0, { id: `ai-${type}`, label: `Rewrite ${label} with AI`, hint: "AI", group: "Write", keywords: `write section ${label}`, run: () => openSectionAi(s.id, null) });
            }
            // Institute workspace: tools that aren't in the plan aren't offered; nor are switched-off tabs.
            const needs: Record<string, ResumeFeature> = { "fix-all": "aiWriter", check: "atsCheck", "tell-us": "aiWriter", tailor: "aiWriter", cover: "coverLetter", coach: "aiWriter" };
            return acts.filter((a) => {
              const feature = needs[a.id] ?? (a.id.startsWith("ai-") ? "aiWriter" : undefined);
              if (feature && resumePolicy.featureOff[feature]) return false;
              return (
                (editorTabs.ats || (a.id !== "fix-all" && a.id !== "check")) &&
                (editorFeatureOn("fixAllWithAi") || a.id !== "fix-all") &&
                (editorTabs.jobMatch || a.id !== "tailor") &&
                (editorTabs.aiCoach || (a.id !== "coach" && !a.id.startsWith("ai-")))
              );
            });
          })()}
        />
      ) : null}
      {resume ? (
        <TellUsAboutYouDialog
          open={tellUsOpen && !aiOff}
          onOpenChange={setTellUsOpen}
          templateId={template?.id ?? resume.templateId}
          reason={resumeIsThin && livePlaceholders.length ? "Your resume still has sample text, so there's nothing real for AI to improve." : undefined}
          onBuilt={async (content, meta) => {
            const current = resumeRef.current;
            if (!current) return;
            // Keep what the person already filled in (email, phone, links, photo) where the new text has none.
            const before = (current.content.personalInfo ?? {}) as Record<string, unknown>;
            const after = (content.personalInfo ?? {}) as Record<string, unknown>;
            const personalInfo = { ...before, ...Object.fromEntries(Object.entries(after).filter(([, v]) => typeof v === "string" ? v.trim() : v)) };
            const summary = (content as { profileSummary?: unknown }).profileSummary;
            handleResumeImported(
              {
                ...current,
                content: { ...content, personalInfo } as Resume["content"],
                // What the page prints (the copy in the content is what the checks read).
                ...(typeof summary === "string" ? { profileSummary: summary } : {}),
                ...(meta ? { aiBuildMeta: meta } : {}),
              } as Resume,
              { keepArrangement: true },
            );
            track("resume_ai_build_completed", {
              variant: meta ? "v2" : "current",
              source: "tell_us",
              slots: meta?.slots?.length ?? 0,
              suggestions: meta?.suggestions?.length ?? 0,
              skills_to_confirm: meta?.skillsToConfirm?.length ?? 0,
              kept_original: typeof meta?.keptOriginal === "number" ? meta.keptOriginal : 0,
              cost_usd: typeof meta?.costUsd === "number" ? meta.costUsd : 0,
              ms: typeof meta?.ms === "number" ? meta.ms : 0,
            });
            showCanvasNotice("Written from what you told us. Check it over — and see “What's left for you” at the top.");
          }}
        />
      ) : null}
      {personalDetails ? (
        <PersonalDetailsDialog
          info={resume.content.personalInfo ?? {}}
          focusField={personalDetails.focusField}
          onSave={(changes) => {
            recordStepHistory();
            updateContent({ personalInfo: { ...(resumeRef.current ?? resume).content.personalInfo, ...changes } });
          }}
          onClose={() => setPersonalDetails(null)}
          onChangePhoto={openPhotoPicker}
          onRemovePhoto={removePhoto}
        />
      ) : null}
      {resume && template ? (
        <ImportResumeDialog
          open={importResumeOpen}
          onOpenChange={setImportResumeOpen}
          resumeId={resumeId}
          templateId={resume.templateId}
          layout={layout}
          onImported={(imported) => handleResumeImported(imported)}
        />
      ) : null}
      {resume && template && layout ? (
        <RearrangeSectionsDialog
          open={rearrangeSectionsOpen}
          onOpenChange={handleRearrangeDialogOpenChange}
          sections={sections}
          layoutType={layout.type}
          template={template}
          onSectionsChange={handleSectionsRearranged}
          onSectionDelete={(id) => {
            canvasHandlers.onDeleteSection(id); // asks first, like everywhere else
            return true;
          }}
        />
      ) : null}
      <ConfirmationDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title={
          sectionToDelete &&
          ["personalInfo", "experience", "education"].includes(
            sectionToDelete.type,
          )
            ? "Cannot Delete Essential Section"
            : "Delete Section"
        }
        description={
          sectionToDelete &&
          ["personalInfo", "experience", "education"].includes(
            sectionToDelete.type,
          )
            ? "Cannot delete essential sections like Personal Info, Experience, and Education. These sections are required for your resume."
            : `Are you sure you want to delete the "${sectionToDelete?.title}" section? You can bring it back with Undo (Ctrl/⌘ Z).`
        }
        confirmText={
          sectionToDelete &&
          ["personalInfo", "experience", "education"].includes(
            sectionToDelete.type,
          )
            ? "OK"
            : "Delete"
        }
        cancelText="Cancel"
        onConfirm={handleConfirmDelete}
        variant={
          sectionToDelete &&
          ["personalInfo", "experience", "education"].includes(
            sectionToDelete.type,
          )
            ? "default"
            : "destructive"
        }
      />
      <ConfirmationDialog
        open={pageDeleteDialogOpen}
        onOpenChange={(open) => {
          setPageDeleteDialogOpen(open);
          if (!open) setPendingPageDelete(null);
        }}
        title={`Remove blank page ${pendingPageDelete?.pageNumber ?? ""}?`}
        description="This removes an empty trailing page from the preview. Your resume sections and content are not changed."
        confirmText="Remove blank page"
        cancelText="Cancel"
        onConfirm={handleConfirmPageDelete}
        variant="destructive"
      />
      <ExtensionSyncedDialog
        open={syncDialogOpen}
        onOpenChange={setSyncDialogOpen}
      />
      <PlaceholderDataDialog
        open={preflight !== null}
        onOpenChange={(open) => {
          if (!open) setPreflight(null);
        }}
        issues={preflight?.issues ?? []}
        onEdit={() => setPreflight(null)}
        downloadLabel={
          preflight?.action === "hackathon" ? "Submit to hackathon" : preflight?.action === "share" ? "Share anyway" : undefined
        }
        cleanup={preflight?.cleanup}
        onRemoveSamples={preflight && preflight.issues.length > 0 ? removeSampleEntries : undefined}
        removeAndContinueLabel={preflight?.action === "hackathon" ? "Remove samples & submit" : preflight?.action === "share" ? "Remove samples & share" : "Remove samples & download"}
        onGoToHackathon={
          // Sample data blocks the hackathon submit — offer a way back without submitting.
          preflight?.action === "hackathon" && preflight.issues.length > 0 && resumeReturnTo
            ? () => {
                setPreflight(null);
                // Keep their edits — save, then leave (navigation still happens if the save fails).
                void ensureResumePersisted()
                  .catch((error) => console.error("Save before leaving failed:", error))
                  .finally(() => router.push(resumeReturnTo));
              }
            : undefined
        }
        onDownloadAnyway={
          // Sample data can't go to the hackathon — no "anyway" there.
          preflight?.action === "hackathon" && preflight.issues.length > 0
            ? undefined
            : () => {
                const action = preflight?.action;
                setPreflight(null);
                if (action) continuePreflight(action);
              }
        }
      />

      <TrialUpsellDialog
        open={trialUpsellOpen && !resumePolicy.institute}
        onOpenChange={setTrialUpsellOpen}
        variant="resume_download"
        hasPurchasedTrial={
          entitlements ? !entitlements.canPurchaseTrial : false
        }
      />
    </div>
  );
}
