"use client";
import { sectionDesignOf, supportsListDesigns, withSectionDesign } from "@/lib/resume-section-designs";

import {
  useEffect,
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
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CircleHelp,
  Save,
  Download,
  Loader2,
  CheckCircle2,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Eye,
  Edit,
  X,
  Check,
  Palette,
  Upload,
  LayoutGrid,
  Undo2,
  Redo2,
  History,
  Link2,
  Sparkles,
  RefreshCw,
  Target,
} from "lucide-react";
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
import { isATSReportV3 } from "@/types/atsReport";
import { insightsFromAtsReport } from "@/lib/ats-insights";
import { ResumePreview, type ResumePreviewHandle } from "@/components/ResumePreview";
import { RichTextEditor } from "@/components/RichTextEditor";
import { getExtendedTemplate } from "@/lib/templateConfigs";
import { getTemplateStyle } from "@/lib/templateRenderer";
import { ExecutiveSkills } from "@/components/resume-editor/ExecutiveSkills";
import { LayoutTypographyControls } from "@/components/resume-editor/LayoutTypographyControls";
import { LayoutPaddingControls } from "@/components/resume-editor/LayoutPaddingControls";
import { RESUME_FIELD_INPUT_CLASS } from "@/components/resume-editor/resumeFieldStyles";
import {
  resumeAddSectionButton,
  resumeAddSectionsCard,
  resumeAtsScoreShell,
  resumeAtsScoreTone,
  resumeEditorFormArea,
  resumeEditorPage,
  resumeEditorPanel,
  resumeEditorPanelMobileSheet,
  resumeEditorMobileOverlay,
  resumeEditorToolbarMobile,
  resumeEditorTabActive,
  resumeEditorTabBase,
  resumeEditorTabInactive,
  resumeEditorTabsRow,
  resumeEditorToolbar,
  resumeEditorToolbarInner,
  resumeEntryCard,
  resumePreviewHeader,
  resumePreviewPanel,
  resumePreviewPanelMobile,
  resumePrimaryCta,
  resumeSaveButton,
  resumeSectionCardClass,
  resumeSectionContent,
  resumeSectionHeader,
} from "@/components/resume-editor/resumeEditorStyles";
import { cn } from "@/lib/utils";
import { appPrimaryButton } from "@/lib/app-theme";
import { safeAppRedirectPath } from "@/lib/post-sign-in-redirect";
import { isHackathonTrialContextFromUrl } from "@/lib/hackathon-trial-suppress";
import { hackathonSlugFromDashboardPath, resumeHackathonReturnTo } from "@/lib/interview-return-to";
import { eventTargets, hackathonApi, toHackathonError } from "@/features/hackathon/api";
import { hackathonKeys } from "@/features/hackathon/hooks";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { LanguagesEditor } from "@/components/LanguagesEditor";
import { compileResumePdfFromPreviewContainer } from "@/lib/compile-resume-pdf-from-dom";
import { OverflowMenu } from "@/components/ui/overflow-menu";
import { ContactLinkField } from "@/components/resume-editor/ContactLinkField";
import { ChromeIcon } from "@/components/chrome-extension/ChromeIcon";
import {
  getChromeExtensionHref,
  isExternalChromeExtensionHref,
} from "@/components/chrome-extension/AddToChromeButton";
import {
  downloadPdfFromUrl,
  fetchPdfBlobFromUrl,
  resumePdfFilenameFromResume,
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
import { MIN_JOB_DESCRIPTION_CHARS } from "@/lib/extension-job-handoff";
import { trimJobDescriptionForSend } from "@/lib/job-description-limits";
import { ExtensionSyncedDialog } from "@/components/chrome-extension/ExtensionSyncedDialog";
import {
  mergeLayoutPaddingWithTemplateStyle,
  resolveLayoutPaddingMm,
} from "@/lib/resume-page-dimensions";
import { ATSReportView } from "@/components/ats-checker/ATSReportView";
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
import { FixMistakesPanel, buildFixItems, fixMarks, placeholderFindingsToIssues, type FixItem } from "@/components/resume-canvas/FixMistakesPanel";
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
import { explainChanges, type AiChange } from "@/lib/aiChangeReasons";
import { nextFitStep } from "@/lib/fitLayout";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { track } from "@/lib/analytics/productEvents";
import { addBullet, addLine, bulletsOf, fillSlot, personalFieldsToClear, removeLine, roleForQuote, whatsLeft } from "@/lib/aiBuildMetaApply";
import type { SkillPlacementApi } from "@/components/resume-canvas/SkillPlacementBox";
import { selectionInLine } from "@/lib/aiSelection";
import {
  addEntry,
  changedTextLines,
  deleteEntry,
  duplicateEntry,
  escapeHtmlText,
  getAtPath,
  isEntrySection,
  moveEntry,
  setAtPath,
} from "@/components/resume-canvas/canvasOps";

/** "canvas" (edit on the page) or "classic" (form + preview). */
const EDITOR_MODE_STORAGE_KEY = "resume-editor-mode";
import {
  fetchResumePlaceholderIssues,
  type ResumePlaceholderIssue,
} from "@/lib/resume-placeholder-check";
import {
  dismissReviewReminder,
  shouldShowReviewReminder,
} from "@/lib/resume-review-reminder";
import { useEntitlements } from "@/hooks/useEntitlements";
import { useDashboardInvalidation } from "@/hooks/useDashboardInvalidation";
import { applyAtsIssueFixToResume } from "@/lib/atsIssueApply";
import { applySuggestion, lineContaining, textAtLocation, type SuggestionAt } from "@/lib/suggestionApply";
import { moveSectionWithinColumn, organizeSectionColumns, sectionMoveBounds } from "@/lib/sectionLayout";
import { fetchTemplateCssForPdf, serializeResumePagesHtml } from "@/lib/resume-pdf-export";
import { waitForResumePaginationSettled } from "@/lib/wait-for-resume-pagination";
import { clearEditorDraft, readEditorDraft, readEditorPlace, saveEditorDraft, saveEditorPlace, type EditorPlace } from "@/lib/editorDraft";
import { AUTH_LOST_EVENT, resumeRevisionFor } from "@/lib/api";
import type { AtsParseResult } from "@/lib/api";
import { flashAppliedChange } from "@/components/resume-canvas/flashAppliedChange";
import {
  assignSectionColumnOnReorder,
  resolveSectionColumn,
  toSectionOrderPayload,
  type SectionWithColumn,
} from "@/lib/sectionColumnUtils";
import { ProfilePictureCropper } from "@/components/ProfilePictureCropper";
import { ChangeTemplateDialog } from "@/components/resume-editor/ChangeTemplateDialog";
import { MatchJobDescriptionDialog } from "@/components/resume-editor/MatchJobDescriptionDialog";
import { ImportResumeDialog } from "@/components/resume-editor/ImportResumeDialog";
import { RearrangeSectionsDialog } from "@/components/resume-editor/RearrangeSectionsDialog";
import { ResumeSectionCardHeader } from "@/components/resume-editor/ResumeSectionCardHeader";
import { ExperienceEntriesEditor } from "@/components/resume-editor/ExperienceEntriesEditor";
import { SectionNameField } from "@/components/resume-editor/SectionNameField";
import {
  ResumeEditorMobileChrome,
  ResumeEditorMobileEditBar,
} from "@/components/resume-editor/ResumeEditorMobileChrome";
import { ResumeEditorTitle } from "@/components/resume-editor/ResumeEditorTitle";
import { TemplateStyleLoader } from "@/components/TemplateStyleLoader";
import {
  canDeleteEmptyResumePage,
  isEmptyResumePageBand,
} from "@/lib/resume-page-delete";
import type { ResumePaginationSnapshot } from "@/components/PaginatedPreview";
import { buildResumeTemplateApplication } from "@/lib/applyResumeTemplate";
import { debugResumePagination } from "@/lib/debug-resume-pagination";
import { useResumeEditorHistory } from "@/hooks/useResumeEditorHistory";
import { useMobileResumeEditor } from "@/hooks/useMobileResumeEditor";
import { useResumeEditorTabs } from "@/hooks/useResumeEditorTabs";
import { useResumeAnalysisConfig } from "@/hooks/useResumeAnalysisConfig";
import type { ResumeEditorLayout } from "@/lib/resume-editor-history";
import { NOT_IN_PLAN, featureOffMessage, resumeRefusalFrom, useResumePolicyGuard, type ResumeFeature } from "@/components/b2b/student/ResumePolicyGuard";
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

function expandOnlySection(
  sections: Section[],
  expandedId: string | null,
): Section[] {
  return sections.map((s) => ({
    ...s,
    expanded: expandedId !== null && s.id === expandedId,
  }));
}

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
  const showImprovedBanner = searchParams.get("improved") === "1";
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
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  /**
   * Check before Download / "Save and return to Hackathon": sample data found
   * (issues) or, when clean, a soft "give it a final read" reminder.
   */
  const [preflight, setPreflight] = useState<{
    issues: ResumePlaceholderIssue[];
    action: "download" | "hackathon";
    /** "Remove sample entries" preview: undefined while loading, null when unavailable. */
    cleanup?: Awaited<ReturnType<typeof resumeApi.cleanupPlaceholders>> | null;
  } | null>(null);
  /** After "Remove samples & submit/download": carry on once the cleaned resume has rendered. */
  const [continueAfterCleanup, setContinueAfterCleanup] = useState<"download" | "hackathon" | null>(null);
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
  const [hasChanges, setHasChanges] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [refreshingATS, setRefreshingATS] = useState(false);
  const [displayAtsScore, setDisplayAtsScore] = useState<number | null>(null);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  // Set when a save was refused because another tab/device saved this resume first.
  const [saveConflict, setSaveConflict] = useState<ResumeConflictDetail | null>(null);
  const saveConflictRef = useRef(false);
  saveConflictRef.current = saveConflict !== null;
  const [profilePictureFileName, setProfilePictureFileName] = useState("");
  const [previewKey, setPreviewKey] = useState(0);
  // Bumped whenever content is applied wholesale (import / JD tailoring) so the
  // per-row rich-text editors remount and re-seed from the new values instead
  // of keeping their stale TipTap document.
  const [applyNonce, setApplyNonce] = useState(0);
  const previewRef = useRef<ResumePreviewHandle>(null);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [draggedSection, setDraggedSection] = useState<string | null>(null);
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
  const mobileEditor = useMobileResumeEditor();
  const {
    isMobile,
    sectionPickerOpen,
    setSectionPickerOpen,
    editingSectionId,
    editingLayout,
    editingAddSections,
    mobileEditOpen,
    openSectionPicker,
    startSectionEdit,
    startLayoutEdit,
    startAddSectionsEdit,
    finishMobileEdit,
    returnToSectionPicker,
    closeMobileEditing,
  } = mobileEditor;
  // On-canvas editing is the default. The classic form + preview has no button in the header any
  // more: ?editor=classic opens it (and is remembered); ?editor=canvas, or its own switch, goes back.
  const [canvasOn, setCanvasOn] = useState(true);
  useEffect(() => {
    try {
      const asked = new URLSearchParams(window.location.search).get("editor");
      if (asked === "classic" || asked === "canvas") window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, asked);
      if (window.localStorage.getItem(EDITOR_MODE_STORAGE_KEY) === "classic") setCanvasOn(false);
    } catch {
      /* storage unavailable */
    }
  }, []);
  /** The form shows one card at a time (mobile sheet, or a canvas side panel). */
  const focusedForm = isMobile || canvasOn;
  const [canvasPanel, setCanvasPanel] = useState<CanvasPanel | null>(null);
  /** ATS score, Job match and AI Coach can each be switched off by a super admin (or the institute). */
  const editorTabs = useResumeEditorTabs(resumePolicy.featureOff.jobMatch);
  const [canvasFocus, setCanvasFocus] = useState<CanvasFocus | null>(null);
  const [addSectionAfter, setAddSectionAfter] = useState<{ afterId: string | null } | null>(null);
  /** True while the PDF is captured from the page, so it gets plain (non-editable) markup. */
  const [pdfCapture, setPdfCapture] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  /** Template being previewed with this resume before applying it. */
  const [tryOnTemplate, setTryOnTemplate] = useState<ResumeTemplate | null>(null);
  const [downloadDialogOpen, setDownloadDialogOpen] = useState(false);
  /** File name picked in the download dialog (used by the next PDF compile). */
  const downloadFilenameRef = useRef<string | null>(null);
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
    before: Pick<Resume, "content" | "profileSummary" | "sectionOrder">;
    lines: string[];
    /** Each change with the line it replaced and why (computed from the text). */
    changes?: AiChange[];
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
  const canvasOnRef = useRef(canvasOn);
  canvasOnRef.current = canvasOn;
  const showMobileEditPanel =
    isMobile && !canvasOn && (mobileEditOpen || viewMode === "ats");

  useEffect(() => {
    if (focusedForm && editingLayout) {
      setLayoutExpanded(true);
    }
  }, [focusedForm, editingLayout]);

  // Delete section dialog state
  const [changeTemplateOpen, setChangeTemplateOpen] = useState(false);
  const [changingTemplate, setChangingTemplate] = useState(false);
  const [importResumeOpen, setImportResumeOpen] = useState(false);
  const [rearrangeSectionsOpen, setRearrangeSectionsOpen] = useState(false);
  const [matchJobOpen, setMatchJobOpen] = useState(false);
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

  useEffect(() => {
    if (searchParams.get("view") === "ats") {
      setViewMode("ats");
      // A ?view=ats link means "show me the ATS check": open its panel on the canvas too.
      setCanvasPanel((current) => current ?? "fix");
    } else if (searchParams.get("view") === "job") {
      // From the report's "Job keywords": the job match panel with its keyword table.
      setCanvasPanel("tailor");
    }
  }, [searchParams]);

  // Track dragging state
  const isDraggingRef = useRef(false);
  const resumeRef = useRef(resume);
  const layoutRef = useRef(layout);
  const sectionsRef = useRef(sections);
  const hasChangesRef = useRef(hasChanges);

  useEffect(() => {
    resumeRef.current = resume;
  }, [resume]);

  useEffect(() => {
    layoutRef.current = layout;
  }, [layout]);

  useEffect(() => {
    sectionsRef.current = sections;
  }, [sections]);

  useEffect(() => {
    hasChangesRef.current = hasChanges;
  }, [hasChanges]);

  /** Keep the ref in step with setState — blur→recheck races the effect otherwise. */
  const markResumeDirty = useCallback(() => {
    hasChangesRef.current = true;
    setHasChanges(true);
  }, []);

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
      if (shouldRecordHistory() && !isDraggingRef.current) {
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
    setDisplayAtsScore(
      resumeData && typeof resumeData.atsScore === "number"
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

  const applyEditorSnapshot = useCallback(
    (snapshot: ReturnType<typeof getEditorSnapshot>) => {
      isApplyingHistoryRef.current = true;
      setResumeState(snapshot.resume);
      setSectionsState(snapshot.sections as Section[]);
      setLayoutState(snapshot.layout);
      resumeRef.current = snapshot.resume;
      sectionsRef.current = snapshot.sections;
      layoutRef.current = snapshot.layout;
      setHasChanges(true);
      invalidateAtsScoreDisplay();
      // No remount: the pages update in place (a remount blanked the whole canvas on every
      // undo / redo and lost the scroll position).
      requestAnimationFrame(() => {
        isApplyingHistoryRef.current = false;
      });
    },
    [invalidateAtsScoreDisplay],
  );

  const handleUndo = useCallback(() => {
    try {
      const snapshot = editorHistory.undo(getEditorSnapshot());
      if (!snapshot) return;
      applyEditorSnapshot({
        resume: snapshot.resume,
        sections: snapshot.sections as Section[],
        layout: snapshot.layout,
      });
    } catch {
      // Snapshot not ready yet.
    }
  }, [applyEditorSnapshot, editorHistory, getEditorSnapshot]);

  const handleRedo = useCallback(() => {
    try {
      const snapshot = editorHistory.redo(getEditorSnapshot());
      if (!snapshot) return;
      applyEditorSnapshot({
        resume: snapshot.resume,
        sections: snapshot.sections as Section[],
        layout: snapshot.layout,
      });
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

  /** Bumped when edits landed during a save, so autosave runs again for them. */
  const [saveNudge, setSaveNudge] = useState(0);
  /**
   * A save finished. Only mark everything saved if nothing changed while it was in flight
   * (an undo or more typing): otherwise those newer edits would show "Saved" and never go up.
   */
  // ---- Never lose work to a reload: local copy of unsaved edits, and where you were. ----
  const restoredDraftRef = useRef(false);
  useEffect(() => {
    if (!resumeId || !resume) return;
    if (!hasChanges) {
      clearEditorDraft(resumeId);
      return;
    }
    const timer = window.setTimeout(() => {
      const current = resumeRef.current ?? resume;
      // The editable parts only (reports and scores come from the server).
      const { atsFeedback: _feedback, atsScoringContext: _context, ...editable } = current as Resume & { atsScoringContext?: unknown };
      void _feedback;
      void _context;
      saveEditorDraft(resumeId, {
        revision: resumeRevisionFor(resumeId) ?? current.revision ?? null,
        resume: editable,
        sections: sectionsRef.current,
        layout: layoutRef.current,
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [resumeId, resume, sections, layout, hasChanges]);

  const finishSave = useCallback((sent: { resume: Resume; sections: unknown; layout: unknown }) => {
    const unchanged =
      resumeRef.current === sent.resume && sectionsRef.current === sent.sections && layoutRef.current === sent.layout;
    if (unchanged) setHasChanges(false);
    else setSaveNudge((n) => n + 1);
    setLastSaved(new Date());
  }, []);

  const persistResumeToServer = useCallback(
    async (resumeSnapshot: Resume) => {
      const currentLayout = layoutRef.current;
      const currentSections = sectionsRef.current;
      if (!currentLayout || currentSections.length === 0) {
        throw new Error("Resume layout not ready");
      }

      const sectionOrderData = toSectionOrderPayload(currentSections);

      await resumeApi.update(resumeId, {
        title: resumeSnapshot.title,
        templateId: resumeSnapshot.templateId,
        content: resumeSnapshot.content,
        profileSummary: resumeSnapshot.profileSummary,
        sectionOrder: sectionOrderData,
        layout: currentLayout,
        ...(resumeSnapshot.aiBuildMeta ? { aiBuildMeta: resumeSnapshot.aiBuildMeta } : {}),
      });

      finishSave({ resume: resumeSnapshot, sections: currentSections, layout: currentLayout });
    },
    [resumeId, finishSave],
  );

  // Never lose the last edits: save them when leaving the editor (or switching resume),
  // when the tab/app goes to the background, and warn before a reload/close.
  useEffect(() => {
    const flush = () => {
      const snapshot = resumeRef.current;
      const currentLayout = layoutRef.current;
      const currentSections = sectionsRef.current;
      if (!hasChangesRef.current || saveConflictRef.current || !snapshot || !currentLayout || currentSections.length === 0) return;
      hasChangesRef.current = false;
      // Save under the snapshot's own id: by the time this runs the route may show another resume.
      void resumeApi
        .update(snapshot.resumeId, {
          title: snapshot.title,
          templateId: snapshot.templateId,
          content: snapshot.content,
          profileSummary: snapshot.profileSummary,
          sectionOrder: toSectionOrderPayload(currentSections),
          layout: currentLayout,
        })
        .catch((error) => {
          hasChangesRef.current = true;
          if ((error as { response?: { status?: number } })?.response?.status !== 409) {
            console.error("Saving on leave failed:", error);
          }
        });
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasChangesRef.current) return;
      flush();
      event.preventDefault();
      event.returnValue = "";
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibility);
      flush();
    };
  }, [resumeId]);

  const resolveSaveConflict = async (choice: "mine" | "theirs") => {
    const conflict = saveConflict;
    if (!conflict) return;
    if (choice === "theirs") {
      hasChangesRef.current = false;
      setHasChanges(false);
      setSaveConflict(null);
      await loadResume();
      return;
    }
    // Overwrite: base the save on the revision we were refused against.
    if (conflict.latest) rememberResumeRevision(conflict.latest);
    setSaveConflict(null);
    const current = resumeRef.current;
    if (current) {
      try {
        await persistResumeToServer(current);
      } catch (error) {
        console.error("Saving over the newer version failed:", error);
      }
    }
  };

  const ensureResumePersisted = useCallback(async () => {
    // Commit any in-progress canvas field first — blur writes into resumeRef synchronously,
    // but React's hasChanges effect can lag one tick behind a "Run check again" click.
    const active = document.activeElement as HTMLElement | null;
    if (active?.isContentEditable && active.closest(".resume-page")) active.blur();
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const current = resumeRef.current;
    if (!current || !hasChangesRef.current) return;
    await persistResumeToServer(current);
  }, [persistResumeToServer]);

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

  // Thumbnails are rendered on the server after saves (page 1, as the PDF draws it). The editor
  // used to screenshot the page in the browser (html2canvas) after every autosave.

  // Autosave only when the user has unsaved edits — not on ATS/thumbnail resume syncs.
  useEffect(() => {
    if (!hasChanges || saveConflict) {
      return;
    }

    const autoSaveTimer = setTimeout(async () => {
      const currentResume = resumeRef.current;
      const currentLayout = layoutRef.current;
      const currentSections = sectionsRef.current;

      if (!currentResume || !currentLayout || currentSections.length === 0) {
        return;
      }

      try {
        setAutoSaving(true);
        const sectionOrderData = toSectionOrderPayload(currentSections);

        await resumeApi.update(resumeId, {
          title: currentResume.title,
          templateId: currentResume.templateId,
          content: currentResume.content,
          profileSummary: currentResume.profileSummary,
          sectionOrder: sectionOrderData,
          layout: currentLayout,
          ...(currentResume.aiBuildMeta ? { aiBuildMeta: currentResume.aiBuildMeta } : {}),
        });

        finishSave({ resume: currentResume, sections: currentSections, layout: currentLayout });
      } catch (error) {
        // A save refused because another tab saved first is handled by the conflict banner.
        if ((error as { response?: { status?: number } })?.response?.status !== 409) {
          console.error("Autosave failed:", error);
        }
      } finally {
        setAutoSaving(false);
      }
    }, 1500);

    return () => clearTimeout(autoSaveTimer);
  }, [hasChanges, saveConflict, resumeId, saveNudge, finishSave]);

  useEffect(() => {
    const onConflict = (event: Event) => {
      const detail = (event as CustomEvent<ResumeConflictDetail>).detail;
      if (detail.resumeId === resumeId) setSaveConflict(detail);
    };
    window.addEventListener(RESUME_CONFLICT_EVENT, onConflict);
    return () => window.removeEventListener(RESUME_CONFLICT_EVENT, onConflict);
  }, [resumeId]);

  const loadResume = async () => {
    try {
      debugResumePagination("loadResume:start", { resumeId });
      setLoading(true);
      suppressHistoryRef.current = true;
      const resumeData = await resumeApi.get(resumeId);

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

      // Extract filename from profile picture URL if it exists
      if (resumeData.content.personalInfo?.profilePicture) {
        const profilePictureUrl =
          resumeData.content.personalInfo.profilePicture;
        // Extract filename from URL (handles both S3 URLs and data URLs)
        let filename = "";
        try {
          if (
            profilePictureUrl.startsWith("http://") ||
            profilePictureUrl.startsWith("https://")
          ) {
            // Extract from URL path (e.g., https://s3.amazonaws.com/bucket/path/filename.jpg)
            const urlParts = profilePictureUrl.split("/");
            filename = urlParts[urlParts.length - 1];
            // Remove query parameters if any
            filename = filename.split("?")[0];
            // If filename is empty or looks like an ID, use a generic name
            if (!filename || filename.length < 5 || !filename.includes(".")) {
              filename = "profile-picture.jpg";
            }
          } else if (profilePictureUrl.startsWith("data:")) {
            // For data URLs, use a generic name
            filename = "profile-picture.jpg";
          } else {
            filename = "profile-picture.jpg";
          }
        } catch (error) {
          filename = "profile-picture.jpg";
        }
        setProfilePictureFileName(filename);
      } else {
        setProfilePictureFileName("");
      }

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

      // Repair layout/section columns when saved data doesn't match the template
      // (e.g. clean-slate incorrectly persisted as single-column).
      if (foundTemplate) {
        try {
          const expected = await buildResumeTemplateApplication(
            resumeData.templateId,
            {
              content: resumeData.content,
              sectionOrder: resumeData.sectionOrder,
            },
          );
          const savedLayoutType = resumeData.layout?.type ?? "single";
          const expectedLayoutType = expected.layout.type;
          const sectionsMissingColumns =
            expectedLayoutType === "double" &&
            (resumeData.sectionOrder ?? []).some(
              (section) =>
                section.type !== "personalInfo" &&
                section.visible !== false &&
                !section.column,
            );

          if (savedLayoutType === expectedLayoutType && sectionsMissingColumns) {
            // Only some sections lack a column (e.g. added from "Insert section"): fill those in
            // and keep the user's order, ids and titles — rebuilding from the design's default
            // order moved sections around on every reload.
            resumeData.sectionOrder = (resumeData.sectionOrder ?? []).map((section) => {
              if (section.type === "personalInfo" || section.column) return section;
              const match =
                expected.sectionOrder.find((s) => s.id === section.id) ??
                expected.sectionOrder.find((s) => s.type === section.type);
              return { ...section, column: match?.column ?? "left" };
            });
            void resumeApi
              .update(resumeId, { sectionOrder: resumeData.sectionOrder })
              .catch((error) => {
                console.error("Error repairing section columns:", error);
              });
          } else if (savedLayoutType !== expectedLayoutType) {
            resumeData.layout = expected.layout;
            resumeData.sectionOrder = expected.sectionOrder;
            void resumeApi
              .update(resumeId, {
                layout: expected.layout,
                sectionOrder: expected.sectionOrder,
              })
              .catch((error) => {
                console.error("Error repairing template layout:", error);
              });
          }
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
        });

        // If Mercury template has wrong padding, update it
        if (resumeData.templateId === "mercury" && resumeData.layout.padding) {
          if (
            resumeData.layout.padding.left !== 20 ||
            resumeData.layout.padding.right !== 20
          ) {
            const updatedLayout = {
              ...resumeData.layout,
              type: resumeData.layout.type || "single",
              columnWidths: resumeData.layout.columnWidths || {
                left: 60,
                right: 40,
              },
              padding: {
                ...resumeData.layout.padding,
                left: 20,
                right: 20,
              },
            };
            setLayout(updatedLayout as any);
            // Save updated layout to database
            // Saved by the normal autosave. A separate save here raced it with the same
            // revision, so one was refused as "changed in another tab" and nothing saved after.
            setHasChanges(true);
          }
        }

        // Saffron Line: enforce double-column layout (padding stays user-controlled)
        if (resumeData.templateId === "saffron-line" && resumeData.layout) {
          const needsLayoutRepair =
            resumeData.layout.type !== "double" ||
            resumeData.layout.columnWidths?.left !== 36 ||
            resumeData.layout.columnWidths?.right !== 64;

          if (needsLayoutRepair) {
            const updatedLayout = {
              ...resumeData.layout,
              type: "double" as const,
              columnWidths: { left: 36, right: 64 },
            };
            setLayout(updatedLayout as typeof layout);
            setHasChanges(true); // saved by the autosave (a separate save raced it: 409)
          }
        }

        // Confident Grid: enforce header + 50/50 body layout
        if (resumeData.templateId === "confident-grid" && resumeData.layout) {
          const needsLayoutRepair =
            resumeData.layout.type !== "double" ||
            resumeData.layout.columnWidths?.left !== 50 ||
            resumeData.layout.columnWidths?.right !== 50;

          if (needsLayoutRepair) {
            const updatedLayout = {
              ...resumeData.layout,
              type: "double" as const,
              columnWidths: { left: 50, right: 50 },
            };
            setLayout(updatedLayout as typeof layout);
            setHasChanges(true); // saved by the autosave (a separate save raced it: 409)
          }
        }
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

          // Immediately save missing custom sections to database to prevent data loss on reload
          (async () => {
            try {
              const sectionOrderData = toSectionOrderPayload(loadedSections);

              await resumeApi.update(resumeId, {
                content: resumeData.content,
                sectionOrder: sectionOrderData,
              });
              console.log("✅ Initialized missing custom sections in database");
            } catch (error) {
              console.error("Error saving missing custom sections:", error);
              // Don't block the UI - autosave will handle it
              setHasChanges(true);
            }
          })();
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
          const restored = { ...resumeData, ...draft.resume, revision: resumeData.revision, atsFeedback: resumeData.atsFeedback, atsScore: resumeData.atsScore } as Resume;
          setResumeState(restored);
          resumeRef.current = restored;
          if (Array.isArray(draft.sections) && draft.sections.length) setSectionsState(draft.sections);
          if (draft.layout) setLayoutState(draft.layout);
          setHasChanges(true);
          restoredDraftRef.current = true;
        } else {
          clearEditorDraft(resumeId);
        }
      }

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
    const editingWasOn = canvasOnRef.current;
    if (editingWasOn) {
      (document.activeElement as HTMLElement | null)?.blur?.();
      setPdfCapture(true);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      previewRef.current?.resetPreview({ remount: "local", resetZoom: false, keepScroll: true });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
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
      if (editingWasOn) {
        setPdfCapture(false);
        requestAnimationFrame(() => previewRef.current?.resetPreview({ remount: "local", resetZoom: false, keepScroll: true }));
      }
    }
  };

  const compileCurrentPdfFromPreview = async (options: { requireServerPdf?: boolean } = {}) => {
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
    const editingWasOn = canvasOnRef.current;
    if (editingWasOn) {
      (document.activeElement as HTMLElement | null)?.blur?.();
      setPdfCapture(true);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      // Placeholders for empty fields are gone now; paginate the plain page again.
      previewRef.current?.resetPreview({ remount: "local", resetZoom: false, keepScroll: true });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
    try {
      const compiled = await compileResumePdfFromPreviewContainer({
        resumeId,
        templateId,
        previewContainerId: `resume-preview-container-${resumeId}`,
        padding: pdfPadding,
        filename,
        requireServerPdf: options.requireServerPdf,
      });
      return { ...compiled, filename };
    } finally {
      if (editingWasOn) {
        setPdfCapture(false);
        requestAnimationFrame(() => previewRef.current?.resetPreview({ remount: "local", resetZoom: false, keepScroll: true }));
      }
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
        const scored = await resumeApi.recalculateATS(resumeId, {
          jobDescription: job.jobDescription,
          rawPdfText: resumeRef.current?.atsScoringContext?.rawPdfText,
        });
        applyAtsReportUpdate(scored);
        setDisplayAtsScore(
          typeof scored.atsScore === "number" ? scored.atsScore : null,
        );
      } catch (error) {
        console.error("Failed to rematch ATS after Chrome sync:", error);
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
          await resumeApi.update(resumeId, { isDefault: true });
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

  const handleSave = async () => {
    if (!resume) return;

    try {
      setSaving(true);
      const sectionOrderData = toSectionOrderPayload(sections);

      await resumeApi.update(resumeId, {
        title: resume.title,
        templateId: resume.templateId,
        content: resume.content,
        sectionOrder: sectionOrderData,
        layout: layout || {
          type: "single",
          columnWidths: { left: 60, right: 40 },
        },
      });
      setHasChanges(false);
      setLastSaved(new Date());
    } catch (error) {
      console.error("Error saving resume:", error);
      alert("Failed to save resume. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  /** ← goes back to the hackathon for hackathon resumes (saving first), else to My resumes. */
  const backHref = returnsToHackathon && resumeReturnTo ? resumeReturnTo : "/dashboard/resumes";
  const onBackClick = (event: React.MouseEvent) => {
    if (!returnsToHackathon || !resumeReturnTo) return;
    event.preventDefault();
    void ensureResumePersisted()
      .catch((error) => console.error("Save before leaving failed:", error))
      .finally(() => router.push(resumeReturnTo));
  };

  /** Sample-data check dialog; also works out what "Remove sample entries" could clean up. */
  const openPreflight = (issues: ResumePlaceholderIssue[], action: "download" | "hackathon") => {
    setPreflight({ issues, action, cleanup: issues.length > 0 ? undefined : null });
    const content = resumeRef.current?.content;
    if (!issues.length || !content) return;
    resumeApi
      .cleanupPlaceholders(content)
      .then((cleanup) => setPreflight((prev) => (prev && prev.action === action ? { ...prev, cleanup } : prev)))
      .catch(() => setPreflight((prev) => (prev && prev.action === action ? { ...prev, cleanup: null } : prev)));
  };

  const removeSampleEntries = () => {
    const current = resumeRef.current;
    const cleanup = preflight?.cleanup;
    const action = preflight?.action;
    if (!current || !cleanup || !action) return;
    // Same path as other whole-resume changes: one undo step brings the samples back.
    handleResumeImported({ ...current, content: cleanup.content });
    setHasChanges(true);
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
        handleResumeImported({ ...current, content: cleanup.content });
        setHasChanges(true);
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
      if (issues.length > 0 || shouldShowReviewReminder(resumeId)) {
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
        if (action === "hackathon") void saveAndReturnNow();
        else void downloadPdf();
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
      setViewMode("edit");
      if (isMobile) closeMobileEditing();
      const previewId = `resume-preview-container-${resumeId}`;
      for (let i = 0; i < 20 && !document.getElementById(previewId); i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      await ensureResumePersisted();
      step = "pdf";
      await compileCurrentPdfFromPreview({ requireServerPdf: Boolean(slug) });
      setHasChanges(false);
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

  const handleChangeTemplate = async (newTemplateId: string) => {
    if (!resume || newTemplateId === resume.templateId) {
      setChangeTemplateOpen(false);
      return;
    }

    try {
      setChangingTemplate(true);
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

      const templateApplication = await buildResumeTemplateApplication(
        newTemplateId,
        { content: resume.content, sectionOrder: resume.sectionOrder },
      );

      // The date style and section designs are the user's choices, not the template's: keep them.
      const nextLayout = {
        ...templateApplication.layout,
        dateFormat: layout?.dateFormat,
        sectionDesigns: layout?.sectionDesigns,
      };
      const designOrder = templateApplication.sectionOrder || [];

      // A new design changes how the resume looks, not what's in it: keep the user's order,
      // section titles ("Technical Skills") and ids; take only the column placement from the
      // design. Sections the design adds (content with no section yet) go at the end.
      const designById = new Map(designOrder.map((s) => [s.id, s]));
      const designByType = new Map<string, (typeof designOrder)[number]>();
      for (const s of designOrder) if (!designByType.has(s.type)) designByType.set(s.type, s);
      const kept = sections.map((s) => {
        const { column: _previous, ...rest } = s;
        void _previous;
        if (nextLayout.type !== "double" || s.type === "personalInfo") return rest as Section;
        const design = designById.get(s.id) ?? (s.type === "custom" ? undefined : designByType.get(s.type));
        const column =
          design?.column ??
          resolveSectionColumn({ ...rest, column: undefined }, { layoutType: "double", template: newTemplate, visibleSections: sections });
        return (column ? { ...rest, column } : rest) as Section;
      });
      const added = designOrder
        .filter((d) => !sections.some((s) => s.id === d.id || (d.type !== "custom" && s.type === d.type)))
        .map((d) => ({ ...d, expanded: false }) as Section);
      const nextSections = withFirstVisibleExpanded([...kept, ...added]);
      const sectionOrderData = toSectionOrderPayload(nextSections) as NonNullable<Resume["sectionOrder"]>;

      const updatedResume: Resume = {
        ...resume,
        templateId: newTemplateId,
        layout: nextLayout,
        sectionOrder: sectionOrderData,
        pdfS3Key: undefined,
      };

      await resumeApi.update(resumeId, {
        title: updatedResume.title,
        templateId: newTemplateId,
        content: updatedResume.content,
        profileSummary: updatedResume.profileSummary,
        sectionOrder: sectionOrderData,
        layout: nextLayout,
        pdfS3Key: "",
      });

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

      setChangeTemplateOpen(false);
      setLastSaved(new Date());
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

  const handleResumeImported = (updatedResume: Resume) => {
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

    if (updatedResume.sectionOrder?.length) {
      const loadedSections = withFirstVisibleExpanded(
        updatedResume.sectionOrder.map((s) => ({
          ...s,
          expanded: false,
        })) as Section[],
      );
      setSectionsState(loadedSections);
      sectionsRef.current = loadedSections;
    }

    if (updatedResume.layout) {
      setLayoutState(updatedResume.layout as typeof layout);
      layoutRef.current = updatedResume.layout as typeof layout;
    }

    suppressHistoryRef.current = false;

    setHasChanges(false);
    setLastSaved(new Date());
    invalidateAtsScoreDisplay();
    bumpPreviewKey("importResume");
    // Force per-row rich-text editors to remount so they pick up new content.
    setApplyNonce((prev) => prev + 1);
  };

  // Step 1: user submits the JD -> ask whether to tailor a copy (default) or this resume.
  const handleRequestMatchJobDescription = (jobDescription: string) => {
    setPendingMatchJd(jobDescription);
    setTailorTarget("copy");
    setConfirmMatchOpen(true);
  };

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
      const base = (resume.title?.trim() || "Resume").replace(/ — tailored( \d+)?$/, "");
      const copy = await resumeApi.duplicate(resumeId, `${base} — tailored`);
      copyId = copy.resumeId;
      const result = await resumeApi.tailorToJobDescription(copy.resumeId, { jobDescription, matchInsights });
      await resumeApi.update(copy.resumeId, {
        content: result.content,
        profileSummary: result.profileSummary,
        sectionOrder: result.sectionOrder,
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
      setMatchJobOpen(false);
      await invalidate(["resumes"]);
      router.push(`/dashboard/resumes/${copy.resumeId}/edit`);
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

  // Step 2: confirmed -> run the tailoring/overwrite.
  const handleMatchJobDescription = async (jobDescription: string) => {
    if (!resume) return;

    // Remember this input so the dialog reflects it on reopen (overrides the
    // stale creation-time JD), even if the request below fails.
    setLastMatchedJd(jobDescription);

    const before = {
      content: resume.content,
      profileSummary: resume.profileSummary,
      sectionOrder: resume.sectionOrder,
    };
    try {
      setMatchingJob(true);
      const matchInsights = isATSReportV3(resume.atsFeedback)
        ? insightsFromAtsReport(resume.atsFeedback)
        : undefined;
      const result = await resumeApi.tailorToJobDescription(resumeId, {
        jobDescription,
        matchInsights,
      });

      // Persist the tailored content plus the JD used, so a reload reflects the
      // latest job description (and ATS re-checks use it). Merge to keep any
      // retained rawPdfText.
      const nextAtsContext = {
        ...resume.atsScoringContext,
        lastJobDescription: jobDescription,
      };
      await resumeApi.update(resumeId, {
        content: result.content,
        profileSummary: result.profileSummary,
        sectionOrder: result.sectionOrder,
        atsScoringContext: nextAtsContext,
        pdfS3Key: "",
        ...(result.aiBuildMeta ? { aiBuildMeta: result.aiBuildMeta } : {}),
      });

      let updatedResume: Resume = {
        ...resume,
        ...(result.aiBuildMeta ? { aiBuildMeta: result.aiBuildMeta } : {}),
        content: result.content,
        profileSummary: result.profileSummary ?? resume.profileSummary,
        sectionOrder: result.sectionOrder,
        atsScoringContext: nextAtsContext,
        pdfS3Key: undefined,
      };

      try {
        updatedResume = await resumeApi.recalculateATS(resumeId, {
          jobDescription,
        });
      } catch {
        /* tailored content is saved; score can refresh via Check ATS */
      }

      handleResumeImported(updatedResume);
      setMatchJobOpen(false);
      if (canvasOnRef.current) {
        // Show what AI changed (orange) so the user can approve or undo it.
        const lines = changedTextLines(
          { ...before.content, profileSummary: before.profileSummary },
          { ...result.content, profileSummary: result.profileSummary },
        );
        const changes = explainChanges(
          { content: before.content as unknown as Record<string, unknown>, profileSummary: before.profileSummary },
          { content: result.content as unknown as Record<string, unknown>, profileSummary: result.profileSummary },
          jobDescription,
        );
        setAiReview(lines.length ? { before, lines, changes } : null);
      }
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
    if (type === "profileSummary") return raw(c.profileSummary);
    if (type === "skills") return JSON.stringify(c.skills ?? "");
    if (type === "custom") return raw(((c.customSections as Array<Record<string, unknown>>) ?? []).find((x) => x.id === sectionId)?.content);
    return raw(((c[type] as Array<Record<string, unknown>>) ?? [])[index]?.description);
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
    if (type === "profileSummary") entries = [{ index: 0, title: "Summary", lines: bulletsOf(c.profileSummary) }];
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
    const brief = (current.aiBuildMeta as { brief?: { roleFamily?: string; seniority?: string; industry?: string; targetTitle?: string } } | undefined)?.brief;
    aiBlockBaseRef.current = { fields: Object.fromEntries(entries.map((e) => [e.index, aiBlockFieldOf(type, sectionId, e.index)])), applied: null };
    return {
      sectionId,
      sectionType: type,
      sectionTitle: title,
      label,
      entries,
      context: {
        roleFamily: brief?.roleFamily,
        seniority: brief?.seniority,
        industry: brief?.industry,
        targetRole: brief?.targetTitle || current.content.personalInfo?.portfolio,
      },
      resumeText: resumeRawText,
      requestId: Date.now(),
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
    const block = buildAiBlock(sectionId, entryIndex);
    if (!block) return;
    flushCanvasEdit();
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
      const before = String(c.profileSummary ?? "");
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
        next[r.index] = { ...next[r.index], description: rebuildLike(Array.isArray(d) ? d.join("\n") : String(d ?? ""), r.lines, "ul") };
      }
      updateContent({ [key]: next } as Partial<Resume["content"]>);
      flashAppliedChange({ path: `${key}.${first.index}.description`, index: 0 }, first.lines[0] ?? "");
    }
    aiBlockBaseRef.current = { ...base, applied: Object.fromEntries(result.map((r) => [r.index, aiBlockFieldOf(type, block.sectionId, r.index)])) };
    track("resume_ai_enhancement_applied", { kind: `section_${type}` });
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
    const cm = /^customSections\.(\d+)\./.exec(path);
    if (cm) {
      const id = ((resumeRef.current?.content as unknown as Record<string, unknown>)?.customSections as Array<{ id?: string }> | undefined)?.[Number(cm[1])]?.id;
      return id ? buildAiBlock(id, null, true) : null;
    }
    return null;
  };

  /** Little or nothing real to improve: ask the person (questions / voice / paste) instead. */
  const [tellUsOpen, setTellUsOpen] = useState(false);
  const resumeIsThin = (() => {
    const c = (resume?.content ?? {}) as unknown as Record<string, unknown>;
    const text = [c.profileSummary, ...(Array.isArray(c.experience) ? (c.experience as Array<Record<string, unknown>>).map((e) => e.description) : []), ...(Array.isArray(c.projects) ? (c.projects as Array<Record<string, unknown>>).map((p) => p.description) : [])]
      .map((v) => (Array.isArray(v) ? v.join(" ") : String(v ?? "")))
      .join(" ")
      .replace(/<[^>]+>/g, " ");
    const words = text.split(/\s+/).filter((w) => /[a-z]/i.test(w)).length;
    return livePlaceholders.length > 0 || words < 60;
  })();
  /** "Fix all with AI": the server rewrites against the ATS findings; every change is then reviewable. */
  const [fixingAll, setFixingAll] = useState(false);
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
    if (!canUse("oneClickResumeOptimizer")) {
      if (!resumePolicy.institute) setTrialUpsellOpen(true);
      return;
    }
    const before = { content: current.content, profileSummary: current.profileSummary, sectionOrder: current.sectionOrder };
    const scoreBefore = typeof current.atsScore === "number" ? current.atsScore : null;
    try {
      setFixingAll(true);
      await ensureResumePersisted();
      const updated = await resumeApi.improveFromATS(resumeId, { fixFindings: true });
      handleResumeImported(updated);
      setDisplayAtsScore(typeof updated.atsScore === "number" ? updated.atsScore : null);
      const placedSkills = (updated.aiBuildMeta?.skillsPlaced ?? []) as { skill: string; text: string }[];
      const changes = explainChanges(
        { content: before.content as unknown as Record<string, unknown>, profileSummary: before.profileSummary },
        { content: updated.content as unknown as Record<string, unknown>, profileSummary: updated.profileSummary },
      ).map((c) => {
        const placed = placedSkills.find((p) => p.text.trim() === c.after.trim());
        return placed ? { ...c, reason: `Shows "${placed.skill}" from your Skills in the work where you used it.` } : c;
      });
      setAiReview(changes.length ? { before, lines: changes.map((c) => c.after), changes } : null);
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

      const updatedResume = await resumeApi.recalculateATS(resumeId, {
        jobDescription: current.atsScoringContext?.lastJobDescription,
        rawPdfText: current.atsScoringContext?.rawPdfText,
      });

      applyAtsReportUpdate(updatedResume);
      setDisplayAtsScore(
        typeof updatedResume.atsScore === "number" ? updatedResume.atsScore : null,
      );

      const params = new URLSearchParams(searchParams.toString());
      params.delete("improved");
      if (viewMode === "ats") {
        params.set("view", "ats");
      }
      const query = params.toString();
      router.replace(
        query
          ? `/dashboard/resumes/${resumeId}/edit?${query}`
          : `/dashboard/resumes/${resumeId}/edit`,
        { scroll: false },
      );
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

      const updatedResume = await resumeApi.recalculateATS(resumeId, {
        jobDescription,
        rawPdfText: current.atsScoringContext?.rawPdfText,
      });

      applyAtsReportUpdate(updatedResume);
      setDisplayAtsScore(
        typeof updatedResume.atsScore === "number" ? updatedResume.atsScore : null,
      );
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
    (original: string, improved: string) => {
      const current = resumeRef.current;
      if (!current) return false;
      const next = applyAtsIssueFixToResume(current, original, improved);
      if (!next) {
        // Not word for word on one line (quoted loosely, or across two lines the AI read as
        // one): the suggestion matcher finds the line(s) and replaces them as one undo step.
        if (original.trim() && applySuggestionInEditorRef.current?.({ original, improved })) return true;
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
      // Its own undo step: end any typing burst, snapshot now, then change without re-recording.
      if (contentEditHistoryTimerRef.current) clearTimeout(contentEditHistoryTimerRef.current);
      contentEditHistoryTimerRef.current = null;
      contentEditHistoryPendingRef.current = false;
      recordImmediateHistory();
      suppressHistoryRef.current = true;
      setResumeState(result.resume);
      resumeRef.current = result.resume;
      suppressHistoryRef.current = false;
      setHasChanges(true);
      invalidateAtsScoreDisplay();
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
          setDisplayAtsScore(typeof updated.atsScore === "number" ? updated.atsScore : null);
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
      setDisplayAtsScore(typeof updated.atsScore === "number" ? updated.atsScore : null);
      showCanvasNotice(`Keeping “${skill}” in Skills — we won't flag it as unproven again.`);
    },
    rewrite: (place) =>
      applySuggestionInEditor({
        original: place.original ?? "",
        improved: place.text,
        at: { path: `${place.section}.${place.index}.description`, index: place.bulletIndex ?? null },
      }),
    add: (place) => {
      const current = resumeRef.current;
      if (!current) return null;
      const next = addLine(current.content, place.section, place.index, place.text);
      if (next === current.content) return null;
      const lines = bulletsOf(((next as unknown as Record<string, unknown>)[place.section] as Array<Record<string, unknown>>)[place.index]?.description);
      const at = { path: `${place.section}.${place.index}.description`, index: lines.length - 1 };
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
    (check: import("@/types/atsReport").ATSCheckResult, issue: import("@/types/atsReport").ATSIssue, text: string) => {
      const line = text.trim();
      if (!resumeId || !line) return;
      void resumeApi
        .ignoreATSIssue(resumeId, { checkId: check.id, issue, reason: "fixed", line })
        // Only the list: the report and score follow from the save's re-score.
        .then((updated) => setResumeState((prev) => (prev ? { ...prev, atsIgnoredIssues: updated.atsIgnoredIssues } : prev)))
        .catch((error) => console.warn("Couldn't record the fix:", error));
    },
    [resumeId],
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
      setDisplayAtsScore(
        typeof updated.atsScore === "number" ? updated.atsScore : null,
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
      } catch {
        // Not critical: the panel keeps the last report and "Run check again" still works.
      }
    }, 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lastSaved, resumeId, hasAtsReport, refreshingATS, editorTabs.ats]);

  // A report from before the sample-text check doesn't know about sample text the live
  // check finds: refresh findings once (no AI). Score stays stale until a full check.
  const staleSampleRescored = useRef(false);
  const savedReport = resume?.atsFeedback && isATSReportV3(resume.atsFeedback) ? resume.atsFeedback : null;
  const reportPlaceholderCount =
    Object.values(savedReport?.categories ?? {})
      .flatMap((c) => c?.checks ?? [])
      .find((c) => c.id === "placeholderValues")?.issues.length ?? 0;
  useEffect(() => {
    if (staleSampleRescored.current || !resumeId || !hasAtsReport || refreshingATS || !editorTabs.ats) return;
    if (livePlaceholders.length === 0 || reportPlaceholderCount > 0) return;
    staleSampleRescored.current = true;
    void resumeApi
      .rescoreATS(resumeId)
      .then((rescored) => {
        if (!rescored) return;
        setResumeState((prev) => (prev ? { ...prev, atsFeedback: rescored.atsFeedback } : prev));
      })
      .catch(() => undefined);
  }, [resumeId, hasAtsReport, refreshingATS, livePlaceholders.length, reportPlaceholderCount, editorTabs.ats]);

  const handleDownload = async () => {
    if (!canUse("resumeDownload") && !suppressHackathonTrial && !resumePolicy.institute) {
      setTrialUpsellOpen(true);
      return;
    }
    // Resumes seeded with "Skip & use defaults" keep placeholders the user may have missed;
    // clean ones get a soft reminder to review AI-written content (until dismissed).
    if (downloading) return;
    setDownloading(true); // button shows busy while the server check runs
    // Only what the PDF will show: sample data left in a switched-off section isn't printed.
    const issues = await fetchResumePlaceholderIssues(resume ? visibleResumeContent(resume.content, sections, resume.templateId) : undefined);
    if (issues.length > 0 || shouldShowReviewReminder(resumeId)) {
      setDownloading(false);
      openPreflight(issues, "download");
      return;
    }
    await downloadPdf();
  };

  const downloadPdf = async () => {
    try {
      setDownloading(true);
      await ensureResumePersisted();
      debugResumePagination("download:start", { resumeId, zoomLevel });

      const compiled = await compileCurrentPdfFromPreview();
      if (compiled.blob) {
        triggerBlobDownload(compiled.blob, compiled.filename);
      } else if (compiled.downloadUrl) {
        await downloadPdfFromUrl(compiled.downloadUrl, compiled.filename);
      }
      guideRef.current?.milestone("exported");


    } catch (error: unknown) {
      console.error("Error generating PDF:", error);
      const err = error as {
        response?: { status?: number; data?: { gate?: string } };
      };
      if (err.response?.status === 403 && !suppressHackathonTrial && !resumePolicy.institute) {
        setTrialUpsellOpen(true);
        return;
      }
      alert("Failed to generate PDF. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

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

    // Deep merge customSections if it's being updated
    let mergedContent = { ...base.content, ...updates };
    if (updates.customSections) {
      // Ensure we're preserving existing customSections and merging properly
      const existingCustomSections = base.content.customSections || [];
      const updatedCustomSections = updates.customSections;

      // Merge: keep existing sections that aren't being updated, add/update new ones
      const mergedCustomSections = [...existingCustomSections];
      updatedCustomSections.forEach((updated: any) => {
        const existingIndex = mergedCustomSections.findIndex(
          (cs: any) => cs.id === updated.id,
        );
        if (existingIndex >= 0) {
          mergedCustomSections[existingIndex] = updated;
        } else {
          mergedCustomSections.push(updated);
        }
      });

      mergedContent.customSections = mergedCustomSections;
    }

    const next = { ...base, content: mergedContent };
    resumeRef.current = next;
    setResumeState(next);
    markResumeDirty();
    invalidateAtsScoreDisplay();
  };

  const toggleSection = (sectionId: string) => {
    setSections((prev) => {
      const target = prev.find((s) => s.id === sectionId);
      if (!target) return prev;
      const nextExpandedId = target.expanded ? null : sectionId;
      return expandOnlySection(prev, nextExpandedId);
    });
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

  const deleteSection = (sectionId: string) => {
    // Prevent deletion of essential sections
    const essentialSections = ["personalInfo", "experience", "education"];
    const section = sections.find((s) => s.id === sectionId);

    if (!section) return;

    if (essentialSections.includes(section.type || "")) {
      // Show error dialog for essential sections
      setSectionToDelete({
        id: sectionId,
        title: section.title,
        type: section.type,
      });
      setDeleteDialogOpen(true);
      return;
    }

    // Open confirmation dialog for non-essential sections
    setSectionToDelete({
      id: sectionId,
      title: section.title,
      type: section.type,
    });
    setDeleteDialogOpen(true);
  };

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

  const openSectionForEdit = (sectionId: string) => {
    setSections((prev) => {
      const target = prev.find((s) => s.id === sectionId);
      if (!target || target.expanded) return prev;
      return expandOnlySection(prev, sectionId);
    });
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

        if (section.type === "custom" && resume) {
          const currentCustomSections = resume.content.customSections || [];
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

  const focusMobileSectionAfterAdd = (
    sectionId: string,
    sectionType: Section["type"],
  ) => {
    if (!isMobile || !editingAddSections) return;
    setLayoutExpanded(false);
    startSectionEdit(sectionId);
  };

  const addSection = (type: Section["type"]) => {
    // Convert type to readable title
    const titleMap: Record<Section["type"], string> = {
      personalInfo: "Personal Information",
      profileSummary: "Profile Summary",
      experience: "Professional Experience",
      education: "Education",
      skills: "Skills",
      projects: "Projects",
      achievements: "Achievements",
      languages: "Languages",
      certificates: "Certificates",
      interests: "Interests",
      courses: "Courses",
      awards: "Awards",
      organisations: "Organisations",
      publications: "Publications",
      references: "References",
      declaration: "Declaration",
      spacer: "Column Placeholder", // Can be added multiple times
      custom: "Custom Section",
    };

    const isMultipleAllowed = type === "spacer" || type === "custom";

    // Check if the section already exists (and multiple isn't allowed).
    // If so, just make it visible and expanded.
    if (!isMultipleAllowed) {
      const existingSectionIndex = sections.findIndex((s) => s.type === type);
      if (existingSectionIndex >= 0) {
        const existingSectionId = sections[existingSectionIndex].id;
        setSections((prev) =>
          expandOnlySection(
            prev.map((s, idx) =>
              idx === existingSectionIndex ? { ...s, visible: true } : s,
            ),
            existingSectionId,
          ),
        );
        setHasChanges(true);
        focusMobileSectionAfterAdd(existingSectionId, type);
        return;
      }
    }

    beginHistoryTransaction();
    try {
      const sectionId = `${type}_${Date.now()}`;
      const newSection: Section = {
        id: sectionId,
        type,
        title: titleMap[type] || type.charAt(0).toUpperCase() + type.slice(1),
        visible: true,
        expanded: true,
      };
      setSectionsState(expandOnlySection([...sections, newSection], sectionId));

      // If it's a custom section, initialize it in customSections with empty content
      if (type === "custom" && resume) {
        const currentCustomSections = resume.content.customSections || [];
        const existingIndex = currentCustomSections.findIndex(
          (cs: any) => cs.id === sectionId,
        );

        if (existingIndex < 0) {
          updateContent({
            customSections: [
              ...currentCustomSections,
              {
                id: sectionId,
                title: newSection.title,
                content: "",
              },
            ],
          });
        }
      }

      setHasChanges(true);
      focusMobileSectionAfterAdd(sectionId, type);
    } finally {
      endHistoryTransaction();
    }
  };

  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [layoutExpanded, setLayoutExpanded] = useState(false);
  const profilePictureInputRef = useRef<HTMLInputElement>(null);
  const canvasPhotoInputRef = useRef<HTMLInputElement>(null);
  const [cropperOpen, setCropperOpen] = useState(false);
  const [imageToCrop, setImageToCrop] = useState<string | null>(null);

  // ============================================
  // DRAG AND DROP HANDLERS - Clean Implementation
  // ============================================

  const handleDragStart = (e: React.DragEvent, sectionId: string) => {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", sectionId);
    isDraggingRef.current = true;
    recordImmediateHistory();
    // Defer setting state to avoid blocking drag start
    requestAnimationFrame(() => {
      setDraggedSection(sectionId);
    });
  };

  const handleDragOver = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.stopPropagation();

    if (!draggedSection || draggedSection === targetId) {
      setDragOverId(null);
      return;
    }

    setDragOverId(targetId);

    const oldSignature = sections
      .map((s, idx) => `${idx}:${s.id}:${s.column ?? ""}`)
      .join(",");
    const newSections = assignSectionColumnOnReorder(
      sections,
      draggedSection,
      targetId,
      {
        layoutType: layout?.type,
        template,
      },
    );
    const newSignature = newSections
      .map((s, idx) => `${idx}:${s.id}:${s.column ?? ""}`)
      .join(",");

    if (oldSignature !== newSignature) {
      setSections(newSections);
    }
  };

  const handleDragLeave = () => {
    setDragOverId(null);
  };

  const handleDragEnd = () => {
    isDraggingRef.current = false;
    setDraggedSection(null);
    setDragOverId(null);
    setHasChanges(true);

    // Force preview update after drag ends to ensure column assignment is recalculated
    // Use setTimeout to ensure sections state has fully updated
    setTimeout(() => {
      bumpPreviewKey("dragEnd");
    }, 50);
  };

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.stopPropagation();
    handleDragEnd();
  };

  const handleMobilePickSection = (sectionId: string) => {
    const picked = sections.find((s) => s.id === sectionId);
    setSections(expandOnlySection(sections, sectionId));
    setLayoutExpanded(false);
    startSectionEdit(sectionId);
  };

  const handleMobilePickLayout = () => {
    setLayoutExpanded(true);
    startLayoutEdit();
  };

  const handleMobilePickAddSections = () => {
    startAddSectionsEdit();
  };

  const handleMobileDone = () => {
    if (viewMode === "ats") {
      setViewMode("edit");
      return;
    }
    returnToSectionPicker();
    bumpPreviewKey("mobileDone");
  };

  const handleMobilePickerDone = () => {
    closeMobileEditing();
    bumpPreviewKey("mobilePickerDone");
  };

  useEffect(() => {
    if (
      !focusedForm ||
      !mobileEditOpen ||
      viewMode !== "edit" ||
      !editingSectionId
    ) {
      return;
    }
    setSections((prev) => {
      const target = prev.find((section) => section.id === editingSectionId);
      if (!target || target.expanded) return prev;
      return expandOnlySection(prev, editingSectionId);
    });
  }, [focusedForm, mobileEditOpen, viewMode, editingSectionId]);

  const mobileEditBarTitle = editingLayout
    ? "Layout & typography"
    : editingAddSections
      ? "Add more sections"
      : sections.find((s) => s.id === editingSectionId)?.title ?? "Edit section";

  const visibleSectionsForPicker = sections.filter((s) => s.visible);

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
  useEffect(() => {
    let saved: unknown = [];
    try {
      saved = doneKey ? JSON.parse(window.sessionStorage.getItem(doneKey) || "[]") : [];
    } catch {
      /* private mode */
    }
    doneLoading.current = true; // the save below still sees the old list this time round
    setFixResolved(new Set(Array.isArray(saved) ? (saved as string[]) : []));
    setActiveMarkIds([]);
  }, [doneKey]);
  useEffect(() => {
    if (doneLoading.current) {
      doneLoading.current = false;
      return;
    }
    if (!doneKey) return;
    try {
      window.sessionStorage.setItem(doneKey, JSON.stringify([...fixResolved]));
    } catch {
      /* private mode */
    }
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
  // The page's text when the current report arrived (see buildFixItems' reportText).
  const reportPageText = useRef<{ report: unknown; text: string }>({ report: null, text: "" });
  if (reportPageText.current.report !== atsReportV3) reportPageText.current = { report: atsReportV3, text: resumeRawText };
  // Suggestion types the user switched off in the ATS panel (remembered in this browser).
  const [hiddenFixGroups, setHiddenFixGroups] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(window.localStorage.getItem("rx-ats-hidden-groups") ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  const updateHiddenFixGroups = useCallback((next: Set<string>) => {
    setHiddenFixGroups(next);
    try {
      window.localStorage.setItem("rx-ats-hidden-groups", JSON.stringify([...next]));
    } catch {
      /* private mode */
    }
  }, []);
  const livePlaceholderIssues = useMemo(() => placeholderFindingsToIssues(livePlaceholders), [livePlaceholders]);
  const allFixGroups = useMemo(
    () => buildFixItems(atsReportV3, resumeRawText, livePlaceholderIssues, undefined, reportPageText.current.text),
    [atsReportV3, resumeRawText, livePlaceholderIssues],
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
    if (aiMarks.length) return aiMarks;
    if (!editorTabs.ats) {
      // No ATS tab: only the job keywords while tailoring.
      return canvasPanel === "tailor"
        ? (matchedKeywords ?? [])
            .filter((k) => !excludedKeywords.has(k))
            .map((k) => ({ id: `kw:${k}`, text: k, tone: "keyword" as const, wholeWord: true }))
        : [];
    }
    if (canvasPanel === "fix") return fixMarks(fixGroups, fixResolved);
    // Typos and sample text stay marked on the page even with the panel closed.
    if (!canvasPanel || canvasPanel === "outline" || canvasPanel === "design" || canvasPanel === "details") {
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

  // Phones: the peek bar steps through the issues marked on the page.
  const peekIndex = peekId ? canvasMarks.findIndex((m) => m.id === peekId) : -1;
  const peekActive = isMobile && canvasOn && canvasPanel === "fix" && peekIndex >= 0;
  const peekItem = useMemo(
    () => (peekIndex >= 0 ? fixGroups.flatMap((g) => g.items).find((i) => i.id === canvasMarks[peekIndex].id) ?? null : null),
    [fixGroups, canvasMarks, peekIndex],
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
    const { before } = aiReview;
    setAiReview(null);
    handleResumeImported({
      ...current,
      content: JSON.parse(JSON.stringify(before.content)),
      profileSummary: before.profileSummary,
      sectionOrder: before.sectionOrder,
    });
    // Imported content counts as saved; this restore must be saved again.
    setHasChanges(true);
    showCanvasNotice("Undone — your resume is back to how it was before the rewrite.");
  };

  /** Undo one AI change: its line goes back to what it was. */
  const undoAiChange = (change: AiChange) => {
    if (!change.before) return;
    const where = applySuggestionInEditor({ original: change.after, improved: change.before });
    if (!where) {
      showCanvasNotice("That line has changed since — edit it on the page instead.");
      return;
    }
    setAiReview((prev) => {
      if (!prev) return prev;
      const changes = (prev.changes ?? []).filter((c) => c !== change);
      const lines = prev.lines.filter((l) => l !== change.after);
      return lines.length ? { ...prev, lines, changes } : null;
    });
    showCanvasNotice("That line is back to your version.");
  };

  /** "I have this skill" from the keyword table: append it to Skills (the user's own claim). */
  const addSkillFromJob = (skill: string) => {
    if (!resume) return;
    const current = resume.content.skills as unknown;
    let next: unknown;
    if (Array.isArray(current)) {
      if (current.some((s) => typeof s === "string" && s.toLowerCase() === skill.toLowerCase())) return;
      next = [...current, skill];
    } else if (typeof current === "string" && /<\/ul>/i.test(current)) {
      next = current.replace(/<\/ul>(?![\s\S]*<\/ul>)/i, `<li>${escapeHtmlText(skill)}</li></ul>`);
    } else if (typeof current === "string" && current.trim()) {
      next = `${current.trim()}, ${skill}`;
    } else {
      next = [skill];
    }
    updateContent({ skills: next } as Partial<Resume["content"]>);
    showCanvasNotice(`Added “${skill}” to Skills.`);
  };
  /** "What's left for you": the items, and marking one done (saved with the resume). */
  const whatsLeftItems = useMemo(
    () => (resume?.aiBuildMeta ? whatsLeft(resume.content, resume.aiBuildMeta) : []),
    [resume?.content, resume?.aiBuildMeta],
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
  // Fit an AI-built resume to its page budget with layout first (margins, then text size), once.
  const fitRanRef = useRef(false);
  useEffect(() => {
    const budget = resume?.aiBuildMeta?.pageBudget;
    if (fitRanRef.current || loading || !budget || resume?.aiBuildMeta?.fitDone || !layout || !template || !canvasOn) return;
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
  }, [loading, resume?.aiBuildMeta?.pageBudget, resume?.aiBuildMeta?.fitDone, layout, template, canvasOn]);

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
  const applyBuiltContent = (next: Resume["content"] | null, key: string, notice: string) => {
    const base = resumeRef.current;
    if (!base || !next) {
      showCanvasNotice("That line has changed since the AI wrote it — edit it on the page instead.");
      markWhatsLeftDone(key);
      return;
    }
    const changed = Object.fromEntries(
      Object.entries(next).filter(([k, v]) => (base.content as Record<string, unknown>)[k] !== v),
    ) as Partial<Resume["content"]>;
    updateContent(changed);
    markWhatsLeftDone(key);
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

  const setAsideIds = useRef<Set<string>>(new Set());
  /** "Show them": every finding set aside comes back to the list, the score unchanged. */
  const restoreSetAside = useCallback(async () => {
    if (!resumeId) return;
    const updated = await resumeApi.restoreIgnoredATSIssues(resumeId);
    setResumeState((prev) =>
      prev
        ? { ...prev, atsScore: updated.atsScore, atsFeedback: updated.atsFeedback, atsIgnoredIssues: updated.atsIgnoredIssues }
        : prev,
    );
    // Only cards set aside this visit come back; applied fixes stay off the list.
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
    // Reopen the panel the way opening it does: the ATS panel needs the ATS view (else its frame
    // showed the Personal Information form), Style and a section's fields need their form.
    if (place.panel === "fix") {
      setCanvasPanel("fix");
      setViewMode("ats");
    } else if (place.panel === "design") {
      setCanvasPanel("design");
      startLayoutEdit();
    } else if (place.panel === "details") {
      if (place.focus?.sectionId) {
        setCanvasPanel("details");
        startSectionEdit(place.focus.sectionId);
      }
    } else if (place.panel) {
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
    finishMobileEdit();
    setViewMode("edit");
  }, [finishMobileEdit]);

  const openCanvasPanel = useCallback(
    (panel: CanvasPanel, sectionId?: string) => {
      if (!editorTabs.isPanelOn(panel)) return; // switched off for this account
      // AI Coach is on-page only (no left-rail tab).
      if (panel === "ai") {
        openAiAssist();
        return;
      }
      if (panel === canvasPanel && panel !== "details") {
        closeCanvasPanel();
        return;
      }
      setCanvasPanel(panel);
      if (panel === "fix") {
        finishMobileEdit();
        setViewMode("ats");
        if (!resume?.atsFeedback && !refreshingATS && !atsOff) void handleCheckATS();
      } else if (panel === "details" && sectionId) {
        setViewMode("edit");
        startSectionEdit(sectionId);
      } else if (panel === "design") {
        setViewMode("edit");
        startLayoutEdit();
      } else {
        finishMobileEdit();
        setViewMode("edit");
      }
    },
    // handleCheckATS is re-created each render; the latest one is what we want.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canvasPanel, closeCanvasPanel, finishMobileEdit, startLayoutEdit, startSectionEdit, resume?.atsFeedback, refreshingATS, atsOff, editorTabs, openAiAssist],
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
        const existing = current.content.customSections?.find((cs: { id: string }) => cs.id === id);
        if (existing) updateContent({ customSections: [{ ...existing, content: value }] });
        return;
      }
      if (path === "personalInfo.dateOfBirth") value = dateOfBirthForStorage(value);
      const key = path.split(".")[0] as keyof Resume["content"];
      const next = setAtPath(current.content as unknown as Record<string, unknown>, path, value);
      updateContent({ [key]: next[key] } as Partial<Resume["content"]>);
    },
    // updateContent/updateSectionTitle close over the latest resume each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resume, setResume, invalidateAtsScoreDisplay],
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
    const text = scope.textContent?.replace(/\s+/g, " ").trim() ?? "";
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
        const before = document.createRange();
        before.selectNodeContents(scope);
        before.setEnd(range.startContainer, range.startOffset);
        span = selectionInLine(scope.textContent ?? "", before.toString(), range.toString()) ?? undefined;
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
  const aiTargetRef = useRef(aiTarget);
  aiTargetRef.current = aiTarget;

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
    pickTarget();
    const onSelection = () => {
      if (document.activeElement === element) pickTarget();
    };
    document.addEventListener("selectionchange", onSelection);
    element.addEventListener("blur", () => document.removeEventListener("selectionchange", onSelection), { once: true });
  }, [readAiTarget]);
  const commitCanvasFieldRef = useRef(commitCanvasField);
  commitCanvasFieldRef.current = commitCanvasField;

  const canvasEditApi = useMemo<CanvasEditApi | null>(
    () =>
      canvasOn && !pdfCapture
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
    [canvasOn, pdfCapture, handleCanvasFieldFocus, canvasFocus, sections],
  );

  const sectionTypeOf = (sectionId: string) => sections.find((s) => s.id === sectionId)?.type ?? "";

  /** Upload a cropped photo and put it on the resume (used by Details and the on-page pen). */
  const uploadCroppedPhoto = async (croppedImageUrl: string) => {
    if (!resume) return;
    try {
      const blob = await (await fetch(croppedImageUrl)).blob();
      const formData = new FormData();
      formData.append("file", blob, "profile-picture.jpg");
      const uploadResponse = await apiClient.post<{
        success: boolean;
        message: string;
        data: { profilePictureUrl: string };
      }>(`/resumes/${resume.resumeId}/profile-picture`, formData);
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
    setProfilePictureFileName(file.name);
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
    setProfilePictureFileName("");
    if (profilePictureInputRef.current) profilePictureInputRef.current.value = "";
  };

  /** Commit what's being typed on the page (its blur saves it) before acting on the list around it. */
  const flushCanvasEdit = () => {
    const active = document.activeElement as HTMLElement | null;
    if (active?.isContentEditable && active.closest(".resume-page")) active.blur();
  };
  const latestContent = () => (resumeRef.current ?? resume)?.content as unknown as Record<string, unknown> | undefined;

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
    onOpenDetails: (sectionId) => openCanvasPanel("details", sectionId),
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
      flushCanvasEdit(); // save what was typed, so the rewrite starts from the saved line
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
      const entry = getAtPath(resume?.content, entryPath) as Record<string, unknown> | undefined;
      return {
        startDate: typeof entry?.startDate === "string" ? entry.startDate : "",
        endDate: typeof entry?.endDate === "string" ? entry.endDate : "",
        current: entry?.current === true,
      };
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
    getTags: (sectionType) => parseTags((resume?.content as Record<string, unknown> | undefined)?.[sectionType]).tags,
    onSetTags: (sectionType, tags) => {
      const current = resumeRef.current ?? resume;
      if (!current) return;
      const { shape } = parseTags((current.content as unknown as Record<string, unknown>)[sectionType]);
      updateContent({ [sectionType]: serialiseTags(tags, shape) } as Partial<Resume["content"]>);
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
      let next = current.content as unknown as Record<string, unknown>;
      next = setAtPath(next, `${entryPath}.startDate`, dates.startDate);
      next = setAtPath(next, `${entryPath}.endDate`, dates.current ? "" : dates.endDate);
      if (!entryPath.startsWith("education")) next = setAtPath(next, `${entryPath}.current`, dates.current);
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
      setSectionsState((prev) => {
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
            ...(resume.content.customSections || []),
            { id: sectionId, title: titles.custom, content: "<ul><li>Sample — add a point here.</li></ul>" },
          ],
        });
      } else if (type === "profileSummary") {
        if (!resume.profileSummary) setResume((prev) => (prev ? { ...prev, profileSummary: "" } : prev));
      } else if (isEntrySection(type) && !(Array.isArray(content[type]) && (content[type] as unknown[]).length)) {
        const { content: next } = addEntry(content, type);
        updateContent({ [type]: next[type] } as Partial<Resume["content"]>);
      }
      setHasChanges(true);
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

  const handleShareLink = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      await ensureResumePersisted();
      // A fresh PDF so the link shows what is on screen now.
      await compileCurrentPdfFromPreview();
      const { url } = await resumeApi.createShareLink(resumeId);
      setShareUrl(url);
    } catch (error) {
      console.error("Share link failed:", error);
      showCanvasNotice("Couldn't create a share link. Try downloading once, then share again.");
    } finally {
      setSharing(false);
    }
  };

  const setEditorMode = (mode: "canvas" | "classic") => {
    setCanvasOn(mode === "canvas");
    setCanvasPanel(null);
    setCanvasFocus(null);
    finishMobileEdit();
    setViewMode("edit");
    try {
      window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, mode);
    } catch {
      /* private mode */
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
              : canvasPanel === "details"
                ? sections.find((s) => s.id === editingSectionId)?.title ?? "Details"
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
    todoCount: resume?.atsFeedback && editorTabs.ats ? (livePlaceholders.length > 0 ? 1 : 0) + (tryOnTemplate ? 0 : whatsLeftItems.length) : 0,
    hiddenPanels: editorTabs.hiddenPanels,
  };
  const formPanelOpen = canvasOn && (canvasPanel === "fix" || canvasPanel === "details" || canvasPanel === "design");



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

  /**
   * Sample text and "What's left for you" live in the ATS score panel (under the score), not
   * above the page. Before the first check there is no panel report, so they stay above the page.
   */
  const renderTodos = (inPanel: boolean) => (
    <>
      {livePlaceholders.length > 0 ? (
        <SampleTextNotice
          inPanel={inPanel}
          count={livePlaceholderIssues.length}
          examples={livePlaceholderIssues.map((i) => i.excerpt ?? "").filter(Boolean)}
          removing={removingSamples}
          compact={isMobile && !inPanel}
          onShow={showSampleText}
          onRemove={() => void removeSamplesNow()}
          onTellUs={aiOff ? undefined : () => setTellUsOpen(true)}
        />
      ) : null}
      {whatsLeftItems.length > 0 && !tryOnTemplate ? (
        <WhatsLeftCard
          inPanel={inPanel}
          items={whatsLeftItems}
          compact={isMobile && !inPanel}
          onFillSlot={(it, value) =>
            applyBuiltContent(fillSlot(resume.content, it.path, it.text, value), it.key, "Number added.")
          }
          onConfirmSkill={(skill, key) => {
            addSkillFromJob(skill);
            markWhatsLeftDone(key);
          }}
          onAddSuggestion={(it) =>
            applyBuiltContent(addBullet(resume.content, it.roleIndex, it.text), it.key, "Line added — edit it on the page to make it yours.")
          }
          onRemoveLine={(it) => applyBuiltContent(removeLine(resume.content, it.path, it.text), it.key, "Line removed. Undo brings it back.")}
          onEditContact={() => openCanvasPanel("details", "personalInfo")}
          onDismiss={(key) => markWhatsLeftDone(key, "dismissed")}
          onAddPeerSkills={(skills, key) => {
            for (const s of skills) addSkillFromJob(s);
            markWhatsLeftDone(key);
            showCanvasNotice(`Added ${skills.join(", ")} to Skills. The ATS panel shows where to prove ${skills.length > 1 ? "them" : "it"} in your work.`);
          }}
          onAddSkillLine={(it) =>
            applyBuiltContent(addLine(resume.content, it.section, it.index, it.text), it.key, `Added — your ${it.skill} now shows in your work.`)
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
  const todosInPanel = Boolean(resume?.atsFeedback) && editorTabs.ats;
  return (
    <div className={resumeEditorPage} suppressHydrationWarning>
      {/* Phones on the canvas get a pinned "Submit to Hackathon" bar at the bottom instead. */}
      {resumeReturnTo && !(isMobile && canvasOn && returnsToHackathon) ? (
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
            disabled={savingAndReturning || saving || autoSaving}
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
      {canvasOn && !todosInPanel && !(isMobile && canvasPanel) ? renderTodos(false) : null}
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
      {canvasOn ? (
        <>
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
                {autoSaving || saving ? (
                  <>
                    <Loader2 className="mr-1 h-3 w-3 shrink-0 animate-spin" />
                    Saving…
                  </>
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
            <IconTooltipButton
              onClick={() => {
                // Save pending edits first so they become part of the timeline.
                void ensureResumePersisted()
                  .catch((error) => console.error("Save before versions failed:", error))
                  .finally(() => setHistoryOpen(true));
              }}
              variant="ghost"
              label="Versions"
            >
              <History className="h-4 w-4" />
            </IconTooltipButton>
            <IconTooltipButton onClick={() => previewRef.current?.openPdfPreview()} variant="ghost" label="Preview">
              <Eye className="h-4 w-4" />
            </IconTooltipButton>
            <IconTooltipButton onClick={() => void handleShareLink()} variant="ghost" label="Share link" disabled={sharing}>
              {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
            </IconTooltipButton>
            {/* Less-used tools live under ⋯ (phones: the tour is in the setup checklist). */}
            <OverflowMenu
              label="More"
              className="hidden h-8 w-8 md:inline-flex"
              groups={[
                [
                  {
                    label: "Import resume data",
                    icon: <Upload className="h-4 w-4" />,
                    onSelect: () => setImportResumeOpen(true),
                    disabled: refreshingATS || autoSaving || saving || changingTemplate,
                  },
                  {
                    label: extensionSyncState === "syncing" ? "Syncing with Chrome…" : "Sync Resume with Chrome",
                    icon: <ChromeIcon className="h-4 w-4" />,
                    onSelect: () => void handleSyncResumeWithChrome(),
                    disabled: extensionSyncState === "syncing" || autoSaving || saving || changingTemplate,
                  },
                ],
                [{ label: "Take the tour", icon: <CircleHelp className="h-4 w-4" />, onSelect: () => guideRef.current?.startTour() }],
              ]}
            />
            <Button
              type="button"
              size="sm"
              onClick={() => setDownloadDialogOpen(true)}
              disabled={downloading}
              className={cn(appPrimaryButton, "h-8 shrink-0 px-2.5 md:px-3.5")}
            >
              {downloading ? <Loader2 className="h-4 w-4 animate-spin md:mr-1.5" /> : <Download className="h-4 w-4 md:mr-1.5" />}
              <span className="hidden md:inline">{downloading ? "Preparing…" : "Download"}</span>
            </Button>
          </div>
        </>
      ) : (
        <>
      {/* Top Header Bar */}
      <div className={resumeEditorToolbar}>
        <div className={cn(resumeEditorToolbarInner, "md:py-3", resumeEditorToolbarMobile)}>
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3 lg:gap-4">
            {/* Left Section: Back Button + Title + Save Status */}
            {isMobile ? (
              <div className="flex min-w-0 flex-1 items-start gap-1.5">
                <Link
                  href={backHref}
                  onClick={onBackClick}
                  className="shrink-0 pt-0.5"
                  aria-label={returnsToHackathon ? "Back to Hackathon" : "Back to resumes"}
                >
                  <Button variant="ghost" size="icon" className="h-8 w-8">
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                </Link>

                <div className="min-w-0 flex-1">
                  <ResumeEditorTitle
                    compact
                    value={resume.title}
                    onChange={(title) => {
                      setResume({ ...resume, title });
                      setHasChanges(true);
                    }}
                  />
                  <p className="mt-0.5 flex min-h-[0.875rem] min-w-0 items-center truncate text-[10px] text-muted-foreground">
                    {autoSaving ? (
                      <>
                        <Loader2 className="mr-1 h-2.5 w-2.5 shrink-0 animate-spin" />
                        Saving...
                      </>
                    ) : hasChanges ? (
                      "Unsaved"
                    ) : lastSaved ? (
                      `Saved ${new Date(lastSaved).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}`
                    ) : (
                      "\u00A0"
                    )}
                  </p>
                </div>

                <div className="ml-auto flex shrink-0 items-center gap-0.5 self-center">
                  {atsOff ? (
                    <span className="max-w-[12rem] text-[11px] leading-tight text-muted-foreground">ATS check: {NOT_IN_PLAN.toLowerCase()}</span>
                  ) : shownAtsScore === null ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleCheckATS}
                      disabled={refreshingATS || autoSaving || saving}
                      className="h-7 whitespace-nowrap px-2 text-[10px] font-semibold"
                    >
                      {refreshingATS ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        "Check ATS"
                      )}
                    </Button>
                  ) : (
                    <>
                      <div
                        className={cn(
                          resumeAtsScoreShell,
                          resumeAtsScoreTone(shownAtsScore),
                          "gap-0.5 px-1.5 py-0.5 text-[10px]",
                          atsScoreStale && "opacity-70",
                        )}
                        title={atsScoreStale ? "Score from your last full check — run again to update" : undefined}
                      >
                        <span className="font-bold tabular-nums">
                          {shownAtsScore}
                        </span>
                        <span className="opacity-70">/100</span>
                        {atsScoreStale ? <span className="font-medium opacity-80">· recheck</span> : null}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        onClick={handleCheckATS}
                        disabled={refreshingATS || autoSaving || saving}
                        aria-label={atsScoreStale ? "Run ATS check again to update score" : "Recheck ATS score"}
                      >
                        {refreshingATS ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ) : (
            <div className="flex min-w-0 flex-1 items-start gap-4">
              <Link
                href={backHref}
                onClick={onBackClick}
                className="shrink-0 pt-0.5"
                aria-label={returnsToHackathon ? "Back to Hackathon" : "Back to resumes"}
              >
                <Button variant="ghost" size="icon" className="flex-shrink-0">
                  <ArrowLeft className="w-5 h-5" />
                </Button>
              </Link>
              <div className="min-w-0 flex-1">
                <ResumeEditorTitle
                  value={resume.title}
                  onChange={(title) => {
                    setResume({ ...resume, title });
                    setHasChanges(true);
                  }}
                />
                <p className="mt-0.5 flex min-h-[1.1rem] items-center text-xs text-muted-foreground">
                  {autoSaving ? (
                    <>
                      <Loader2 className="mr-1 h-3 w-3 shrink-0 animate-spin" />
                      Auto-saving...
                    </>
                  ) : hasChanges ? (
                    "Unsaved changes"
                  ) : lastSaved ? (
                    `Saved at ${new Date(lastSaved).toLocaleTimeString()}`
                  ) : (
                    "\u00A0"
                  )}
                </p>
              </div>
            </div>
            )}

            {/* Middle Section: ATS Score — desktop toolbar */}
            <div className="hidden shrink-0 items-center justify-center md:flex">
              {atsOff ? (
                    <span className="max-w-[12rem] text-[11px] leading-tight text-muted-foreground">ATS check: {NOT_IN_PLAN.toLowerCase()}</span>
                  ) : shownAtsScore === null ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCheckATS}
                  disabled={refreshingATS || autoSaving || saving}
                  className="h-9 whitespace-nowrap px-4 text-sm font-semibold"
                >
                  {refreshingATS ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Checking ATS…
                    </>
                  ) : (
                    "Check ATS Score"
                  )}
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <div
                    className={cn(
                      resumeAtsScoreShell,
                      resumeAtsScoreTone(shownAtsScore),
                      atsScoreStale && "opacity-70",
                    )}
                    title={atsScoreStale ? "Score from your last full check — run again to update" : undefined}
                  >
                    <span className="whitespace-nowrap">ATS Score:</span>
                    <span className="text-xl font-bold">{shownAtsScore}</span>
                    <span className="text-xs opacity-70">/100</span>
                    {atsScoreStale ? (
                      <span className="text-xs font-medium opacity-80">Needs recheck</span>
                    ) : null}
                  </div>
                  <IconTooltipButton
                    onClick={handleCheckATS}
                    variant="outline"
                    label={
                      refreshingATS
                        ? "Rechecking ATS…"
                        : atsScoreStale
                          ? "Run ATS check again to update score"
                          : "Recheck ATS score"
                    }
                    disabled={refreshingATS || autoSaving || saving}
                  >
                    {refreshingATS ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                  </IconTooltipButton>
                </div>
              )}
            </div>

            {/* Right Section: Action Buttons — desktop only */}
            <div className="hidden w-full shrink-0 items-center justify-start gap-2 lg:ml-auto lg:flex lg:w-auto lg:justify-end">
              <div className="flex w-full items-center justify-start gap-1.5 sm:w-auto">
                <IconTooltipButton
                  onClick={handleUndo}
                  variant="outline"
                  label="Undo (Ctrl+Z)"
                  disabled={!editorHistory.canUndo || autoSaving || saving}
                >
                  <Undo2 className="h-4 w-4" />
                </IconTooltipButton>
                <IconTooltipButton
                  onClick={handleRedo}
                  variant="outline"
                  label="Redo (Ctrl+Shift+Z)"
                  disabled={!editorHistory.canRedo || autoSaving || saving}
                >
                  <Redo2 className="h-4 w-4" />
                </IconTooltipButton>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setEditorMode("canvas")}
                  className="h-9 whitespace-nowrap border-primary/40 text-primary hover:bg-primary/5"
                >
                  Edit on page
                </Button>
                <IconTooltipButton
                  onClick={() => setImportResumeOpen(true)}
                  variant="outline"
                  label="Import resume data"
                  disabled={
                    refreshingATS || autoSaving || saving || changingTemplate
                  }
                >
                  <Upload className="h-4 w-4" />
                </IconTooltipButton>
                {!aiOff && (
                  <IconTooltipButton
                    onClick={() => setMatchJobOpen(true)}
                    variant="outline"
                    label={
                      matchingJob
                        ? "Tailoring to job…"
                        : "Match with job description"
                    }
                    disabled={
                      refreshingATS ||
                      autoSaving ||
                      saving ||
                      changingTemplate ||
                      matchingJob
                    }
                  >
                    {matchingJob ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Target className="h-4 w-4" />
                    )}
                  </IconTooltipButton>
                )}
                <IconTooltipButton
                  onClick={() => void handleSyncResumeWithChrome()}
                  variant="outline"
                  label={
                    extensionSyncState === "syncing"
                      ? "Syncing with Chrome…"
                      : "Sync Resume with Chrome"
                  }
                  disabled={
                    extensionSyncState === "syncing" ||
                    autoSaving ||
                    saving ||
                    changingTemplate
                  }
                >
                  {extensionSyncState === "syncing" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ChromeIcon className="h-4 w-4" />
                  )}
                </IconTooltipButton>
                <IconTooltipButton
                  onClick={() => setRearrangeSectionsOpen(true)}
                  variant="outline"
                  label="Rearrange sections"
                  disabled={
                    refreshingATS ||
                    autoSaving ||
                    saving ||
                    changingTemplate ||
                    !layout ||
                    sections.length === 0
                  }
                >
                  <LayoutGrid className="h-4 w-4" />
                </IconTooltipButton>
                <IconTooltipButton
                  onClick={() => setChangeTemplateOpen(true)}
                  variant="outline"
                  label={changingTemplate ? "Applying template…" : "Change template"}
                  disabled={changingTemplate}
                >
                  {changingTemplate ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Palette className="h-4 w-4" />
                  )}
                </IconTooltipButton>
                <IconTooltipButton
                  onClick={handleSave}
                  disabled={saving || !hasChanges || autoSaving}
                  label={
                    saving ? "Saving…" : hasChanges ? "Save now" : "Saved"
                  }
                  className={resumeSaveButton}
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : hasChanges ? (
                    <Save className="h-4 w-4" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                </IconTooltipButton>
                <IconTooltipButton
                  onClick={handleDownload}
                  disabled={downloading}
                  variant="outline"
                  label={downloading ? "Generating PDF…" : "Download PDF"}
                >
                  {downloading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                </IconTooltipButton>
              </div>
            </div>
          </div>
        </div>
      </div>

      {isMobile ? (
        <button
          type="button"
          onClick={() => setEditorMode("canvas")}
          className="border-b border-primary/20 bg-primary/5 px-4 py-2 text-left text-xs font-semibold text-primary"
        >
          New: edit your resume right on the page →
        </button>
      ) : null}
      {isMobile && resume ? (
        <ResumeEditorMobileChrome
          sectionPickerOpen={sectionPickerOpen}
          onSectionPickerOpenChange={(open) => {
            if (open) {
              openSectionPicker();
            } else {
              handleMobilePickerDone();
            }
          }}
          sections={visibleSectionsForPicker.map((s) => ({
            id: s.id,
            title: s.title,
            type: s.type,
          }))}
          onPickSection={handleMobilePickSection}
          onPickLayout={handleMobilePickLayout}
          onPickAddSections={handleMobilePickAddSections}
          onOpenSections={openSectionPicker}
          onPickerDone={handleMobilePickerDone}
          viewMode={viewMode}
          onViewModeChange={(mode) => {
            setViewMode(mode);
            if (mode === "ats") {
              finishMobileEdit();
            }
          }}
          canUndo={editorHistory.canUndo}
          onUndo={handleUndo}
          canRedo={editorHistory.canRedo}
          onRedo={handleRedo}
          onImport={() => setImportResumeOpen(true)}
          onMatchJobDescription={() => (aiOff ? showCanvasNotice(featureOffMessage("aiWriter")) : setMatchJobOpen(true))}
          matchingJob={matchingJob}
          onRearrange={() => setRearrangeSectionsOpen(true)}
          rearrangeDisabled={!layout || sections.length === 0}
          onChangeTemplate={() => setChangeTemplateOpen(true)}
          changingTemplate={changingTemplate}
          onSave={handleSave}
          saving={saving}
          hasChanges={hasChanges}
          autoSaving={autoSaving}
          onDownload={handleDownload}
          downloading={downloading}
          onSyncChrome={() => void handleSyncResumeWithChrome()}
          chromeSyncing={extensionSyncState === "syncing"}
          refreshingATS={refreshingATS}
          actionsDisabled={autoSaving || saving}
        />
      ) : null}

        </>
      )}
      {/* Main Content: mobile = live preview canvas; md+ = side-by-side */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        {canvasOn && !isMobile ? <StudioSidebar {...studioProps} /> : null}
        {isMobile && showMobileEditPanel ? (
          <div className={resumeEditorMobileOverlay} aria-hidden />
        ) : null}
        {isMobile && canvasOn && canvasPanel && !tryOnTemplate && !peekActive ? (
          <button type="button" aria-label="Close panel" className="fixed inset-0 z-[59] bg-black/30" onClick={closeCanvasPanel} />
        ) : null}
        {/* Edit panel — centered popup on mobile when editing; a docked side panel on the canvas */}
        <div
          className={cn(
            canvasOn
              ? formPanelOpen && !peekActive
                ? isMobile
                  ? "fixed inset-x-0 bottom-0 z-[60] flex max-h-[80dvh] min-h-0 flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card shadow-2xl"
                  : "resume-editor-fields flex min-h-0 w-[360px] shrink-0 flex-col overflow-hidden border-r border-border bg-card"
                : "hidden"
              : cn(
                  resumeEditorPanel,
                  isMobile && showMobileEditPanel && resumeEditorPanelMobileSheet,
                  isMobile && showMobileEditPanel && "overflow-hidden",
                  isMobile && !showMobileEditPanel && "hidden",
                ),
          )}
        >
          {canvasOn ? (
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
          ) : null}
          {!canvasOn && isMobile && mobileEditOpen && viewMode === "edit" ? (
            <ResumeEditorMobileEditBar
              title={mobileEditBarTitle}
              onDone={handleMobileDone}
            />
          ) : null}
          {!canvasOn && isMobile && viewMode === "ats" ? (
            <ResumeEditorMobileEditBar
              title="ATS Report"
              onDone={handleMobileDone}
            />
          ) : null}
          <div
            className={cn(
              ((isMobile && showMobileEditPanel) || canvasOn) &&
                "min-h-0 flex-1 overflow-y-auto overscroll-y-contain touch-pan-y",
            )}
          >
          {/* Toggle between Edit Resume and ATS Report */}
          <div className={cn(resumeEditorTabsRow, (isMobile || canvasOn) && "hidden")}>
            <div className="flex">
              <button
                onClick={() => setViewMode("edit")}
                className={cn(
                  resumeEditorTabBase,
                  viewMode === "edit"
                    ? resumeEditorTabActive
                    : resumeEditorTabInactive,
                )}
              >
                Edit Resume
              </button>
              <button
                onClick={() => setViewMode("ats")}
                className={cn(
                  resumeEditorTabBase,
                  viewMode === "ats"
                    ? resumeEditorTabActive
                    : resumeEditorTabInactive,
                )}
              >
                ATS Report
              </button>
            </div>
          </div>

          {canvasOn && viewMode === "ats" && resume.atsFeedback ? (
            <ResumeFeatureGate feature="atsCheck" className="m-4">
              <FixMistakesPanel
                top={renderTodos(true)}
                liveText={resumeRawText}
                reportText={reportPageText.current.text}
                livePlaceholders={livePlaceholderIssues}
                onUndo={handleUndo}
                onApplyRewrite={(item, text, previous) => {
                  const at = applySuggestionInEditor({
                    original: previous?.text ?? (item.quote || item.issue.excerpt || ""),
                    improved: text,
                    at: previous?.at ?? null,
                    // The 2nd card for a sentence that repeats (same bullet in two jobs) is about the 2nd copy.
                    occurrence: Number(/#(\d+)(?:~next)?$/.exec(item.id)?.[1] ?? 1),
                  });
                  if (!at) showCanvasNotice("Couldn't find that line on your resume — it may have changed. Edit it on the page instead.");
                  else recordFixedLine(item.check, item.issue, text);
                  return at;
                }}
                onDone={setFindingAside}
                lineOf={(quote) => (resumeRef.current ? lineContaining(resumeRef.current, quote) : null)}
                roleOf={(quote) => (resumeRef.current ? roleForQuote(resumeRef.current.content, quote) : null)}
                onAddRoleLine={aiOff ? undefined : (role, text) => {
                  const base = resumeRef.current;
                  if (!base) return false;
                  const next = addLine(base.content, role.section, role.index, text);
                  const list = (next as Record<string, unknown>)[role.section];
                  if (list === (base.content as Record<string, unknown>)[role.section]) return false;
                  updateContent({ [role.section]: list } as Partial<Resume["content"]>);
                  flashAppliedChange({ path: `${role.section}.${role.index}.description`, index: role.lines.length }, text);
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
                  const ok = handleApplyAtsIssueFix(item.quote || item.issue.excerpt || "", improved);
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
            resume.atsFeedback && !atsOff ? (
              <div className="min-w-0 bg-card p-3 sm:p-4">
                {showImprovedBanner && (
                  <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 break-words dark:border-green-900/40 dark:bg-green-950/25 dark:text-green-200">
                    Resume improved from ATS feedback. Issues addressed by AI
                    are hidden here; re-run ATS check anytime to see a fresh
                    full report.
                  </div>
                )}
                  <ATSReportView
                  key={`${resume.atsScore ?? 0}-${resume.jobMatchScore ?? "none"}-${isATSReportV3(resume.atsFeedback) ? resume.atsFeedback.issueCount : 0}-${resume.atsImprovementMeta?.improvedAt ?? "fresh"}`}
                  feedback={atsReportV3 ?? resume.atsFeedback}
                  jobMatchScore={resume.jobMatchScore}
                  resumeId={resume.resumeId}
                  embedded
                  enableIssueMagic
                  onApplyIssueFix={handleApplyAtsIssueFix}
                  onIgnoreIssue={handleIgnoreATSIssue}
                  suppressedCheckIds={
                    showImprovedBanner
                      ? resume.atsImprovementMeta?.suppressedCheckIds
                      : undefined
                  }
                  onRunJobMatch={handleRunJobMatch}
                  jobMatchRunning={refreshingATS}
                  initialJobDescription={
                    resume.atsScoringContext?.lastJobDescription
                  }
                />
              </div>
            ) : (
              <div className="p-6 text-center text-muted-foreground">
                {atsOff ? (
                  <ResumeFeatureOffNotice feature="atsCheck" className="text-left" />
                ) : canvasOn ? (
                  refreshingATS ? (
                    <p className="flex items-center justify-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Checking your resume…
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <p>Get a grade and a list of fixes for this resume.</p>
                      <Button type="button" size="sm" onClick={handleCheckATS} disabled={autoSaving || saving}>
                        Check my resume
                      </Button>
                    </div>
                  )
                ) : (
                  <p>
                    No ATS feedback yet. Click <strong>Check ATS Score</strong> in
                    the header to run a score and report.
                  </p>
                )}
              </div>
            )
          ) : (
            <div
              className={cn(
                resumeEditorFormArea,
                isMobile && mobileEditOpen && "pb-10",
              )}
            >
              {/* Layout & typography — above all sections. On the canvas it's the Style panel. */}
              {canvasOn && editingLayout && layout && effectiveTypography && template ? (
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
              ) : (!focusedForm || editingLayout) && layout && (
              <Card className={resumeSectionCardClass(false, false)}>
                <div className={resumeSectionHeader}>
                  <p className="text-sm font-semibold text-foreground">
                    Layout &amp; typography
                  </p>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6"
                    onClick={() => setLayoutExpanded(!layoutExpanded)}
                  >
                    {layoutExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </Button>
                </div>
                {layoutExpanded && (
                  <CardContent className={resumeSectionContent}>
                    {layout.type === "double" && (
                      <div className="space-y-2 border-b border-border/60 pb-3">
                        <Label className="text-xs text-muted-foreground">
                          Column widths
                        </Label>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 space-y-1">
                            <Label className="block text-xs text-muted-foreground">
                              Left: {layout.columnWidths.left}%
                            </Label>
                            <div className="flex items-center gap-1">
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => {
                                  if (layout.columnWidths.left > 10) {
                                    const newLeft =
                                      layout.columnWidths.left - 5;
                                    setLayout({
                                      ...layout,
                                      columnWidths: {
                                        left: newLeft,
                                        right: 100 - newLeft,
                                      },
                                    });
                                    setHasChanges(true);
                                  }
                                }}
                              >
                                -
                              </Button>
                              <Input
                                type="number"
                                min="10"
                                max="90"
                                value={layout.columnWidths.left}
                                onChange={(e) => {
                                  const value = Math.max(
                                    10,
                                    Math.min(90, Number(e.target.value)),
                                  );
                                  setLayout({
                                    ...layout,
                                    columnWidths: {
                                      left: value,
                                      right: 100 - value,
                                    },
                                  });
                                  setHasChanges(true);
                                }}
                                className="h-7 w-[4.25rem] shrink-0 !h-7 !px-1.5 text-center text-xs tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                              />
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => {
                                  if (layout.columnWidths.left < 90) {
                                    const newLeft =
                                      layout.columnWidths.left + 5;
                                    setLayout({
                                      ...layout,
                                      columnWidths: {
                                        left: newLeft,
                                        right: 100 - newLeft,
                                      },
                                    });
                                    setHasChanges(true);
                                  }
                                }}
                              >
                                +
                              </Button>
                            </div>
                          </div>
                          <div className="flex-1 space-y-1">
                            <Label className="block text-xs text-muted-foreground">
                              Right: {layout.columnWidths.right}%
                            </Label>
                            <div className="flex items-center gap-1">
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => {
                                  if (layout.columnWidths.right > 10) {
                                    const newRight =
                                      layout.columnWidths.right - 5;
                                    setLayout({
                                      ...layout,
                                      columnWidths: {
                                        left: 100 - newRight,
                                        right: newRight,
                                      },
                                    });
                                    setHasChanges(true);
                                  }
                                }}
                              >
                                -
                              </Button>
                              <Input
                                type="number"
                                min="10"
                                max="90"
                                value={layout.columnWidths.right}
                                onChange={(e) => {
                                  const value = Math.max(
                                    10,
                                    Math.min(90, Number(e.target.value)),
                                  );
                                  setLayout({
                                    ...layout,
                                    columnWidths: {
                                      left: 100 - value,
                                      right: value,
                                    },
                                  });
                                  setHasChanges(true);
                                }}
                                className="h-7 w-[4.25rem] shrink-0 !h-7 !px-1.5 text-center text-xs tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                              />
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => {
                                  if (layout.columnWidths.right < 90) {
                                    const newRight =
                                      layout.columnWidths.right + 5;
                                    setLayout({
                                      ...layout,
                                      columnWidths: {
                                        left: 100 - newRight,
                                        right: newRight,
                                      },
                                    });
                                    setHasChanges(true);
                                  }
                                }}
                              >
                                +
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <LayoutPaddingControls
                      padding={resolveLayoutPaddingMm(layout.padding)}
                      onChange={(padding) => {
                        setLayout({
                          ...layout,
                          padding,
                        });
                        setHasChanges(true);
                      }}
                    />

                    {effectiveTypography && (
                      <LayoutTypographyControls
                        typography={effectiveTypography}
                        fontFamilyOptions={fontFamilyOptions}
                        selectedFontFamily={selectedFontFamily}
                        onFontSizeChange={(key, value) => {
                          setLayout({
                            ...layout,
                            fontSize: {
                              ...layout.fontSize,
                              [key]: value,
                            },
                          });
                          setHasChanges(true);
                        }}
                        onFontFamilyChange={(value) => {
                          setLayout({
                            ...layout,
                            fontFamily: value,
                          });
                          setHasChanges(true);
                        }}
                        dateFormat={layout.dateFormat ?? "auto"}
                        onDateFormatChange={(value) => {
                          setLayout({ ...layout, dateFormat: value === "auto" ? undefined : value });
                          setHasChanges(true);
                        }}
                      />
                    )}
                  </CardContent>
                )}
              </Card>
              )}

              {/* Render sections in order from sections array */}
              {sections
                .filter((s) => s.visible)
                .filter((s) => {
                  if (!focusedForm || !mobileEditOpen || viewMode !== "edit") {
                    return true;
                  }
                  if (editingLayout || editingAddSections) return false;
                  return s.id === editingSectionId;
                })
                .map((section) => {
                  // Personal Information Section - Compact view with expandable edit
                  if (section.type === "personalInfo") {
                    const personalInfo =
                      resume.content.personalInfo ?? {
                        fullName: "",
                        email: "",
                        phone: "",
                        location: "",
                        linkedin: "",
                        github: "",
                        portfolio: "",
                      };

                    return (
                      <Card
                        key={section.id}
                        className={resumeSectionCardClass(
                          dragOverId === section.id &&
                          draggedSection !== section.id,
                          draggedSection === section.id,
                        )}
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                        style={{
                          opacity: draggedSection === section.id ? 0.5 : 1,
                        }}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          showDelete={false}
                        />

                        {section.expanded && (
                          <CardContent className={resumeSectionContent}>
                            {/* Profile Picture Upload */}
                            <div className="flex items-center gap-4">
                              <div className="flex-shrink-0 relative">
                                {personalInfo.profilePicture ? (
                                  <>
                                    <img
                                      src={personalInfo.profilePicture}
                                      alt="Profile"
                                      className="w-24 h-24 rounded-full object-cover border-2 border-border"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!resume) return;
                                        updateContent({
                                          personalInfo: {
                                            ...personalInfo,
                                            profilePicture: "",
                                          },
                                        });
                                        setProfilePictureFileName("");
                                        if (profilePictureInputRef.current) {
                                          profilePictureInputRef.current.value =
                                            "";
                                        }
                                      }}
                                      className="absolute -top-1 -right-1 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center hover:bg-red-600 transition-colors"
                                      title="Remove profile picture"
                                    >
                                      <X className="w-4 h-4" />
                                    </button>
                                  </>
                                ) : (
                                  <div className="w-24 h-24 rounded-full bg-muted flex items-center justify-center border-2 border-border">
                                    <span className="text-3xl">👤</span>
                                  </div>
                                )}
                              </div>
                              <div className="flex-1">
                                <Label className="text-xs mb-2 block">
                                  Profile Picture
                                </Label>
                                {!personalInfo.profilePicture && (
                                  <input
                                    ref={profilePictureInputRef}
                                    type="file"
                                    accept="image/*"
                                    onChange={async (e) => {
                                      const file = e.target.files?.[0];
                                      if (!file || !resume) return;

                                      // Store the filename
                                      setProfilePictureFileName(file.name);

                                      // Create a preview URL for the cropper
                                      const reader = new FileReader();
                                      reader.onload = (event) => {
                                        const imageUrl = event.target
                                          ?.result as string;
                                        setImageToCrop(imageUrl);
                                        setCropperOpen(true);
                                      };
                                      reader.readAsDataURL(file);
                                    }}
                                    className="text-xs"
                                  />
                                )}
                                {personalInfo.profilePicture && (
                                  <div className="flex items-center gap-2">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => {
                                        profilePictureInputRef.current?.click();
                                      }}
                                      className="text-xs"
                                    >
                                      Change
                                    </Button>
                                    <input
                                      ref={profilePictureInputRef}
                                      type="file"
                                      accept="image/*"
                                      onChange={async (e) => {
                                        const file = e.target.files?.[0];
                                        if (!file || !resume) return;

                                        // Store the filename
                                        setProfilePictureFileName(file.name);

                                        // Create a preview URL for the cropper
                                        const reader = new FileReader();
                                        reader.onload = (event) => {
                                          const imageUrl = event.target
                                            ?.result as string;
                                          setImageToCrop(imageUrl);
                                          setCropperOpen(true);
                                        };
                                        reader.readAsDataURL(file);
                                      }}
                                      className="hidden"
                                    />
                                  </div>
                                )}
                                {profilePictureFileName && (
                                  <p className="text-xs text-muted-foreground mt-1">
                                    {profilePictureFileName}
                                  </p>
                                )}
                                {!personalInfo.profilePicture && (
                                  <p className="text-xs text-muted-foreground mt-1">
                                    Upload a professional headshot (JPG, PNG)
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <Label htmlFor="fullName" className="text-xs">
                                  Full Name *
                                </Label>
                                <Input
                                  id="fullName"
                                  value={personalInfo.fullName || ""}
                                  onChange={(e) =>
                                    updateContent({
                                      personalInfo: {
                                        ...personalInfo,
                                        fullName: e.target.value,
                                      },
                                    })
                                  }
                                  className={RESUME_FIELD_INPUT_CLASS}
                                />
                              </div>
                              <div>
                                <Label htmlFor="portfolio" className="text-xs">
                                  Professional Title
                                </Label>
                                <Input
                                  id="portfolio"
                                  value={personalInfo.portfolio || ""}
                                  onChange={(e) =>
                                    updateContent({
                                      personalInfo: {
                                        ...personalInfo,
                                        portfolio: e.target.value,
                                      },
                                    })
                                  }
                                  className={RESUME_FIELD_INPUT_CLASS}
                                />
                              </div>
                              <div>
                                <Label
                                  htmlFor="yearsOfExperience"
                                  className="text-xs"
                                >
                                  Experience
                                </Label>
                                <Input
                                  id="yearsOfExperience"
                                  value={personalInfo.yearsOfExperience || ""}
                                  onChange={(e) =>
                                    updateContent({
                                      personalInfo: {
                                        ...personalInfo,
                                        yearsOfExperience: e.target.value,
                                      },
                                    })
                                  }
                                  className={RESUME_FIELD_INPUT_CLASS}
                                  placeholder="e.g., 5 years, 3+ years"
                                />
                              </div>
                              <div>
                                <Label htmlFor="email" className="text-xs">
                                  Email *
                                </Label>
                                <Input
                                  id="email"
                                  type="email"
                                  value={personalInfo.email || ""}
                                  onChange={(e) =>
                                    updateContent({
                                      personalInfo: {
                                        ...personalInfo,
                                        email: e.target.value,
                                      },
                                    })
                                  }
                                  className={RESUME_FIELD_INPUT_CLASS}
                                />
                              </div>
                              <div>
                                <Label htmlFor="phone" className="text-xs">
                                  Phone
                                </Label>
                                <Input
                                  id="phone"
                                  value={personalInfo.phone || ""}
                                  onChange={(e) =>
                                    updateContent({
                                      personalInfo: {
                                        ...personalInfo,
                                        phone: e.target.value,
                                      },
                                    })
                                  }
                                  className={RESUME_FIELD_INPUT_CLASS}
                                />
                              </div>
                              <div>
                                <Label htmlFor="location" className="text-xs">
                                  Location
                                </Label>
                                <Input
                                  id="location"
                                  value={personalInfo.location || ""}
                                  onChange={(e) =>
                                    updateContent({
                                      personalInfo: {
                                        ...personalInfo,
                                        location: e.target.value,
                                      },
                                    })
                                  }
                                  className={RESUME_FIELD_INPUT_CLASS}
                                />
                              </div>
                              <ContactLinkField
                                id="github"
                                label="GitHub"
                                url={personalInfo.github || ""}
                                text={personalInfo.githubLabel || ""}
                                urlPlaceholder="github.com/you"
                                textPlaceholder="Text on resume (optional), e.g. GitHub"
                                inputClassName={RESUME_FIELD_INPUT_CLASS}
                                onUrlChange={(value) => updateContent({ personalInfo: { ...personalInfo, github: value } })}
                                onTextChange={(value) => updateContent({ personalInfo: { ...personalInfo, githubLabel: value } })}
                              />
                              <ContactLinkField
                                id="linkedin"
                                label="LinkedIn"
                                url={personalInfo.linkedin || ""}
                                text={personalInfo.linkedinLabel || ""}
                                urlPlaceholder="linkedin.com/in/you"
                                textPlaceholder="Text on resume (optional), e.g. LinkedIn"
                                inputClassName={RESUME_FIELD_INPUT_CLASS}
                                onUrlChange={(value) => updateContent({ personalInfo: { ...personalInfo, linkedin: value } })}
                                onTextChange={(value) => updateContent({ personalInfo: { ...personalInfo, linkedinLabel: value } })}
                              />
                            </div>

                            {/* Additional Personal Information */}
                            <div className="pt-4 border-t">
                              <Label className="text-xs font-semibold mb-3 block">
                                Additional Personal Information
                              </Label>

                              {/* Show all additional fields - always visible */}
                              <div className="grid grid-cols-2 gap-4">
                                <div>
                                  <Label className="text-xs">
                                    Date of Birth
                                  </Label>
                                  <Input
                                    value={personalInfo.dateOfBirth || ""}
                                    onChange={(e) =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          dateOfBirth: e.target.value,
                                        },
                                      })
                                    }
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    type="date"
                                    placeholder="Select date"
                                  />
                                </div>
                                <div>
                                  <Label className="text-xs">Nationality</Label>
                                  <Input
                                    value={personalInfo.nationality || ""}
                                    onChange={(e) =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          nationality: e.target.value,
                                        },
                                      })
                                    }
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    placeholder="e.g., American, Indian"
                                  />
                                </div>
                                <div>
                                  <Label className="text-xs">
                                    Passport/ID Number (Legacy)
                                  </Label>
                                  <Input
                                    value={personalInfo.passport || ""}
                                    onChange={(e) =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          passport: e.target.value,
                                        },
                                      })
                                    }
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    placeholder="Passport or ID number"
                                  />
                                </div>
                                <div>
                                  <Label className="text-xs">
                                    Marital Status
                                  </Label>
                                  <Input
                                    value={personalInfo.maritalStatus || ""}
                                    onChange={(e) =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          maritalStatus: e.target.value,
                                        },
                                      })
                                    }
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    placeholder="e.g., Single, Married"
                                  />
                                </div>
                                <div>
                                  <Label className="text-xs">
                                    Military Service
                                  </Label>
                                  <Input
                                    value={personalInfo.militaryService || ""}
                                    onChange={(e) =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          militaryService: e.target.value,
                                        },
                                      })
                                    }
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    placeholder="Military service details"
                                  />
                                </div>
                                <div>
                                  <Label className="text-xs">
                                    Driving License
                                  </Label>
                                  <Input
                                    value={personalInfo.drivingLicense || ""}
                                    onChange={(e) =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          drivingLicense: e.target.value,
                                        },
                                      })
                                    }
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    placeholder="License number or class"
                                  />
                                </div>
                                <div>
                                  <Label className="text-xs">
                                    Gender/Pronoun
                                  </Label>
                                  <Input
                                    value={personalInfo.gender || ""}
                                    onChange={(e) =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          gender: e.target.value,
                                        },
                                      })
                                    }
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    placeholder="e.g., Male, Female, Non-binary"
                                  />
                                </div>
                                <div>
                                  <Label className="text-xs">Disability</Label>
                                  <Input
                                    value={personalInfo.disability || ""}
                                    onChange={(e) =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          disability: e.target.value,
                                        },
                                      })
                                    }
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    placeholder="Disability status (optional)"
                                  />
                                </div>
                                <div>
                                  <Label className="text-xs">Visa Status</Label>
                                  <Input
                                    value={personalInfo.visa || ""}
                                    onChange={(e) =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          visa: e.target.value,
                                        },
                                      })
                                    }
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    placeholder="e.g., Work Visa, Permanent Resident"
                                  />
                                </div>
                              </div>

                              {/* Passport Details Sub-section */}
                              <div className="pt-4 border-t mt-4">
                                <Label className="text-xs font-semibold mb-3 block">
                                  Passport Details
                                </Label>
                                <div className="grid grid-cols-2 gap-4">
                                  <div>
                                    <Label className="text-xs">
                                      Passport No.
                                    </Label>
                                    <Input
                                      value={personalInfo.passportNo || ""}
                                      onChange={(e) =>
                                        updateContent({
                                          personalInfo: {
                                            ...personalInfo,
                                            passportNo: e.target.value,
                                          },
                                        })
                                      }
                                      className={RESUME_FIELD_INPUT_CLASS}
                                      placeholder="e.g., V0305854"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">
                                      Place of Issue
                                    </Label>
                                    <Input
                                      value={
                                        personalInfo.passportPlaceOfIssue || ""
                                      }
                                      onChange={(e) =>
                                        updateContent({
                                          personalInfo: {
                                            ...personalInfo,
                                            passportPlaceOfIssue:
                                              e.target.value,
                                          },
                                        })
                                      }
                                      className={RESUME_FIELD_INPUT_CLASS}
                                      placeholder="e.g., Lucknow"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">
                                      Date of Issue
                                    </Label>
                                    <Input
                                      value={
                                        personalInfo.passportDateOfIssue || ""
                                      }
                                      onChange={(e) =>
                                        updateContent({
                                          personalInfo: {
                                            ...personalInfo,
                                            passportDateOfIssue: e.target.value,
                                          },
                                        })
                                      }
                                      className={RESUME_FIELD_INPUT_CLASS}
                                      type="date"
                                      placeholder="Select date"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">
                                      Date of Expiry
                                    </Label>
                                    <Input
                                      value={
                                        personalInfo.passportDateOfExpiry || ""
                                      }
                                      onChange={(e) =>
                                        updateContent({
                                          personalInfo: {
                                            ...personalInfo,
                                            passportDateOfExpiry:
                                              e.target.value,
                                          },
                                        })
                                      }
                                      className={RESUME_FIELD_INPUT_CLASS}
                                      type="date"
                                      placeholder="Select date"
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Additional Links */}
                            <div className="pt-4 border-t">
                              <Label className="text-xs font-semibold mb-2 block">
                                Links
                              </Label>
                              <div className="flex flex-wrap gap-2">
                                {!personalInfo.website && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    onClick={() =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          website: "",
                                        },
                                      })
                                    }
                                  >
                                    + Website
                                  </Button>
                                )}
                                {!personalInfo.medium && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    onClick={() =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          medium: "",
                                        },
                                      })
                                    }
                                  >
                                    + Medium
                                  </Button>
                                )}
                                {!personalInfo.orcid && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    onClick={() =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          orcid: "",
                                        },
                                      })
                                    }
                                  >
                                    + ORCID
                                  </Button>
                                )}
                                {!personalInfo.skype && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    onClick={() =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          skype: "",
                                        },
                                      })
                                    }
                                  >
                                    + Skype
                                  </Button>
                                )}
                                {!personalInfo.bluesky && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    onClick={() =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          bluesky: "",
                                        },
                                      })
                                    }
                                  >
                                    + Bluesky
                                  </Button>
                                )}
                                {!personalInfo.threads && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    onClick={() =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          threads: "",
                                        },
                                      })
                                    }
                                  >
                                    + Threads
                                  </Button>
                                )}
                                {!personalInfo.x && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className={RESUME_FIELD_INPUT_CLASS}
                                    onClick={() =>
                                      updateContent({
                                        personalInfo: {
                                          ...personalInfo,
                                          x: "",
                                        },
                                      })
                                    }
                                  >
                                    + X
                                  </Button>
                                )}
                              </div>

                              {/* Show link fields that have been added */}
                              <div className="mt-3 space-y-2">
                                {personalInfo.website !== undefined && (
                                  <ContactLinkField
                                    id="website"
                                    label="Website"
                                    url={personalInfo.website || ""}
                                    text={personalInfo.websiteLabel || ""}
                                    urlPlaceholder="yourname.dev"
                                    textPlaceholder="Text on resume (optional), e.g. Portfolio"
                                    inputClassName={RESUME_FIELD_INPUT_CLASS}
                                    onUrlChange={(value) => updateContent({ personalInfo: { ...personalInfo, website: value } })}
                                    onTextChange={(value) => updateContent({ personalInfo: { ...personalInfo, websiteLabel: value } })}
                                  />
                                )}
                                {personalInfo.medium !== undefined && (
                                  <div>
                                    <Label className="text-xs">Medium</Label>
                                    <Input
                                      value={personalInfo.medium || ""}
                                      onChange={(e) =>
                                        updateContent({
                                          personalInfo: {
                                            ...personalInfo,
                                            medium: e.target.value,
                                          },
                                        })
                                      }
                                      className={RESUME_FIELD_INPUT_CLASS}
                                    />
                                  </div>
                                )}
                                {personalInfo.orcid !== undefined && (
                                  <div>
                                    <Label className="text-xs">ORCID</Label>
                                    <Input
                                      value={personalInfo.orcid || ""}
                                      onChange={(e) =>
                                        updateContent({
                                          personalInfo: {
                                            ...personalInfo,
                                            orcid: e.target.value,
                                          },
                                        })
                                      }
                                      className={RESUME_FIELD_INPUT_CLASS}
                                    />
                                  </div>
                                )}
                                {personalInfo.skype !== undefined && (
                                  <div>
                                    <Label className="text-xs">Skype</Label>
                                    <Input
                                      value={personalInfo.skype || ""}
                                      onChange={(e) =>
                                        updateContent({
                                          personalInfo: {
                                            ...personalInfo,
                                            skype: e.target.value,
                                          },
                                        })
                                      }
                                      className={RESUME_FIELD_INPUT_CLASS}
                                    />
                                  </div>
                                )}
                                {personalInfo.bluesky !== undefined && (
                                  <div>
                                    <Label className="text-xs">Bluesky</Label>
                                    <Input
                                      value={personalInfo.bluesky || ""}
                                      onChange={(e) =>
                                        updateContent({
                                          personalInfo: {
                                            ...personalInfo,
                                            bluesky: e.target.value,
                                          },
                                        })
                                      }
                                      className={RESUME_FIELD_INPUT_CLASS}
                                    />
                                  </div>
                                )}
                                {personalInfo.threads !== undefined && (
                                  <div>
                                    <Label className="text-xs">Threads</Label>
                                    <Input
                                      value={personalInfo.threads || ""}
                                      onChange={(e) =>
                                        updateContent({
                                          personalInfo: {
                                            ...personalInfo,
                                            threads: e.target.value,
                                          },
                                        })
                                      }
                                      className={RESUME_FIELD_INPUT_CLASS}
                                    />
                                  </div>
                                )}
                                {personalInfo.x !== undefined && (
                                  <div>
                                    <Label className="text-xs">X</Label>
                                    <Input
                                      value={personalInfo.x || ""}
                                      onChange={(e) =>
                                        updateContent({
                                          personalInfo: {
                                            ...personalInfo,
                                            x: e.target.value,
                                          },
                                        })
                                      }
                                      className={RESUME_FIELD_INPUT_CLASS}
                                    />
                                  </div>
                                )}
                              </div>
                            </div>
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Profile Summary Section (separate from personalInfo)
                  if (section.type === "profileSummary") {
                    return (
                      <Card
                        key={section.id}
                        className={resumeSectionCardClass(
                          dragOverId === section.id &&
                          draggedSection !== section.id,
                          draggedSection === section.id,
                        )}
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                        style={{
                          opacity: draggedSection === section.id ? 0.5 : 1,
                        }}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className="p-4">
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            <Label htmlFor="profileSummary" className="text-xs">
                              Profile Summary
                            </Label>
                            <RichTextEditor
                              value={resume.profileSummary || ""}
                              onChange={(html) => {
                                setResume((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        profileSummary: html,
                                      }
                                    : null,
                                );
                                setHasChanges(true);
                              }}
                              placeholder="Write a brief professional summary that highlights your experience, skills, and career goals..."
                              className="mt-1"
                            />
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Experience Section
                  if (section.type === "experience") {
                    return (
                      <Card
                        key={section.id}
                        className={resumeSectionCardClass(
                          dragOverId === section.id &&
                          draggedSection !== section.id,
                          draggedSection === section.id,
                        )}
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                        style={{
                          opacity: draggedSection === section.id ? 0.5 : 1,
                        }}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className={resumeSectionContent}>
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            <ExperienceEntriesEditor
                              experience={resume.content.experience}
                              applyNonce={applyNonce}
                              onChange={(experience) =>
                                updateContent({ experience })
                              }
                              onReorderStart={() => {
                                isDraggingRef.current = true;
                                recordImmediateHistory();
                              }}
                              onReorderEnd={() => {
                                isDraggingRef.current = false;
                                setHasChanges(true);
                              }}
                            />
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Education Section
                  if (section.type === "education") {
                    return (
                      <Card
                        key={section.id}
                        className={resumeSectionCardClass(
                          dragOverId === section.id &&
                          draggedSection !== section.id,
                          draggedSection === section.id,
                        )}
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                        style={{
                          opacity: draggedSection === section.id ? 0.5 : 1,
                        }}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className={resumeSectionContent}>
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            {resume.content.education.map((edu, index) => (
                              <div
                                key={edu.id || index}
                                className={resumeEntryCard}
                              >
                                <div className="grid grid-cols-2 gap-3">
                                  <div>
                                    <Label className="text-xs">Degree *</Label>
                                    <Input
                                      value={edu.degree}
                                      onChange={(e) => {
                                        const updated = [
                                          ...resume.content.education,
                                        ];
                                        updated[index] = {
                                          ...edu,
                                          degree: e.target.value,
                                        };
                                        updateContent({ education: updated });
                                      }}
                                      className={RESUME_FIELD_INPUT_CLASS}
                                      placeholder="e.g. Bachelor of Technology (B.Tech.)"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">
                                      Field of study
                                    </Label>
                                    <Input
                                      value={edu.field || ""}
                                      onChange={(e) => {
                                        const updated = [
                                          ...resume.content.education,
                                        ];
                                        updated[index] = {
                                          ...edu,
                                          field: e.target.value,
                                        };
                                        updateContent({ education: updated });
                                      }}
                                      className={RESUME_FIELD_INPUT_CLASS}
                                      placeholder="e.g. CSE"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">CGPA</Label>
                                    <Input
                                      value={edu.gpa || ""}
                                      onChange={(e) => {
                                        const updated = [
                                          ...resume.content.education,
                                        ];
                                        updated[index] = {
                                          ...edu,
                                          gpa: e.target.value,
                                        };
                                        updateContent({ education: updated });
                                      }}
                                      className={RESUME_FIELD_INPUT_CLASS}
                                      placeholder="e.g. 8.5/10 or 3.6/4.0"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">
                                      Percentage
                                    </Label>
                                    <Input
                                      value={edu.percentage || ""}
                                      onChange={(e) => {
                                        const updated = [
                                          ...resume.content.education,
                                        ];
                                        updated[index] = {
                                          ...edu,
                                          percentage: e.target.value,
                                        };
                                        updateContent({ education: updated });
                                      }}
                                      className={RESUME_FIELD_INPUT_CLASS}
                                      placeholder="e.g. 85% or 8.5/10"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">
                                      Institution *
                                    </Label>
                                    <Input
                                      value={edu.institution}
                                      onChange={(e) => {
                                        const updated = [
                                          ...resume.content.education,
                                        ];
                                        updated[index] = {
                                          ...edu,
                                          institution: e.target.value,
                                        };
                                        updateContent({ education: updated });
                                      }}
                                      className={RESUME_FIELD_INPUT_CLASS}
                                    />
                                  </div>
                                  <div className="col-span-2">
                                    <Label className="text-xs">
                                      Institution address
                                    </Label>
                                    <Input
                                      value={edu.location || ""}
                                      onChange={(e) => {
                                        const updated = [
                                          ...resume.content.education,
                                        ];
                                        updated[index] = {
                                          ...edu,
                                          location: e.target.value,
                                        };
                                        updateContent({ education: updated });
                                      }}
                                      className={RESUME_FIELD_INPUT_CLASS}
                                      placeholder="e.g. City, State / Country"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">
                                      Start Date
                                    </Label>
                                    <Input
                                      value={edu.startDate}
                                      onChange={(e) => {
                                        const updated = [
                                          ...resume.content.education,
                                        ];
                                        updated[index] = {
                                          ...edu,
                                          startDate: e.target.value,
                                        };
                                        updateContent({ education: updated });
                                      }}
                                      className={RESUME_FIELD_INPUT_CLASS}
                                      placeholder="MM/YYYY"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">End Date</Label>
                                    <Input
                                      value={edu.endDate || ""}
                                      onChange={(e) => {
                                        const updated = [
                                          ...resume.content.education,
                                        ];
                                        updated[index] = {
                                          ...edu,
                                          endDate: e.target.value,
                                        };
                                        updateContent({ education: updated });
                                      }}
                                      className={RESUME_FIELD_INPUT_CLASS}
                                      placeholder="MM/YYYY"
                                    />
                                  </div>
                                </div>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    const updated =
                                      resume.content.education.filter(
                                        (_, i) => i !== index,
                                      );
                                    updateContent({ education: updated });
                                  }}
                                  className="w-full border-red-300 text-red-700 hover:bg-red-950/30"
                                >
                                  <Trash2 className="w-4 h-4 mr-2" />
                                  Remove
                                </Button>
                              </div>
                            ))}
                            <Button
                              size="sm"
                              onClick={() => {
                                const nanoid = () =>
                                  Math.random().toString(36).substring(2, 9);
                                updateContent({
                                  education: [
                                    ...resume.content.education,
                                    {
                                      id: nanoid(),
                                      institution: "",
                                      degree: "",
                                      field: "",
                                      startDate: "",
                                      gpa: "",
                                      location: "",
                                      percentage: "",
                                    },
                                  ],
                                });
                              }}
                              className={resumePrimaryCta}
                            >
                              <Plus className="w-4 h-4 mr-2" />
                              Add Education
                            </Button>
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Skills Section
                  if (section.type === "skills") {
                    // Check if it's Executive template (uses new structure with items array)
                    const isExecutiveTemplate =
                      resume.templateId === "executive";

                    // Get skills based on structure
                    let skillsData: any = null;
                    if (isExecutiveTemplate) {
                      // For Executive: Get from sections array or initialize
                      const skillsSection = (
                        resume.content as any
                      ).sections?.find((s: any) => s.type === "skills");
                      skillsData = skillsSection?.items || [];
                    } else {
                      // For other templates: Get from new single skills field (with backward compatibility)
                      const skillsField = resume.content.skills;
                      if (typeof skillsField === "string") {
                        skillsData = skillsField;
                      } else if (Array.isArray(skillsField)) {
                        skillsData = skillsField.join(", ");
                      } else if (
                        typeof skillsField === "object" &&
                        skillsField !== null
                      ) {
                        // Old structure: backward compatibility - merge technical and soft
                        const oldSkills = skillsField as any;
                        const technicalSkills = oldSkills.technical;
                        const softSkills = oldSkills.soft;
                        const combined: string[] = [];

                        if (technicalSkills) {
                          if (Array.isArray(technicalSkills)) {
                            combined.push(...technicalSkills);
                          } else if (typeof technicalSkills === "string") {
                            combined.push(technicalSkills);
                          }
                        }

                        if (softSkills) {
                          if (Array.isArray(softSkills)) {
                            combined.push(...softSkills);
                          } else if (typeof softSkills === "string") {
                            combined.push(softSkills);
                          }
                        }

                        skillsData = combined.join(", ");
                      } else {
                        skillsData = "";
                      }
                    }

                    return (
                      <Card
                        key={section.id}
                        className={resumeSectionCardClass(
                          dragOverId === section.id &&
                          draggedSection !== section.id,
                          draggedSection === section.id,
                        )}
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                        style={{
                          opacity: draggedSection === section.id ? 0.5 : 1,
                        }}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className={resumeSectionContent}>
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            {isExecutiveTemplate ? (
                              // Executive Template: Skill items with ratings
                              <ExecutiveSkills
                                skills={skillsData}
                                onChange={(updatedSkills) => {
                                  // Update or create sections array
                                  const currentContent = resume.content as any;
                                  const sections =
                                    currentContent.sections || [];
                                  const skillsSectionIndex = sections.findIndex(
                                    (s: any) => s.type === "skills",
                                  );

                                  let updatedSections;
                                  if (skillsSectionIndex >= 0) {
                                    // Update existing section
                                    updatedSections = [...sections];
                                    updatedSections[skillsSectionIndex] = {
                                      ...updatedSections[skillsSectionIndex],
                                      items: updatedSkills,
                                    };
                                  } else {
                                    // Create new section
                                    updatedSections = [
                                      ...sections,
                                      {
                                        type: "skills",
                                        title: section.title,
                                        items: updatedSkills,
                                      },
                                    ];
                                  }

                                  updateContent({
                                    ...currentContent,
                                    sections: updatedSections,
                                  });
                                }}
                              />
                            ) : (
                              // Other Templates: Rich text editor
                              <div>
                                <RichTextEditor
                                  value={skillsData}
                                  onChange={(html) =>
                                    updateContent({
                                      skills: html, // New structure: single skills field
                                    })
                                  }
                                  placeholder="List your skills..."
                                  className="mt-1"
                                />
                              </div>
                            )}
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Projects Section
                  if (section.type === "projects") {
                    return (
                      <Card
                        key={section.id}
                        className={resumeSectionCardClass(
                          dragOverId === section.id &&
                          draggedSection !== section.id,
                          draggedSection === section.id,
                        )}
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                        style={{
                          opacity: draggedSection === section.id ? 0.5 : 1,
                        }}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className={resumeSectionContent}>
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            {(resume.content.projects || []).map(
                              (project, index) => (
                                <div
                                  key={`${project.id || index}-${applyNonce}`}
                                  className={resumeEntryCard}
                                >
                                  <div className="grid grid-cols-2 gap-3">
                                    <div>
                                      <Label className="text-xs">
                                        Project Title *
                                      </Label>
                                      <Input
                                        value={project.name}
                                        onChange={(e) => {
                                          const updated = [
                                            ...(resume.content.projects || []),
                                          ];
                                          updated[index] = {
                                            ...project,
                                            name: e.target.value,
                                          };
                                          updateContent({ projects: updated });
                                        }}
                                        onKeyDown={(e) => e.stopPropagation()}
                                        className={RESUME_FIELD_INPUT_CLASS}
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">
                                        Project Link
                                      </Label>
                                      <Input
                                        value={project.link || ""}
                                        onChange={(e) => {
                                          const updated = [
                                            ...(resume.content.projects || []),
                                          ];
                                          updated[index] = {
                                            ...project,
                                            link: e.target.value,
                                          };
                                          updateContent({ projects: updated });
                                        }}
                                        onKeyDown={(e) => e.stopPropagation()}
                                        className={RESUME_FIELD_INPUT_CLASS}
                                        placeholder="https://..."
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">
                                        Start Date
                                      </Label>
                                      <Input
                                        value={project.startDate || ""}
                                        onChange={(e) => {
                                          const updated = [
                                            ...(resume.content.projects || []),
                                          ];
                                          updated[index] = {
                                            ...project,
                                            startDate: e.target.value,
                                          };
                                          updateContent({ projects: updated });
                                        }}
                                        onKeyDown={(e) => e.stopPropagation()}
                                        className={RESUME_FIELD_INPUT_CLASS}
                                        placeholder="MM/YYYY"
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">
                                        End Date
                                      </Label>
                                      <Input
                                        value={project.endDate || ""}
                                        onChange={(e) => {
                                          const updated = [
                                            ...(resume.content.projects || []),
                                          ];
                                          updated[index] = {
                                            ...project,
                                            endDate: e.target.value,
                                          };
                                          updateContent({ projects: updated });
                                        }}
                                        onKeyDown={(e) => e.stopPropagation()}
                                        className={RESUME_FIELD_INPUT_CLASS}
                                        placeholder="MM/YYYY or Present"
                                      />
                                    </div>
                                  </div>
                                  <div>
                                    <Label className="text-xs">
                                      Description
                                    </Label>
                                    <RichTextEditor
                                      preferredContentType="list"
                                      value={descriptionToEditorHtml(
                                        project.description,
                                      )}
                                      onChange={(html) => {
                                        const updated = [
                                          ...(resume.content.projects || []),
                                        ];
                                        updated[index] = {
                                          ...project,
                                          description: html,
                                        };
                                        updateContent({ projects: updated });
                                      }}
                                      placeholder="Enter project description with formatting..."
                                      className="mt-1"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">
                                      Technologies (comma-separated)
                                    </Label>
                                    <Input
                                      value={
                                        typeof project.technologies === "string"
                                          ? project.technologies
                                          : (project.technologies || []).join(
                                              ", ",
                                            )
                                      }
                                      onChange={(e) => {
                                        const updated = [
                                          ...(resume.content.projects || []),
                                        ];
                                        updated[index] = {
                                          ...project,
                                          technologies: e.target.value,
                                        };
                                        updateContent({ projects: updated });
                                      }}
                                      onKeyDown={(e) => e.stopPropagation()}
                                      className={RESUME_FIELD_INPUT_CLASS}
                                      placeholder="React, Node.js..."
                                    />
                                  </div>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      const updated = (
                                        resume.content.projects || []
                                      ).filter((_, i) => i !== index);
                                      updateContent({ projects: updated });
                                    }}
                                    className="w-full border-red-300 text-red-700 hover:bg-red-950/30"
                                  >
                                    <Trash2 className="w-4 h-4 mr-2" />
                                    Remove Project
                                  </Button>
                                </div>
                              ),
                            )}
                            <Button
                              size="sm"
                              onClick={() => {
                                const nanoid = () =>
                                  Math.random().toString(36).substring(2, 9);
                                updateContent({
                                  projects: [
                                    ...(resume.content.projects || []),
                                    {
                                      id: nanoid(),
                                      name: "",
                                      link: "",
                                      startDate: "",
                                      endDate: "",
                                      description: "",
                                      technologies: "",
                                    },
                                  ],
                                });
                              }}
                              className={resumePrimaryCta}
                            >
                              <Plus className="w-4 h-4 mr-2" />
                              Add Project
                            </Button>
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Certificates Section
                  if (section.type === "certificates") {
                    return (
                      <Card
                        key={section.id}
                        className="border transition-all"
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className="p-4 space-y-3">
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            {(resume.content.certificates || []).map(
                              (cert, index) => {
                                const today = new Date()
                                  .toISOString()
                                  .slice(0, 7); // YYYY-MM format
                                return (
                                  <div
                                    key={cert.id}
                                    className="border p-3 rounded-md bg-muted/20"
                                  >
                                    <div className="space-y-3">
                                      <div>
                                        <Label className="text-xs">
                                          Certificate Title *
                                        </Label>
                                        <Input
                                          value={cert.title}
                                          onChange={(e) => {
                                            const updated = [
                                              ...(resume.content.certificates ||
                                                []),
                                            ];
                                            updated[index] = {
                                              ...cert,
                                              title: e.target.value,
                                            };
                                            setResume((prev) =>
                                              prev
                                                ? {
                                                    ...prev,
                                                    content: {
                                                      ...prev.content,
                                                      certificates: updated,
                                                    },
                                                  }
                                                : null,
                                            );
                                            setHasChanges(true);
                                          }}
                                          className={RESUME_FIELD_INPUT_CLASS}
                                          placeholder="AWS Certified Solutions Architect"
                                        />
                                      </div>
                                      <div>
                                        <Label className="text-xs">
                                          Issuer *
                                        </Label>
                                        <Input
                                          value={cert.issuer}
                                          onChange={(e) => {
                                            const updated = [
                                              ...(resume.content.certificates ||
                                                []),
                                            ];
                                            updated[index] = {
                                              ...cert,
                                              issuer: e.target.value,
                                            };
                                            setResume((prev) =>
                                              prev
                                                ? {
                                                    ...prev,
                                                    content: {
                                                      ...prev.content,
                                                      certificates: updated,
                                                    },
                                                  }
                                                : null,
                                            );
                                            setHasChanges(true);
                                          }}
                                          className={RESUME_FIELD_INPUT_CLASS}
                                          placeholder="Amazon Web Services"
                                        />
                                      </div>
                                      <div>
                                        <Label className="text-xs">
                                          Issue Date
                                        </Label>
                                        <Input
                                          value={cert.issueDate || ""}
                                          onChange={(e) => {
                                            const updated = [
                                              ...(resume.content.certificates ||
                                                []),
                                            ];
                                            updated[index] = {
                                              ...cert,
                                              issueDate: e.target.value,
                                            };
                                            setResume((prev) =>
                                              prev
                                                ? {
                                                    ...prev,
                                                    content: {
                                                      ...prev.content,
                                                      certificates: updated,
                                                    },
                                                  }
                                                : null,
                                            );
                                            setHasChanges(true);
                                          }}
                                          className={RESUME_FIELD_INPUT_CLASS}
                                          type="month"
                                          max={today}
                                        />
                                      </div>
                                      <div>
                                        <Label className="text-xs">
                                          Expiry Date (Optional)
                                        </Label>
                                        <Input
                                          value={cert.expiryDate || ""}
                                          onChange={(e) => {
                                            const updated = [
                                              ...(resume.content.certificates ||
                                                []),
                                            ];
                                            updated[index] = {
                                              ...cert,
                                              expiryDate: e.target.value,
                                            };
                                            setResume((prev) =>
                                              prev
                                                ? {
                                                    ...prev,
                                                    content: {
                                                      ...prev.content,
                                                      certificates: updated,
                                                    },
                                                  }
                                                : null,
                                            );
                                            setHasChanges(true);
                                          }}
                                          className={RESUME_FIELD_INPUT_CLASS}
                                          type="month"
                                        />
                                      </div>
                                      <div>
                                        <Label className="text-xs">
                                          Certificate ID (Optional)
                                        </Label>
                                        <Input
                                          value={cert.certificateId || ""}
                                          onChange={(e) => {
                                            const updated = [
                                              ...(resume.content.certificates ||
                                                []),
                                            ];
                                            updated[index] = {
                                              ...cert,
                                              certificateId: e.target.value,
                                            };
                                            setResume((prev) =>
                                              prev
                                                ? {
                                                    ...prev,
                                                    content: {
                                                      ...prev.content,
                                                      certificates: updated,
                                                    },
                                                  }
                                                : null,
                                            );
                                            setHasChanges(true);
                                          }}
                                          className={RESUME_FIELD_INPUT_CLASS}
                                          placeholder="e.g., AWS-ASA-123456"
                                        />
                                      </div>
                                      <div>
                                        <Label className="text-xs">
                                          Certificate Link (Optional)
                                        </Label>
                                        <Input
                                          value={cert.link || ""}
                                          onChange={(e) => {
                                            const updated = [
                                              ...(resume.content.certificates ||
                                                []),
                                            ];
                                            updated[index] = {
                                              ...cert,
                                              link: e.target.value,
                                            };
                                            setResume((prev) =>
                                              prev
                                                ? {
                                                    ...prev,
                                                    content: {
                                                      ...prev.content,
                                                      certificates: updated,
                                                    },
                                                  }
                                                : null,
                                            );
                                            setHasChanges(true);
                                          }}
                                          className={RESUME_FIELD_INPUT_CLASS}
                                          type="url"
                                          placeholder="https://..."
                                        />
                                      </div>
                                    </div>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => {
                                        setResume((prev) =>
                                          prev
                                            ? {
                                                ...prev,
                                                content: {
                                                  ...prev.content,
                                                  certificates:
                                                    prev.content.certificates?.filter(
                                                      (_, i) => i !== index,
                                                    ) || [],
                                                },
                                              }
                                            : null,
                                        );
                                        setHasChanges(true);
                                      }}
                                      className="w-full mt-3 border-red-300 text-red-700 hover:bg-red-950/30"
                                    >
                                      <Trash2 className="w-4 h-4 mr-2" />
                                      Remove
                                    </Button>
                                  </div>
                                );
                              },
                            )}
                            <Button
                              onClick={() => {
                                const nanoid = () =>
                                  Math.random().toString(36).substring(2, 9);
                                setResume((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        content: {
                                          ...prev.content,
                                          certificates: [
                                            ...(prev.content.certificates ||
                                              []),
                                            {
                                              id: nanoid(),
                                              title: "",
                                              issuer: "",
                                              issueDate: "",
                                              expiryDate: "",
                                              certificateId: "",
                                              link: "",
                                            },
                                          ],
                                        },
                                      }
                                    : null,
                                );
                                setHasChanges(true);
                              }}
                              className={resumePrimaryCta}
                            >
                              <Plus className="w-4 h-4 mr-2" />
                              Add Certificate
                            </Button>
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Interests Section
                  if (section.type === "interests") {
                    return (
                      <Card
                        key={section.id}
                        className="border"
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className="p-4">
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            <Label className="text-xs">Interests</Label>
                            <RichTextEditor
                              value={resume.content.interests || ""}
                              onChange={(html) => {
                                setResume((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        content: {
                                          ...prev.content,
                                          interests: html,
                                        },
                                      }
                                    : null,
                                );
                                setHasChanges(true);
                              }}
                              placeholder="List your interests..."
                              className="mt-1"
                            />
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Custom Section - with rich text editor
                  if (section.type === "custom") {
                    const customSectionData =
                      resume?.content.customSections?.find(
                        (cs: any) => cs.id === section.id,
                      );
                    const customContent = customSectionData?.content || "";

                    return (
                      <Card
                        key={section.id}
                        className={resumeSectionCardClass(
                          dragOverId === section.id &&
                          draggedSection !== section.id,
                          draggedSection === section.id,
                        )}
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className={resumeSectionContent}>
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            <RichTextEditor
                              key={`${section.id}-${
                                customContent.length > 0 ? "loaded" : "empty"
                              }`}
                              value={customContent}
                              onChange={(html) => {
                                if (!resume) return;
                                const currentCustomSections =
                                  resume.content.customSections || [];
                                const existingIndex =
                                  currentCustomSections.findIndex(
                                    (cs: any) => cs.id === section.id,
                                  );

                                let updatedCustomSections;
                                if (existingIndex >= 0) {
                                  updatedCustomSections = [
                                    ...currentCustomSections,
                                  ];
                                  updatedCustomSections[existingIndex] = {
                                    ...updatedCustomSections[existingIndex],
                                    content: html,
                                  };
                                } else {
                                  updatedCustomSections = [
                                    ...currentCustomSections,
                                    {
                                      id: section.id,
                                      title: section.title,
                                      content: html,
                                    },
                                  ];
                                }

                                updateContent({
                                  customSections: updatedCustomSections,
                                });
                              }}
                              placeholder="Add your custom content here..."
                              className="mt-1"
                            />
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Column Placeholder Section - for column alignment and even distribution
                  if (section.type === "spacer") {
                    return (
                      <Card
                        key={section.id}
                        className={resumeSectionCardClass(
                          dragOverId === section.id &&
                          draggedSection !== section.id,
                          draggedSection === section.id,
                        )}
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className="p-2">
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            <div className="text-xs text-muted-foreground text-center py-1">
                              <p>
                                Column Placeholder for column alignment (5px
                                margin)
                              </p>
                              <p className="text-xs text-muted-foreground/80 mt-1">
                                Use this to evenly distribute sections in
                                columns
                              </p>
                            </div>
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Declaration Section
                  if (section.type === "declaration") {
                    return (
                      <Card
                        key={section.id}
                        className="border"
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className="p-4">
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            <Label className="text-xs">Declaration</Label>
                            <RichTextEditor
                              value={resume.content.declaration || ""}
                              onChange={(html) => {
                                setResume((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        content: {
                                          ...prev.content,
                                          declaration: html,
                                        },
                                      }
                                    : null,
                                );
                                setHasChanges(true);
                              }}
                              placeholder="I hereby declare that..."
                              className="mt-1"
                            />
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Languages Section
                  if (section.type === "languages") {
                    return (
                      <Card
                        key={section.id}
                        className="border"
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className="p-4">
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            <LanguagesEditor
                              languages={
                                Array.isArray(resume.content.languages)
                                  ? resume.content.languages.map(
                                      (lang: any) => ({
                                        id:
                                          lang.id ||
                                          `lang-${Date.now()}-${Math.random()}`,
                                        name: lang.name || "",
                                        proficiency:
                                          typeof lang.proficiency === "number"
                                            ? lang.proficiency
                                            : typeof lang.level === "number"
                                              ? lang.level
                                              : undefined, // No default proficiency
                                      }),
                                    )
                                  : []
                              }
                              onChange={(updatedLanguages) => {
                                updateContent({ languages: updatedLanguages });
                              }}
                            />
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Awards Section
                  if (section.type === "awards") {
                    return (
                      <Card
                        key={section.id}
                        className="border"
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className="p-4 space-y-3">
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            {(resume.content.awards || []).map(
                              (award, index) => (
                                <div
                                  key={award.id}
                                  className="border p-3 rounded-md bg-muted/20"
                                >
                                  <div className="grid grid-cols-2 gap-3">
                                    <div className="col-span-2">
                                      <Label className="text-xs">
                                        Award Title *
                                      </Label>
                                      <Input
                                        value={award.title}
                                        onChange={(e) => {
                                          const updated = [
                                            ...(resume.content.awards || []),
                                          ];
                                          updated[index] = {
                                            ...award,
                                            title: e.target.value,
                                          };
                                          setResume((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  content: {
                                                    ...prev.content,
                                                    awards: updated,
                                                  },
                                                }
                                              : null,
                                          );
                                          setHasChanges(true);
                                        }}
                                        className={RESUME_FIELD_INPUT_CLASS}
                                        placeholder="Employee of the Year"
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">
                                        Issuer *
                                      </Label>
                                      <Input
                                        value={award.issuer}
                                        onChange={(e) => {
                                          const updated = [
                                            ...(resume.content.awards || []),
                                          ];
                                          updated[index] = {
                                            ...award,
                                            issuer: e.target.value,
                                          };
                                          setResume((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  content: {
                                                    ...prev.content,
                                                    awards: updated,
                                                  },
                                                }
                                              : null,
                                          );
                                          setHasChanges(true);
                                        }}
                                        className={RESUME_FIELD_INPUT_CLASS}
                                        placeholder="Company Name"
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">Date</Label>
                                      <Input
                                        value={award.date || ""}
                                        onChange={(e) => {
                                          const updated = [
                                            ...(resume.content.awards || []),
                                          ];
                                          updated[index] = {
                                            ...award,
                                            date: e.target.value,
                                          };
                                          setResume((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  content: {
                                                    ...prev.content,
                                                    awards: updated,
                                                  },
                                                }
                                              : null,
                                          );
                                          setHasChanges(true);
                                        }}
                                        className={RESUME_FIELD_INPUT_CLASS}
                                        type="month"
                                      />
                                    </div>
                                    <div className="col-span-2">
                                      <Label className="text-xs">
                                        Description (Optional)
                                      </Label>
                                      <RichTextEditor
                                        value={award.description || ""}
                                        onChange={(html) => {
                                          const updated = [
                                            ...(resume.content.awards || []),
                                          ];
                                          updated[index] = {
                                            ...award,
                                            description: html,
                                          };
                                          setResume((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  content: {
                                                    ...prev.content,
                                                    awards: updated,
                                                  },
                                                }
                                              : null,
                                          );
                                          setHasChanges(true);
                                        }}
                                        className="mt-1"
                                        placeholder="Brief description..."
                                      />
                                    </div>
                                  </div>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      setResume((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              content: {
                                                ...prev.content,
                                                awards:
                                                  prev.content.awards?.filter(
                                                    (_, i) => i !== index,
                                                  ) || [],
                                              },
                                            }
                                          : null,
                                      );
                                      setHasChanges(true);
                                    }}
                                    className="w-full mt-3 border-red-300 text-red-700 hover:bg-red-950/30"
                                  >
                                    <Trash2 className="w-4 h-4 mr-2" />
                                    Remove
                                  </Button>
                                </div>
                              ),
                            )}
                            <Button
                              onClick={() => {
                                const nanoid = () =>
                                  Math.random().toString(36).substring(2, 9);
                                setResume((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        content: {
                                          ...prev.content,
                                          awards: [
                                            ...(prev.content.awards || []),
                                            {
                                              id: nanoid(),
                                              title: "",
                                              issuer: "",
                                              date: "",
                                              description: "",
                                            },
                                          ],
                                        },
                                      }
                                    : null,
                                );
                                setHasChanges(true);
                              }}
                              className={resumePrimaryCta}
                            >
                              <Plus className="w-4 h-4 mr-2" />
                              Add Award
                            </Button>
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // References Section
                  if (section.type === "references") {
                    return (
                      <Card
                        key={section.id}
                        className="border"
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className="p-4 space-y-3">
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            {(resume.content.references || []).map(
                              (ref, index) => (
                                <div
                                  key={ref.id}
                                  className="border p-3 rounded-md bg-muted/20"
                                >
                                  <div className="grid grid-cols-2 gap-3">
                                    <div className="col-span-2">
                                      <Label className="text-xs">Name *</Label>
                                      <Input
                                        value={ref.name}
                                        onChange={(e) => {
                                          const updated = [
                                            ...(resume.content.references ||
                                              []),
                                          ];
                                          updated[index] = {
                                            ...ref,
                                            name: e.target.value,
                                          };
                                          setResume((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  content: {
                                                    ...prev.content,
                                                    references: updated,
                                                  },
                                                }
                                              : null,
                                          );
                                          setHasChanges(true);
                                        }}
                                        className={RESUME_FIELD_INPUT_CLASS}
                                        placeholder="John Smith"
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">
                                        Position *
                                      </Label>
                                      <Input
                                        value={ref.position}
                                        onChange={(e) => {
                                          const updated = [
                                            ...(resume.content.references ||
                                              []),
                                          ];
                                          updated[index] = {
                                            ...ref,
                                            position: e.target.value,
                                          };
                                          setResume((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  content: {
                                                    ...prev.content,
                                                    references: updated,
                                                  },
                                                }
                                              : null,
                                          );
                                          setHasChanges(true);
                                        }}
                                        className={RESUME_FIELD_INPUT_CLASS}
                                        placeholder="Engineering Manager"
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">
                                        Company *
                                      </Label>
                                      <Input
                                        value={ref.company}
                                        onChange={(e) => {
                                          const updated = [
                                            ...(resume.content.references ||
                                              []),
                                          ];
                                          updated[index] = {
                                            ...ref,
                                            company: e.target.value,
                                          };
                                          setResume((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  content: {
                                                    ...prev.content,
                                                    references: updated,
                                                  },
                                                }
                                              : null,
                                          );
                                          setHasChanges(true);
                                        }}
                                        className={RESUME_FIELD_INPUT_CLASS}
                                        placeholder="Company Name"
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">Email</Label>
                                      <Input
                                        value={ref.email || ""}
                                        onChange={(e) => {
                                          const updated = [
                                            ...(resume.content.references ||
                                              []),
                                          ];
                                          updated[index] = {
                                            ...ref,
                                            email: e.target.value,
                                          };
                                          setResume((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  content: {
                                                    ...prev.content,
                                                    references: updated,
                                                  },
                                                }
                                              : null,
                                          );
                                          setHasChanges(true);
                                        }}
                                        className={RESUME_FIELD_INPUT_CLASS}
                                        type="email"
                                        placeholder="email@example.com"
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">Phone</Label>
                                      <Input
                                        value={ref.phone || ""}
                                        onChange={(e) => {
                                          const updated = [
                                            ...(resume.content.references ||
                                              []),
                                          ];
                                          updated[index] = {
                                            ...ref,
                                            phone: e.target.value,
                                          };
                                          setResume((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  content: {
                                                    ...prev.content,
                                                    references: updated,
                                                  },
                                                }
                                              : null,
                                          );
                                          setHasChanges(true);
                                        }}
                                        className={RESUME_FIELD_INPUT_CLASS}
                                        type="tel"
                                        placeholder="+1 (555) 123-4567"
                                      />
                                    </div>
                                  </div>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      setResume((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              content: {
                                                ...prev.content,
                                                references:
                                                  prev.content.references?.filter(
                                                    (_, i) => i !== index,
                                                  ) || [],
                                              },
                                            }
                                          : null,
                                      );
                                      setHasChanges(true);
                                    }}
                                    className="w-full mt-3 border-red-300 text-red-700 hover:bg-red-950/30"
                                  >
                                    <Trash2 className="w-4 h-4 mr-2" />
                                    Remove
                                  </Button>
                                </div>
                              ),
                            )}
                            <Button
                              onClick={() => {
                                const nanoid = () =>
                                  Math.random().toString(36).substring(2, 9);
                                setResume((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        content: {
                                          ...prev.content,
                                          references: [
                                            ...(prev.content.references || []),
                                            {
                                              id: nanoid(),
                                              name: "",
                                              position: "",
                                              company: "",
                                              email: "",
                                              phone: "",
                                            },
                                          ],
                                        },
                                      }
                                    : null,
                                );
                                setHasChanges(true);
                              }}
                              className={resumePrimaryCta}
                            >
                              <Plus className="w-4 h-4 mr-2" />
                              Add Reference
                            </Button>
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Courses Section
                  if (section.type === "courses") {
                    return (
                      <Card
                        key={section.id}
                        className="border"
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className={resumeSectionContent}>
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            <Button
                              size="sm"
                              onClick={() => {
                                const nanoid = () =>
                                  Math.random().toString(36).substring(2, 9);
                                const newCourse = {
                                  id: nanoid(),
                                  name: "",
                                  institution: "",
                                  date: "",
                                  description: "",
                                };
                                updateContent({
                                  courses: [
                                    ...(resume.content.courses || []),
                                    newCourse,
                                  ],
                                });
                              }}
                            >
                              <Plus className="w-4 h-4 mr-2" />
                              Add Course
                            </Button>
                            {(resume.content.courses || []).map(
                              (course: any, index: number) => (
                                <div
                                  key={course.id}
                                  className="border rounded p-3 space-y-2"
                                >
                                  <div className="flex justify-between items-center">
                                    <h4 className="font-medium text-sm">
                                      Course {index + 1}
                                    </h4>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => {
                                        const updatedCourses =
                                          resume.content.courses?.filter(
                                            (c: any) => c.id !== course.id,
                                          );
                                        updateContent({
                                          courses: updatedCourses,
                                        });
                                      }}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </Button>
                                  </div>
                                  <div className="grid grid-cols-2 gap-2">
                                    <div>
                                      <Label className="text-xs">
                                        Course Name
                                      </Label>
                                      <Input
                                        value={course.name || ""}
                                        onChange={(e) => {
                                          const updatedCourses =
                                            resume.content.courses?.map(
                                              (c: any) =>
                                                c.id === course.id
                                                  ? {
                                                      ...c,
                                                      name: e.target.value,
                                                    }
                                                  : c,
                                            );
                                          updateContent({
                                            courses: updatedCourses,
                                          });
                                        }}
                                        placeholder="e.g., AWS Solutions Architect"
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">
                                        Institution
                                      </Label>
                                      <Input
                                        value={course.institution || ""}
                                        onChange={(e) => {
                                          const updatedCourses =
                                            resume.content.courses?.map(
                                              (c: any) =>
                                                c.id === course.id
                                                  ? {
                                                      ...c,
                                                      institution:
                                                        e.target.value,
                                                    }
                                                  : c,
                                            );
                                          updateContent({
                                            courses: updatedCourses,
                                          });
                                        }}
                                        placeholder="e.g., Amazon Web Services"
                                      />
                                    </div>
                                  </div>
                                  <div>
                                    <Label className="text-xs">Date</Label>
                                    <Input
                                      value={course.date || ""}
                                      onChange={(e) => {
                                        const updatedCourses =
                                          resume.content.courses?.map(
                                            (c: any) =>
                                              c.id === course.id
                                                ? { ...c, date: e.target.value }
                                                : c,
                                          );
                                        updateContent({
                                          courses: updatedCourses,
                                        });
                                      }}
                                      placeholder="e.g., 2023"
                                    />
                                  </div>
                                  <div>
                                    <Label className="text-xs">
                                      Description (Optional)
                                    </Label>
                                    <RichTextEditor
                                      value={course.description || ""}
                                      onChange={(html) => {
                                        const updatedCourses =
                                          resume.content.courses?.map(
                                            (c: any) =>
                                              c.id === course.id
                                                ? {
                                                    ...c,
                                                    description: html,
                                                  }
                                                : c,
                                          );
                                        updateContent({
                                          courses: updatedCourses,
                                        });
                                      }}
                                      placeholder="Brief description of the course..."
                                      className="mt-1"
                                    />
                                  </div>
                                </div>
                              ),
                            )}
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Organizations Section
                  if (section.type === "organisations") {
                    return (
                      <Card
                        key={section.id}
                        className="border"
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className={resumeSectionContent}>
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            <Button
                              size="sm"
                              onClick={() => {
                                const nanoid = () =>
                                  Math.random().toString(36).substring(2, 9);
                                const newOrganisation = {
                                  id: nanoid(),
                                  name: "",
                                  role: "",
                                  startDate: "",
                                  endDate: "",
                                  description: "",
                                };
                                updateContent({
                                  organisations: [
                                    ...(resume.content.organisations || []),
                                    newOrganisation,
                                  ],
                                });
                              }}
                            >
                              <Plus className="w-4 h-4 mr-2" />
                              Add Organisation
                            </Button>
                            {(resume.content.organisations || []).map(
                              (org: any, index: number) => (
                                <div
                                  key={org.id}
                                  className="border rounded p-3 space-y-2"
                                >
                                  <div className="flex justify-between items-center">
                                    <h4 className="font-medium text-sm">
                                      Organisation {index + 1}
                                    </h4>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => {
                                        const updatedOrganisations =
                                          resume.content.organisations?.filter(
                                            (o: any) => o.id !== org.id,
                                          );
                                        updateContent({
                                          organisations: updatedOrganisations,
                                        });
                                      }}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </Button>
                                  </div>
                                  <div className="grid grid-cols-2 gap-2">
                                    <div>
                                      <Label className="text-xs">
                                        Organisation Name
                                      </Label>
                                      <Input
                                        value={org.name || ""}
                                        onChange={(e) => {
                                          const updatedOrganisations =
                                            resume.content.organisations?.map(
                                              (o: any) =>
                                                o.id === org.id
                                                  ? {
                                                      ...o,
                                                      name: e.target.value,
                                                    }
                                                  : o,
                                            );
                                          updateContent({
                                            organisations: updatedOrganisations,
                                          });
                                        }}
                                        placeholder="e.g., IEEE Computer Society"
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">
                                        Role/Position
                                      </Label>
                                      <Input
                                        value={org.role || ""}
                                        onChange={(e) => {
                                          const updatedOrganisations =
                                            resume.content.organisations?.map(
                                              (o: any) =>
                                                o.id === org.id
                                                  ? {
                                                      ...o,
                                                      role: e.target.value,
                                                    }
                                                  : o,
                                            );
                                          updateContent({
                                            organisations: updatedOrganisations,
                                          });
                                        }}
                                        placeholder="e.g., Member, Volunteer"
                                      />
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-2 gap-2">
                                    <div>
                                      <Label className="text-xs">
                                        Start Date
                                      </Label>
                                      <Input
                                        value={org.startDate || ""}
                                        onChange={(e) => {
                                          const updatedOrganisations =
                                            resume.content.organisations?.map(
                                              (o: any) =>
                                                o.id === org.id
                                                  ? {
                                                      ...o,
                                                      startDate: e.target.value,
                                                    }
                                                  : o,
                                            );
                                          updateContent({
                                            organisations: updatedOrganisations,
                                          });
                                        }}
                                        placeholder="e.g., Jan 2020"
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">
                                        End Date
                                      </Label>
                                      <Input
                                        value={org.endDate || ""}
                                        onChange={(e) => {
                                          const updatedOrganisations =
                                            resume.content.organisations?.map(
                                              (o: any) =>
                                                o.id === org.id
                                                  ? {
                                                      ...o,
                                                      endDate: e.target.value,
                                                    }
                                                  : o,
                                            );
                                          updateContent({
                                            organisations: updatedOrganisations,
                                          });
                                        }}
                                        placeholder="e.g., Present"
                                      />
                                    </div>
                                  </div>
                                  <div>
                                    <Label className="text-xs">
                                      Description (Optional)
                                    </Label>
                                    <RichTextEditor
                                      value={org.description || ""}
                                      onChange={(html) => {
                                        const updatedOrganisations =
                                          resume.content.organisations?.map(
                                            (o: any) =>
                                              o.id === org.id
                                                ? {
                                                    ...o,
                                                    description: html,
                                                  }
                                                : o,
                                          );
                                        updateContent({
                                          organisations: updatedOrganisations,
                                        });
                                      }}
                                      placeholder="Brief description of your role and contributions..."
                                      className="mt-1"
                                    />
                                  </div>
                                </div>
                              ),
                            )}
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Publications Section
                  if (section.type === "publications") {
                    return (
                      <Card
                        key={section.id}
                        className="border"
                        onDragOver={(e) => handleDragOver(e, section.id)}
                        onDragLeave={handleDragLeave}
                        onDrop={(e) => handleDrop(e, section.id)}
                      >
                        <ResumeSectionCardHeader
                          section={section}
                          onDragStart={handleDragStart}
                          onDragEnd={handleDragEnd}
                          onOpenForEdit={openSectionForEdit}
                          onToggle={toggleSection}
                          onDelete={deleteSection}
                        />
                        {section.expanded && (
                          <CardContent className={resumeSectionContent}>
                            <SectionNameField
                              sectionId={section.id}
                              title={section.title}
                              onTitleChange={updateSectionTitle}
                            />
                            <Button
                              size="sm"
                              onClick={() => {
                                const nanoid = () =>
                                  Math.random().toString(36).substring(2, 9);
                                const newPublication = {
                                  id: nanoid(),
                                  title: "",
                                  publisher: "",
                                  date: "",
                                  link: "",
                                };
                                updateContent({
                                  publications: [
                                    ...(resume.content.publications || []),
                                    newPublication,
                                  ],
                                });
                              }}
                            >
                              <Plus className="w-4 h-4 mr-2" />
                              Add Publication
                            </Button>
                            {(resume.content.publications || []).map(
                              (pub: any, index: number) => (
                                <div
                                  key={pub.id}
                                  className="border rounded p-3 space-y-2"
                                >
                                  <div className="flex justify-between items-center">
                                    <h4 className="font-medium text-sm">
                                      Publication {index + 1}
                                    </h4>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => {
                                        const updatedPublications =
                                          resume.content.publications?.filter(
                                            (p: any) => p.id !== pub.id,
                                          );
                                        updateContent({
                                          publications: updatedPublications,
                                        });
                                      }}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </Button>
                                  </div>
                                  <div>
                                    <Label className="text-xs">Title</Label>
                                    <Input
                                      value={pub.title || ""}
                                      onChange={(e) => {
                                        const updatedPublications =
                                          resume.content.publications?.map(
                                            (p: any) =>
                                              p.id === pub.id
                                                ? {
                                                    ...p,
                                                    title: e.target.value,
                                                  }
                                                : p,
                                          );
                                        updateContent({
                                          publications: updatedPublications,
                                        });
                                      }}
                                      placeholder="e.g., Machine Learning in Cloud Computing"
                                    />
                                  </div>
                                  <div className="grid grid-cols-2 gap-2">
                                    <div>
                                      <Label className="text-xs">
                                        Publisher
                                      </Label>
                                      <Input
                                        value={pub.publisher || ""}
                                        onChange={(e) => {
                                          const updatedPublications =
                                            resume.content.publications?.map(
                                              (p: any) =>
                                                p.id === pub.id
                                                  ? {
                                                      ...p,
                                                      publisher: e.target.value,
                                                    }
                                                  : p,
                                            );
                                          updateContent({
                                            publications: updatedPublications,
                                          });
                                        }}
                                        placeholder="e.g., IEEE Transactions"
                                      />
                                    </div>
                                    <div>
                                      <Label className="text-xs">Date</Label>
                                      <Input
                                        value={pub.date || ""}
                                        onChange={(e) => {
                                          const updatedPublications =
                                            resume.content.publications?.map(
                                              (p: any) =>
                                                p.id === pub.id
                                                  ? {
                                                      ...p,
                                                      date: e.target.value,
                                                    }
                                                  : p,
                                            );
                                          updateContent({
                                            publications: updatedPublications,
                                          });
                                        }}
                                        placeholder="e.g., March 2023"
                                      />
                                    </div>
                                  </div>
                                  <div>
                                    <Label className="text-xs">
                                      Link (Optional)
                                    </Label>
                                    <Input
                                      value={pub.link || ""}
                                      onChange={(e) => {
                                        const updatedPublications =
                                          resume.content.publications?.map(
                                            (p: any) =>
                                              p.id === pub.id
                                                ? { ...p, link: e.target.value }
                                                : p,
                                          );
                                        updateContent({
                                          publications: updatedPublications,
                                        });
                                      }}
                                      placeholder="e.g., https://doi.org/10.1109/..."
                                    />
                                  </div>
                                </div>
                              ),
                            )}
                          </CardContent>
                        )}
                      </Card>
                    );
                  }

                  // Default handler for any remaining sections
                  return null;
                })}

              {/* Add more sections — separate from layout */}
              {(!focusedForm || editingAddSections) && (
              <Card className={resumeAddSectionsCard}>
                <CardContent className="p-4">
                  <div className="space-y-2">
                    <p className="mb-3 text-sm font-semibold text-foreground">
                      Add More Sections
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        {
                          type: "projects" as const,
                          label: "Projects",
                          icon: "💼",
                        },
                        {
                          type: "languages" as const,
                          label: "Languages",
                          icon: "🌐",
                        },
                        {
                          type: "certificates" as const,
                          label: "Certificates",
                          icon: "📜",
                        },
                        {
                          type: "interests" as const,
                          label: "Interests",
                          icon: "🎨",
                        },
                        {
                          type: "courses" as const,
                          label: "Courses",
                          icon: "📚",
                        },
                        {
                          type: "awards" as const,
                          label: "Awards",
                          icon: "🏆",
                        },
                        {
                          type: "organisations" as const,
                          label: "Organisations",
                          icon: "🏢",
                        },
                        {
                          type: "publications" as const,
                          label: "Publications",
                          icon: "📄",
                        },
                        {
                          type: "references" as const,
                          label: "References",
                          icon: "👥",
                        },
                        {
                          type: "declaration" as const,
                          label: "Declaration",
                          icon: "✍️",
                        },
                        {
                          type: "spacer" as const,
                          label: "Column Placeholder",
                          icon: "↔️",
                        },
                        {
                          type: "custom" as const,
                          label: "Custom Section",
                          icon: "📝",
                        },
                      ].map((section) => {
                        // Allow multiple spacers and custom sections, but prevent duplicates of other sections
                        const allowMultiple =
                          section.type === "spacer" ||
                          section.type === "custom";
                        const alreadyAdded = allowMultiple
                          ? false // Always allow adding spacers and custom sections
                          : sections.find(
                              (s) => s.type === section.type && s.visible,
                            );
                        return (
                          <Button
                            key={section.type}
                            variant="outline"
                            size="sm"
                            className={cn(
                              "justify-start text-xs",
                              alreadyAdded
                                ? "cursor-not-allowed opacity-50"
                                : resumeAddSectionButton,
                            )}
                            onClick={() => {
                              if (!alreadyAdded) {
                                addSection(section.type);
                              }
                            }}
                            disabled={!!alreadyAdded}
                          >
                            <span className="mr-2">{section.icon}</span>
                            {section.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>
              )}
            </div>
          )}
          </div>
        </div>

        {canvasOn && (canvasPanel === "templates" || canvasPanel === "tailor" || canvasPanel === "outline") ? (
          <div
            className={
              isMobile
                ? cn(
                    "fixed inset-x-0 bottom-0 z-[60] flex max-h-[80dvh] min-h-0 flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card shadow-2xl",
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
                      setLastMatchedJd(jd);
                      setExcludedKeywords(new Set());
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
        <div
          className={
            canvasOn
              ? "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
              : cn(
                  resumePreviewPanel,
                  isMobile && resumePreviewPanelMobile,
                  isMobile && "flex min-h-0 flex-1 flex-col",
                )
          }
        >
          <div className={cn(resumePreviewHeader, canvasOn && "md:hidden")}>
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Eye className="h-4 w-4 text-primary" />
              Preview
            </h3>
            <div className="text-xs text-muted-foreground">Live Preview</div>
          </div>
          <div className={cn("p-4", (isMobile || canvasOn) && "min-h-0 flex-1 p-0")}>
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
                canvasMode={canvasOn}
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
                        if (canvasPanel !== "fix") openCanvasPanel("fix");
                        pickMark(id, { toggle });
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
                          AI rewrote {aiReview.lines.length} {aiReview.lines.length === 1 ? "line" : "lines"} for this job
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
                                  const at = aiReview.lines.indexOf(change.after);
                                  setActiveMarkIds([]);
                                  requestAnimationFrame(() => setActiveMarkIds([`ai:${at >= 0 ? at : i}`]));
                                }}
                                className="min-w-0 flex-1 text-left"
                              >
                                <span className="line-clamp-2 text-foreground">{i + 1}. {change.after}</span>
                                {change.reason ? <span className="mt-0.5 block text-[11px] text-indigo-600 dark:text-indigo-300">Why: {change.reason}</span> : null}
                                {change.before ? <span className="mt-0.5 block truncate text-[11px] text-muted-foreground line-through">{change.before}</span> : null}
                              </button>
                              {change.before ? (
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
          total={canvasMarks.length}
          onPrev={() => {
            const id = canvasMarks[peekIndex - 1]?.id;
            if (!id) return;
            setPeekId(id);
            pickMark(id);
          }}
          onNext={() => {
            const id = canvasMarks[peekIndex + 1]?.id;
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
      {canvasOn && isMobile && returnsToHackathon && !peekActive ? (
        <div data-editor-bottom-bar className="flex shrink-0 items-center gap-3 border-t border-border bg-card px-3 py-2">
          <p className="min-w-0 flex-1 text-xs leading-snug text-muted-foreground">
            <span className="block font-semibold text-foreground">Hackathon resume</span>
            Submit when ready — you can update it later.
          </p>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSaveAndReturn()}
            disabled={savingAndReturning || saving || autoSaving}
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
      {canvasOn && isMobile ? <StudioTabBar {...studioProps} /> : null}
      <EditorGuide
        ref={guideRef}
        userId={user?.id ?? null}
        firstName={user?.firstName ?? null}
        isMobile={isMobile}
        active={canvasOn && Boolean(resume && template) && !tryOnTemplate && !saveConflict}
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
            if (!open) {
              if (profilePictureInputRef.current) profilePictureInputRef.current.value = "";
              setImageToCrop(null);
            }
          }}
          imageSrc={imageToCrop}
          onCropComplete={uploadCroppedPhoto}
        />
      ) : null}
      {resume ? (
        <TemplateTryOn
          resume={resume}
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
          if (!resume) return;
          const { buildResumeDocx, docxStyleFrom } = await import("@/lib/resume-docx");
          // The design on screen now (template + Style-panel changes), not the one the resume started with.
          const look = template ? docxStyleFrom(getTemplateStyle(getExtendedTemplate(template)), layout) : undefined;
          const blob = await buildResumeDocx({ content: resume.content, sectionOrder: sections, templateId: template?.id ?? resume.templateId }, look);
          triggerBlobDownload(blob, `${sanitizePdfFilename(name).replace(/\.pdf$/i, "")}.docx`);
          setDownloadDialogOpen(false);
        }}
        onTxt={async (name) => {
          // Plain text of the finished page (editing off, so no empty-field hints).
          setPdfCapture(true);
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          try {
            const pages = Array.from(
              document.querySelectorAll<HTMLElement>(`#resume-preview-container-${resumeId} .resume-page`),
            );
            const text = atsPlainText(pages);
            const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
            triggerBlobDownload(blob, sanitizeDownloadFilename(name, "txt"));
            setDownloadDialogOpen(false);
          } finally {
            setPdfCapture(false);
          }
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
      {/* Delete Section Confirmation Dialog */}
      <ChangeTemplateDialog
        open={changeTemplateOpen}
        onOpenChange={setChangeTemplateOpen}
        currentTemplateId={resume?.templateId}
        onSelectTemplate={handleChangeTemplate}
        applying={changingTemplate}
      />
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
      <MatchJobDescriptionDialog
        open={matchJobOpen && !aiOff}
        onOpenChange={setMatchJobOpen}
        onSubmit={handleRequestMatchJobDescription}
        applying={matchingJob}
        initialJobDescription={
          lastMatchedJd ?? resume?.atsScoringContext?.lastJobDescription ?? ""
        }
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
          defaultJobDescription={resume.atsScoringContext?.lastJobDescription}
          defaultRole={resume.content.personalInfo?.portfolio}
        />
      ) : null}
      {canvasOn && editorTabs.aiCoach && !aiOff ? (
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
            targetRole: resume?.content.personalInfo?.portfolio,
            evidence: resume?.aiBuildMeta?.evidence,
            onTailor: editorTabs.jobMatch ? () => openCanvasPanel("tailor") : undefined,
            onFixMistakes: editorTabs.ats ? () => openCanvasPanel("fix") : undefined,
          }}
        />
      ) : null}
      {resume && canvasOn ? (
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
              { id: "tell-us", label: "Tell us about your work", hint: "Questions or voice", group: "Write", keywords: "voice talk chat paste build questions", run: () => setTellUsOpen(true) },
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
          reason={livePlaceholders.length ? "Your resume still has sample text, so there's nothing real for AI to improve." : undefined}
          onBuilt={async (content, meta) => {
            const current = resumeRef.current;
            if (!current) return;
            // Keep what the person already filled in (email, phone, links, photo) where the new text has none.
            const before = (current.content.personalInfo ?? {}) as Record<string, unknown>;
            const after = (content.personalInfo ?? {}) as Record<string, unknown>;
            const personalInfo = { ...before, ...Object.fromEntries(Object.entries(after).filter(([, v]) => typeof v === "string" ? v.trim() : v)) };
            handleResumeImported({ ...current, content: { ...content, personalInfo } as Resume["content"], ...(meta ? { aiBuildMeta: meta } : {}) } as Resume);
            setHasChanges(true);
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
      {resume && template ? (
        <ImportResumeDialog
          open={importResumeOpen}
          onOpenChange={setImportResumeOpen}
          resumeId={resumeId}
          templateId={resume.templateId}
          layout={layout}
          onImported={handleResumeImported}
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
          onSectionDelete={performSectionDelete}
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
          preflight?.action === "hackathon" ? "Submit to hackathon" : undefined
        }
        onDontRemindAgain={() => dismissReviewReminder(resumeId)}
        cleanup={preflight?.cleanup}
        onRemoveSamples={preflight && preflight.issues.length > 0 ? removeSampleEntries : undefined}
        removeAndContinueLabel={preflight?.action === "hackathon" ? "Remove samples & submit" : "Remove samples & download"}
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
                if (action === "hackathon") void saveAndReturnNow();
                else void downloadPdf();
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
