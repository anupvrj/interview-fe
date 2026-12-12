import { readContextCookie } from "@/lib/b2b/context";
import {
  MANAGED_BY_INSTITUTE_TOAST_ID,
  isManagedByInstituteError,
  managedByInstituteErrorMessage,
} from "@/lib/b2b/managedByInstitute";
import { atsDeviceId } from "@/lib/atsGuestState";
import axios, {
  AxiosInstance,
  AxiosError,
  type InternalAxiosRequestConfig,
} from "axios";
import type { ATSReportV3 } from "@/types/atsReport";
export { isATSReportV3 } from "@/types/atsReport";
import { inferImageContentType } from "@/lib/image-upload";
import {
  getOnboardingUrlWithRedirect,
  isHackathonSignupPath,
  getSignInUrlWithRedirect,
  shouldRedirectUnauthorizedToSignIn,
  unauthorizedNeedsOnboarding,
} from "@/lib/post-sign-in-redirect";
import { trimJobDescriptionForSend } from "@/lib/job-description-limits";
import { builderFlowSkipsOnboarding } from "@/lib/resumeBuilderFlow";
import type { ApplicationProfile } from "@/lib/application-profile";
import type { VoiceProvider } from "@/lib/voiceProviders";
import type {
  JobTrackerBoardResponse,
  JobTrackerDetail,
  JobTrackerListFilters,
  JobTrackerListResponse,
  JobTrackerStatus,
} from "@/lib/job-tracker";

/** Base URL for API (includes `/api` path). Use for `<img src>` and other non-axios URLs. */
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5004/api";

export type SubscriptionPlanSlug =
  | "free"
  | "trial"
  | "general_pass"
  | "tech_basic"
  | "tech_pro"
  | "enterprise"
  | "premium";

export type SelfServePlanSlug =
  | "general_pass"
  | "tech_basic"
  | "tech_pro";

export type InterviewCreditType =
  | "aiMockInterview"
  | "codingRound"
  | "systemDesign";

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_URL,
  timeout: 60000,
  // Don't set default Content-Type - let each request set its own
});

/**
 * Mobile Safari / Chrome often break multipart uploads if `Content-Type` is set
 * without a `boundary`. Axios must not send Content-Type for FormData — the
 * browser will set `multipart/form-data; boundary=...`.
 */
function stripContentTypeForFormData(config: InternalAxiosRequestConfig) {
  if (!(config.data instanceof FormData)) return;
  const h = config.headers;
  if (!h) return;
  if (typeof h.delete === "function") {
    h.delete("Content-Type");
    h.delete("content-type");
  } else {
    const raw = h as Record<string, unknown>;
    delete raw["Content-Type"];
    delete raw["content-type"];
  }
}

/**
 * Copy `File` bytes into a `Blob` before appending to FormData.
 * Android Chrome can throw `net::ERR_UPLOAD_FILE_CHANGED` / Axios "Network Error"
 * when the OS invalidates the original file handle during the XHR (Downloads, cloud pickers).
 */
async function snapshotFileForUpload(file: File): Promise<Blob> {
  const buffer = await file.arrayBuffer();
  return new Blob([buffer], {
    type: file.type || "application/octet-stream",
  });
}

async function snapshotImageForUpload(file: File): Promise<Blob> {
  const buffer = await file.arrayBuffer();
  return new Blob([buffer], {
    type: inferImageContentType(file),
  });
}

// Token getter - set by AuthTokenProvider for JWT verification on backend
let tokenGetter: (() => Promise<string | null>) | null = null;
export function setAuthTokenGetter(getter: () => Promise<string | null>) {
  tokenGetter = getter;
}

export async function getAuthToken(): Promise<string | null> {
  if (!tokenGetter) return null;
  return tokenGetter();
}

// Request interceptor to add the auth token
apiClient.interceptors.request.use(
  async (config) => {
    // Signed-out ATS checks are limited per browser as well as per IP (shared phone IPs).
    if (typeof window !== "undefined" && config.url?.startsWith("/ats-preview")) {
      const device = atsDeviceId();
      if (device) config.headers.set("x-ats-device", device);
    }
    // Remembered workspace (personal / institute); the server re-checks it every time.
    if (typeof window !== "undefined") {
      const ctx = readContextCookie();
      if (ctx) config.headers.set("x-ix-context", ctx);
    }
    if (typeof window !== "undefined") {
      try {
        // The backend only trusts a verified Clerk token (the old x-user-id header is ignored).
        if (tokenGetter) {
          const token = await tokenGetter();
          if (token) {
            config.headers["Authorization"] = `Bearer ${token}`;
          }
        }
      } catch (error) {
        console.error("Error getting auth:", error);
      }
    }
    stripContentTypeForFormData(config);
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

/**
 * Last revision this tab knowingly holds for each resume. Saves send it as
 * `baseRevision`; the server refuses (409) when another tab/device saved since.
 * Learned from this tab's own writes and from explicit `rememberResumeRevision`
 * calls when the editor loads server data — never from background reads.
 */
const resumeRevisions = new Map<string, number>();
export const RESUME_CONFLICT_EVENT = "resume:changed-elsewhere";
export type ResumeConflictDetail = { resumeId: string; latest: Resume | null };

export function rememberResumeRevision(resume: { resumeId?: string; revision?: number } | null | undefined) {
  if (resume?.resumeId && typeof resume.revision === "number") resumeRevisions.set(resume.resumeId, resume.revision);
}

/** The server revision this tab last knew for a resume (null if none yet). */
export function resumeRevisionFor(resumeId: string): number | null {
  return resumeRevisions.get(resumeId) ?? null;
}

function rememberFromWrite(payload: unknown) {
  const data = (payload as { data?: unknown } | undefined)?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return;
  const { resumeId, revision } = data as Resume;
  // A slow request (an ATS check) can answer after a newer save: going back to its older
  // revision would make the next save look like another tab's.
  const known = resumeId ? resumeRevisions.get(resumeId) : undefined;
  if (known !== undefined && typeof revision === "number" && revision < known) return;
  rememberResumeRevision(data as Resume);
}

/**
 * A 401 used to send the browser to /onboarding or /sign-in at once — a full page load that
 * threw away unsaved editor work. Most 401s are momentary: a token that expired mid-request,
 * or the account record linked to another sign-in (the backend matches accounts by email). So
 * first recover quietly — fresh token, re-link the account — and retry the request once.
 */
export const AUTH_LOST_EVENT = "auth:lost";
/** 403 code the backend sends while the signed-in user still has to replace a temporary password. */
export const PASSWORD_CHANGE_REQUIRED = "PASSWORD_CHANGE_REQUIRED";

/** Where to send the browser for a response, or null: /change-password for PASSWORD_CHANGE_REQUIRED. */
export function passwordChangeRedirect(status: number | undefined, data: unknown, pathname: string): string | null {
  if (status !== 403) return null;
  if ((data as { code?: string } | null | undefined)?.code !== PASSWORD_CHANGE_REQUIRED) return null;
  return pathname.startsWith("/change-password") ? null : "/change-password";
}
let authRecovery: Promise<boolean> | null = null;

function recoverAuth(needsAccount: boolean): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (!authRecovery) {
    authRecovery = (async () => {
      try {
        const clerk = (window as unknown as {
          Clerk?: {
            session?: { getToken: (o?: { skipCache?: boolean }) => Promise<string | null> };
            user?: { id: string; fullName?: string | null; firstName?: string | null; primaryEmailAddress?: { emailAddress?: string } | null };
          };
        }).Clerk;
        const token = await clerk?.session?.getToken({ skipCache: true });
        if (!token) return false;
        const user = clerk?.user;
        if (needsAccount && user?.id) {
          await apiClient.post(
            "/users",
            { clerkId: user.id, email: user.primaryEmailAddress?.emailAddress ?? "", name: user.fullName || user.firstName || "User" },
            { headers: { Authorization: `Bearer ${token}` }, _authRetry: true } as Record<string, unknown>,
          );
        }
        return true;
      } catch {
        return false;
      } finally {
        window.setTimeout(() => {
          authRecovery = null;
        }, 1000);
      }
    })();
  }
  return authRecovery;
}

/** Pages where leaving would lose work: never navigate away on a 401 there. */
const isEditingPage = (path: string) => /^\/dashboard\/resumes\/[^/]+\/edit/.test(path);

/** Still unauthorised after recovering: tell the editor (it stays put), or send other pages to sign-in / onboarding. */
function handleAuthLost(error: AxiosError, message: string | undefined, returnPath: string): void {
  if (isEditingPage(window.location.pathname)) {
    window.dispatchEvent(new CustomEvent(AUTH_LOST_EVENT));
    return;
  }
  if (unauthorizedNeedsOnboarding(message)) {
    const onHackathonSignup =
      isHackathonSignupPath(window.location.pathname) ||
      isHackathonSignupPath(returnPath);
    const onboarding = window.location.pathname.startsWith("/onboarding");
    if (onHackathonSignup) {
      // Hackathon profile provisions the user; never send to general onboarding.
    } else if (builderFlowSkipsOnboarding(window.location.pathname)) {
      // "Build my resume": the new-resume page creates the app user itself; onboarding waits.
    } else if (!onboarding) {
      window.location.href = getOnboardingUrlWithRedirect(returnPath);
    }
  } else if (
    shouldRedirectUnauthorizedToSignIn(
      window.location.pathname,
      String(error.config?.url || ""),
    )
  ) {
    window.location.href = getSignInUrlWithRedirect(returnPath);
  }
}

// Response interceptor for error handling
apiClient.interceptors.response.use(
  (response) => {
    if (response.config.method && response.config.method.toLowerCase() !== "get" && /\/resumes\//.test(response.config.url ?? "")) {
      rememberFromWrite(response.data);
    }
    return response;
  },
  (error: AxiosError) => {
    const conflict = error.response?.data as { code?: string; data?: Resume } | undefined;
    if (error.response?.status === 409 && conflict?.code === "RESUME_CHANGED_ELSEWHERE" && typeof window !== "undefined") {
      const resumeId = conflict.data?.resumeId ?? /\/resumes\/([^/?]+)/.exec(error.config?.url ?? "")?.[1] ?? "";
      window.dispatchEvent(
        new CustomEvent<ResumeConflictDetail>(RESUME_CONFLICT_EVENT, { detail: { resumeId, latest: conflict.data ?? null } }),
      );
    }
    // Institute workspace: payments and trials are the institute's. One plain toast, wherever it came from.
    if (typeof window !== "undefined" && isManagedByInstituteError(error)) {
      const message = managedByInstituteErrorMessage(error);
      void import("sonner")
        .then(({ toast }) => toast.error(message, { id: MANAGED_BY_INSTITUTE_TOAST_ID }))
        .catch(() => undefined);
    }
    // A temporary password must be changed first (the backend refuses everything else).
    if (typeof window !== "undefined") {
      const target = passwordChangeRedirect(error.response?.status, error.response?.data, window.location.pathname);
      if (target) window.location.assign(target);
    }
    if (error.response?.status === 401) {
      if (typeof window !== "undefined") {
        const returnPath = `${window.location.pathname}${window.location.search}`;
        const body = error.response.data as { message?: string } | undefined;
        const config = error.config as (typeof error.config & { _authRetry?: boolean }) | undefined;
        // Recover and retry once before anything visible happens.
        if (config && !config._authRetry) {
          config._authRetry = true;
          return recoverAuth(unauthorizedNeedsOnboarding(body?.message)).then((ok) => {
            if (ok) return apiClient.request(config);
            handleAuthLost(error, body?.message, returnPath);
            return Promise.reject(error);
          });
        }
        handleAuthLost(error, body?.message, returnPath);
      }
    }
    return Promise.reject(error);
  },
);

// API Types
/** Stored platform role. The three institution_* values are institute staff (head, coordinator, faculty). */
export type AccessRole =
  | "super_admin"
  | "institution_admin"
  | "institution_interview_manager"
  | "institution_moderator"
  | "user";

export type B2BMembership = {
  institutionId: string;
  role: "student" | "institution_admin" | "institution_interview_manager" | "institution_moderator";
  status: "invited" | "active" | "suspended" | "removed";
  batchIds: string[];
  primaryBatchId: string | null;
  linkedExistingAccount: boolean;
};

export type B2BInstituteSummary = {
  id: string;
  name: string;
  mode: "demo" | "live";
  accountStatus: "active" | "suspended" | "archived";
  suspensionReason: string | null;
};

export interface User {
  /** B2B: one institute membership (personal account is separate). */
  membership?: B2BMembership | null;
  institute?: B2BInstituteSummary | null;
  activeContext?: "personal" | "institute";
  needsContextChoice?: boolean;
  mustChangePassword?: boolean;
  _id: string;
  clerkId: string;
  email: string;
  name: string;
  role: "student" | "college";
  accessRole?: AccessRole;
  institutionId?: string;
  /** Self-reported institute (optional); separate from institutionId (org membership) */
  affiliationInstitutionId?: string | null;
  affiliationInstitutionName?: string;
  onboardingCompleted?: boolean;
  welcomeSignupIntent?: "candidate" | "recruiter" | "interviewer";
  userType?: "student" | "fresher" | "experienced";
  experience?: number;
  /** Role the candidate is preparing / interviewing for */
  targetJobRole?: string;
  /** Company the candidate is targeting */
  targetCompany?: string;
  /** Contact phone number */
  phone?: string;
  currentJob?: {
    company: string;
    role: string;
    industry?: string;
  };
  /** Free-text overall experience for job applications */
  overallExperience?: string;
  willingToWorkOnsite?: boolean;
  willingToWorkHybrid?: boolean;
  currentCtc?: {
    amount: number;
    unit: "lpa" | "inr";
  };
  expectedCtc?: {
    amount: number;
    unit: "lpa" | "inr";
  };
  industry?: string;
  /** @deprecated legacy multi-select; use `industry` */
  industries?: string[];
  /** Technical / professional skills */
  skills?: string[];
  /** Candidate-managed job-seeking status (iX Talent) */
  candidateStatus?: CandidateStatus | null;
  /** IANA timezone for peer interviews */
  peerTimezone?: string;
  resume?: {
    s3Key: string;
    filename: string;
    uploadedAt: string;
    size: number;
  };
  /** Lean default designed resume from the builder, if any. */
  defaultDesignedResume?: {
    resumeId: string;
    title?: string;
    isDefault?: boolean;
    pdfS3Key?: string;
    updatedAt?: string;
  } | null;
  applicationProfile?: ApplicationProfile;
  subscription?: {
    plan: SubscriptionPlanSlug;
    status: "active" | "cancelled" | "expired";
    currentPeriodEnd?: string;
    interviewsUsed?: number;
    interviewsLimit?: number;
  };
  credits?: {
    total: number;
    used: number;
    expiring?: Array<{ amount: number; expiryDate: string }>;
  };
  createdAt: string;
  profileCompletionPercentage?: number;
  /** Avg. overall report score (practice + completed interviews), when present */
  averageInterviewScore?: number | null;
  biometricStatus?: string | null;
  /** Institute batches this member belongs to (admin user list) */
  instituteBatchNames?: string[];
  institutionFlags?: {
    biometricVerification?: boolean;
    products?: Record<string, boolean>;
  };
  /** Peer interview capability derived from an InterviewerProfile */
  peer?: {
    isInterviewer: boolean;
    interviewerStatus:
      | "pending"
      | "approved"
      | "rejected"
      | "suspended"
      | "blocked"
      | null;
  };
  /** Recruiter capability derived from a RecruiterProfile (iX Talent) */
  recruiter?: {
    isRecruiter: boolean;
    recruiterStatus: RecruiterStatus | null;
  };
  /** Which interview types count toward the iX Report */
  interviewOptIns?: InterviewOptIns;
}

export type CandidateStatus = "actively_looking" | "skilling_up" | "hired";

export type InterviewOptIns = {
  screening: boolean;
  coding: boolean;
  systemDesign: boolean;
  peer: boolean;
};

export type IxCategoryKey = "screening" | "coding" | "systemDesign" | "peer";

export interface IxCategorySnapshot {
  score: number | null;
  sessionCount: number;
  lastSessionAt: string | null;
  hasData: boolean;
}

export interface IxScoreSnapshot {
  clerkId: string;
  userId: string;
  computedAt: string;
  optIns: InterviewOptIns;
  categories: Partial<Record<IxCategoryKey, IxCategorySnapshot>>;
  overall: {
    average: number | null;
    rawSum: number;
    maxRaw: number;
    optedCount: number;
    categoriesWithData: number;
  };
  communication: {
    behavioral: number | null;
    technical: number | null;
    technicalLabel: string;
    sessionCount: number;
  };
  reportPdfS3Key?: string;
}

export interface IxSessionRow {
  id: string;
  category: IxCategoryKey;
  title: string;
  completedAt: string;
  /** When the interview/session/booking was created (not report generation time). */
  createdAt?: string;
  /** When the interview was scheduled to occur (peer start; else created). */
  scheduledAt?: string;
  overallScore: number;
  reportHref: string;
  source: "ai" | "coding" | "system_design" | "peer";
  status: "completed" | "processing";
  hasVideo?: boolean;
  hasReportPdf?: boolean;
  integrityStatus?: "scored" | "missing" | "processing" | "skipped";
}

export type RecruiterSessionSource = IxSessionRow["source"];

export type RecruiterSessionReportPayload =
  | {
      kind: "interview";
      source: "ai" | "coding";
      report: InterviewReport;
      interview: {
        interviewId: string;
        metadata?: Interview["metadata"];
        createdAt?: string;
        status?: string;
      };
    }
  | {
      kind: "system_design";
      source: "system_design";
      report: Record<string, unknown>;
      session: Record<string, unknown>;
    }
  | {
      kind: "peer";
      source: "peer";
      report: PeerInterviewReport | null;
      booking: Record<string, unknown>;
    };

/** Matches post-interview UX feedback form / API (session issues dropdown). */
export type InterviewPostSessionChallenge =
  | "none"
  | "slowness"
  | "connection_abort"
  | "audio"
  | "video"
  | "other";

export interface Interview {
  _id: string;
  interviewId: string;
  userId: string;
  status: "draft" | "active" | "completed" | "processing" | "failed";
  metadata: {
    role: string;
    experience: number;
    language: "en" | "hi";
    department?:
      | "engineering"
      | "management"
      | "commerce_finance"
      | "healthcare_pharma"
      | "marketing"
      | "sales"
      | "general";
    discipline?: "cse" | "it" | "mech" | "civil" | "mba" | "bba" | "none";
    resumeS3Key?: string;
    targetCompany?: string;
    createdAt: string;
    /** Interview duration in minutes (10, 15 or 30). */
    interviewDuration?: number;
    interviewKind?: "general" | "coding_practice";
    /** Category round (General Screening, Salary Negotiation, …); absent for the classic interview. */
    interviewCategory?: import("@/lib/interviewCategories").InterviewCategoryId;
    /** Labels such as event tags, shown as badges in interview lists. */
    tags?: string[];
    codingPhaseDurationMinutes?: number;
    discussionDurationMinutes?: number;
    /** When true (e.g. institute admin), denying screen capture may block the session. */
    requireSessionRecording?: boolean;
    /** Voice AI provider selected at interview creation. */
    voiceProvider?: VoiceProvider;
    integrityTelemetry?: boolean;
  };
  codingRound?: {
    status: string;
    assignedProblemIds: string[];
    codingPhaseStartedAt?: string;
    codingPhaseEndedAt?: string;
    discussionCursor?: number;
    submissions: Array<{
      problemId: string;
      language: string;
      code: string;
      lastRunSummary?: string;
      finalScore: number;
      testsPassed: number;
      testsTotal: number;
      submittedAt: string;
    }>;
  };
  session?: {
    s3VideoKey?: string;
    videoUrl?: string;
    duration?: number;
    startedAt?: string;
    endedAt?: string;
    /** Seconds the candidate was actually connected; continues across reconnects and reloads. */
    activeElapsedSec?: number;
    connectionFailed?: boolean;
    terminationReason?: "server_error";
  };
  /** Live interview turns saved by the server; used to restore the transcript after a reload. */
  realtimeTranscript?: Array<{
    role: "user" | "assistant";
    content: string;
    timestamp: string;
  }>;
  /** Candidate survey after realtime; `interviewId` references this interview. */
  postInterviewFeedback?: {
    interviewId: string;
    userId: string;
    sessionHelpful: boolean;
    questionsRelevant: boolean;
    overallRating: number;
    sessionChallenge: InterviewPostSessionChallenge;
    comment?: string;
    submittedAt: string;
  };
  report?: {
    overallScore: number;
    categoryScores: {
      technical: number;
      behavioral: number;
      communication: number;
      confidence: number;
    };
    strengths: string[];
    improvements: string[];
    behavioral: {
      confidence: number;
      clarity: number;
      fluency: number;
      fillersPerMinute: number;
    };
  };
  /** Credits charged when the session was billed (5 per billed minute). */
  creditsCharged?: number;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewReport {
  _id: string;
  reportId: string;
  interviewId: string;
  userId: string;
  overallScore: number;
  categoryScores: {
    technical: number;
    behavioral: number;
    communication: number;
    confidence: number;
  };
  codingSummary?: {
    overallCodingScore: number;
    problems: Array<{
      problemId: string;
      title: string;
      score: number;
      passed: number;
      total: number;
      language: string;
    }>;
  };
  qaAnalysis: Array<{
    question: string;
    candidateAnswer: string;
    suggestedAnswer: string;
    correctnessScore: number;
    clarityScore: number;
    completenessScore: number;
    questionType: "technical" | "behavioral" | "system-design" | "hr";
    questionDifficulty: "easy" | "medium" | "hard";
    feedback: string;
    strengths: string[];
    improvements: string[];
    answerMatchedQuestion: boolean;
    technicalDepthMatch: "below" | "meets" | "exceeds";
    experienceAlignmentScore: number;
    validationNotes?: string;
  }>;
  strengths: string[];
  improvements: string[];
  domainSpecificFeedback: Array<{
    domain: string;
    score: number;
    feedback: string;
    recommendations: string[];
  }>;
  behavioral: {
    confidence: number;
    clarity: number;
    fluency: number;
    fillersPerMinute: number;
    averageWordCount?: number;
    pauseFrequency?: string;
  };
  /** Category rounds only: competencies scored against that round's rubric. */
  categoryRubric?: {
    category: string;
    overall: number;
    competencies: Array<{ key: string; label: string; weight: number; score: number; reason: string }>;
  };
  llmMetadata: {
    model: string;
    promptVersion: string;
    tokens: {
      input: number;
      output: number;
    };
    cost: number;
    generatedAt: string;
  };
  /** Pass 2 coach narrative (overall summary, STAR, etc.) */
  pass2Analysis?: {
    recommendedNextDifficulty?: "easy" | "medium" | "hard";
    starMethodDetected?: boolean;
    starExamples?: string[];
    communicationScore?: number;
    overallSummary?: string;
    topStrengths?: string[];
    topImprovements?: string[];
  };
  /** What the interview covered, from the live theme ledger. */
  coverage?: InterviewCoverageSummary;
  /** Set after PDF is uploaded for sharing */
  reportPdfS3Key?: string;
  /** Shown when Super Admin enables candidate or reviewer visibility. Never mixed into overallScore. */
  integrityReport?: import("@/lib/integrity/types").IntegrityReport;
  createdAt: string;
  updatedAt: string;
  /** Present when an institution admin loads the report and a passing score was set on the interview */
  passingScoreThreshold?: number;
  passStatus?: "pass" | "fail";
}

export interface InterviewCoverageArea {
  label: string;
  kind: string;
  bucket: "technical" | "behavioral" | "intro";
  outcome: "explored" | "touched" | "no_example" | "not_answered";
  questions: number;
  followUps: number;
  repeated: boolean;
}

export interface InterviewCoverageSummary {
  version: 1;
  questionsAsked: number;
  areasTouched: number;
  areasExplored: number;
  noExampleAreas: string[];
  repeatedAreas: string[];
  mix: { technical: number; behavioral: number; behavioralPct: number };
  breadthScore: number;
  depthScore: number;
  phaseReached: string;
  areas: InterviewCoverageArea[];
  summary: string;
}

export interface CreateInterviewRequest {
  /** Resume lines to practise defending (from the AI Coach); the interviewer asks these first. */
  focusLines?: { text: string; questions: string[] }[];
  role: string;
  experience: number;
  language: "en" | "hi";
  department?:
    | "engineering"
    | "management"
    | "commerce_finance"
    | "healthcare_pharma"
    | "marketing"
    | "sales"
    | "general";
  discipline?: "cse" | "it" | "mech" | "civil" | "mba" | "bba" | "none";
  targetCompany?: string;
  resume?: File;
  useSavedResume?: boolean;
  /** Interview duration in minutes: 15 (default) or 30 (premium & enterprise); 10 or 15 for a category round. */
  duration?: number;
  /** Category round; the backend checks the round is enabled for this user. */
  interviewCategory?: import("@/lib/interviewCategories").InterviewCategoryId;
  /** Job posting description from Chrome extension (or pasted) for JD-grounded questions. */
  jobDescription?: string;
  /** Voice AI provider for the realtime interview session. */
  voiceProvider?: VoiceProvider;
  /** Job tracker application this practice interview belongs to. */
  jobApplicationId?: string;
}

export interface CreateInterviewResponse {
  success: boolean;
  data: {
    interviewId: string;
    interview: Interview;
  };
  message: string;
}

// API Methods
/** A job post the user practised against; each user keeps their five most recent. */
export interface SavedJobDescription {
  id: string;
  text: string;
  role?: string;
  company?: string;
  lastUsedAt: string;
}

/** What the user chose the last time they set up a practice interview of any kind. */
export interface LastInterviewSetup {
  kind: "ai_interview" | "coding_round" | "system_design";
  role?: string;
  targetCompany?: string;
  experience?: number;
  department?: string;
  discipline?: string;
  voiceProvider?: string;
  /** Id (in `jobDescriptions`) of the job post that interview used, when it had one. */
  jobDescriptionId?: string;
  at: string;
}

export interface InterviewSetupDefaults {
  last: LastInterviewSetup | null;
  jobDescriptions: SavedJobDescription[];
}

/** Who a system design session is for (all optional; the problem stays the same). */
export interface SystemDesignCandidateInput {
  role?: string;
  targetCompany?: string;
  experience?: number;
  jobDescription?: string;
  useSavedResume?: boolean;
}

export const userApi = {
  createOrGetUser: async (
    clerkId: string,
    email: string,
    name: string,
  ): Promise<User> => {
    const response = await apiClient.post<{ data: User }>("/users", {
      clerkId,
      email,
      name,
    });
    return response.data.data;
  },

  sendWelcomeSignup: async (
    signupPath: "candidate" | "recruiter" | "interviewer",
  ): Promise<{ sent: boolean; alreadySent: boolean }> => {
    const response = await apiClient.post<{
      data: { sent: boolean; alreadySent: boolean };
    }>("/users/me/welcome-signup", { signupPath });
    return response.data.data;
  },

  getProfile: async (userId: string): Promise<User> => {
    const response = await apiClient.get<{ data: User }>(`/users/${userId}`);
    return response.data.data;
  },

  getMyProfile: async (): Promise<User> => {
    const response = await apiClient.get<{ data: User }>("/users/me/profile");
    return response.data.data;
  },

  /** Last interview setup choices and the five saved job posts, to pre-fill setup forms. */
  getInterviewSetup: async (): Promise<InterviewSetupDefaults> => {
    const response = await apiClient.get<{ data: InterviewSetupDefaults }>("/users/me/interview-setup");
    return response.data.data;
  },

  /** Candidate self-managed job-seeking status (iX Talent) */
  updateCandidateStatus: async (
    candidateStatus: CandidateStatus,
  ): Promise<{ candidateStatus: CandidateStatus }> => {
    const response = await apiClient.patch<{
      data: { candidateStatus: CandidateStatus };
    }>("/users/me/candidate-status", { candidateStatus });
    return response.data.data;
  },

  /** Contact phone visible to iX Talent recruiters */
  updatePhone: async (phone: string): Promise<{ phone: string | null }> => {
    const response = await apiClient.patch<{
      data: { phone: string | null };
    }>("/users/me/phone", { phone });
    return response.data.data;
  },

  /** Search institutions by name (min 2 chars on server); for optional profile affiliation */
  searchInstitutionsForAffiliation: async (
    q: string
  ): Promise<{ _id: string; name: string }[]> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { _id: string; name: string }[];
    }>("/users/me/institutions/search", { params: { q } });
    return response.data.data;
  },

  /** Signed URL for the CV the user uploaded during onboarding / hackathon profile (404 when none). */
  getMyResumeUrl: async (): Promise<{ url: string; filename: string }> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { url: string; filename: string };
    }>("/users/me/resume/url");
    return response.data.data;
  },

  updateResume: async (file: File): Promise<{ resume: User["resume"] }> => {
    const blob = await snapshotFileForUpload(file);
    const formData = new FormData();
    formData.append("resume", blob, file.name);

    const response = await apiClient.post<{
      data: { resume: User["resume"] };
    }>("/users/me/resume", formData);
    return response.data.data;
  },

  /** Text of a resume PDF read on the server (fallback when the browser can't read it). Stores nothing. */
  extractResumeText: async (file: File): Promise<string> => {
    const blob = await snapshotFileForUpload(file);
    const formData = new FormData();
    formData.append("resume", blob, file.name);
    const response = await apiClient.post<{ data: { text: string } }>("/users/me/resume/text", formData, {
      timeout: 60_000,
    });
    return response.data.data.text;
  },

  extractResumeData: async (
    file: File,
  ): Promise<{
    extracted: {
      name?: string;
      email?: string;
      phone?: string;
      experience?: number;
      skills?: string[];
      education?: string[];
      currentJob?: {
        company?: string;
        role?: string;
        industry?: string;
      };
      previousJobs?: Array<{
        company?: string;
        role?: string;
        duration?: string;
      }>;
      summary?: string;
    };
    resume: User["resume"];
  }> => {
    const blob = await snapshotFileForUpload(file);
    const formData = new FormData();
    formData.append("resume", blob, file.name);

    const response = await apiClient.post<{
      data: {
        extracted: any;
        resume: User["resume"];
      };
    }>("/users/me/resume/extract", formData);
    return response.data.data;
  },

  completeOnboarding: async (data: {
    /** Display name (e.g. from the CV); applied only over the signup placeholder. */
    name?: string;
    /** Left out by "Build my resume", which finishes onboarding as a candidate without asking. */
    userType?: "student" | "fresher" | "experienced";
    experience?: number;
    targetJobRole?: string;
    targetCompany?: string;
    currentJob?: {
      company: string;
      role: string;
      industry?: string;
    };
    industry?: string;
    skills?: string[];
    affiliationInstitutionId?: string | null;
    affiliationInstitutionName?: string | null;
    interviewOptIns?: Partial<InterviewOptIns>;
  }): Promise<User> => {
    const response = await apiClient.post<{ data: User }>(
      "/users/me/onboarding",
      data,
    );
    return response.data.data;
  },

  updateProfile: async (data: {
    name?: string;
    userType?: "student" | "fresher" | "experienced";
    experience?: number;
    overallExperience?: string;
    targetJobRole?: string;
    targetCompany?: string;
    currentJob?: {
      company: string;
      role: string;
      industry?: string;
    };
    currentCtc?: {
      amount: number;
      unit: "lpa" | "inr";
    } | null;
    expectedCtc?: {
      amount: number;
      unit: "lpa" | "inr";
    } | null;
    willingToWorkOnsite?: boolean | null;
    willingToWorkHybrid?: boolean | null;
    industry?: string;
    skills?: string[];
    affiliationInstitutionId?: string | null;
    affiliationInstitutionName?: string | null;
    applicationProfile?: ApplicationProfile;
  }): Promise<User> => {
    const response = await apiClient.put<{ data: User }>(
      "/users/me/profile",
      data,
    );
    return response.data.data;
  },

  deleteProfile: async (): Promise<void> => {
    await apiClient.delete("/users/me/profile");
  },
};

export const interviewApi = {
  create: async (
    userId: string,
    data: CreateInterviewRequest,
  ): Promise<CreateInterviewResponse> => {
    const formData = new FormData();
    formData.append("role", data.role);
    formData.append("experience", data.experience.toString());
    formData.append("language", data.language);
    if (data.department) {
      formData.append("department", data.department);
    }
    if (data.discipline) {
      formData.append("discipline", data.discipline);
    }
    if (data.targetCompany) {
      formData.append("targetCompany", data.targetCompany);
    }
    if (data.useSavedResume) {
      formData.append("useSavedResume", "true");
    }
    if (data.duration) {
      formData.append("duration", data.duration.toString());
    }
    if (data.interviewCategory) {
      formData.append("interviewCategory", data.interviewCategory);
    }
    if (data.jobDescription?.trim()) {
      formData.append(
        "jobDescription",
        trimJobDescriptionForSend(data.jobDescription),
      );
    }
    if (data.voiceProvider) {
      formData.append("voiceProvider", data.voiceProvider);
    }
    if (data.jobApplicationId?.trim()) {
      formData.append("jobApplicationId", data.jobApplicationId.trim());
    }
    if (data.focusLines?.length) {
      formData.append("focusLines", JSON.stringify(data.focusLines.slice(0, 3)));
    }
    if (data.resume) {
      const resumeBlob = await snapshotFileForUpload(data.resume);
      formData.append("resume", resumeBlob, data.resume.name);
    }

    const response = await apiClient.post<CreateInterviewResponse>(
      "/interviews",
      formData,
      {
        // Don't set Content-Type manually - let Axios set it with the boundary
        params: { userId },
      },
    );
    return response.data;
  },

  list: async (userId: string): Promise<Interview[]> => {
    const response = await apiClient.get<{ data: Interview[] }>(
      `/interviews/${userId}`,
    );
    return response.data.data;
  },

  get: async (interviewId: string): Promise<Interview> => {
    const response = await apiClient.get<{ data: Interview }>(
      `/interviews/detail/${interviewId}`,
    );
    return response.data.data;
  },

  start: async (interviewId: string): Promise<void> => {
    await apiClient.post(`/interviews/${interviewId}/start`);
  },

  /** Short-lived token for the realtime WebSocket handshake; fetch one per connect. */
  createSessionToken: async (
    interviewId: string,
  ): Promise<{ sessionToken: string; expiresAt: string }> => {
    const response = await apiClient.post<{
      data: { sessionToken: string; expiresAt: string };
    }>(`/interviews/${interviewId}/session-token`);
    return response.data.data;
  },

  complete: async (interviewId: string, videoFile?: Blob): Promise<void> => {
    const formData = new FormData();
    if (videoFile) {
      formData.append("video", videoFile, "interview-recording.webm");
    }
    // Don't set Content-Type manually - let Axios set it with the boundary
    await apiClient.post(`/interviews/${interviewId}/complete`, formData);
  },

  submitPostInterviewFeedback: async (
    interviewId: string,
    body: {
      sessionHelpful: boolean;
      questionsRelevant: boolean;
      overallRating: number;
      sessionChallenge: InterviewPostSessionChallenge;
      comment?: string;
    },
  ): Promise<Interview> => {
    const response = await apiClient.post<{ data: Interview }>(
      `/interviews/${interviewId}/post-interview-feedback`,
      body,
      {
        headers: {
          "Content-Type": "application/json",
        },
      },
    );
    return response.data.data;
  },

  closeAsFailed: async (interviewId: string): Promise<void> => {
    await apiClient.post(`/interviews/${interviewId}/close-failed`);
  },

  /** End after reconnects fail. reportStarted means saved answers are being scored. */
  terminateForServerError: async (
    interviewId: string,
  ): Promise<{ reportStarted: boolean }> => {
    const response = await apiClient.post<{ data: { reportStarted: boolean } }>(
      `/interviews/${interviewId}/terminate-server-error`,
    );
    return response.data.data;
  },

  /** Delete draft or active interview (owner only). Removes S3 recording and DB records. */
  deleteDraftOrActive: async (interviewId: string): Promise<void> => {
    await apiClient.delete(`/interviews/detail/${interviewId}`);
  },

  getInterview: async (interviewId: string): Promise<Interview> => {
    const response = await apiClient.get<{ data: Interview }>(
      `/interviews/detail/${interviewId}`,
    );
    return response.data.data;
  },

  getReport: async (interviewId: string): Promise<InterviewReport> => {
    const response = await apiClient.get<{ data: InterviewReport }>(
      `/interviews/${interviewId}/report`,
    );
    return response.data.data;
  },

  /** Presigned GET for stored report PDF, or stored: false if not uploaded yet */
  getReportPdfShareUrl: async (
    interviewId: string,
  ): Promise<
    | {
        stored: true;
        shareUrl: string;
        expiresIn: number;
      }
    | { stored: false; expiresIn: number }
  > => {
    const userId = localStorage.getItem("clerk-user-id");
    if (!userId) {
      throw new Error("User not authenticated");
    }
    const response = await apiClient.get<{
      data:
        | { stored: true; shareUrl: string; expiresIn: number }
        | { stored: false; expiresIn: number };
    }>(`/interviews/${interviewId}/report/pdf-share-url`, {
      params: { userId },
    });
    return response.data.data;
  },

  getReportPdfUploadUrl: async (
    interviewId: string,
  ): Promise<{ uploadUrl: string; s3Key: string; expiresIn: number }> => {
    const userId = localStorage.getItem("clerk-user-id");
    if (!userId) {
      throw new Error("User not authenticated");
    }
    const response = await apiClient.get<{
      data: { uploadUrl: string; s3Key: string; expiresIn: number };
    }>(`/interviews/${interviewId}/report/pdf-upload-url`, {
      params: { userId },
    });
    return response.data.data;
  },

  confirmReportPdfUpload: async (
    interviewId: string,
    s3Key: string,
  ): Promise<{ downloadUrl: string; s3Key: string; expiresIn: number }> => {
    const userId = localStorage.getItem("clerk-user-id");
    if (!userId) {
      throw new Error("User not authenticated");
    }
    const response = await apiClient.post<{
      data: { downloadUrl: string; s3Key: string; expiresIn: number };
    }>(
      `/interviews/${interviewId}/report/confirm-pdf-upload`,
      { s3Key },
      { params: { userId } },
    );
    return response.data.data;
  },

  /** Server Puppeteer PDF (same pipeline as resume generate-pdf). Updates reportPdfS3Key. */
  generateReportPDF: async (
    interviewId: string,
    htmlContent: string,
    padding?: {
      top: number;
      bottom: number;
      left: number;
      right: number;
    },
    templateCSS?: string,
  ): Promise<{ downloadUrl: string; s3Key: string }> => {
    const response = await apiClient.post<{
      data: { downloadUrl: string; s3Key: string };
    }>(
      `/interviews/${interviewId}/report/generate-pdf`,
      {
        htmlContent,
        padding,
        templateCSS,
      },
      {
        headers: {
          "Content-Type": "application/json",
        },
        timeout: 120000,
      },
    );
    return response.data.data;
  },

  getRecordingVideoUrl: async (
    interviewId: string,
  ): Promise<{ videoUrl: string; expiresIn: number }> => {
    const userId = localStorage.getItem("clerk-user-id");
    if (!userId) {
      throw new Error("User not authenticated");
    }
    const response = await apiClient.get<{
      data: { videoUrl: string; expiresIn: number };
    }>(`/interviews/${interviewId}/recording/video-url`, {
      params: { userId },
    });
    return response.data.data;
  },

  getRecordingUploadUrl: async (
    interviewId: string,
  ): Promise<{ uploadUrl: string; s3Key: string; expiresIn: number }> => {
    const userId = localStorage.getItem("clerk-user-id");
    if (!userId) {
      throw new Error("User not authenticated");
    }
    const response = await apiClient.get<{
      data: { uploadUrl: string; s3Key: string; expiresIn: number };
    }>(`/interviews/${interviewId}/recording/upload-url`, {
      params: { userId },
    });
    return response.data.data;
  },

  saveRecordingKey: async (
    interviewId: string,
    s3Key: string,
    /** "camera" when a phone recorded the camera because it can't share its screen. */
    source?: "screen" | "camera",
  ): Promise<{ s3Key: string; videoUrl: string }> => {
    const userId = localStorage.getItem("clerk-user-id");
    if (!userId) {
      throw new Error("User not authenticated");
    }
    const response = await apiClient.post<{
      data: { s3Key: string; videoUrl: string };
    }>(
      `/interviews/${interviewId}/recording/save-key`,
      { s3Key, ...(source ? { source } : {}) },
      {
        params: { userId },
      },
    );
    return response.data.data;
  },
};

export type CodingProblemPublic = {
  problemId: string;
  title: string;
  statement: string;
  categories: string[];
  difficulty: string;
  skillTags: string[];
  starterCode: Record<string, string>;
  publicTests: Array<{
    input: string;
    expectedOutput: string;
    compareMode?: string;
  }>;
};

export const codingInterviewApi = {
  create: async (
    userId: string,
    data: CreateInterviewRequest,
  ): Promise<{ success: boolean; data: Interview }> => {
    const formData = new FormData();
    formData.append("role", data.role);
    formData.append("experience", data.experience.toString());
    formData.append("language", data.language);
    if (data.department) formData.append("department", data.department);
    if (data.discipline) formData.append("discipline", data.discipline);
    if (data.targetCompany) formData.append("targetCompany", data.targetCompany);
    if (data.useSavedResume) formData.append("useSavedResume", "true");
    if (data.jobDescription) formData.append("jobDescription", data.jobDescription);
    if (data.resume) {
      const resumeBlob = await snapshotFileForUpload(data.resume);
      formData.append("resume", resumeBlob, data.resume.name);
    }
    const response = await apiClient.post<{ success: boolean; data: Interview }>(
      "/coding-interviews",
      formData,
      { params: { userId } },
    );
    return response.data;
  },

  listMine: async (): Promise<Interview[]> => {
    const response = await apiClient.get<{ success: boolean; data: Interview[] }>(
      "/coding-interviews/mine",
    );
    return response.data.data;
  },

  getSession: async (
    interviewId: string,
  ): Promise<{ interview: Interview; problems: CodingProblemPublic[] }> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { interview: Interview; problems: CodingProblemPublic[] };
    }>(`/coding-interviews/${interviewId}/session`);
    return response.data.data;
  },

  startCoding: async (interviewId: string): Promise<Interview> => {
    const response = await apiClient.post<{ success: boolean; data: Interview }>(
      `/coding-interviews/${interviewId}/start-coding`,
    );
    return response.data.data;
  },

  run: async (
    interviewId: string,
    body: {
      problemId: string;
      language: string;
      code: string;
      visibility?: "public" | "all";
    },
  ): Promise<{
    results: Array<{
      index: number;
      passed: boolean;
      expected?: string;
      actual?: string;
      stderr?: string;
      compileOutput?: string;
      status?: string;
      error?: string;
    }>;
    passed: number;
    total: number;
  }> => {
    const response = await apiClient.post<{
      success: boolean;
      data: { results: any[]; passed: number; total: number };
    }>(`/coding-interviews/${interviewId}/run`, body, {
      headers: { "Content-Type": "application/json" },
    });
    return response.data.data;
  },

  submit: async (
    interviewId: string,
    body: { problemId: string; language: string; code: string },
  ): Promise<Interview> => {
    const response = await apiClient.post<{ success: boolean; data: Interview }>(
      `/coding-interviews/${interviewId}/submit`,
      body,
      { headers: { "Content-Type": "application/json" } },
    );
    return response.data.data;
  },

  startDiscussion: async (interviewId: string): Promise<Interview> => {
    const response = await apiClient.post<{ success: boolean; data: Interview }>(
      `/coding-interviews/${interviewId}/start-discussion`,
    );
    return response.data.data;
  },

  markDone: async (interviewId: string): Promise<Interview> => {
    const response = await apiClient.post<{ success: boolean; data: Interview }>(
      `/coding-interviews/${interviewId}/mark-done`,
    );
    return response.data.data;
  },
};

export type SubscriptionActivationState =
  | "none"
  | "pending"
  | "active"
  | "failed";

export interface Subscription {
  plan: SubscriptionPlanSlug;
  status: "active" | "cancelled" | "expired";
  isExpired?: boolean;
  needsRenewal?: boolean;
  activationState?: SubscriptionActivationState;
  interviewsUsed?: number;
  interviewsLimit?: number;
  creditsAvailable?: number;
  creditsUsed?: number;
  minimumRequired?: number;
  currentPeriodEnd?: string;
  expiredPlanId?: string;
  resetDate?: string;
  autoRenew?: boolean;
  pendingPayment?: {
    plan?: SubscriptionPlanSlug;
    planDisplayName?: string;
    amount: number;
    billingCycle?: string;
    subscriptionId?: string;
    mandateAuthorizedAt?: string | null;
  } | null;
  failedPayment?: {
    plan?: SubscriptionPlanSlug;
    amount: number;
    failedAt?: string;
  } | null;
}

export interface CreditBalance {
  available: number;
  total: number;
  used: number;
}

export interface InterviewLimitCheck {
  allowed: boolean;
  reason?: string;
  isExpired?: boolean;
  creditsAvailable?: number;
  minimumRequired?: number;
  ratePerMinute?: number;
  upgradePlan?: string;
  gate?: "trial_required" | "upgrade_required" | "insufficient_credits";
  interviewsUsed?: number;
  interviewsLimit?: number;
}

export interface RazorpayOrder {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
  subscriptionId?: string;
  originalAmount?: number;
  discountAmount?: number;
  finalAmount?: number;
  couponCode?: string;
  discountPercent?: number;
  referralCode?: string;
  referralDiscountPercent?: number;
}

export type AdminCoupon = {
  id: string;
  code: string;
  discountPercent: number;
  maxUses: number | null;
  usedCount: number;
  quota: number | "unlimited";
  isActive: boolean;
  isDefaultWelcome: boolean;
  validForFirstMonthOnly: boolean;
  expiresAt: string | null;
  createdAt: string;
  status: "active" | "inactive" | "expired" | "exhausted";
};

export type AdminCouponRedemption = {
  id: string;
  clerkId: string;
  email: string | null;
  name: string | null;
  plan: string | null;
  billingCycle: "monthly" | "quarterly" | "yearly" | null;
  discountPercent: number;
  originalAmount: number;
  discountAmount: number;
  finalAmount: number;
  redeemedAt: string;
};

export type AdminCouponDetail = {
  coupon: AdminCoupon;
  redemptions: AdminCouponRedemption[];
  planBreakdown: Array<{ plan: string; count: number }>;
  total: number;
  limit: number;
  skip: number;
};

export type AppliedCoupon = {
  applied: true;
  couponId: string;
  code: string;
  discountPercent: number;
  originalAmount: number;
  discountAmount: number;
  finalAmount: number;
  appliedAutomatically: boolean;
  message: string;
};

export const couponApi = {
  apply: async (body: {
    code?: string;
    plan: string;
    billingCycle?: "monthly" | "quarterly" | "yearly";
  }): Promise<AppliedCoupon | { applied: false }> => {
    const response = await apiClient.post<{
      data: AppliedCoupon | { applied: false };
    }>("/coupons/apply", body);
    return response.data.data;
  },
};

export type AffiliatePayout = {
  id: string;
  amountRequested: number;
  status: "pending" | "paid" | "rejected";
  upiId: string;
  bankDetails: string | null;
  requestedAt: string;
  paidAt: string | null;
  reviewNote: string | null;
};

export type AffiliateStats = {
  registered: boolean;
  referralCode: string | null;
  referralPath: string | null;
  totalClicks: number;
  totalConversions: number;
  totalEarnings: number;
  availableBalance: number;
  minPayoutRupees: number;
  canRequestPayout: boolean;
  hasPendingPayout: boolean;
  upiId: string | null;
  bankDetails: string | null;
  referralDiscountPercent: number;
  partnerCommissionPercent: number;
  payouts: AffiliatePayout[];
};

export type AffiliateProgramSettings = {
  referralDiscountPercent: number;
  partnerCommissionPercent: number;
  minPayoutRupees: number;
  updatedAt: string | null;
};

export type AdminAffiliate = {
  id: string;
  clerkId: string;
  email: string | null;
  name: string | null;
  referralCode: string;
  totalClicks: number;
  totalConversions: number;
  totalEarnings: number;
  availableBalance: number;
  isActive: boolean;
  createdAt: string;
};

export type AdminAffiliateConversion = {
  id: string;
  referredClerkId: string;
  referredEmail: string | null;
  referredName: string | null;
  plan: string | null;
  billingCycle: string | null;
  paymentAmount: number;
  commissionPercent: number;
  commissionAmount: number;
  createdAt: string;
};

export type AdminAffiliateDetail = AdminAffiliate & {
  upiId: string | null;
  bankDetails: string | null;
  referralPath: string;
  updatedAt: string;
  payouts: AffiliatePayout[];
  conversions: AdminAffiliateConversion[];
};

export type AdminAffiliatePayout = AffiliatePayout & {
  affiliateId: string;
  clerkId: string;
  email: string | null;
  name: string | null;
  referralCode: string | null;
};

export const affiliateApi = {
  register: async (): Promise<AffiliateStats> => {
    const response = await apiClient.post<{ data: AffiliateStats }>(
      "/affiliate/register",
    );
    return response.data.data;
  },
  stats: async (): Promise<AffiliateStats> => {
    const response = await apiClient.get<{ data: AffiliateStats }>(
      "/affiliate/stats",
    );
    return response.data.data;
  },
  requestPayout: async (body: {
    amount?: number;
    upiId: string;
    bankDetails?: string;
  }): Promise<AffiliateStats> => {
    const response = await apiClient.post<{ data: AffiliateStats }>(
      "/affiliate/request-payout",
      body,
    );
    return response.data.data;
  },
  track: async (body: {
    code: string;
    visitorId: string;
  }): Promise<{ counted: boolean; referralCode: string | null }> => {
    const response = await apiClient.post<{
      data: { counted: boolean; referralCode: string | null };
    }>("/affiliate/track", body);
    return response.data.data;
  },
};

export const paymentApi = {
  createOrder: async (
    plan: SelfServePlanSlug,
    billingCycle: "monthly" | "quarterly" | "yearly" = "monthly",
    couponCode?: string,
    referralCode?: string,
  ): Promise<RazorpayOrder> => {
    const response = await apiClient.post<{ data: RazorpayOrder }>(
      "/payments/create-order",
      {
        plan,
        billingCycle,
        ...(couponCode ? { couponCode } : {}),
        ...(referralCode ? { referralCode } : {}),
      },
    );
    return response.data.data;
  },

  createTrialOrder: async (): Promise<RazorpayOrder> => {
    const response = await apiClient.post<{ data: RazorpayOrder }>(
      "/payments/create-trial-order",
    );
    return response.data.data;
  },

  purchaseCredits: async (creditAmount: number): Promise<RazorpayOrder> => {
    const response = await apiClient.post<{ data: RazorpayOrder }>(
      "/payments/purchase-credits",
      { creditAmount },
    );
    return response.data.data;
  },

  cancelSubscription: async (): Promise<{
    success: boolean;
    message: string;
  }> => {
    const response = await apiClient.post<{
      success: boolean;
      message: string;
    }>("/payments/cancel-subscription");
    return response.data;
  },

  getCreditBalance: async (): Promise<{
    total: number;
    used: number;
    available: number;
    expiring: Array<{ amount: number; expiryDate: Date }>;
  }> => {
    const response = await apiClient.get<{
      success: boolean;
      balance: {
        total: number;
        used: number;
        available: number;
        expiring: Array<{ amount: number; expiryDate: Date }>;
      };
    }>("/payments/credit-balance");
    return response.data.balance;
  },

  reactivateSubscription: async (): Promise<{
    success: boolean;
    message: string;
  }> => {
    const response = await apiClient.post<{
      success: boolean;
      message: string;
    }>("/payments/reactivate-subscription");
    return response.data;
  },

  verifyPayment: async (
    razorpayOrderId: string,
    razorpayPaymentId: string,
    razorpaySignature: string,
  ): Promise<{
    subscription: Subscription | null;
    activationStatus?: SubscriptionActivationState;
  }> => {
    const response = await apiClient.post<{
      data: {
        subscription: Subscription | null;
        activationStatus?: SubscriptionActivationState;
      };
    }>("/payments/verify", {
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });
    return response.data.data;
  },

  syncPendingSubscription: async (): Promise<Subscription | null> => {
    const response = await apiClient.post<{ data: Subscription | null }>(
      "/payments/sync-pending-subscription",
    );
    return response.data.data;
  },

  getSubscription: async (): Promise<Subscription | null> => {
    const response = await apiClient.get<{ data: Subscription | null }>(
      "/payments/subscription",
    );
    return response.data.data;
  },

  checkInterviewLimit: async (
    type: InterviewCreditType = "aiMockInterview",
  ): Promise<InterviewLimitCheck> => {
    const response = await apiClient.get<{ data: InterviewLimitCheck }>(
      "/payments/check-limit",
      { params: { type } },
    );
    return response.data.data;
  },
};

export type PlanEntitlements = {
  aiMockInterview: boolean;
  codingRound: boolean;
  systemDesign: boolean;
  behavioralMock: boolean;
  resumeDesign: boolean;
  resumeDownload: boolean;
  atsChecker: boolean;
  atsOptimizer: boolean;
  oneClickResumeOptimizer: boolean;
  detailedInterviewReport: boolean;
  ixScore: boolean;
  ixCertifiedBadge: boolean;
  growthTracking: boolean;
  targetCompanyPractice: boolean;
  advancedAiModels: boolean;
  whiteboard: boolean;
  peerInterviewBooking: boolean;
  freePeerInterviewsPerPeriod: number;
};

export type ResolvedEntitlements = {
  plan: SubscriptionPlanSlug;
  status: string;
  periodEnd?: string;
  needsRenewal: boolean;
  entitlements: PlanEntitlements;
  grantedPlatformFeatures?: string[];
  creditRates: {
    aiMockInterview: number;
    codingRound: number;
    systemDesign: number;
  };
  creditsAvailable: number;
  peerInterviewsRemaining: number;
  trial: {
    hasPurchased: boolean;
    canPurchase: boolean;
  };
  isFreeTier: boolean;
  hasActiveTrial: boolean;
  canPurchaseTrial: boolean;
  showTrialUpsell: boolean;
  /**
   * Set when the request runs in the institute workspace: the institute's contract decides access
   * (students) and no trial or upgrade is offered (everyone). Null in personal context.
   */
  workspace?: InstituteWorkspace | null;
};

export type InstituteWorkspace = {
  context: "institute";
  role: "student" | "staff";
  institution: { id: string; name: string };
  products: { aiMockInterview: boolean; codingRound: boolean; systemDesign: boolean } | null;
  /** Students only: personal-account menu items this institute shows (null for staff). */
  studentMenu: Record<import("@/lib/b2b/studentMenu").StudentMenuKey, boolean> | null;
};

export const entitlementApi = {
  getEntitlements: async (): Promise<ResolvedEntitlements> => {
    const response = await apiClient.get<{ data: ResolvedEntitlements }>(
      "/entitlements",
    );
    return response.data.data;
  },
};

export type ExtensionSessionPayload = {
  tokenId: string;
  token: string;
  prefix: string;
  name: string;
};

export const extensionApi = {
  createSession: async (): Promise<ExtensionSessionPayload> => {
    const response = await apiClient.post<{
      success: boolean;
      data: ExtensionSessionPayload;
    }>("/extension/v1/session");
    return response.data.data;
  },
};

export type StartTrialResult = {
  periodEnd: string;
  creditsGranted: number;
  subscriptionId: string;
  entitlements: ResolvedEntitlements;
};

export const trialApi = {
  startTrial: async (): Promise<StartTrialResult> => {
    const response = await apiClient.post<{
      success: boolean;
      data: StartTrialResult;
      message: string;
    }>("/trial/start");
    return response.data.data;
  },
};

// Resume Types
export interface ResumeTemplate {
  id: string;
  name: string;
  category: "simple" | "modern" | "creative";
  description: string;
  preview: string;
  colors: {
    primary: string;
    secondary: string;
    accent: string;
    text: string;
    background: string;
  };
  layout: {
    headerStyle: "centered" | "left" | "two-column" | "full-width";
    sectionSpacing: number;
    fontFamily: string;
    fontSize: {
      heading: number;
      subheading: number;
      body: number;
    };
  };
  atsOptimized: boolean;
}

export interface Resume {
  _id: string;
  resumeId: string;
  userId: string;
  /** Server bumps this on every content edit; used to detect saves from another tab/device. */
  revision?: number;
  /** What the AI build left for the user: number slots, skills to confirm, suggestions, evidence. */
  aiBuildMeta?: AiBuildMeta;
  title: string;
  templateId: string;
  content: {
    personalInfo: {
      fullName?: string;
      email?: string;
      phone?: string;
      location?: string;
      linkedin?: string;
      github?: string;
      /** Link text shown on the page ("GitHub"); linkedin / github / website keep the URL. */
      linkedinLabel?: string;
      githubLabel?: string;
      websiteLabel?: string;
      portfolio?: string;
      yearsOfExperience?: string; // Years of experience (e.g., "5 years", "3+ years")
      profilePicture?: string; // S3 key for profile picture
      dateOfBirth?: string;
      nationality?: string;
      passport?: string;
      passportNo?: string;
      passportPlaceOfIssue?: string;
      passportDateOfIssue?: string;
      passportDateOfExpiry?: string;
      maritalStatus?: string;
      militaryService?: string;
      drivingLicense?: string;
      gender?: string;
      disability?: string;
      visa?: string;
      website?: string;
      medium?: string;
      orcid?: string;
      skype?: string;
      bluesky?: string;
      threads?: string;
      x?: string;
    };
    experience: Array<{
      id: string;
      company: string;
      position: string;
      location?: string;
      startDate: string;
      endDate?: string;
      current: boolean;
      description: string | string[]; // Support both HTML string and array
      achievements?: string[];
    }>;
    education: Array<{
      id: string;
      institution: string;
      degree: string;
      field?: string;
      location?: string;
      startDate: string;
      endDate?: string;
      gpa?: string;
      percentage?: string;
      description?: string | string[];
      honors?: string[];
    }>;
    skills?: string | string[]; // Consolidated skills field (supports both string and array)
    projects?: Array<{
      id: string;
      name: string;
      description: string;
      /** Comma-separated string or array (array for backwards compatibility) */
      technologies: string | string[];
      link?: string;
      github?: string;
      startDate?: string;
      endDate?: string;
      current?: boolean;
    }>;
    achievements?: Array<{
      id: string;
      title: string;
      description: string;
      date?: string;
    }>;
    certificates?: Array<{
      id: string;
      title: string;
      issuer: string;
      issueDate?: string;
      expiryDate?: string;
      certificateId?: string;
      link?: string;
    }>;
    awards?: Array<{
      id: string;
      title: string;
      issuer: string;
      date?: string;
      description?: string;
    }>;
    interests?: string;
    references?: Array<{
      id: string;
      name: string;
      position: string;
      company: string;
      email?: string;
      phone?: string;
    }>;
    publications?: Array<{
      id: string;
      title: string;
      publisher: string;
      date?: string;
      link?: string;
    }>;
    courses?: Array<{
      id: string;
      name: string;
      institution: string;
      date?: string;
      description?: string;
    }>;
    organisations?: Array<{
      id: string;
      name: string;
      role: string;
      startDate?: string;
      endDate?: string;
      current?: boolean;
      description?: string;
    }>;
    declaration?: string;
    languages?: string | Array<{ name: string; level?: number }>; // HTML, plain text, or array of objects
    customSections?: Array<{
      id: string;
      title: string;
      content: string; // HTML content
    }>;
  };
  profileSummary?: string; // Top-level field, separate from personalInfo
  sectionOrder?: Array<{
    id: string;
    type: string;
    title: string;
    visible: boolean;
    column?: "left" | "right"; // For double column layout
  }>;
  layout?: {
    type: "single" | "double";
    columnWidths?: {
      left: number;
      right: number;
    };
    padding?: {
      top: number;
      bottom: number;
      left: number;
      right: number;
    };
    /** Blank trailing pages removed by the user in the editor preview. */
    dismissedEmptyTrailingPages?: number;
    /** Date style picked in the Style panel ("auto" / "MM/YYYY" / "Mon YYYY" / …). */
    dateFormat?: string;
    /** Per-section designs picked on the page ({ skills: "columns-3" }); see resume-section-designs. */
    sectionDesigns?: Record<string, string>;
    /** The column widths are the person's own (Style panel), not the design's. */
    columnWidthsSet?: boolean;
  };
  atsScore?: number;
  /** GET one resume: false when it has been edited since its last full ATS check. */
  atsScoreCurrent?: boolean;
  atsFeedback?: ATSReportV3 | LegacyATSFeedback;
  jobMatchScore?: number;
  jobMatchFeedback?: {
    matchScore: number;
    verdict: "strong" | "moderate" | "weak";
    tailorRecommended: boolean;
    headline: string;
    summary: string;
    matchedSkills: string[];
    missingSkills: string[];
    strengths: string[];
    gaps: string[];
    jdHash?: string;
    scoredAt?: string;
  };
  atsImprovementMeta?: {
    improvedAt: string;
    previousScore?: number;
    suppressedCheckIds: import("@/types/atsReport").ATSCheckId[];
  };
  atsIgnoredIssues?: import("@/types/atsReport").ATSIgnoredIssue[];
  atsScoringContext?: {
    rawPdfText?: string;
    lastJobDescription?: string;
    /** Designs ranked by how close they are to the uploaded PDF (saved at upload: the PDF isn't kept). */
    designMatch?: { order: string[]; closest: string | null };
  };
  isDefault?: boolean;
  pdfS3Key?: string; // S3 key for generated PDF
  thumbnailS3Key?: string; // S3 key for resume thumbnail
  /** Signed link to the resume's own thumbnail (resume list only); null until first rendered. */
  thumbnailUrl?: string | null;
  /** The thumbnail shows an older revision (a new one is being rendered). */
  thumbnailStale?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LegacyATSFeedback {
  score: number;
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
  details?: {
    formatting?: { score: number; issues: string[]; improvements: string[] };
    content?: { score: number; issues: string[]; improvements: string[] };
    keywords?: { score: number; issues: string[]; improvements: string[] };
    structure?: { score: number; issues: string[]; improvements: string[] };
  };
}

export interface RecalculateATSOptions {
  jobDescription?: string;
  rawPdfText?: string;
  /** SHA-256 of the uploaded PDF, on the check right after an upload. */
  sourceFileHash?: string;
  fileMetadata?: {
    fileName: string;
    fileSizeBytes: number;
    mimeType: string;
    rawTextLength?: number;
  };
}

/** What Super Admin sees of a template's stored design (the `resume_templates` record). */
export interface ResumeTemplateDesignSummary {
  /** False when the database has no record yet (the server shows the code copy). */
  stored: boolean;
  revision: number;
  hash: string;
  syncedAt: string | null;
  fontFamily: string | null;
  layoutType: string | null;
  columnWidths: { left: number; right: number } | null;
  headerStyle: string | null;
  colors: string[];
  cssChars: number;
}

/** Super Admin row for a resume template switch. */
export interface AdminResumeTemplateRow {
  id: string;
  /** Edited name when Super Admin renamed it, else the coded one. */
  name: string;
  category: string;
  /** Older servers leave these out. */
  codeName?: string;
  codeCategory?: string;
  edited?: boolean;
  enabled: boolean;
  resumeCount: number;
  /** 1-based place in the display order (older servers leave it out). */
  position?: number;
  design?: ResumeTemplateDesignSummary | null;
}

export interface AdminResumeTemplateList {
  templates: AdminResumeTemplateRow[];
  /** False until an order is saved: every page keeps its built-in order. */
  customOrder: boolean;
}

/** A template's full stored design: style, design structure and CSS. */
export interface AdminResumeTemplateDesign {
  templateId: string;
  name: string;
  category: string;
  description: string;
  thumbnailPath: string;
  atsOptimized: boolean;
  config: {
    template: Record<string, unknown>;
    style: Record<string, unknown> | null;
    structure: {
      rendering: Record<string, unknown> | null;
      defaultSectionOrder: unknown[] | null;
      sections: string[];
    };
  };
  css: string;
  configHash: string;
  cssHash: string;
  hash: string;
  previousHash?: string;
  revision: number;
  inCode: boolean;
  syncedAt: string | null;
  stored: boolean;
  matchesCode: boolean;
  /** Super Admin's edits (older servers leave these out). */
  overrides?: import("@/lib/resume-template-overrides").ResumeTemplateOverrides | null;
  overridesRevision?: number;
  overridesUpdatedAt?: string | null;
  overridesUpdatedBy?: string;
  overrideHistory?: {
    revision: number;
    overrides: import("@/lib/resume-template-overrides").ResumeTemplateOverrides | null;
    updatedBy?: string;
    updatedAt: string | null;
  }[];
}

/** GET /config/resume-templates: what every template list hides and how it's ordered. */
export interface ResumeTemplateAvailability {
  disabledTemplateIds: string[];
  /** Every template id in display order; empty until Super Admin saves one. */
  templateOrder: string[];
  /** Super Admin's edits by template id (edited templates only). */
  overrides: Record<string, import("@/lib/resume-template-overrides").PublishedTemplateOverrides>;
}

/** One sample-data finding from POST /resumes/placeholder-check. */
export interface ResumePlaceholderIssue {
  field: string;
  message: string;
}

/** One full ATS check, as kept in the resume's history (scores and statuses only). */
export type AtsHistoryEntry = {
  _id: string;
  score: number;
  jobMatchScore?: number;
  mode?: string;
  issueCount: number;
  categories: Record<string, number>;
  checks: { id: string; category: string; status: string; score: number; issueCount: number }[];
  source: "full" | "claim";
  createdAt: string;
};

export type SectionAiResult = { entries: Array<{ index: number; lines: string[] }>; dropped: number };

export const resumeApi = {
  /**
   * Get All Templates
   * Uses auto-discovery template loader for seamless template management
   * No need to manually update this code when adding new templates
   */
  getTemplates: async (): Promise<ResumeTemplate[]> => {
    const { TemplateLoader } = await import("./templateLoader");
    return TemplateLoader.loadAllTemplates();
  },

  /**
   * Templates users can pick now, in Super Admin's order (Super Admin can turn templates off).
   * `keepId` keeps the resume's current template in the list even when it's disabled.
   */
  /** Body columns of an old resume's first page (small JPEG data URL), for "closest design first". */
  designFeatures: async (image: string): Promise<{ columns: 1 | 2 }> => {
    const response = await apiClient.post<{ data: { columns: 1 | 2 } }>(
      "/resumes/design-features",
      { image },
      { timeout: 20000 },
    );
    return response.data.data;
  },

  getSelectableTemplates: async (keepId?: string | null): Promise<ResumeTemplate[]> => {
    const [{ TemplateLoader }, availability] = await Promise.all([
      import("./templateLoader"),
      import("./resume-template-availability"),
    ]);
    const [all, settings] = await Promise.all([
      TemplateLoader.loadAllTemplates(),
      availability.fetchResumeTemplateAvailability(),
    ]);
    return availability.arrangeResumeTemplates(all, settings, keepId);
  },

  /**
   * Get Single Template
   * Loads a specific template by ID using the template loader
   */
  getTemplate: async (templateId: string): Promise<ResumeTemplate> => {
    const { TemplateLoader } = await import("./templateLoader");
    const config = await TemplateLoader.loadTemplate(templateId);
    return config.template;
  },

  create: async (
    userId: string,
    data: {
      title?: string;
      templateId: string;
      content?: Partial<Resume["content"]>;
      sectionOrder?: Resume["sectionOrder"];
      layout?: Resume["layout"];
      atsScoringContext?: Resume["atsScoringContext"];
      /** Set true for ATS checker so it does not count toward resume limit */
      forAtsCheckOnly?: boolean;
      /** Source resume id when copying; the copy may keep a disabled template. */
      duplicateOf?: string;
      /** What the AI build left for the user (Resume Writer v2). */
      aiBuildMeta?: AiBuildMeta;
    },
  ): Promise<Resume> => {
    const response = await apiClient.post<{ data: Resume }>(
      `/users/${userId}/resumes`,
      data,
    );
    return response.data.data;
  },

  /**
   * How ATS software reads this resume: the server builds the same PDF as Export (in memory,
   * nothing saved) and reads its text the ways ATS parsers do.
   */
  atsParsePreview: async (
    resumeId: string,
    htmlContent: string,
    templateCSS: string,
  ): Promise<AtsParseResult> => {
    const response = await apiClient.post<{ data: AtsParseResult }>(
      `/resumes/${resumeId}/ats-parse-preview`,
      { htmlContent, templateCSS },
      { timeout: 90000 },
    );
    return response.data.data;
  },

  /** Seven-day link to the resume's latest compiled PDF (409 PDF_NOT_READY if none). */
  createShareLink: async (resumeId: string): Promise<{ url: string; expiresAt: string }> => {
    const response = await apiClient.post<{ data: { url: string; expiresAt: string } }>(
      `/resumes/${resumeId}/share-link`,
    );
    return response.data.data;
  },

  listVersions: async (resumeId: string): Promise<Array<{ versionId: string; title: string; templateId: string; createdAt: string }>> => {
    const response = await apiClient.get<{ data: Array<{ versionId: string; title: string; templateId: string; createdAt: string }> }>(
      `/resumes/${resumeId}/versions`,
    );
    return response.data.data ?? [];
  },

  getVersion: async (
    resumeId: string,
    versionId: string,
  ): Promise<Pick<Resume, "title" | "templateId" | "content" | "profileSummary" | "sectionOrder" | "layout"> & { versionId: string; createdAt: string }> => {
    const response = await apiClient.get<{ data: never }>(`/resumes/${resumeId}/versions/${versionId}`);
    return response.data.data;
  },

  restoreVersion: async (resumeId: string, versionId: string, asCopy = false): Promise<Resume> => {
    const response = await apiClient.post<{ data: Resume }>(`/resumes/${resumeId}/versions/${versionId}/restore`, { asCopy });
    return response.data.data;
  },

  /** Up to three AI rewordings of one bullet or the summary (never adds numbers). */
  aiRewrite: async (body: {
    text: string;
    /** newBullet: one more line for a role, from its own lines (text = the lines, one per row). */
    kind: "bullet" | "summary" | "newBullet";
    role?: string;
    company?: string;
    targetRole?: string;
    /** Tailor toward this job (summary rewrites from the job panel). */
    jobDescription?: string;
    /** The finding the rewrite should fix, e.g. "Bullet too short: only 8 words". */
    goal?: string;
    /** How the person wants it ("more concise"); facts are still never invented. */
    instruction?: string;
    /** Options shorter than this are dropped. */
    minWords?: number;
    /** Job keywords the resume doesn't have; options that claim them are dropped. */
    avoidTerms?: string[];
  }): Promise<{ options: string[]; /** The finding asks for facts only the person has. */ needsDetails: boolean }> => {
    const response = await apiClient.post<{ data: { suggestions: string[]; needsDetails?: boolean } }>("/resumes/ai-rewrite", body, {
      timeout: 60000,
    });
    return { options: response.data.data.suggestions ?? [], needsDetails: !!response.data.data.needsDetails };
  },

  /** A cover letter from the resume (and the job post): facts only. */
  aiCoverLetter: async (body: { resumeText: string; name?: string; jobDescription?: string; company?: string; role?: string; tone?: string }): Promise<{ text: string; dropped: number }> => {
    const response = await apiClient.post<{ data: { text: string; dropped: number } }>("/resumes/ai-cover-letter", body, { timeout: 90000 });
    return response.data.data;
  },

  /** Section AI: write an empty section or rewrite a filled one (previewed before it goes in). */
  aiSection: async (body: {
    sectionType: string;
    sectionTitle?: string;
    entries: Array<{ index: number; title: string; lines: string[] }>;
    note?: string;
    instruction?: string;
    targetRole?: string;
    seniority?: string;
    industry?: string;
    resumeText?: string;
    /** Up to 3 versions to choose from. */
    variants?: number;
    /** One line back for each line sent, in the same order (selected bullets). */
    keepLines?: boolean;
  }): Promise<SectionAiResult & { options: SectionAiResult[] }> => {
    const response = await apiClient.post<{ data: SectionAiResult & { options?: SectionAiResult[] } }>("/resumes/ai-section", body, { timeout: 90000 });
    const data = response.data.data;
    // An older server sends one version only.
    return { ...data, options: data.options?.length ? data.options : [{ entries: data.entries, dropped: data.dropped }] };
  },

  /** Orphan skills: where each one honestly belongs on the resume (the user confirms each). */
  aiSkillPlacement: async (body: { skills: string[]; entries: SkillPlacementEntry[]; targetRole?: string; vocabulary?: string }): Promise<SkillPlacement[]> => {
    const response = await apiClient.post<{ data: { placements: SkillPlacement[] } }>("/resumes/ai-skill-placement", body, { timeout: 60000 });
    return response.data.data.placements ?? [];
  },

  /** "Can you defend this line?": the follow-ups an interviewer would ask about one resume line. */
  aiDefend: async (body: { text: string; role?: string; company?: string; targetRole?: string }): Promise<{ question: string; showWith: string }[]> => {
    const response = await apiClient.post<{ data: { questions: { question: string; showWith: string }[] } }>("/resumes/ai-defend", body, {
      timeout: 60000,
    });
    return response.data.data.questions ?? [];
  },

  /**
   * Sample/placeholder data in the resume's key fields ("Your Name", "Sample Job 1", …).
   * The server owns the rules (same check gates hackathon submission). Posts the
   * content so unsaved editor edits are checked.
   */
  /**
   * The content without the template's sample entries (nothing is saved). `remaining` is sample
   * data only the user can fix (their name, job title, email).
   */
  cleanupPlaceholders: async (
    content: Resume["content"],
  ): Promise<{ content: Resume["content"]; removed: string[]; remaining: ResumePlaceholderIssue[] }> => {
    const response = await apiClient.post<{
      data: { content: Resume["content"]; removed: string[]; remaining: ResumePlaceholderIssue[] };
    }>("/resumes/placeholder-cleanup", { content });
    return response.data.data;
  },

  checkPlaceholders: async (
    content: Resume["content"] | undefined,
  ): Promise<ResumePlaceholderIssue[]> => {
    if (!content) return [];
    const response = await apiClient.post<{ data: { issues: ResumePlaceholderIssue[] } }>(
      "/resumes/placeholder-check",
      { content },
    );
    return response.data.data.issues ?? [];
  },

  list: async (userId: string): Promise<Resume[]> => {
    const response = await apiClient.get<{ data: Resume[] }>(
      `/users/${userId}/resumes`,
    );
    return response.data.data;
  },

  getDefault: async (userId: string): Promise<Resume | null> => {
    const response = await apiClient.get<{ data: Resume | null }>(
      `/users/${userId}/resumes/default`,
    );
    return response.data.data;
  },

  checkResumeLimit: async (): Promise<{
    allowed: boolean;
    reason?: string;
    resumesCreated?: number;
    resumesLimit?: number;
  }> => {
    const response = await apiClient.get<{
      data: {
        allowed: boolean;
        reason?: string;
        resumesCreated?: number;
        resumesLimit?: number;
      };
    }>("/resume-limit");
    return response.data.data;
  },

  get: async (resumeId: string): Promise<Resume> => {
    const response = await apiClient.get<{ data: Resume }>(
      `/resumes/${resumeId}`,
    );
    return response.data.data;
  },

  update: async (
    resumeId: string,
    data: {
      title?: string;
      templateId?: string;
      content?: Partial<Resume["content"]>;
      profileSummary?: string;
      sectionOrder?: Resume["sectionOrder"];
      layout?: Resume["layout"];
      isDefault?: boolean;
      pdfS3Key?: string;
      atsScoringContext?: Resume["atsScoringContext"];
      /** What the AI build left for the user; null clears it. */
      aiBuildMeta?: AiBuildMeta | null;
    },
  ): Promise<Resume> => {
    const baseRevision = resumeRevisions.get(resumeId);
    const response = await apiClient.put<{ data: Resume }>(
      `/resumes/${resumeId}`,
      baseRevision === undefined ? data : { ...data, baseRevision },
      {
        headers: {
          "Content-Type": "application/json",
        },
      },
    );
    return response.data.data;
  },

  delete: async (resumeId: string): Promise<void> => {
    await apiClient.delete(`/resumes/${resumeId}`);
  },

  /**
   * Full duplicate: loads the source resume and creates a new one with the same
   * template, content, section order, layout, and profile summary. Avoids the
   * server-only duplicate route when it omits nested fields or runs slow side effects.
   */
  duplicate: async (resumeId: string, title?: string): Promise<Resume> => {
    const source = await resumeApi.get(resumeId);
    const userId = source.userId;

    const baseTitle = source.title?.trim() || "Resume";
    const copyTitle =
      title?.trim() ||
      (baseTitle.toLowerCase().startsWith("copy of ")
        ? baseTitle
        : `Copy of ${baseTitle}`);

    const clone = <T,>(v: T | undefined): T | undefined => {
      if (v === undefined) return undefined;
      return structuredClone(v);
    };

    let created = await resumeApi.create(userId, {
      templateId: source.templateId,
      // Lets the copy keep its template even if Super Admin has since disabled it.
      duplicateOf: source.resumeId,
      title: copyTitle,
      content: clone(source.content) ?? {},
      sectionOrder: clone(source.sectionOrder),
      layout: clone(source.layout),
    });

    const patch: {
      profileSummary?: string;
      isDefault?: boolean;
    } = {};
    if (source.profileSummary !== undefined) {
      patch.profileSummary = source.profileSummary;
    }
    if (source.isDefault) {
      patch.isDefault = false;
    }
    if (Object.keys(patch).length > 0) {
      created = await resumeApi.update(created.resumeId, patch);
    }

    return created;
  },

  recalculateATS: async (
    resumeId: string,
    options: RecalculateATSOptions = {},
  ): Promise<Resume> => {
    const response = await apiClient.post<{ data: Resume }>(
      `/resumes/${resumeId}/ats-score`,
      options,
      {
        timeout: 180000,
      },
    );
    return response.data.data;
  },

  improveFromATS: async (
    resumeId: string,
    options: {
      jobDescription?: string;
      matchInsights?: unknown;
      /** "Fix all with AI": fix the ATS findings, even when the resume has a saved job. */
      fixFindings?: boolean;
    } = {},
  ): Promise<Resume> => {
    const response = await apiClient.post<{ data: Resume }>(
      `/resumes/${resumeId}/improve-from-ats`,
      options,
      {
        timeout: 300000,
      },
    );
    return response.data.data;
  },

  /**
   * Retarget an existing resume to a job description via the section-by-section
   * tailoring pipeline. Returns tailored content WITHOUT persisting so the
   * editor can apply it as an undoable change.
   */
  tailorToJobDescription: async (
    resumeId: string,
    options: {
      jobDescription: string;
      matchInsights?: unknown;
    },
  ): Promise<{
    content: Resume["content"];
    profileSummary?: string;
    sectionOrder: NonNullable<Resume["sectionOrder"]>;
    jobDescription: string;
    aiBuildMeta?: AiBuildMeta;
  }> => {
    const response = await apiClient.post<{
      data: {
        content: Resume["content"];
        profileSummary?: string;
        sectionOrder: NonNullable<Resume["sectionOrder"]>;
        jobDescription: string;
        aiBuildMeta?: AiBuildMeta;
      };
    }>(
      `/resumes/${resumeId}/tailor-to-jd`,
      {
        jobDescription: trimJobDescriptionForSend(options.jobDescription),
        matchInsights: options.matchInsights,
      },
      { timeout: 300000 },
    );
    return response.data.data;
  },

  improveATSIssue: async (
    resumeId: string,
    body: {
      checkId: string;
      categoryLabel?: string;
      issue: import("@/types/atsReport").ATSIssue;
      userPrompt?: string;
    },
  ): Promise<{
    improvedContent: string;
    sourceContent: string;
    contentType: "bullet" | "paragraph" | "text";
  }> => {
    const response = await apiClient.post<{
      data: {
        improvedContent: string;
        sourceContent: string;
        contentType: "bullet" | "paragraph" | "text";
      };
    }>(`/resumes/${resumeId}/ats-improve-issue`, body, {
      timeout: 60000,
    });
    return response.data.data;
  },

  /**
   * Update ATS findings after an edit without the AI (fixed findings drop). The
   * returned atsScore is the last full-check score — rescore does not change it.
   * null = no report yet, or a newer edit/check got there first.
   */
  rescoreATS: async (
    resumeId: string,
  ): Promise<{ atsScore: number; atsFeedback: NonNullable<Resume["atsFeedback"]> } | null> => {
    const response = await apiClient.post<{ data: { atsScore: number; atsFeedback: NonNullable<Resume["atsFeedback"]> } | null }>(
      `/resumes/${resumeId}/ats-rescore`,
    );
    return response.data.data;
  },

  /** The resume's last full ATS checks (newest first), for progress over time. */
  getATSHistory: async (resumeId: string): Promise<AtsHistoryEntry[]> => {
    const response = await apiClient.get<{ data: AtsHistoryEntry[] }>(`/resumes/${resumeId}/ats-history`);
    return response.data.data ?? [];
  },

  /** Brings back every finding set aside (Ignore / Mark as fixed); the score stays. */
  restoreIgnoredATSIssues: async (resumeId: string): Promise<Resume> => {
    const response = await apiClient.post<{ data: Resume }>(`/resumes/${resumeId}/ats-restore-ignored`, {});
    return response.data.data;
  },

  ignoreATSIssue: async (
    resumeId: string,
    body: {
      checkId: string;
      issue: import("@/types/atsReport").ATSIssue;
      /** "fixed": a suggestion was put in, and `line` is the line as it reads now. */
      reason?: "dismissed" | "fixed";
      line?: string;
      /** Skills set aside from "Skills not shown in your work": never listed again. */
      skills?: string[];
    },
  ): Promise<Resume> => {
    const response = await apiClient.post<{ data: Resume }>(
      `/resumes/${resumeId}/ats-ignore-issue`,
      body,
    );
    return response.data.data;
  },

  getPresignedUploadUrl: async (
    resumeId: string,
  ): Promise<{ uploadUrl: string; s3Key: string }> => {
    const response = await apiClient.get<{
      data: { uploadUrl: string; s3Key: string };
    }>(`/resumes/${resumeId}/pdf-upload-url`);
    return response.data.data;
  },

  confirmPDFUpload: async (
    resumeId: string,
    s3Key: string,
  ): Promise<{ downloadUrl: string; s3Key: string }> => {
    const response = await apiClient.post<{
      data: { downloadUrl: string; s3Key: string };
    }>(`/resumes/${resumeId}/confirm-pdf-upload`, { s3Key });
    return response.data.data;
  },

  downloadPDF: async (resumeId: string): Promise<string> => {
    const response = await apiClient.get<{ data: { pdfUrl: string } }>(
      `/resumes/${resumeId}/download-pdf`,
    );
    return response.data.data.pdfUrl;
  },

  generatePDF: async (
    resumeId: string,
    htmlContent: string,
    padding?: {
      top: number;
      bottom: number;
      left: number;
      right: number;
    },
    templateCSS?: string,
  ): Promise<{ downloadUrl: string; s3Key: string }> => {
    const response = await apiClient.post<{
      data: { downloadUrl: string; s3Key: string };
    }>(
      `/resumes/${resumeId}/generate-pdf`,
      {
        htmlContent,
        padding,
        templateCSS,
      },
      {
        headers: {
          "Content-Type": "application/json",
        },
        timeout: 120000, // Puppeteer + S3 can exceed 60s on cold start
      },
    );
    return response.data.data;
  },
};

// Resume Data Extraction API
export interface JDRequirements {
  jobTitle?: string;
  seniorityLevel?: string;
  requiredYears: number | null;
  preferredYears: number | null;
  mustHaveSkills: string[];
  niceToHaveSkills: string[];
  education: Array<{
    level: string;
    field?: string;
    fields?: string[];
    allowRelatedFields?: boolean;
    mandatory: boolean;
  }>;
  certifications: string[];
  responsibilities: string[];
  otherRequirements: string[];
}

export interface ChatCollectedProfile {
  personalInfo?: {
    fullName?: string;
    email?: string;
    phone?: string;
    location?: string;
    linkedin?: string;
    github?: string;
    portfolio?: string;
  };
  profileSummary?: string;
  experience?: Array<{
    company?: string;
    position?: string;
    startDate?: string;
    endDate?: string;
    current?: boolean;
    description?: string;
    location?: string;
  }>;
  education?: Array<{
    institution?: string;
    degree?: string;
    field?: string;
    startDate?: string;
    endDate?: string;
    description?: string;
  }>;
  skills?: string[];
  projects?: Array<{
    name?: string;
    description?: string;
    technologies?: string[];
  }>;
  certificates?: Array<{
    title?: string;
    issuer?: string;
    issueDate?: string;
  }>;
}

export interface ResumeBuilderChatMessage {
  role: "assistant" | "user";
  content: string;
  createdAt: string;
}

export type ResumeBuilderChatMode = "bulk" | "guided" | "voice";

export interface ResumeBuilderChatSessionResponse {
  sessionId: string;
  phase: string;
  mode: ResumeBuilderChatMode | null;
  status: "active" | "ready_for_build" | "finalized";
  messages: ResumeBuilderChatMessage[];
  collectedProfile: ChatCollectedProfile;
  assistantMessage?: string;
}

export type ResumeImportBuildOptions = {
  jobDescription?: string;
  jdRequirements?: JDRequirements;
  /** When false, keep uploaded wording (structure only). Default true. */
  enhance?: boolean;
  /** Live build steps from the server ("reading", "understanding", "writing", "checking", "fitting", "done"). */
  onProgress?: (step: string, detail?: string) => void;
  /** The server-side build job started (its id lets a reloaded page pick the build up again). */
  onJob?: (jobId: string) => void;
};

type ExtractedBuild = {
  sections: Record<string, { sectionType: string; content: string | any; format: "html" | "list" | "paragraph" | "structured" }>;
  templateId: string;
  writerMeta?: AiBuildMeta | null;
};

/**
 * Follow a server-side build until it's done: reports each new step, returns the result.
 * The build runs on the server either way, so a closed tab doesn't lose it.
 */
export async function pollResumeBuildJob(
  jobId: string,
  onProgress?: (step: string, detail?: string) => void,
  opts: { intervalMs?: number; timeoutMs?: number } = {},
): Promise<ExtractedBuild> {
  const interval = opts.intervalMs ?? 1500;
  const deadline = Date.now() + (opts.timeoutMs ?? 6 * 60 * 1000);
  let seen = 0;
  let misses = 0;
  while (Date.now() < deadline) {
    try {
      const { data } = await apiClient.get<{
        data: { status: "running" | "done" | "failed"; steps: { step: string; detail?: string }[]; result?: ExtractedBuild; error?: string };
      }>(`/resume-build-jobs/${jobId}`, { timeout: 15000 });
      const job = data.data;
      for (const s of job.steps.slice(seen)) onProgress?.(s.step, s.detail);
      seen = job.steps.length;
      if (job.status === "done" && job.result) return job.result;
      if (job.status === "failed") throw new Error(job.error || "Failed to build the resume");
      misses = 0;
    } catch (error) {
      if (error instanceof Error && !("isAxiosError" in error)) throw error;
      if ((error as { response?: { status?: number } }).response?.status === 404) throw new Error("Build not found");
      if (++misses > 8) throw error; // the connection is gone for good
    }
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error("The build is taking too long. Please try again.");
}

/** A job or project as the skill-placement AI sees it. */
export type SkillPlacementEntry = { section: "experience" | "projects"; index: number; title: string; bullets: string[] };
/** Where one listed skill honestly belongs (or that it's fine to keep only in Skills). */
export type SkillPlacement = {
  skill: string;
  relevant: boolean;
  why: string;
  place?: {
    section: "experience" | "projects";
    index: number;
    entryTitle: string;
    mode: "rewrite" | "add";
    /** "clear": the work already shows it; "likely": best-fitting job, add only if true. */
    fit: "clear" | "likely";
    bulletIndex?: number;
    original?: string;
    text: string;
  };
};

/** What the AI build left for the user (Resume Writer v2); saved on the resume as aiBuildMeta. */
export type AiBuildMeta = {
  /** `text` has the blank to fill in; `line` is the line as it is on the resume, without it. */
  slots?: { path: string; text: string; line?: string }[];
  evidence?: { path: string; text: string; sources: string[] }[];
  suggestions?: { roleIndex: number; role: string; text: string }[];
  lengthSuggestions?: { path: string; text: string; reason: string }[];
  pageBudget?: 1 | 2;
  skillsToConfirm?: string[];
  jobGaps?: string[];
  /** Items the user has dealt with in "What's left for you". */
  dismissed?: string[];
  /** Tools named in a job that ended before they existed (for the user to check). */
  timelineFlags?: { roleIndex: number; role: string; tool: string; released: number; roleEnded: number }[];
  /** Jobs have no bullets; achievements sit in separate sections (functional resume). */
  functionalLayout?: boolean;
  /** Listed skills the AI put into the work itself (the work clearly showed them). */
  skillsPlaced?: { skill: string; path: string; mode: "rewrite" | "add"; text: string }[];
  /** Listed skills that probably belong to a job: the person confirms with one click. */
  skillPlacements?: { skill: string; section: "experience" | "projects"; index: number; entryTitle: string; text: string }[];
  /** The editor already fitted the layout to pageBudget (runs once). */
  fitDone?: boolean;
  [key: string]: unknown;
};

/** What a signed-out visitor sees: scores and check names. Findings come with signing up. */
export interface ATSGuestTeaser {
  score: number;
  issueCount: number;
  scoreCap?: number;
  targetRole?: string;
  jobMatchScore?: number;
  /** Estimate of the score with fixable findings resolved. */
  possibleScore: number;
  categories: { id: string; label: string; score: number; issueCount: number }[];
  checksToFix: { label: string; issueCount: number; impact: "high" | "medium" }[];
}

/** The AI rewrite of a signed-out check, shown as its "After improvement" preview. */
export type GuestRewrite = { content: Record<string, unknown>; sectionOrder: unknown[] };

export const atsGuestApi = {
  extractSections: async (resumeText: string) => {
    const response = await apiClient.post<{
      data: { sections: Record<string, { sectionType: string; content: string | any; format: "html" | "list" | "paragraph" | "structured" }> };
    }>("/ats-preview/extract", { resumeText }, { timeout: 180000 });
    return response.data.data.sections;
  },

  score: async (body: {
    content: unknown;
    sectionOrder: unknown[];
    resumeText: string;
    jobDescription?: string;
    fileHash?: string;
    fileMetadata: { fileName: string; fileSizeBytes: number; mimeType: string; rawTextLength: number };
  }): Promise<{ token: string; teaser: ATSGuestTeaser; report: ATSReportV3; improved?: GuestRewrite }> => {
    const response = await apiClient.post<{ data: { token: string; teaser: ATSGuestTeaser; report: ATSReportV3; improved?: GuestRewrite } }>(
      "/ats-preview",
      body,
      { timeout: 180000 },
    );
    return response.data.data;
  },

  rewrite: async (token: string): Promise<GuestRewrite> => {
    const response = await apiClient.post<{ data: GuestRewrite }>(
      "/ats-preview/rewrite",
      { token },
      { timeout: 180000 },
    );
    return response.data.data;
  },

  /** This exact PDF was just checked: its score, without checking again. */
  findSameFile: async (fileHash: string, jobDescription?: string) => {
    const response = await apiClient.post<{
      data: { token: string; teaser: ATSGuestTeaser; report: ATSReportV3; content: Record<string, unknown>; sectionOrder: unknown[]; improved?: GuestRewrite } | null;
    }>("/ats-preview/lookup", { fileHash, jobDescription });
    return response.data.data;
  },

  /** A signed-in user's earlier check of this exact PDF, if that resume hasn't changed since. */
  findOwnCheck: async (fileHash: string, jobDescription?: string): Promise<string | null> => {
    const response = await apiClient.post<{ data: { resumeId: string | null } }>(
      "/ats-preview/own-check",
      { fileHash, jobDescription },
    );
    return response.data.data.resumeId;
  },

  /** They're heading to sign-up: score the rewrite now so claiming is instant. Fire and forget. */
  prepare: async (token: string): Promise<void> => {
    await apiClient.post("/ats-preview/prepare", { token });
  },

  /** `improved`: the resume got the AI rewrite they were shown, scored again (can take a minute). */
  claim: async (token: string): Promise<{ resumeId: string; improved?: boolean }> => {
    const response = await apiClient.post<{ data: { resumeId: string; improved?: boolean } }>(
      "/ats-preview/claim",
      { token },
      { timeout: 180000 },
    );
    return response.data.data;
  },
};

export const resumeDataExtractionApi = {
  analyzeJobDescription: async (
    jobDescription: string,
  ): Promise<{ requirements: JDRequirements; summary: string }> => {
    const response = await apiClient.post("/analyze-job-description", {
      jobDescription: trimJobDescriptionForSend(jobDescription),
    });
    return response.data.data;
  },

  extractResumeData: async (
    templateId: string,
    options: {
      resumeText?: string;
      chatProfile?: ChatCollectedProfile;
    } & ResumeImportBuildOptions = {},
  ): Promise<{
    sections: Record<
      string,
      {
        sectionType: string;
        content: string | any;
        format: "html" | "list" | "paragraph" | "structured";
      }
    >;
    templateId: string;
    writerMeta?: AiBuildMeta | null;
  }> => {
    const { resumeText, chatProfile, jobDescription, jdRequirements, enhance, onProgress } =
      options;
    const body = {
      templateId,
      resumeText: resumeText || undefined,
      chatProfile: chatProfile || undefined,
      jobDescription: jobDescription ? trimJobDescriptionForSend(jobDescription) : undefined,
      jdRequirements: jdRequirements || undefined,
      enhance: enhance !== false,
    };
    // A server-side job: real steps, and it survives a closed tab. Older servers: stream below.
    if (onProgress && typeof window !== "undefined") {
      let jobId: string | undefined;
      try {
        const started = await apiClient.post<{ data: { jobId: string } }>("/resume-build-jobs", body, { timeout: 30000 });
        jobId = started.data.data.jobId;
      } catch (error) {
        const status = (error as { response?: { status?: number } }).response?.status;
        if (status && status !== 404) throw error;
      }
      if (jobId) {
        options.onJob?.(jobId);
        return pollResumeBuildJob(jobId, onProgress);
      }
    }
    // Live steps: one JSON line per step, then the result. Falls back to the plain request.
    if (onProgress && typeof window !== "undefined" && typeof ReadableStream !== "undefined") {
      try {
        const token = await getAuthToken();
        const res = await fetch(`${API_URL}/extract-resume-data`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/x-ndjson",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(body),
        });
        if (res.ok && res.body && (res.headers.get("content-type") ?? "").includes("ndjson")) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let nl: number;
            while ((nl = buffer.indexOf("\n")) >= 0) {
              const line = buffer.slice(0, nl).trim();
              buffer = buffer.slice(nl + 1);
              if (!line) continue;
              const msg = JSON.parse(line) as { type: string; step?: string; detail?: string; data?: unknown; message?: string };
              if (msg.type === "progress" && msg.step) onProgress(msg.step, msg.detail);
              else if (msg.type === "result") return msg.data as never;
              else if (msg.type === "error") throw new Error(msg.message || "Failed to build the resume");
            }
          }
          throw new Error("The build stopped before finishing");
        }
        if (res.ok) return ((await res.json()) as { data: never }).data;
      } catch (error) {
        if (error instanceof Error && /Failed to build|stopped before/.test(error.message)) throw error;
        // network/streaming problem: try the plain request below
      }
    }
    const response = await apiClient.post("/extract-resume-data", body, { timeout: 180000 });
    return response.data.data;
  },

  importLinkedInProfile: async (
    handle: string,
    templateId: string,
    options: ResumeImportBuildOptions = {},
  ): Promise<{
    sections: Record<
      string,
      {
        sectionType: string;
        content: string | any;
        format: "html" | "list" | "paragraph" | "structured";
      }
    >;
    templateId: string;
    writerMeta?: AiBuildMeta | null;
  }> => {
    const response = await apiClient.post(
      "/import-linkedin-profile",
      {
        handle,
        templateId,
        jobDescription: options.jobDescription
          ? trimJobDescriptionForSend(options.jobDescription)
          : undefined,
        jdRequirements: options.jdRequirements || undefined,
        enhance: options.enhance,
      },
      {
        timeout: 180000,
      },
    );
    return response.data.data;
  },
};

/**
 * Build the WSS URL for the Resume Builder voice agent. Auth is via the `userId`
 * query param (WS clients can't attach auth headers).
 */
export function buildResumeVoiceWsUrl(
  sessionId: string,
  userId: string,
  geminiVoice?: string,
): string {
  const baseHost = API_URL.replace(/\/api$/, "").replace(/^https?:\/\//, "");
  const wsProtocol =
    typeof globalThis !== "undefined" &&
    globalThis.location?.protocol === "https:"
      ? "wss:"
      : "ws:";
  const voiceParam = geminiVoice
    ? `&geminiVoice=${encodeURIComponent(geminiVoice)}`
    : "";
  return (
    `${wsProtocol}//${baseHost}/api/resume-builder/voice/sessions/${encodeURIComponent(sessionId)}/realtime/gemini?` +
    `userId=${encodeURIComponent(userId)}${voiceParam}`
  );
}

export const resumeBuilderChatApi = {
  createSession: async (
    templateId: string,
    mode?: ResumeBuilderChatMode,
  ): Promise<ResumeBuilderChatSessionResponse> => {
    const response = await apiClient.post("/resume-builder/chat/sessions", {
      templateId,
      mode,
    });
    return response.data.data;
  },

  getSession: async (
    sessionId: string,
  ): Promise<ResumeBuilderChatSessionResponse> => {
    const response = await apiClient.get(
      `/resume-builder/chat/sessions/${sessionId}`,
    );
    return response.data.data;
  },

  sendMessage: async (
    sessionId: string,
    content: string,
    action?: "skip" | "skip_and_build",
  ): Promise<ResumeBuilderChatSessionResponse> => {
    const response = await apiClient.post(
      `/resume-builder/chat/sessions/${sessionId}/messages`,
      { content, action },
      { timeout: 30000 },
    );
    return response.data.data;
  },

  finalizeSession: async (
    sessionId: string,
  ): Promise<{
    sessionId: string;
    status: string;
    collectedProfile: ChatCollectedProfile;
  }> => {
    const response = await apiClient.post(
      `/resume-builder/chat/sessions/${sessionId}/finalize`,
    );
    return response.data.data;
  },
};

// Content API
export const contentApi = {
  refineContent: async (
    content: string,
    contentType?: "paragraph" | "list" | "auto",
    userPrompt?: string,
  ): Promise<{
    originalContent: string;
    refinedContent: string;
    contentType: "paragraph" | "list";
    wordCount: {
      original: number;
      refined: number;
    };
  }> => {
    const response = await apiClient.post("/refine-content", {
      content,
      contentType: contentType || "auto",
      userPrompt: userPrompt?.trim() || undefined,
    });
    return response.data.data;
  },
};

// Plan API
function normalizePlansPayload(payload: unknown): any[] {
  if (payload == null || typeof payload !== "object") {
    return [];
  }
  const p = payload as Record<string, unknown>;
  if (Array.isArray(p.data)) {
    return p.data;
  }
  if (Array.isArray(payload)) {
    return payload;
  }
  return [];
}

export const planApi = {
  getAllPlans: async (): Promise<any[]> => {
    const response = await apiClient.get("/plans");
    return normalizePlansPayload(response.data);
  },

  getPlanById: async (planId: string): Promise<any> => {
    const response = await apiClient.get<{ data: any }>(`/plans/${planId}`);
    return response.data.data;
  },
};

export interface EnterpriseSalesPayload {
  name: string;
  phone: string;
  email: string;
  organizationName: string;
  industry: string;
}

export const contactApi = {
  submitEnterpriseSales: async (
    payload: EnterpriseSalesPayload,
  ): Promise<{ success: boolean; message?: string }> => {
    const response = await apiClient.post<{
      success: boolean;
      message?: string;
    }>("/contact/enterprise-sales", payload);
    return response.data;
  },
};

// Admin API (requires admin role)
export type AiReasoningEffort = "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
export type AiStageConfig = { model: string; effort?: AiReasoningEffort; maxOutputTokens: number; timeoutMs: number };
export type AiStageOverride = { model?: string; effort?: string; maxOutputTokens?: number; timeoutMs?: number };
export type AiBuildSettings = {
  costCeilingUsd: number;
  verifierEnabled: boolean;
  voicePassEnabled: boolean;
  writerV2Enabled: boolean;
  /** Share of users (0–100, fixed per user) who get v2 while it's on. */
  writerV2RolloutPercent?: number;
};
export type AiModelInfo = {
  id: string;
  price: { input: number; cachedInput: number; output: number };
  reasoning: boolean;
  efforts: AiReasoningEffort[];
  deprecated: boolean;
  note?: string;
};
export type AdminAiStageRow = {
  id: string;
  label: string;
  description: string;
  defaults: AiStageConfig;
  current: AiStageConfig & { source: "admin" | "env" | "default" };
  override: AiStageOverride | null;
};
/** Same statuses as Super Admin → Features: disabled = Super Admin only, enabled = admins + testers, live / beta = everyone. */
export type AnalysisItemStatus = "disabled" | "enabled" | "live" | "beta";
export type AdminAnalysisCheckRow = {
  id: string;
  label: string;
  status: AnalysisItemStatus;
  source: "rule" | "ai" | "both";
  needsJobDescription: boolean;
};
/** Editor tools Super Admin controls. Keep in step with resumeEditorFeatures.ts in core. */
export type ResumeEditorFeatureId =
  | "fixAllWithAi"
  | "aiRewritesOnTips"
  | "peerSkills"
  | "skillPlacement"
  | "atsParsePreview"
  | "rewriteForJob"
  | "jobMatchAiSummary"
  | "tailorSummary";
export type AdminEditorFeatureRow = {
  id: ResumeEditorFeatureId;
  tab: "ats" | "jobMatch";
  label: string;
  description: string;
  usesAi: boolean;
  status: AnalysisItemStatus;
};
export type AdminResumeAnalysisSettings = {
  ats: Array<{ id: string; label: string; weightStandalone: number; weightWithJob: number; checks: AdminAnalysisCheckRow[] }>;
  jobMatch: Array<AdminAnalysisCheckRow & { weight: number }>;
  features: AdminEditorFeatureRow[];
  /** Clerk ids or emails that also get Enabled items. */
  testers: string[];
};
export type AnalysisItemKind = "atsCheck" | "jobMatchCheck" | "feature";
export type ResumeAnalysisSettingsPatch =
  | { kind: AnalysisItemKind; id: string; status: AnalysisItemStatus }
  | { testers: string[] };
type AnalysisItemLists = { atsChecks: string[]; jobMatchChecks: string[]; features: ResumeEditorFeatureId[] };
/** For the signed-in person: items to hide, and items to tag "Beta". */
export type ResumeAnalysisConfig = { off: AnalysisItemLists; beta: AnalysisItemLists };

export type AdminAiModelSettings = { stages: AdminAiStageRow[]; build: AiBuildSettings; models: AiModelInfo[] };

export const adminApi = {
  listUsers: async (params?: {
    limit?: number;
    skip?: number;
    search?: string;
    /** Super admin: scope list to this institution */
    institutionId?: string;
    /** Limit to members of this institute batch */
    batchId?: string;
    period?: string;
    from?: string;
    to?: string;
  }): Promise<{ data: User[]; total: number }> => {
    const q = new URLSearchParams();
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.skip) q.set("skip", String(params.skip));
    if (params?.search) q.set("search", params.search);
    if (params?.institutionId) q.set("institutionId", params.institutionId);
    if (params?.batchId) q.set("batchId", params.batchId);
    if (params?.period) q.set("period", params.period);
    if (params?.from) q.set("from", params.from);
    if (params?.to) q.set("to", params.to);
    const response = await apiClient.get<{ success: boolean; data: User[]; total: number }>(
      `/admin/users?${q.toString()}`
    );
    return { data: response.data.data, total: response.data.total };
  },

  addUser: async (
    email: string,
    plan: string,
    institutionId?: string
  ): Promise<{ invitationId: string; message: string }> => {
    const response = await apiClient.post<{
      success: boolean;
      data: { invitationId: string; message: string };
    }>("/admin/users", { email, plan, institutionId });
    return response.data.data;
  },

  updateUser: async (
    userId: string,
    updates: { name?: string; email?: string; institutionId?: string | null; plan?: string; accessRole?: string }
  ): Promise<User> => {
    const response = await apiClient.put<{ success: boolean; data: User }>(
      `/admin/users/${userId}`,
      updates
    );
    return response.data.data;
  },

  deleteUser: async (userId: string): Promise<void> => {
    await apiClient.delete(`/admin/users/${userId}`);
  },

  /** Positive adds credits; negative removes (institution/super admin). */
  addCredits: async (
    userId: string,
    amount: number,
    description?: string
  ): Promise<{ newBalance: number }> => {
    const response = await apiClient.post<{ success: boolean; data: { newBalance: number } }>(
      `/admin/users/${userId}/credits`,
      { amount, description }
    );
    return response.data.data;
  },

  updatePlan: async (
    userId: string,
    plan: string
  ): Promise<User> => {
    const response = await apiClient.put<{ success: boolean; data: User }>(
      `/admin/users/${userId}/plan`,
      { plan }
    );
    return response.data.data;
  },

  getUserInterviews: async (userId: string): Promise<any[]> => {
    const response = await apiClient.get<{ success: boolean; data: any[] }>(
      `/admin/users/${userId}/interviews`
    );
    return response.data.data;
  },

  getUserResumes: async (userId: string): Promise<any[]> => {
    const response = await apiClient.get<{ success: boolean; data: any[] }>(
      `/admin/users/${userId}/resumes`
    );
    return response.data.data;
  },

  /** Presigned URL for the user’s uploaded default resume PDF (User.resume on backend). */
  getUserDefaultResumeUrl: async (
    userId: string
  ): Promise<{ url: string; filename: string; expiresIn: number }> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { url: string; filename: string; expiresIn: number };
    }>(`/admin/users/${userId}/default-resume-url`);
    return response.data.data;
  },

  getResumeForAdmin: async (resumeId: string): Promise<any> => {
    const response = await apiClient.get<{ success: boolean; data: any }>(
      `/admin/resumes/${resumeId}`
    );
    return response.data.data;
  },

  getInsights: async (params?: {
    period?: string;
    from?: string;
    to?: string;
    type?: string;
  }): Promise<import("@/lib/super-admin-insights").AdminInsights> => {
    const q = new URLSearchParams();
    if (params?.period) q.set("period", params.period);
    if (params?.from) q.set("from", params.from);
    if (params?.to) q.set("to", params.to);
    if (params?.type) q.set("type", params.type);
    const qs = q.toString();
    const response = await apiClient.get<{
      success: boolean;
      data: import("@/lib/super-admin-insights").AdminInsights;
    }>(`/admin/insights${qs ? `?${qs}` : ""}`);
    return response.data.data;
  },

  getVoiceModelUsage: async (): Promise<
    import("@/lib/super-admin-insights").VoiceModelUsageInsights
  > => {
    const response = await apiClient.get<{
      success: boolean;
      data: import("@/lib/super-admin-insights").VoiceModelUsageInsights;
    }>("/admin/insights/voice-models");
    return response.data.data;
  },

  listInsightResumes: async (params?: {
    period?: string;
    from?: string;
    to?: string;
    search?: string;
    limit?: number;
    skip?: number;
  }): Promise<{
    data: import("@/lib/super-admin-insights").InsightResumeRow[];
    total: number;
  }> => {
    const q = new URLSearchParams();
    if (params?.period) q.set("period", params.period);
    if (params?.from) q.set("from", params.from);
    if (params?.to) q.set("to", params.to);
    if (params?.search) q.set("search", params.search);
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.skip) q.set("skip", String(params.skip));
    const response = await apiClient.get<{
      success: boolean;
      data: import("@/lib/super-admin-insights").InsightResumeRow[];
      total: number;
    }>(`/admin/insights/resumes?${q.toString()}`);
    return { data: response.data.data, total: response.data.total };
  },

  listInsightInterviews: async (params?: {
    type?: string;
    period?: string;
    from?: string;
    to?: string;
    search?: string;
    limit?: number;
    skip?: number;
  }): Promise<{
    data: import("@/lib/super-admin-insights").InsightInterviewRow[];
    total: number;
  }> => {
    const q = new URLSearchParams();
    if (params?.type) q.set("type", params.type);
    if (params?.period) q.set("period", params.period);
    if (params?.from) q.set("from", params.from);
    if (params?.to) q.set("to", params.to);
    if (params?.search) q.set("search", params.search);
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.skip) q.set("skip", String(params.skip));
    const response = await apiClient.get<{
      success: boolean;
      data: import("@/lib/super-admin-insights").InsightInterviewRow[];
      total: number;
    }>(`/admin/insights/interviews?${q.toString()}`);
    return { data: response.data.data, total: response.data.total };
  },

  getSystemDesignReportForAdmin: async (sessionId: string): Promise<{
    session: Record<string, unknown> & {
      sessionId: string;
      userId: string;
      problemId: string;
      status: string;
      score?: number;
      scoreReport?: {
        overallScore?: number;
        dimensionScores?: Record<string, number>;
        dimensionVerdicts?: Record<string, string>;
        strengths?: string[];
        improvements?: string[];
        summary?: string;
      };
      createdAt?: string;
      completedAt?: string;
    };
    report: {
      overallScore: number;
      dimensionScores?: Record<string, number>;
      dimensionVerdicts?: Record<string, string>;
      whatYouDidWell?: string[];
      gapsInDesign?: string[];
      approachesCovered?: string[];
      approachesMissedOrWeak?: string[];
      concreteRecommendations?: string[];
      overallSummary?: string;
      fullReportMarkdown?: string;
      generatedAt?: string;
      integrityReport?: import("@/lib/integrity/types").IntegrityReport;
    } | null;
    problem: { problemId: string; title: string; shortTitle: string } | null;
    user: { clerkId: string; name: string; email: string };
  }> => {
    const response = await apiClient.get<{
      success: boolean;
      data: {
        session: Record<string, unknown> & {
          sessionId: string;
          userId: string;
          problemId: string;
          status: string;
          score?: number;
          scoreReport?: {
            overallScore?: number;
            dimensionScores?: Record<string, number>;
            dimensionVerdicts?: Record<string, string>;
            strengths?: string[];
            improvements?: string[];
            summary?: string;
          };
          createdAt?: string;
          completedAt?: string;
        };
        report: {
          overallScore: number;
          dimensionScores?: Record<string, number>;
          dimensionVerdicts?: Record<string, string>;
          whatYouDidWell?: string[];
          gapsInDesign?: string[];
          approachesCovered?: string[];
          approachesMissedOrWeak?: string[];
          concreteRecommendations?: string[];
          overallSummary?: string;
          fullReportMarkdown?: string;
          generatedAt?: string;
          integrityReport?: import("@/lib/integrity/types").IntegrityReport;
        } | null;
        problem: { problemId: string; title: string; shortTitle: string } | null;
        user: { clerkId: string; name: string; email: string };
      };
    }>(`/admin/system-design/sessions/${encodeURIComponent(sessionId)}/report`);
    return response.data.data;
  },

  getInterviewReport: async (interviewId: string): Promise<any> => {
    const response = await apiClient.get<{ success: boolean; data: any }>(
      `/admin/interviews/${interviewId}/report`
    );
    return response.data.data;
  },

  getInterviewVideoUrl: async (interviewId: string): Promise<{ videoUrl: string; expiresIn: number }> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { videoUrl: string; expiresIn: number };
    }>(`/admin/interviews/${interviewId}/video-url`);
    return response.data.data;
  },

  listInstitutions: async (): Promise<any[]> => {
    const response = await apiClient.get<{ success: boolean; data: any[] }>(
      "/admin/institutions"
    );
    return response.data.data;
  },

  updateInstitutionSeats: async (
    institutionId: string,
    seats: Array<{ planId: string; purchased: number }>,
  ): Promise<
    Array<{ planId: string; purchased: number; used: number; remaining: number }>
  > => {
    const response = await apiClient.put<{ success: boolean; data: any[] }>(
      `/admin/institutions/${institutionId}/seats`,
      { seats },
    );
    return response.data.data;
  },

  getInstitutionSeats: async (
    institutionId: string,
  ): Promise<
    Array<{ planId: string; purchased: number; used: number; remaining: number }>
  > => {
    const response = await apiClient.get<{ success: boolean; data: any[] }>(
      `/admin/institutions/${institutionId}/seats`,
    );
    return response.data.data;
  },

  listInstitutionStaff: async (institutionId: string): Promise<
    Array<{ clerkId: string; name: string; email: string; accessRole: string }>
  > => {
    const response = await apiClient.get<{ success: boolean; data: any[] }>(
      `/admin/institutions/${institutionId}/staff`,
    );
    return response.data.data;
  },

  inviteInstitutionStaff: async (
    institutionId: string,
    data: { email: string; staffRole: string },
  ): Promise<{ message: string }> => {
    const response = await apiClient.post<{ success: boolean; data: { message: string } }>(
      `/admin/institutions/${institutionId}/staff`,
      data,
    );
    return response.data.data;
  },

  updateInstitutionStaffRole: async (
    institutionId: string,
    clerkId: string,
    staffRole: string,
  ): Promise<void> => {
    await apiClient.patch(
      `/admin/institutions/${institutionId}/staff/${encodeURIComponent(clerkId)}`,
      { staffRole },
    );
  },

  removeInstitutionStaff: async (
    institutionId: string,
    clerkId: string,
  ): Promise<void> => {
    await apiClient.delete(
      `/admin/institutions/${institutionId}/staff/${encodeURIComponent(clerkId)}`,
    );
  },

  createInstitution: async (data: {
    name: string;
    slug?: string;
    domain?: string;
    contactEmail?: string;
    maxUsers?: number | null;
    planSeats?: Array<{ planId: string; purchased: number }>;
    platformFlags?: {
      biometricVerification?: boolean;
      products?: Record<string, boolean>;
      integrity?: Partial<import("@/lib/integrity/settings").IntegritySettings>;
    };
  }): Promise<any> => {
    const response = await apiClient.post<{ success: boolean; data: any }>(
      "/admin/institutions",
      data
    );
    return response.data.data;
  },

  updateInstitution: async (
    institutionId: string,
    data: {
      name?: string;
      slug?: string;
      domain?: string | null;
      contactEmail?: string | null;
      maxUsers?: number | null;
      platformFlags?: {
      biometricVerification?: boolean;
      products?: Record<string, boolean>;
      integrity?: Partial<import("@/lib/integrity/settings").IntegritySettings>;
    };
    }
  ): Promise<any> => {
    const response = await apiClient.put<{ success: boolean; data: any }>(
      `/admin/institutions/${institutionId}`,
      data
    );
    return response.data.data;
  },

  deleteInstitution: async (institutionId: string): Promise<void> => {
    await apiClient.delete(`/admin/institutions/${institutionId}`);
  },

  listBatches: async (institutionId: string): Promise<any[]> => {
    const response = await apiClient.get<{ success: boolean; data: any[] }>(
      `/admin/institutions/${institutionId}/batches`
    );
    return response.data.data;
  },

  createBatch: async (
    institutionId: string,
    data: {
      name: string;
      maxStudents?: number | null;
      startDate?: string | null;
      endDate?: string | null;
    },
  ): Promise<any> => {
    const response = await apiClient.post<{ success: boolean; data: any }>(
      `/admin/institutions/${institutionId}/batches`,
      data,
    );
    return response.data.data;
  },

  getInstitutionBatchStats: async (institutionId: string): Promise<{
    batchCount: number;
    totalMembers: number;
    averageBatchScore: number | null;
  }> => {
    const response = await apiClient.get<{ success: boolean; data: any }>(
      `/admin/institutions/${institutionId}/batches/stats`,
    );
    return response.data.data;
  },

  updateBatch: async (
    batchId: string,
    data: {
      name?: string;
      maxStudents?: number | null;
      startDate?: string | null;
      endDate?: string | null;
    },
  ): Promise<any> => {
    const response = await apiClient.put<{ success: boolean; data: any }>(
      `/admin/batches/${batchId}`,
      data,
    );
    return response.data.data;
  },



  updateBatchScheduleRun: async (
    batchId: string,
    runId: string,
    data: Record<string, unknown>,
  ): Promise<{ updated: number }> => {
    const response = await apiClient.patch<{ success: boolean; data: { updated: number } }>(
      `/admin/batches/${batchId}/runs/${encodeURIComponent(runId)}`,
      data,
    );
    return response.data.data;
  },

  addBatchRunParticipant: async (
    batchId: string,
    runId: string,
    candidateClerkId: string,
  ): Promise<void> => {
    await apiClient.post(
      `/admin/batches/${batchId}/runs/${encodeURIComponent(runId)}/participants`,
      { candidateClerkId },
    );
  },

  getBatch: async (batchId: string): Promise<any> => {
    const response = await apiClient.get<{ success: boolean; data: any }>(
      `/admin/batches/${batchId}`
    );
    return response.data.data;
  },


  listInstitutionBatchScheduleRuns: async (
    institutionId: string,
  ): Promise<{
    runs: Array<{
      batchId: string;
      batchName: string;
      runId: string;
      role: string;
      roundType: string | null;
      scheduledAt: string;
      expiresAt: string | null;
      passingScore: number | null;
      candidateCount: number;
      pendingCount: number;
      createdAt: string;
      scheduleGroupId: string | null;
    }>;
  }> => {
    const response = await apiClient.get<{ success: boolean; data: any }>(
      `/admin/institutions/${institutionId}/batch-schedule-runs`,
    );
    return response.data.data;
  },

  listBatchScheduleRuns: async (
    batchId: string
  ): Promise<{
    runs: Array<{
      runId: string;
      role: string;
      roundType: string | null;
      scheduledAt: string;
      passingScore: number | null;
      candidateCount: number;
      createdAt: string;
      scheduleGroupId: string | null;
    }>;
  }> => {
    const response = await apiClient.get<{ success: boolean; data: any }>(
      `/admin/batches/${batchId}/schedule-runs`
    );
    return response.data.data;
  },

  getBatchScheduleRunDetail: async (
    batchId: string,
    runId: string
  ): Promise<{
    runId: string;
    role: string;
    scheduledAt: string;
    passingScore: number | null;
    scheduleGroupId: string | null;
    totalScheduled: number;
    interviewsStarted: number;
    reportsCompleted: number;
    totalPassed: number;
    totalFailed: number;
    gradedWithThreshold: number;
    averageScore: number | null;
    highestScore: number | null;
    topPerformers: Array<{
      rank: number;
      clerkId: string;
      name: string | null;
      email: string | null;
      overallScore: number;
      interviewId: string;
      scheduledAt: string;
    }>;
    inProgress: Array<{
      clerkId: string;
      name: string | null;
      email: string | null;
      interviewId: string;
    }>;
    participants: Array<{
      scheduleId: string;
      clerkId: string;
      name: string | null;
      email: string | null;
      status: string;
      scheduledAt: string;
      interviewId: string | null;
      overallScore: number | null;
      passed: boolean | null;
    }>;
  }> => {
    const response = await apiClient.get<{ success: boolean; data: any }>(
      `/admin/batches/${batchId}/schedule-runs/${encodeURIComponent(runId)}`
    );
    return response.data.data;
  },

  deleteBatch: async (batchId: string): Promise<void> => {
    await apiClient.delete(`/admin/batches/${batchId}`);
  },

  addBatchMembers: async (
    batchId: string,
    body: { emails?: string[]; clerkIds?: string[] }
  ): Promise<{ added: string[]; skipped: { email?: string; clerkId?: string; reason: string }[] }> => {
    const response = await apiClient.post<{ success: boolean; data: any }>(
      `/admin/batches/${batchId}/members`,
      body
    );
    return response.data.data;
  },

  removeBatchMember: async (batchId: string, clerkId: string): Promise<any> => {
    const response = await apiClient.delete<{ success: boolean; data: any }>(
      `/admin/batches/${batchId}/members/${encodeURIComponent(clerkId)}`
    );
    return response.data.data;
  },

  listCodingProblemsCatalog: async (params?: {
    search?: string;
    limit?: number;
  }): Promise<
    Array<{
      problemId: string;
      title: string;
      difficulty: string;
      categories: string[];
    }>
  > => {
    const q = new URLSearchParams();
    if (params?.search?.trim()) q.set("search", params.search.trim());
    if (params?.limit) q.set("limit", String(params.limit));
    const suffix = q.toString() ? `?${q.toString()}` : "";
    const response = await apiClient.get<{
      success: boolean;
      data: {
        problems: Array<{
          problemId: string;
          title: string;
          difficulty: string;
          categories: string[];
        }>;
      };
    }>(`/admin/coding-problems/catalog${suffix}`);
    return response.data.data.problems;
  },

  bulkScheduleBatchInterviews: async (
    batchId: string,
    data: {
      scheduledAt: string;
      expiresAt?: string | null;
      role: string;
      experience: number;
      language?: "en" | "hi";
      targetCompany?: string;
      interviewDuration?: 15 | 30;
      notes?: string;
      /** One entry per question, in order; AI asks these instead of generated questions */
      customQuestions?: string[];
      /** Minimum overall score (0–100) for pass/fail on reports */
      passingScore?: number;
      /** Optional; copied to each schedule and into interview context when they start */
      jobDescription?: string;
      roundType?: "ai_mock" | "coding_practice" | "system_design";
      codingProblemIds?: string[];
      systemDesignProblemId?: string;
    }
  ): Promise<{
    institutionId: string;
    total: number;
    created: number;
    failures: { clerkId: string; error: string }[];
  }> => {
    const response = await apiClient.post<{
      success: boolean;
      data: {
        institutionId: string;
        total: number;
        created: number;
        failures: { clerkId: string; error: string }[];
      };
    }>(`/admin/batches/${batchId}/schedule-interviews`, data);
    return response.data.data;
  },

  listInterviewSchedules: async (institutionId?: string): Promise<any[]> => {
    const q = institutionId
      ? `?institutionId=${encodeURIComponent(institutionId)}`
      : "";
    const response = await apiClient.get<{ success: boolean; data: any[] }>(
      `/admin/interview-schedules${q}`
    );
    return response.data.data;
  },

  getInstitutionDashboard: async (institutionId: string): Promise<{
    institution: Record<string, unknown> & { userCount?: number };
    userCount: number;
    planCounts: Record<string, number>;
    planSeats?: Array<{
      planId: string;
      purchased: number;
      used: number;
      remaining: number;
    }>;
    scheduledPending: number;
    batchCount: number;
    totalBatchMemberSlots: number;
    scheduleCounts: { scheduled: number; started: number; cancelled: number };
    creditsPool: number;
    interviewsCompleted: number;
  }> => {
    const response = await apiClient.get<{ success: boolean; data: any }>(
      `/admin/institutions/${institutionId}/dashboard`
    );
    return response.data.data;
  },


  /** Payments from the institution admin account (plans/credits), not candidate subscriptions. */
  getInstitutionPayments: async (
    institutionId: string,
    params?: { limit?: number; skip?: number }
  ): Promise<{ data: any[]; total: number }> => {
    const q = new URLSearchParams();
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.skip) q.set("skip", String(params.skip));
    const response = await apiClient.get<{
      success: boolean;
      data: any[];
      total: number;
    }>(`/admin/institutions/${institutionId}/payments?${q.toString()}`);
    return { data: response.data.data, total: response.data.total };
  },

  createInterviewSchedule: async (data: {
    candidateClerkId: string;
    institutionId?: string;
    scheduledAt: string;
    /** ISO datetime — latest time the candidate may start (optional) */
    expiresAt?: string;
    role: string;
    experience: number;
    language?: "en" | "hi";
    targetCompany?: string;
    interviewDuration?: 15 | 30;
    notes?: string;
    customQuestions?: string[];
    passingScore?: number;
    /** Pasted JD — passed into interview context when the candidate starts */
    jobDescription?: string;
    roundType?: "ai_mock" | "coding_practice" | "system_design";
    codingProblemIds?: string[];
    systemDesignProblemId?: string;
  }): Promise<any> => {
    const response = await apiClient.post<{ success: boolean; data: any }>(
      "/admin/interview-schedules",
      data
    );
    return response.data.data;
  },

  updateInterviewSchedule: async (
    scheduleId: string,
    data: {
      scheduledAt?: string;
      expiresAt?: string | null;
      role?: string;
      experience?: number;
      language?: "en" | "hi";
      targetCompany?: string | null;
      interviewDuration?: 15 | 30;
      notes?: string | null;
      customQuestions?: string[] | null;
      passingScore?: number | null;
      jobDescription?: string | null;
      roundType?: "ai_mock" | "coding_practice" | "system_design";
      codingProblemIds?: string[] | null;
      systemDesignProblemId?: string | null;
    }
  ): Promise<any> => {
    const response = await apiClient.put<{ success: boolean; data: any }>(
      `/admin/interview-schedules/${scheduleId}`,
      data
    );
    return response.data.data;
  },

  cancelInterviewSchedule: async (scheduleId: string): Promise<void> => {
    await apiClient.delete(`/admin/interview-schedules/${scheduleId}`);
  },

  invalidateClientCache: async (): Promise<{
    version: number;
    updatedAt: string;
  }> => {
    const response = await apiClient.post<{
      success: boolean;
      data: { version: number; updatedAt: string };
    }>("/admin/client-cache/invalidate");
    return response.data.data;
  },

  listPlatformFeatures: async (): Promise<
    import("@/lib/platform-features").PlatformFeature[]
  > => {
    const response = await apiClient.get<{
      success: boolean;
      data: {
        features: import("@/lib/platform-features").PlatformFeature[];
      };
    }>("/admin/features");
    return response.data.data.features;
  },

  updatePlatformFeature: async (
    key: string,
    patch: import("@/lib/platform-features").PlatformFeaturePatch,
  ): Promise<import("@/lib/platform-features").PlatformFeature> => {
    const response = await apiClient.patch<{
      success: boolean;
      data: import("@/lib/platform-features").PlatformFeature;
    }>(`/admin/features/${encodeURIComponent(key)}`, patch);
    return response.data.data;
  },

  createPlatformFeature: async (
    input: import("@/lib/platform-features").CreatePlatformFeatureInput,
  ): Promise<import("@/lib/platform-features").PlatformFeature> => {
    const response = await apiClient.post<{
      success: boolean;
      data: import("@/lib/platform-features").PlatformFeature;
    }>("/admin/features", input);
    return response.data.data;
  },

  deletePlatformFeature: async (key: string): Promise<void> => {
    await apiClient.delete(`/admin/features/${encodeURIComponent(key)}`);
  },

  /** Super Admin → ATS & Job match checks: switch single checks on or off. */
  getResumeAnalysisSettings: async (): Promise<AdminResumeAnalysisSettings> => {
    const response = await apiClient.get<{ data: AdminResumeAnalysisSettings }>("/admin/resume-analysis-checks");
    return response.data.data;
  },
  updateResumeAnalysisSettings: async (patch: ResumeAnalysisSettingsPatch): Promise<AdminResumeAnalysisSettings> => {
    const response = await apiClient.patch<{ data: AdminResumeAnalysisSettings }>("/admin/resume-analysis-checks", patch);
    return response.data.data;
  },

  /** Super Admin → AI models: model per resume-AI stage, and build-wide switches. */
  getAiModelSettings: async (): Promise<AdminAiModelSettings> => {
    const response = await apiClient.get<{ data: AdminAiModelSettings }>("/admin/ai-models");
    return response.data.data;
  },
  setAiModelStage: async (stage: string, override: AiStageOverride): Promise<AdminAiModelSettings> => {
    const response = await apiClient.put<{ data: AdminAiModelSettings }>(`/admin/ai-models/stages/${encodeURIComponent(stage)}`, override);
    return response.data.data;
  },
  resetAiModelStage: async (stage: string): Promise<AdminAiModelSettings> => {
    const response = await apiClient.delete<{ data: AdminAiModelSettings }>(`/admin/ai-models/stages/${encodeURIComponent(stage)}`);
    return response.data.data;
  },
  setAiBuildSettings: async (build: Partial<AiBuildSettings>): Promise<AdminAiModelSettings> => {
    const response = await apiClient.put<{ data: AdminAiModelSettings }>("/admin/ai-models/build", build);
    return response.data.data;
  },

  listResumeTemplateSettings: async (): Promise<AdminResumeTemplateList> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { templates: AdminResumeTemplateRow[]; customOrder?: boolean };
    }>("/admin/resume-templates");
    return { templates: response.data.data.templates, customOrder: response.data.data.customOrder ?? false };
  },

  setResumeTemplateEnabled: async (
    templateId: string,
    enabled: boolean,
  ): Promise<AdminResumeTemplateList> => {
    const response = await apiClient.patch<{
      success: boolean;
      data: { templates: AdminResumeTemplateRow[]; customOrder?: boolean };
    }>(`/admin/resume-templates/${encodeURIComponent(templateId)}`, { enabled });
    return { templates: response.data.data.templates, customOrder: response.data.data.customOrder ?? false };
  },

  /** Every template id in the order lists should show them. */
  setResumeTemplateOrder: async (order: string[]): Promise<AdminResumeTemplateList> => {
    const response = await apiClient.put<{
      success: boolean;
      data: AdminResumeTemplateList;
    }>("/admin/resume-templates/order", { order });
    return response.data.data;
  },

  /** Forget the saved order: each page goes back to its built-in order. */
  resetResumeTemplateOrder: async (): Promise<AdminResumeTemplateList> => {
    const response = await apiClient.delete<{
      success: boolean;
      data: AdminResumeTemplateList;
    }>("/admin/resume-templates/order");
    return response.data.data;
  },

  /** Save Super Admin's edits; `expectedRevision` stops two admins overwriting each other. */
  saveResumeTemplateDesign: async (
    templateId: string,
    overrides: import("@/lib/resume-template-overrides").ResumeTemplateOverrides | null,
    expectedRevision?: number,
  ): Promise<AdminResumeTemplateDesign> => {
    const response = await apiClient.put<{
      success: boolean;
      data: { design: AdminResumeTemplateDesign };
    }>(`/admin/resume-templates/${encodeURIComponent(templateId)}/design`, { overrides, expectedRevision });
    return response.data.data.design;
  },

  /** Undo every edit: the template goes back to its coded design. */
  resetResumeTemplateDesign: async (templateId: string): Promise<AdminResumeTemplateDesign> => {
    const response = await apiClient.delete<{
      success: boolean;
      data: { design: AdminResumeTemplateDesign };
    }>(`/admin/resume-templates/${encodeURIComponent(templateId)}/design`);
    return response.data.data.design;
  },

  getResumeTemplateDesign: async (templateId: string): Promise<AdminResumeTemplateDesign> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { design: AdminResumeTemplateDesign };
    }>(`/admin/resume-templates/${encodeURIComponent(templateId)}/design`);
    return response.data.data.design;
  },

  getIntegritySettings: async (): Promise<{
    settings: import("@/lib/integrity/settings").IntegritySettings;
    envForcedOff: boolean;
  }> => {
    const response = await apiClient.get<{
      success: boolean;
      data: import("@/lib/integrity/settings").IntegritySettings;
      envForcedOff?: boolean;
    }>("/admin/settings/integrity");
    return {
      settings: response.data.data,
      envForcedOff: Boolean(response.data.envForcedOff),
    };
  },

  updateIntegritySettings: async (
    patch: Partial<import("@/lib/integrity/settings").IntegritySettings>,
  ): Promise<import("@/lib/integrity/settings").IntegritySettings> => {
    const response = await apiClient.patch<{
      success: boolean;
      data: import("@/lib/integrity/settings").IntegritySettings;
    }>("/admin/settings/integrity", patch);
    return response.data.data;
  },

  getAiInterviewers: async (): Promise<{
    catalog: import("@/lib/aiInterviewers").InterviewerCatalog;
    builtinVoices: import("@/lib/aiInterviewers").InterviewerVoiceLists;
  }> => {
    const response = await apiClient.get<{
      success: boolean;
      data: import("@/lib/aiInterviewers").InterviewerCatalog;
      builtinVoices: import("@/lib/aiInterviewers").InterviewerVoiceLists;
    }>("/admin/settings/ai-interviewers");
    return {
      catalog: response.data.data,
      builtinVoices: response.data.builtinVoices,
    };
  },

  updateAiInterviewers: async (
    catalog: import("@/lib/aiInterviewers").InterviewerCatalog,
  ): Promise<import("@/lib/aiInterviewers").InterviewerCatalog> => {
    const response = await apiClient.put<{
      success: boolean;
      data: import("@/lib/aiInterviewers").InterviewerCatalog;
    }>("/admin/settings/ai-interviewers", catalog);
    return response.data.data;
  },

  listCatalogPlans: async (): Promise<
    import("@/lib/planRecord").AdminPlanRecord[]
  > => {
    const response = await apiClient.get<{
      success: boolean;
      data: { plans: import("@/lib/planRecord").AdminPlanRecord[] };
    }>("/admin/plans");
    return response.data.data.plans;
  },

  updateCatalogPlan: async (
    planId: string,
    patch: {
      name?: string;
      displayName?: string;
      description?: string;
      pricing?: {
        monthly?: number;
        quarterly?: number;
        yearly?: number;
      };
      creditsIncluded?: {
        monthly?: number;
        quarterly?: number;
        yearly?: number;
      };
      highlights?: string[];
      entitlements?: Partial<
        import("@/lib/planFeatureAccess").PlanEntitlements
      >;
      grantedPlatformFeatures?: string[];
      isActive?: boolean;
      isPublic?: boolean;
      isPopular?: boolean;
      order?: number;
      metadata?: {
        bestFor?: string;
        comingSoonHighlights?: string[];
      };
    },
  ): Promise<import("@/lib/planRecord").AdminPlanRecord> => {
    const response = await apiClient.patch<{
      success: boolean;
      data: import("@/lib/planRecord").AdminPlanRecord;
    }>(`/admin/plans/${encodeURIComponent(planId)}`, patch);
    return response.data.data;
  },

  listCoupons: async (): Promise<AdminCoupon[]> => {
    const response = await apiClient.get<{ success: boolean; data: AdminCoupon[] }>(
      "/admin/coupons",
    );
    return response.data.data;
  },

  getCoupon: async (
    id: string,
    params?: { limit?: number; skip?: number },
  ): Promise<AdminCouponDetail> => {
    const q = new URLSearchParams();
    if (params?.limit != null) q.set("limit", String(params.limit));
    if (params?.skip != null) q.set("skip", String(params.skip));
    const suffix = q.toString() ? `?${q.toString()}` : "";
    const response = await apiClient.get<{
      success: boolean;
      data: AdminCouponDetail;
    }>(`/admin/coupons/${id}${suffix}`);
    return response.data.data;
  },

  createCoupon: async (data: {
    code?: string;
    discountPercent: number;
    maxUses?: number | null;
    expiresAt?: string | null;
    isDefaultWelcome?: boolean;
  }): Promise<AdminCoupon> => {
    const response = await apiClient.post<{ success: boolean; data: AdminCoupon }>(
      "/admin/coupons",
      data,
    );
    return response.data.data;
  },

  updateCoupon: async (
    id: string,
    data: { isActive?: boolean; isDefaultWelcome?: boolean },
  ): Promise<AdminCoupon> => {
    const response = await apiClient.patch<{ success: boolean; data: AdminCoupon }>(
      `/admin/coupons/${id}`,
      data,
    );
    return response.data.data;
  },

  deleteCoupon: async (
    id: string,
  ): Promise<{ deleted: boolean; deactivated: boolean }> => {
    const response = await apiClient.delete<{
      success: boolean;
      data: { deleted: boolean; deactivated: boolean };
    }>(`/admin/coupons/${id}`);
    return response.data.data;
  },

  getAffiliateSettings: async (): Promise<AffiliateProgramSettings> => {
    const response = await apiClient.get<{
      success: boolean;
      data: AffiliateProgramSettings;
    }>("/admin/affiliates/settings");
    return response.data.data;
  },

  updateAffiliateSettings: async (data: {
    referralDiscountPercent: number;
    partnerCommissionPercent: number;
    minPayoutRupees: number;
  }): Promise<AffiliateProgramSettings> => {
    const response = await apiClient.patch<{
      success: boolean;
      data: AffiliateProgramSettings;
    }>("/admin/affiliates/settings", data);
    return response.data.data;
  },

  listAffiliates: async (params?: {
    limit?: number;
    skip?: number;
  }): Promise<{
    items: AdminAffiliate[];
    total: number;
    limit: number;
    skip: number;
  }> => {
    const q = new URLSearchParams();
    if (params?.limit != null) q.set("limit", String(params.limit));
    if (params?.skip != null) q.set("skip", String(params.skip));
    const suffix = q.toString() ? `?${q.toString()}` : "";
    const response = await apiClient.get<{
      success: boolean;
      data: {
        items: AdminAffiliate[];
        total: number;
        limit: number;
        skip: number;
      };
    }>(`/admin/affiliates${suffix}`);
    return response.data.data;
  },

  getAffiliate: async (id: string): Promise<AdminAffiliateDetail> => {
    const response = await apiClient.get<{
      success: boolean;
      data: AdminAffiliateDetail;
    }>(`/admin/affiliates/${id}`);
    return response.data.data;
  },

  listAffiliatePayouts: async (params?: {
    limit?: number;
    skip?: number;
    status?: "pending" | "paid" | "rejected" | "all";
  }): Promise<{
    items: AdminAffiliatePayout[];
    total: number;
    limit: number;
    skip: number;
  }> => {
    const q = new URLSearchParams();
    if (params?.limit != null) q.set("limit", String(params.limit));
    if (params?.skip != null) q.set("skip", String(params.skip));
    if (params?.status) q.set("status", params.status);
    const suffix = q.toString() ? `?${q.toString()}` : "";
    const response = await apiClient.get<{
      success: boolean;
      data: {
        items: AdminAffiliatePayout[];
        total: number;
        limit: number;
        skip: number;
      };
    }>(`/admin/affiliates/payouts${suffix}`);
    return response.data.data;
  },

  reviewAffiliatePayout: async (
    id: string,
    data: { status: "paid" | "rejected"; reviewNote?: string },
  ): Promise<AdminAffiliatePayout> => {
    const response = await apiClient.patch<{
      success: boolean;
      data: AdminAffiliatePayout;
    }>(`/admin/affiliates/payouts/${id}`, data);
    return response.data.data;
  },
};

/** One scheduled interview as the candidate sees it (GET /interview-schedules/me). */
export interface CandidateInterviewSchedule {
  _id: string;
  scheduledAt: string;
  /** Last moment to start; older rows may not have one. */
  expiresAt?: string | null;
  role: string;
  experience?: number;
  language?: "en" | "hi";
  targetCompany?: string | null;
  interviewDuration?: number;
  notes?: string | null;
  roundType?: import("@/lib/institute-schedule-round").InstituteScheduleRoundType;
  status: "scheduled" | "started" | "completed" | "missed" | "cancelled";
  interviewId?: string | null;
  systemDesignSessionId?: string | null;
  // Phase 7 fields. Optional: older servers and older rows don't send them.
  assignmentId?: string | null;
  title?: string | null;
  interviewType?: import("@/lib/b2b/api").InterviewTypeKey;
  interviewTypeLabel?: string;
  displayStatus?: import("@/lib/b2b/api").ScheduleDisplayStatus;
  opensAt?: string;
  closesAt?: string | null;
  durationMinutes?: number;
  startedAt?: string | null;
  completedAt?: string | null;
  missedAt?: string | null;
}

/** Scheduled interviews (candidate: list mine, start). */
export const interviewScheduleApi = {
  listMine: async (): Promise<CandidateInterviewSchedule[]> => {
    const response = await apiClient.get<{ success: boolean; data: CandidateInterviewSchedule[] }>(
      "/interview-schedules/me"
    );
    return response.data.data;
  },

  start: async (
    scheduleId: string,
  ): Promise<import("@/lib/institute-schedule-round").StartScheduledInterviewPayload> => {
    const response = await apiClient.post<{
      success: boolean;
      data: import("@/lib/institute-schedule-round").StartScheduledInterviewPayload;
    }>(`/interview-schedules/${scheduleId}/start`);
    return response.data.data;
  },
};

// ── Job Board (dashboard) ───────────────────────────────────────────────────

export type JobBoardWorkMode = "on_site" | "hybrid" | "remote";
export type JobBoardEmploymentFilter = "full_time" | "part_time" | "any";

/** Matches JSearch `date_posted` mapping on the server. */
export type JobBoardPostedWithin =
  | "any"
  | "today"
  | "2d"
  | "week"
  | "10d"
  | "30d";

/** JSearch `job_requirements` experience buckets (RapidAPI). */
export type JobBoardJSearchJobRequirement =
  | "no_experience"
  | "under_3_years_experience"
  | "more_than_3_years_experience";

export interface JobBoardListMeta {
  page: number;
  numPagesRequested: number;
  hasMore: boolean;
  requestId?: string;
}

export interface JobListing {
  id: string;
  title: string;
  company: string;
  location: string;
  workMode: JobBoardWorkMode;
  salaryRangeLabel: string;
  ctcMinInr: number;
  ctcMaxInr: number;
  employmentType: "full_time" | "part_time";
  postedAgo: string;
  isPremium: boolean;
  earlyApplicant?: boolean;
  summary: string;
  qualifications: string[];
  responsibilities: string[];
  skills: string[];
  tools: string[];
  applyUrl: string;
  source?: "sample" | "jsearch";
  jobSite?: string;
  /** Raw JSearch job_description when present. */
  fullDescription?: string;
  jsearchHighlightSections?: { heading: string; items: string[] }[];
}

export interface JobBoardPreferences {
  _id?: string;
  clerkId: string;
  location?: string;
  workModes: JobBoardWorkMode[];
  minCtcInr: number;
  employmentType: JobBoardEmploymentFilter;
  createdAt?: string;
  updatedAt?: string;
}

export type JobBoardTabParam =
  | "for_you"
  | "search"
  | "bookmarked"
  | "applied"
  | "not_interested";

export type JobBoardStateEngagements = Record<
  string,
  {
    bookmarked: boolean;
    dismissed: boolean;
    appliedSelfReported: boolean;
    appliedAt?: string;
    conflictAcknowledged: boolean;
  }
>;

export const jobBoardApi = {
  listCatalog: async (): Promise<JobListing[]> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { jobs: JobListing[] };
    }>("/jobs");
    return response.data.data.jobs;
  },

  getMyPreferences: async (): Promise<JobBoardPreferences> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { preferences: JobBoardPreferences };
    }>("/users/me/job-board/preferences");
    return response.data.data.preferences;
  },

  putMyPreferences: async (body: {
    location?: string;
    workModes?: JobBoardWorkMode[];
    minCtcInr?: number;
    employmentType?: JobBoardEmploymentFilter;
  }): Promise<JobBoardPreferences> => {
    const response = await apiClient.put<{
      success: boolean;
      data: { preferences: JobBoardPreferences };
    }>("/users/me/job-board/preferences", body);
    return response.data.data.preferences;
  },

  getMyState: async (): Promise<{
    counts: { bookmarked: number; applied: number; notInterested: number };
    engagements: JobBoardStateEngagements;
  }> => {
    const response = await apiClient.get<{
      success: boolean;
      data: {
        counts: {
          bookmarked: number;
          applied: number;
          notInterested: number;
        };
        engagements: JobBoardStateEngagements;
      };
    }>("/users/me/job-board/state");
    return response.data.data;
  },

  getMyJobs: async (
    tab: JobBoardTabParam,
    opts?: {
      searchTerm?: string;
      postedWithin?: JobBoardPostedWithin;
      jobRequirements?: JobBoardJSearchJobRequirement;
      /** JSearch page 1–50; default 1. */
      page?: number;
      /** Hint for server `num_pages` (capped); default 10 jobs ≈ resultsWanted 10. */
      resultsWanted?: number;
    }
  ): Promise<{
    tab: string;
    jobs: JobListing[];
    preferences: JobBoardPreferences;
    listMeta?: JobBoardListMeta;
  }> => {
    const p = new URLSearchParams({ tab });
    if (opts?.searchTerm?.trim()) {
      p.set("search_term", opts.searchTerm.trim());
    }
    if (opts?.postedWithin) {
      p.set("posted_within", opts.postedWithin);
    }
    if (opts?.jobRequirements) {
      p.set("job_requirements", opts.jobRequirements);
    }
    if (typeof opts?.page === "number" && opts.page >= 1) {
      p.set("page", String(Math.min(50, Math.floor(opts.page))));
    }
    if (typeof opts?.resultsWanted === "number" && opts.resultsWanted > 0) {
      p.set("results_wanted", String(opts.resultsWanted));
    }
    const response = await apiClient.get<{
      success: boolean;
      data: {
        tab: string;
        jobs: JobListing[];
        preferences: JobBoardPreferences;
        listMeta?: JobBoardListMeta;
      };
    }>(`/users/me/job-board/jobs?${p.toString()}`);
    return response.data.data;
  },

  postEngagement: async (body: {
    jobId: string;
    action: "bookmark" | "dismiss" | "mark_applied";
    conflictAcknowledged?: boolean;
    /** Required for live API / off-catalog jobs so bookmark & dismissed tabs can render. */
    jobSnapshot?: Record<string, unknown>;
  }): Promise<{
    engagement: Record<string, unknown>;
    counts: { bookmarked: number; applied: number; notInterested: number };
    engagements: JobBoardStateEngagements;
  }> => {
    const response = await apiClient.post<{
      success: boolean;
      data: {
        engagement: Record<string, unknown>;
        counts: { bookmarked: number; applied: number; notInterested: number };
        engagements: JobBoardStateEngagements;
      };
    }>("/users/me/job-board/engagement", body);
    return response.data.data;
  },
};

// ── System Design Practice ──────────────────────────────────────────────────

export type SystemDesignDifficulty = "easy" | "medium" | "hard";

export interface SystemDesignProblemSummary {
  id: string;
  title: string;
  shortTitle?: string;
  difficulty: SystemDesignDifficulty;
  category: string;
  adminRating?: number;
  askedAt?: string[];
}

export interface SystemDesignProblemDetail extends SystemDesignProblemSummary {
  scenario: string;
  coreRequirements: string[];
  scaleRequirements: string[];
  considerations: string[];
  outOfScopeFunctional?: string[];
  outOfScopeNonFunctional?: string[];
  coreEntities?: string[];
  apiHints?: string[];
  askedAt?: string[];
  analog?: string;
}

export interface SystemDesignChatMessage {
  role: "user" | "assistant";
  content: string;
  timestamp: string;
}

export interface SystemDesignFeedbackEntry {
  feedback: string;
  timestamp: string;
}

/** Session snapshot from Gemini at finalize (aligned to SYSTEM_DESIGN_SCORING_PLAN rubric). */
export interface SystemDesignDimensionScores {
  scopeRequirements: number;
  componentArchitecture: number;
  scalingDeepDive: number;
  tradeoffsCommunication: number;
}

export interface SystemDesignDimensionVerdicts {
  scopeRequirements?: string;
  componentArchitecture?: string;
  scalingDeepDive?: string;
  tradeoffsCommunication?: string;
}

export interface SystemDesignScoreReport {
  overallScore: number;
  dimensionScores?: SystemDesignDimensionScores;
  dimensionVerdicts?: SystemDesignDimensionVerdicts;
  /** @deprecated Legacy finalize shape */
  architectureScore?: number;
  scalabilityScore?: number;
  tradeoffsScore?: number;
  strengths: string[];
  improvements: string[];
  summary: string;
}

export interface SystemDesignSession {
  sessionId: string;
  userId: string;
  problemId: string;
  status: "active" | "completed";
  chatHistory: SystemDesignChatMessage[];
  feedbackHistory: SystemDesignFeedbackEntry[];
  score?: number;
  scoreReport?: SystemDesignScoreReport;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  /** Why the session ended (e.g. auto-ended for candidate inactivity); null when normal. */
  endReason?: string | null;
  whiteboardSnapshot?: string | null;
  recordingPhaseStartedAt?: string | null;
  recordingS3Key?: string | null;
  recordingVideoUrl?: string | null;
  reportPdfS3Key?: string | null;
}

export interface SystemDesignPracticeReport {
  reportId: string;
  sessionId: string;
  userId: string;
  generatedAt: string;
  llmMetadata: {
    model: string;
    promptVersion?: string;
    tokens: { input: number; output: number };
    cost: number;
    generatedAt?: string;
  };
  overallScore: number;
  dimensionScores: SystemDesignDimensionScores;
  dimensionVerdicts: SystemDesignDimensionVerdicts;
  whatYouDidWell: string[];
  gapsInDesign: string[];
  approachesCovered: string[];
  approachesMissedOrWeak: string[];
  concreteRecommendations: string[];
  overallSummary: string;
  fullReportMarkdown: string;
  createdAt?: string;
  updatedAt?: string;
  /** Shown when Super Admin enables candidate or reviewer visibility. Never mixed into overallScore. */
  integrityReport?: import("@/lib/integrity/types").IntegrityReport;
}
/** Session summary bundled with lazy-generated practice report payload. */
export interface SystemDesignReportSessionLite {
  sessionId: string;
  problemId: string;
  status: "completed";
  completedAt?: string;
  score?: number;
  scoreReport?: SystemDesignScoreReport;
  endReason?: string | null;
  whiteboardSnapshot?: string | null;
  recordingS3Key?: string | null;
  recordingVideoUrl?: string | null;
  reportPdfS3Key?: string | null;
}

export const systemDesignApi = {
  listProblems: async (): Promise<SystemDesignProblemSummary[]> => {
    const r = await apiClient.get<{
      success: boolean;
      data: { problems: SystemDesignProblemSummary[] };
    }>("/system-design/problems");
    return r.data.data.problems;
  },

  getProblem: async (problemId: string): Promise<SystemDesignProblemDetail> => {
    const r = await apiClient.get<{
      success: boolean;
      data: { problem: SystemDesignProblemDetail };
    }>(`/system-design/problems/${encodeURIComponent(problemId)}`);
    return r.data.data.problem;
  },

  createSession: async (problemId?: string, candidate?: SystemDesignCandidateInput): Promise<SystemDesignSession> => {
    const r = await apiClient.post<{
      success: boolean;
      data: { session: SystemDesignSession };
    }>("/system-design/sessions", { problemId, ...(candidate ? { candidate } : {}) });
    return r.data.data.session;
  },

  listMySessions: async (): Promise<SystemDesignSession[]> => {
    const r = await apiClient.get<{
      success: boolean;
      data: { sessions: SystemDesignSession[] };
    }>("/system-design/sessions/mine");
    return r.data.data.sessions;
  },

  getSession: async (sessionId: string): Promise<SystemDesignSession> => {
    const r = await apiClient.get<{
      success: boolean;
      data: { session: SystemDesignSession };
    }>(`/system-design/sessions/${sessionId}`);
    return r.data.data.session;
  },

  evaluate: async (
    sessionId: string,
    image: string,
    mimeType?: string,
  ): Promise<string> => {
    const r = await apiClient.post<{
      success: boolean;
      data: { feedback: string };
    }>(`/system-design/sessions/${sessionId}/evaluate`, {
      image,
      mimeType: mimeType ?? "image/png",
    });
    return r.data.data.feedback;
  },

  chat: async (sessionId: string, message: string): Promise<string> => {
    const r = await apiClient.post<{
      success: boolean;
      data: { reply: string };
    }>(`/system-design/sessions/${sessionId}/chat`, { message });
    return r.data.data.reply;
  },

  saveWhiteboardSnapshot: async (
    sessionId: string,
    snapshot: string,
  ): Promise<SystemDesignSession> => {
    const r = await apiClient.put<{
      success: boolean;
      data: { session: SystemDesignSession };
    }>(`/system-design/sessions/${sessionId}/whiteboard`, { snapshot });
    return r.data.data.session;
  },

  startRecordingPhase: async (
    sessionId: string,
  ): Promise<SystemDesignSession> => {
    const r = await apiClient.post<{
      success: boolean;
      data: { session: SystemDesignSession };
    }>(`/system-design/sessions/${sessionId}/recording/start`);
    return r.data.data.session;
  },

  getRecordingUploadUrl: async (
    sessionId: string,
  ): Promise<{ uploadUrl: string; s3Key: string; expiresIn: number }> => {
    const r = await apiClient.get<{
      success: boolean;
      data: { uploadUrl: string; s3Key: string; expiresIn: number };
    }>(`/system-design/sessions/${sessionId}/recording/upload-url`);
    return r.data.data;
  },

  /** Temporary presigned HTTPS URL (~1h) for browsers; plain recordingVideoUrl is not publicly readable on private buckets. */
  getRecordingPlaybackUrl: async (
    sessionId: string,
  ): Promise<{ videoUrl: string; expiresIn: number }> => {
    const r = await apiClient.get<{
      success: boolean;
      data: { videoUrl: string; expiresIn: number };
    }>(`/system-design/sessions/${sessionId}/recording/playback-url`);
    return r.data.data;
  },

  saveRecordingKey: async (
    sessionId: string,
    s3Key: string,
  ): Promise<{ s3Key: string; videoUrl: string; sessionId: string }> => {
    const r = await apiClient.post<{
      success: boolean;
      data: { s3Key: string; videoUrl: string; sessionId: string };
    }>(`/system-design/sessions/${sessionId}/recording/save-key`, { s3Key });
    return r.data.data;
  },

  finalize: async (sessionId: string): Promise<SystemDesignSession> => {
    const r = await apiClient.post<{
      success: boolean;
      data: { session: SystemDesignSession };
    }>(`/system-design/sessions/${sessionId}/finalize`);
    return r.data.data.session;
  },

  getPracticeReport: async (
    sessionId: string,
  ): Promise<{ report: SystemDesignPracticeReport; session: SystemDesignReportSessionLite }> => {
    const r = await apiClient.get<{
      success: boolean;
      data: {
        report: SystemDesignPracticeReport;
        session: SystemDesignReportSessionLite;
      };
    }>(`/system-design/sessions/${sessionId}/report`);
    return r.data.data;
  },

  getPracticeReportPdfShareUrl: async (
    sessionId: string,
  ): Promise<
    | {
        stored: true;
        shareUrl: string;
        expiresIn: number;
      }
    | { stored: false; expiresIn: number }
  > => {
    const userId = localStorage.getItem("clerk-user-id");
    if (!userId) throw new Error("User not authenticated");
    const response = await apiClient.get<{
      data:
        | { stored: true; shareUrl: string; expiresIn: number }
        | { stored: false; expiresIn: number };
    }>(`/system-design/sessions/${sessionId}/report/pdf-share-url`, {
      params: { userId },
    });
    return response.data.data;
  },

  getPracticeReportPdfUploadUrl: async (
    sessionId: string,
  ): Promise<{ uploadUrl: string; s3Key: string; expiresIn: number }> => {
    const userId = localStorage.getItem("clerk-user-id");
    if (!userId) throw new Error("User not authenticated");
    const response = await apiClient.get<{
      data: { uploadUrl: string; s3Key: string; expiresIn: number };
    }>(`/system-design/sessions/${sessionId}/report/pdf-upload-url`, {
      params: { userId },
    });
    return response.data.data;
  },

  confirmPracticeReportPdfUpload: async (
    sessionId: string,
    s3Key: string,
  ): Promise<{ downloadUrl: string; s3Key: string; expiresIn: number }> => {
    const userId = localStorage.getItem("clerk-user-id");
    if (!userId) throw new Error("User not authenticated");
    const response = await apiClient.post<{
      data: { downloadUrl: string; s3Key: string; expiresIn: number };
    }>(
      `/system-design/sessions/${sessionId}/report/confirm-pdf-upload`,
      { s3Key },
      { params: { userId } },
    );
    return response.data.data;
  },

  generatePracticeReportPdf: async (
    sessionId: string,
    htmlContent: string,
    padding?: {
      top: number;
      bottom: number;
      left: number;
      right: number;
    },
    templateCSS?: string,
  ): Promise<{ downloadUrl: string; s3Key: string }> => {
    const response = await apiClient.post<{
      data: { downloadUrl: string; s3Key: string };
    }>(
      `/system-design/sessions/${sessionId}/report/generate-pdf`,
      {
        htmlContent,
        padding,
        templateCSS,
      },
      {
        headers: { "Content-Type": "application/json" },
        timeout: 120000,
      },
    );
    return response.data.data;
  },
};

// ============================================================================
// Peer Interview
// ============================================================================

export interface PeerInterviewType {
  _id: string;
  key: string;
  name: string;
  shortDescription: string;
  maxPriceCap: number;
  defaultDurationMins: number;
  order: number;
}

export interface PeerIndustry {
  _id: string;
  key: string;
  name: string;
  roles: string[];
  order: number;
}

export type PeerAvailability = "available" | "away" | "offline";
export type PeerInterviewerStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "suspended"
  | "blocked";

export interface PeerInterviewerProfile {
  _id: string;
  clerkId: string;
  name: string;
  jobRole: string;
  company: string;
  industry?: string;
  yearsOfExperience: number;
  workEmail: string;
  corporateIdFrontKey?: string;
  corporateIdBackKey?: string;
  canTakeTypes: string[];
  pricing: Record<string, number>;
  availabilityStatus: PeerAvailability;
  status: PeerInterviewerStatus;
  rejectionReason?: string;
  suspensionReason?: string;
  ratingAvg: number;
  ratingCount: number;
  profilePictureUrl?: string;
  approvedAt?: string;
}

export interface PeerInterviewerCard {
  id: string;
  name: string;
  jobRole: string;
  company: string;
  industry?: string;
  yearsOfExperience: number;
  canTakeTypes: string[];
  pricing: Record<string, number>;
  availabilityStatus: PeerAvailability;
  ratingAvg: number;
  ratingCount: number;
  profilePictureUrl?: string;
  /** IANA timezone when loaded from detail endpoint */
  timezone?: string;
}

export interface PeerMeetCoHostInfo {
  email: string;
  assigned: boolean;
  error?: string;
}

export interface PeerSlot {
  id: string;
  start: string;
  end: string;
  durationMins: number;
  availableForTypes: string[];
  prices: Record<string, number>;
  videoLink?: string;
  googleMeetSpaceName?: string;
  videoLinkSource?: "google_meet_api" | "manual";
  meetCoHostEmail?: string;
  meetCoHostAssigned?: boolean;
  meetCoHost?: PeerMeetCoHostInfo;
  status: "open" | "booked" | "blocked" | "expired";
  bookingId?: string;
}

export type PeerBookingStatus =
  | "pending_acceptance"
  | "rejected"
  | "accepted_unpaid"
  | "paid_confirmed"
  | "completed"
  | "cancelled"
  | "refunded";

export interface PeerFeedback {
  rating: number;
  comments?: string;
  at?: string;
}

export type PeerChatPresence = "online" | "away" | "offline";

export type PeerChatSenderRole = "candidate" | "interviewer";

export interface PeerChatMessage {
  id: string;
  bookingId: string;
  senderClerkId: string;
  senderRole: PeerChatSenderRole;
  body: string;
  clientMessageId?: string;
  createdAt: string;
}

export interface PeerChatPartner {
  clerkId: string;
  displayName: string;
  presence: PeerChatPresence;
}

export interface PeerInterviewerCandidateScore {
  technical: number;
  behaviour: number;
  communication: number;
  overall: number;
  comments?: string;
  submittedAt?: string;
}

export interface PeerBookingCandidatePreview {
  name: string;
  email?: string;
  role?: string;
  experienceYears?: number;
  resume?: {
    url: string;
    filename: string;
    source: "uploaded" | "builder";
  };
}

export interface PeerBookingInterviewerPreview {
  name: string;
  company: string;
  jobRole?: string;
  industry?: string;
  yearsOfExperience?: number;
  ratingAvg?: number;
  ratingCount?: number;
  profilePictureUrl?: string;
}

export interface PeerBookingCancelPolicy {
  refundType: "none" | "partial" | "full";
  refundAmount: number;
  refundPercent: number;
  hoursUntilStart: number;
  message: string;
}

export interface PeerMeetArtifactsPreview {
  transcriptAvailable?: boolean;
  recordingAvailable?: boolean;
  meetRecordingS3Status?: "pending" | "complete" | "failed" | "skipped";
  fetchedAt?: string;
}

export interface PeerSessionRecording {
  s3Key?: string;
  uploadedAt?: string;
  uploadedByClerkId?: string;
  durationSec?: number;
}

export type PeerReportStatus =
  | "none"
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export type PeerArtifactsStatus =
  | "none"
  | "waiting"
  | "processing"
  | "complete"
  | "failed";

export interface PeerInterviewReport {
  reportId: string;
  bookingRef: string;
  interviewType: string;
  overallScore: number;
  categoryScores: {
    technical: number;
    behavioral: number;
    communication: number;
    confidence: number;
  };
  qaAnalysis: Array<{
    question: string;
    candidateAnswer: string;
    suggestedAnswer: string;
    correctnessScore: number;
    clarityScore: number;
    completenessScore: number;
    answerQuality?: "strong" | "partial" | "weak" | "avoided";
    questionType: "technical" | "behavioral" | "system-design" | "hr";
    questionDifficulty: "easy" | "medium" | "hard";
    feedback: string;
    strengths: string[];
    improvements: string[];
  }>;
  strengths: string[];
  improvements: string[];
  behavioral: {
    confidence: number;
    clarity: number;
    fluency: number;
    fillersPerMinute: number;
  };
  pass2Analysis?: {
    overallSummary?: string;
    topStrengths?: string[];
    topImprovements?: string[];
    communicationScore?: number;
  };
  transcriptSource?: "google_meet" | "manual" | "interviewer_score";
  createdAt?: string;
}

export interface PeerBooking {
  id: string;
  bookingRef: string;
  slotId: string;
  interviewerId: string;
  candidateId: string;
  interviewType: string;
  start: string;
  end: string;
  amount: number;
  currency: string;
  status: PeerBookingStatus;
  rejectionReason?: string;
  cancellationReason?: string;
  videoLink?: string;
  candidateFeedback?: PeerFeedback;
  interviewerFeedback?: PeerFeedback;
  interviewerCandidateScore?: PeerInterviewerCandidateScore;
  candidateMarkedDone: boolean;
  interviewerMarkedDone: boolean;
  rescheduleCount?: number;
  googleMeetSpaceName?: string;
  meetCoHostEmail?: string;
  meetCoHostAssigned?: boolean;
  sessionRecording?: PeerSessionRecording;
  meetArtifacts?: PeerMeetArtifactsPreview;
  conferenceEndedAt?: string;
  artifactsStatus?: PeerArtifactsStatus;
  reportStatus?: PeerReportStatus;
  peerReportId?: string;
  adminPayout?: { status: string; amount?: number; decidedBy?: string; at?: string };
  refund?: { type?: string; amount?: number; status: string; reason?: string; at?: string };
  razorpayOrderId?: string;
  createdAt: string;
  // admin-enriched
  interviewerName?: string;
  interviewerCompany?: string;
  candidateName?: string;
  candidateEmail?: string;
  candidate?: PeerBookingCandidatePreview;
  interviewer?: PeerBookingInterviewerPreview;
  viewerRole?: "candidate" | "interviewer";
  cancelPolicy?: PeerBookingCancelPolicy;
  canReschedule?: boolean;
  rescheduleBlockedReason?: string;
  earning?: PeerEarning;
}

export type PeerEarningStatus = "pending" | "approved" | "paid" | "rejected";

export interface PeerEarning {
  id: string;
  bookingId: string;
  bookingRef: string;
  interviewType: string;
  grossAmount: number;
  platformFee: number;
  platformFeePercent: number;
  amount: number;
  status: PeerEarningStatus;
  earnedAt?: string;
  paidAt?: string;
  decidedBy?: string;
  notes?: string;
  createdAt?: string;
}

export interface PeerEarningsSummary {
  totalEarnings: number;
  pendingEarnings: number;
  approvedEarnings: number;
  paidOutEarnings: number;
}

export interface PeerEarningsListResponse {
  items: PeerEarning[];
  summary: PeerEarningsSummary;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PeerReassignInterviewerOption {
  _id: string;
  name: string;
  company: string;
  workEmail: string;
  industry?: string;
  jobRole?: string;
  canTakeTypes: string[];
  availabilityStatus: string;
  hasOpenSlot?: boolean;
}

export interface PeerReassignInterviewerFilters {
  industry: string;
  jobRole: string;
  interviewType: string;
  interviewTypeName: string;
  availability: "available_away" | "available" | "away" | "any";
  requireOpenSlot: boolean;
}

export interface PeerReassignInterviewerList {
  defaults: PeerReassignInterviewerFilters;
  filters: PeerReassignInterviewerFilters;
  interviewers: PeerReassignInterviewerOption[];
}

export interface PeerPaginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PeerInterviewerAnalytics {
  totalBookings: number;
  interviewsDone: number;
  cancelled: number;
  pending: number;
  totalEarnings: number;
  pendingEarnings: number;
  approvedEarnings: number;
  paidOutEarnings: number;
  ratingAvg: number;
  ratingCount: number;
  availabilityStatus: PeerAvailability;
  pendingRequests: Array<{
    id: string;
    bookingRef: string;
    interviewType: string;
    start: string;
    end: string;
    amount: number;
    status: PeerBookingStatus;
  }>;
  upcoming: Array<{
    bookingRef: string;
    interviewType: string;
    start: string;
    end: string;
    status: PeerBookingStatus;
  }>;
}

function unwrap<T>(p: Promise<{ data: { data: T } }>): Promise<T> {
  return p.then((r) => r.data.data);
}

export const peerApi = {
  // Catalog
  listInterviewTypes: () =>
    unwrap<PeerInterviewType[]>(apiClient.get("/peer/interview-types")),
  listIndustries: () =>
    unwrap<PeerIndustry[]>(apiClient.get("/peer/industries")),

  // Uploads (single file -> { key })
  uploadIdDocument: async (file: File): Promise<{ key: string }> => {
    const blob = await snapshotFileForUpload(file);
    const formData = new FormData();
    formData.append("file", blob, file.name);
    const r = await apiClient.post<{ data: { key: string } }>("/peer/uploads", formData);
    return r.data.data;
  },

  // Interviewer profile
  apply: (body: Record<string, unknown>) =>
    unwrap<PeerInterviewerProfile>(apiClient.post("/peer/interviewer/apply", body)),
  getMyInterviewerProfile: () =>
    unwrap<PeerInterviewerProfile | null>(apiClient.get("/peer/interviewer/me")),
  setAvailability: (status: PeerAvailability) =>
    unwrap<PeerInterviewerProfile>(
      apiClient.patch("/peer/interviewer/availability", { status }),
    ),
  setPricing: (pricing: Record<string, number>) =>
    unwrap<PeerInterviewerProfile>(
      apiClient.patch("/peer/interviewer/pricing", { pricing }),
    ),
  getAnalytics: () =>
    unwrap<PeerInterviewerAnalytics>(apiClient.get("/peer/interviewer/analytics")),
  getEarningsSummary: () =>
    unwrap<PeerEarningsSummary>(apiClient.get("/peer/interviewer/earnings/summary")),
  listEarnings: (params?: { status?: string; page?: number; pageSize?: number }) =>
    unwrap<PeerEarningsListResponse>(
      apiClient.get("/peer/interviewer/earnings", { params }),
    ),

  getTimezone: () =>
    unwrap<{ timezone: string }>(apiClient.get("/peer/me/timezone")),
  setTimezone: (timezone: string) =>
    unwrap<{ timezone: string }>(apiClient.patch("/peer/me/timezone", { timezone })),

  // Slots
  createSlot: (body: {
    start: string;
    end: string;
    availableForTypes: string[];
    videoLink?: string;
    googleMeetSpaceName?: string;
    videoLinkSource?: "google_meet_api" | "manual";
  }) => unwrap<PeerSlot>(apiClient.post("/peer/slots", body)),
  createSlotsBulk: (body: {
    slots: { start: string; end: string }[];
    availableForTypes: string[];
  }) =>
    unwrap<{
      created: PeerSlot[];
      skippedPast: number;
      skippedOverlap: number;
      skippedMeet: number;
    }>(apiClient.post("/peer/slots/bulk", body)),
  listMySlots: () => unwrap<PeerSlot[]>(apiClient.get("/peer/slots/me")),
  updateSlot: (
    id: string,
    body: {
      start: string;
      end: string;
      availableForTypes: string[];
      videoLink?: string;
      googleMeetSpaceName?: string;
      videoLinkSource?: "google_meet_api" | "manual";
    },
  ) => unwrap<PeerSlot>(apiClient.patch(`/peer/slots/${id}`, body)),
  createMeetSpace: () =>
    unwrap<{
      videoLink: string;
      googleMeetSpaceName: string;
      meetingCode: string;
      videoLinkSource: "google_meet_api";
      meetCoHost?: PeerMeetCoHostInfo;
    }>(apiClient.post("/peer/meet/create-space")),
  generateMeetLink: (slotId: string) =>
    unwrap<PeerSlot>(apiClient.post(`/peer/slots/${slotId}/generate-meet-link`)),
  deleteSlot: (id: string) =>
    unwrap<{ deleted: boolean }>(apiClient.delete(`/peer/slots/${id}`)),
  bulkDeleteSlots: (ids: string[]) =>
    unwrap<{ deleted: number; skipped: number }>(
      apiClient.post("/peer/slots/bulk-delete", { ids }),
    ),

  // Directory
  listInterviewers: (params: Record<string, unknown>) =>
    unwrap<PeerPaginated<PeerInterviewerCard>>(
      apiClient.get("/peer/interviewers", { params }),
    ),
  getInterviewer: (id: string) =>
    unwrap<{ interviewer: PeerInterviewerCard; slots: PeerSlot[] }>(
      apiClient.get(`/peer/interviewers/${id}`),
    ),

  // Bookings
  createBooking: (body: { slotId: string; interviewType: string }) =>
    unwrap<PeerBooking>(apiClient.post("/peer/bookings", body)),
  listMyBookings: () => unwrap<PeerBooking[]>(apiClient.get("/peer/bookings/me")),
  listInterviewerBookings: () =>
    unwrap<PeerBooking[]>(apiClient.get("/peer/bookings/interviewer")),
  getBooking: (id: string) =>
    unwrap<PeerBooking>(apiClient.get(`/peer/bookings/${id}`)),
  listChatMessages: (
    id: string,
    params?: { limit?: number; before?: string },
  ) =>
    unwrap<{ messages: PeerChatMessage[]; hasMore: boolean }>(
      apiClient.get(`/peer/bookings/${id}/chat/messages`, { params }),
    ),
  acceptBooking: (id: string) =>
    unwrap<PeerBooking>(apiClient.post(`/peer/bookings/${id}/accept`)),
  rejectBooking: (id: string, reason: string) =>
    unwrap<PeerBooking>(apiClient.post(`/peer/bookings/${id}/reject`, { reason })),
  cancelBooking: (id: string, reason?: string) =>
    unwrap<PeerBooking>(apiClient.post(`/peer/bookings/${id}/cancel`, { reason })),
  rescheduleBooking: (id: string, slotId: string) =>
    unwrap<PeerBooking>(apiClient.post(`/peer/bookings/${id}/reschedule`, { slotId })),
  payBooking: (id: string) =>
    unwrap<{ order: RazorpayOrder }>(apiClient.post(`/peer/bookings/${id}/pay`)),
  verifyBookingPayment: (
    id: string,
    body: {
      razorpayOrderId: string;
      razorpayPaymentId: string;
      razorpaySignature: string;
    },
  ) => unwrap<PeerBooking>(apiClient.post(`/peer/bookings/${id}/verify-payment`, body)),
  submitFeedback: (id: string, body: { rating: number; comments?: string }) =>
    unwrap<PeerBooking>(apiClient.post(`/peer/bookings/${id}/feedback`, body)),
  submitInterviewerCandidateScore: (
    id: string,
    body: { technical: number; behaviour: number; communication: number; comments?: string },
  ) =>
    unwrap<PeerBooking>(
      apiClient.post(`/peer/bookings/${id}/candidate-score`, body),
    ),
  markDone: (id: string) =>
    unwrap<PeerBooking>(apiClient.post(`/peer/bookings/${id}/mark-done`)),
  getRecordingUploadUrl: (id: string) =>
    unwrap<{ uploadUrl: string; s3Key: string; expiresIn: number; bookingRef: string }>(
      apiClient.get(`/peer/bookings/${id}/recording/upload-url`),
    ),
  saveRecordingKey: (id: string, body: { s3Key: string; durationSec?: number }) =>
    unwrap<PeerBooking>(apiClient.post(`/peer/bookings/${id}/recording/save-key`, body)),
  markRecordingStarted: (id: string) =>
    unwrap<{ started: boolean }>(apiClient.post(`/peer/bookings/${id}/recording/start`)),
  getRecordingVideoUrl: (id: string) =>
    unwrap<{ url: string; expiresIn: number | null; source?: string }>(
      apiClient.get(`/peer/bookings/${id}/recording/video-url`),
    ),
  getPeerReport: (id: string) =>
    unwrap<PeerInterviewReport | null>(apiClient.get(`/peer/bookings/${id}/report`)),
  generatePeerReport: (id: string) =>
    unwrap<{ report: PeerInterviewReport; generated: boolean }>(
      apiClient.post(`/peer/bookings/${id}/report/generate`),
    ),

  // Admin
  admin: {
    listInterviewers: (status?: string) =>
      unwrap<PeerInterviewerProfile[]>(
        apiClient.get("/admin/peer/interviewers", { params: status ? { status } : {} }),
      ),
    getInterviewer: (id: string) =>
      unwrap<any>(apiClient.get(`/admin/peer/interviewers/${id}`)),
    setInterviewerStatus: (
      id: string,
      action: "approve" | "reject" | "suspend" | "block" | "unblock",
      reason?: string,
    ) =>
      unwrap<PeerInterviewerProfile>(
        apiClient.post(`/admin/peer/interviewers/${id}/status`, { action, reason }),
      ),
    listBookings: (params: Record<string, unknown>) =>
      unwrap<PeerPaginated<PeerBooking>>(
        apiClient.get("/admin/peer/bookings", { params }),
      ),
    getBooking: (id: string) =>
      unwrap<any>(apiClient.get(`/admin/peer/bookings/${id}`)),
    listReassignInterviewers: (
      bookingId: string,
      params?: Partial<{
        industry: string;
        jobRole: string;
        interviewType: string;
        availability: PeerReassignInterviewerFilters["availability"];
        requireOpenSlot: boolean;
      }>,
    ) =>
      unwrap<PeerReassignInterviewerList>(
        apiClient.get(`/admin/peer/bookings/${bookingId}/reassign-interviewers`, {
          params: params
            ? {
                ...params,
                requireOpenSlot:
                  params.requireOpenSlot === undefined
                    ? undefined
                    : String(params.requireOpenSlot),
              }
            : undefined,
        }),
      ),
    decidePayout: (id: string, approve: boolean) =>
      unwrap<PeerBooking & { earning?: PeerEarning }>(
        apiClient.post(`/admin/peer/bookings/${id}/payout`, { approve }),
      ),
    markEarningPaid: (earningId: string) =>
      unwrap<PeerEarning>(apiClient.post(`/admin/peer/earnings/${earningId}/mark-paid`)),
    refund: (id: string, body: { type: "full" | "partial"; amount?: number; reason: string }) =>
      unwrap<PeerBooking>(apiClient.post(`/admin/peer/bookings/${id}/refund`, body)),
    reassign: (id: string, newSlotId: string) =>
      unwrap<PeerBooking>(apiClient.post(`/admin/peer/bookings/${id}/reassign`, { newSlotId })),
  },
};

export const ixScoreApi = {
  getSnapshot: (refresh = false) =>
    unwrap<IxScoreSnapshot>(
      apiClient.get("/ix-score", { params: refresh ? { refresh: "true" } : {} }),
    ),

  listSessions: (params?: {
    category?: IxCategoryKey | "all";
    from?: string;
    to?: string;
    minScore?: number;
    maxScore?: number;
    integrityStatus?: "scored" | "missing" | "processing" | "skipped";
    page?: number;
    limit?: number;
  }) =>
    unwrap<{
      rows: IxSessionRow[];
      total: number;
      page: number;
      limit: number;
    }>(apiClient.get("/ix-score/sessions", { params })),

  updateInterviewOptIns: (optIns: InterviewOptIns) =>
    unwrap<IxScoreSnapshot>(
      apiClient.put("/users/me/interview-opt-ins", optIns),
    ),

  getReportPdfUploadUrl: () =>
    unwrap<{ uploadUrl: string; s3Key: string; expiresIn: number }>(
      apiClient.get("/ix-score/report/pdf-upload-url"),
    ),

  confirmReportPdfUpload: (s3Key: string) =>
    unwrap<{ stored: true; shareUrl?: string }>(
      apiClient.post("/ix-score/report/confirm-pdf-upload", { s3Key }),
    ),

  getReportPdfShareUrl: () =>
    unwrap<
      | { stored: true; shareUrl: string; expiresIn: number }
      | { stored: false; expiresIn: number }
    >(apiClient.get("/ix-score/report/pdf-share-url")),

  generateReportPDF: (body: {
    htmlContent: string;
    candidateName?: string;
    padding?: {
      top: number;
      bottom: number;
      left: number;
      right: number;
    };
    templateCSS?: string;
  }) =>
    unwrap<{ downloadUrl: string; s3Key: string }>(
      apiClient.post("/ix-score/report/generate-pdf", body, {
        headers: { "Content-Type": "application/json" },
        timeout: 120000,
      }),
    ),
};

// ---- iX Talent (Recruiter) -------------------------------------------------

export type RecruiterStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "suspended"
  | "blocked";
export type RecruiterType = "individual" | "company";
export type HiringStatus =
  | "shortlisted"
  | "interviewing"
  | "on_hold"
  | "hired";

export interface RecruiterCompanyDocs {
  registrationCertKey?: string;
  panCardKey?: string;
  tradeCertKey?: string;
}

export interface RecruiterProfile {
  _id: string;
  clerkId: string;
  recruiterType: RecruiterType;
  firstName: string;
  lastName: string;
  recruiterRole: string;
  workEmail: string;
  companyName?: string;
  companyDocs?: RecruiterCompanyDocs;
  workIdKey?: string;
  status: RecruiterStatus;
  rejectionReason?: string;
  suspensionReason?: string;
  reviewedBy?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecruiterAdminView extends RecruiterProfile {
  stats: { totalHires: number; totalShortlisted: number };
  documentUrls: {
    registrationCertUrl?: string;
    panCardUrl?: string;
    tradeCertUrl?: string;
    workIdUrl?: string;
  };
}

export interface RecruiterApplyBody {
  recruiterType: RecruiterType;
  firstName: string;
  lastName: string;
  recruiterRole: string;
  workEmail: string;
  companyName?: string;
  companyDocs?: RecruiterCompanyDocs;
  workIdKey: string;
}

export interface TalentCandidateRow {
  clerkId: string;
  name: string;
  email: string;
  phone?: string;
  role?: string;
  company?: string;
  industry?: string;
  industries?: string[];
  candidateStatus?: CandidateStatus | null;
  experience?: number;
  ixScore: number | null;
  hiringStatus: HiringStatus | null;
  integrityStatus?: "scored" | "missing" | "processing" | "skipped" | null;
  hasResume: boolean;
}

export interface ShortlistedCandidateRow {
  clerkId: string;
  name: string;
  email: string;
  phone?: string;
  role?: string;
  company?: string;
  candidateStatus?: CandidateStatus | null;
  ixScore: number | null;
  hiringStatus: HiringStatus;
  shortlistedAt: string;
  statusUpdatedAt: string;
  hasResume: boolean;
}

export interface TalentCandidateDetail {
  clerkId: string;
  name: string;
  email: string;
  phone?: string;
  role?: string;
  company?: string;
  industry?: string;
  industries?: string[];
  skills?: string[];
  experience?: number;
  userType?: string;
  candidateStatus: CandidateStatus | null;
  ixScore: number | null;
  categories: Partial<Record<IxCategoryKey, IxCategorySnapshot>> | null;
  overall: IxScoreSnapshot["overall"] | null;
  communication: IxScoreSnapshot["communication"] | null;
  sessions: IxSessionRow[];
  hasResume: boolean;
  profilePictureUrl?: string | null;
  hiringStatus: HiringStatus | null;
}

export interface RecruiterDashboardStats {
  shortlisted: number;
  interviewing: number;
  on_hold: number;
  hired: number;
  total: number;
}

export interface CandidateResumeLink {
  url: string;
  filename: string;
  source: "uploaded" | "builder";
}

export const recruiterApi = {
  // Onboarding / profile
  uploadDocument: async (file: File): Promise<{ key: string }> => {
    const blob = await snapshotFileForUpload(file);
    const formData = new FormData();
    formData.append("file", blob, file.name);
    const r = await apiClient.post<{ data: { key: string } }>(
      "/recruiter/uploads",
      formData,
    );
    return r.data.data;
  },
  apply: (body: RecruiterApplyBody) =>
    unwrap<RecruiterProfile>(apiClient.post("/recruiter/apply", body)),
  getMyProfile: () =>
    unwrap<RecruiterProfile | null>(apiClient.get("/recruiter/me")),

  // Dashboard + pipeline
  getDashboard: () =>
    unwrap<RecruiterDashboardStats>(apiClient.get("/recruiter/dashboard")),
  listShortlisted: (params: {
    page?: number;
    pageSize?: number;
    hiringStatus?: string;
    q?: string;
  }) =>
    unwrap<PeerPaginated<ShortlistedCandidateRow>>(
      apiClient.get("/recruiter/shortlisted", { params }),
    ),

  // Candidate discovery
  listCandidates: (params: {
    page?: number;
    pageSize?: number;
    q?: string;
    candidateStatus?: string;
    role?: string;
    industry?: string;
    skills?: string;
    minIxScore?: number;
    integrityStatus?: "scored" | "missing" | "processing" | "skipped";
  }) =>
    unwrap<PeerPaginated<TalentCandidateRow>>(
      apiClient.get("/recruiter/candidates", { params }),
    ),
  getCandidate: (clerkId: string) =>
    unwrap<TalentCandidateDetail>(
      apiClient.get(`/recruiter/candidates/${clerkId}`),
    ),
  getCandidateResumeUrl: (clerkId: string) =>
    unwrap<CandidateResumeLink>(
      apiClient.get(`/recruiter/candidates/${clerkId}/resume-url`),
    ),
  getCandidateIxReport: (clerkId: string) =>
    unwrap<{
      candidate: { clerkId: string; name: string; email?: string };
      snapshot: IxScoreSnapshot;
    }>(apiClient.get(`/recruiter/candidates/${clerkId}/ix-report`)),
  listCandidateSessions: (
    clerkId: string,
    params?: {
      category?: IxCategoryKey | "all";
      from?: string;
      to?: string;
      minScore?: number;
      maxScore?: number;
      integrityStatus?: "scored" | "missing" | "processing" | "skipped";
      page?: number;
      limit?: number;
    },
  ) =>
    unwrap<{
      rows: IxSessionRow[];
      total: number;
      page: number;
      limit: number;
    }>(apiClient.get(`/recruiter/candidates/${clerkId}/sessions`, { params })),
  getCandidateSessionReport: (
    clerkId: string,
    sessionId: string,
    source: RecruiterSessionSource,
  ) =>
    unwrap<RecruiterSessionReportPayload>(
      apiClient.get(
        `/recruiter/candidates/${clerkId}/sessions/${sessionId}/report`,
        { params: { source } },
      ),
    ),
  getCandidateSessionVideoUrl: (
    clerkId: string,
    sessionId: string,
    source: RecruiterSessionSource,
  ) =>
    unwrap<{ videoUrl: string; expiresIn: number }>(
      apiClient.get(
        `/recruiter/candidates/${clerkId}/sessions/${sessionId}/video-url`,
        { params: { source } },
      ),
    ),
  getCandidateSessionDownloadUrl: (
    clerkId: string,
    sessionId: string,
    source: RecruiterSessionSource,
    kind: "report" | "video",
  ) =>
    unwrap<{ downloadUrl: string; filename: string; expiresIn: number }>(
      apiClient.get(
        `/recruiter/candidates/${clerkId}/sessions/${sessionId}/download-url`,
        { params: { source, kind } },
      ),
    ),

  // Pipeline mutations
  shortlist: (clerkId: string) =>
    unwrap<{ hiringStatus: HiringStatus }>(
      apiClient.post(`/recruiter/candidates/${clerkId}/shortlist`, {}),
    ),
  updateHiringStatus: (clerkId: string, hiringStatus: HiringStatus) =>
    unwrap<{ hiringStatus: HiringStatus }>(
      apiClient.patch(`/recruiter/candidates/${clerkId}/hiring-status`, {
        hiringStatus,
      }),
    ),
  removeFromShortlist: (clerkId: string) =>
    unwrap<{ removed: boolean }>(
      apiClient.delete(`/recruiter/candidates/${clerkId}/shortlist`),
    ),

  admin: {
    listRecruiters: (status?: string) =>
      unwrap<RecruiterProfile[]>(
        apiClient.get("/admin/recruiters", {
          params: status ? { status } : {},
        }),
      ),
    getRecruiter: (id: string) =>
      unwrap<RecruiterAdminView>(apiClient.get(`/admin/recruiters/${id}`)),
    setRecruiterStatus: (
      id: string,
      action: "approve" | "reject" | "suspend" | "block" | "unblock",
      reason?: string,
    ) =>
      unwrap<RecruiterProfile>(
        apiClient.post(`/admin/recruiters/${id}/status`, { action, reason }),
      ),
  },
};

// ─── Notification Hub (Super Admin) ──────────────────────────────────────────
export type NotificationChannelKey = "email" | "whatsapp";

export interface NotificationTemplate {
  _id: string;
  eventType: string;
  channel: NotificationChannelKey;
  name: string;
  subject?: string;
  content: string;
  expectedVariables: string[];
  isActive: boolean;
  emailTheme?: Partial<EmailThemeSettings>;
  useCustomEmailTheme?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmailThemeSettings {
  desktopMaxWidth: number;
  mobileBreakpoint: number;
  contentPadding: number;
  mobileContentPadding: number;
  fontFamily: string;
  bodyFontSize: number;
  lineHeight: number;
  h1FontSize: number;
  h2FontSize: number;
  h3FontSize: number;
  eyebrowFontSize: number;
  footerFontSize: number;
  taglineFontSize: number;
  copyrightFontSize: number;
  brandColor: string;
  brandLightColor: string;
  bodyTextColor: string;
  mutedTextColor: string;
  backgroundColor: string;
  scaleTypographyOnMobile: boolean;
  stackButtonsOnMobile: boolean;
}

export interface NotificationConfig {
  _id: string;
  configKey: string;
  adminEmails: string[];
  alertToggles: {
    checkoutFailures: boolean;
    contactForm: boolean;
  };
  channelToggles: {
    email: boolean;
    whatsapp: boolean;
  };
  emailTheme?: Partial<EmailThemeSettings>;
}

export interface UpdateNotificationTemplateInput {
  name?: string;
  subject?: string;
  content?: string;
  expectedVariables?: string[];
  isActive?: boolean;
  emailTheme?: Partial<EmailThemeSettings>;
  useCustomEmailTheme?: boolean;
}

export interface UpdateNotificationConfigInput {
  adminEmails?: string[];
  alertToggles?: Partial<NotificationConfig["alertToggles"]>;
  channelToggles?: Partial<NotificationConfig["channelToggles"]>;
  emailTheme?: Partial<EmailThemeSettings>;
}

export interface TemplatePreviewResult {
  subject: string;
  html: string;
  variables: Record<string, string>;
}

export interface SendTestTemplateResult {
  subject: string;
  sentTo: string;
}

export interface AdminSystemDesignLevelExpectations {
  mid?: string;
  senior?: string;
  staff?: string;
}

export interface AdminSystemDesignProblemStats {
  attemptCount: number;
  completedCount: number;
  averageScore: number | null;
}

export interface AdminSystemDesignProblemListItem {
  problemId: string;
  title: string;
  shortTitle: string;
  category: string;
  difficulty: SystemDesignDifficulty;
  askedAt: string[];
  adminRating?: number;
  sortOrder: number;
  isActive: boolean;
  attemptCount: number;
  completedCount: number;
  averageScore: number | null;
  updatedAt: string;
}

export interface AdminSystemDesignProblemDetail {
  problemId: string;
  knowledgeDocId: string;
  legacyAliases: string[];
  title: string;
  shortTitle: string;
  analog?: string;
  category: string;
  difficulty: SystemDesignDifficulty;
  askedAt: string[];
  scenario: string;
  descriptionHtml?: string;
  coreRequirements: string[];
  outOfScopeFunctional: string[];
  scaleRequirements: string[];
  outOfScopeNonFunctional: string[];
  coreEntities: string[];
  apiHints: string[];
  considerations: string[];
  levelExpectations: AdminSystemDesignLevelExpectations;
  sourcePath: string;
  contentHash: string;
  corpusVersion: string;
  adminRating?: number;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  stats: AdminSystemDesignProblemStats;
}

export interface AdminSystemDesignProblemListResponse {
  items: AdminSystemDesignProblemListItem[];
  total: number;
  page: number;
  limit: number;
  summary: {
    totalActive: number;
    totalAttempts: number;
    avgCompletionRate: number | null;
    avgScore: number | null;
  };
}

export interface AdminSystemDesignProblemUpsertBody {
  problemId?: string;
  knowledgeDocId?: string;
  legacyAliases?: string[];
  title: string;
  shortTitle: string;
  analog?: string;
  category: string;
  difficulty: SystemDesignDifficulty;
  askedAt?: string[];
  scenario: string;
  descriptionHtml?: string;
  coreRequirements?: string[];
  outOfScopeFunctional?: string[];
  scaleRequirements?: string[];
  outOfScopeNonFunctional?: string[];
  coreEntities?: string[];
  apiHints?: string[];
  considerations?: string[];
  levelExpectations?: AdminSystemDesignLevelExpectations;
  adminRating?: number;
  sortOrder?: number;
  isActive?: boolean;
}

export interface AdminSystemDesignProblemListQuery {
  search?: string;
  category?: string;
  difficulty?: SystemDesignDifficulty;
  isActive?: boolean;
  page?: number;
  limit?: number;
  sortBy?: "title" | "attemptCount" | "averageScore" | "adminRating" | "updatedAt";
  sortDir?: "asc" | "desc";
}

export const adminSystemDesignApi = {
  list: (params?: AdminSystemDesignProblemListQuery) =>
    unwrap<AdminSystemDesignProblemListResponse>(
      apiClient.get("/admin/system-design-problems", { params }),
    ),
  get: (problemId: string) =>
    unwrap<AdminSystemDesignProblemDetail>(
      apiClient.get(`/admin/system-design-problems/${encodeURIComponent(problemId)}`),
    ),
  create: (body: AdminSystemDesignProblemUpsertBody) =>
    unwrap<AdminSystemDesignProblemDetail>(
      apiClient.post("/admin/system-design-problems", body),
    ),
  update: (problemId: string, body: AdminSystemDesignProblemUpsertBody) =>
    unwrap<AdminSystemDesignProblemDetail>(
      apiClient.put(
        `/admin/system-design-problems/${encodeURIComponent(problemId)}`,
        body,
      ),
    ),
  remove: (problemId: string) =>
    unwrap<void>(
      apiClient.delete(
        `/admin/system-design-problems/${encodeURIComponent(problemId)}`,
      ),
    ),
  restore: (problemId: string) =>
    unwrap<AdminSystemDesignProblemDetail>(
      apiClient.post(
        `/admin/system-design-problems/${encodeURIComponent(problemId)}/restore`,
      ),
    ),
  listCategories: () =>
    unwrap<{ categories: string[] }>(
      apiClient.get("/admin/system-design-problems/categories"),
    ).then((r) => r.categories ?? []),
};

export type CodingDifficulty = "easy" | "medium" | "hard";
export type CodingLanguage = "javascript" | "java" | "c" | "cpp" | "python";
export type CompanyTierTag =
  | "FAANG"
  | "TIER1"
  | "TIER2"
  | "STARTUP"
  | "SERVICE";

export interface AdminCodingTestCase {
  input: string;
  expectedOutput: string;
  compareMode?: "exact" | "trim";
}

export interface AdminCodingProblemStats {
  attemptCount: number;
  averageSubmitScore: number | null;
}

export interface AdminCodingProblemListItem {
  problemId: string;
  title: string;
  categories: string[];
  difficulty: CodingDifficulty;
  companyTierTags: CompanyTierTag[];
  publicTestCount: number;
  hiddenTestCount: number;
  isActive: boolean;
  attemptCount: number;
  averageSubmitScore: number | null;
  updatedAt: string;
}

export interface AdminCodingFunctionCase {
  inputs: Record<string, unknown>;
  expectedOutput: string;
}

export interface AdminCodingSnippetMeta {
  entryPoint: string;
  params: Array<{ name: string; type: string }>;
  returnType: string;
  outputParam?: string;
  outputSlice?: { param: string; lengthExpr: string };
  publicCases: AdminCodingFunctionCase[];
  hiddenCases: AdminCodingFunctionCase[];
}

export interface AdminCodingDesignCase {
  operations: string[];
  args: unknown[][];
  expectedOutput: string;
}

export interface AdminCodingDesignMeta {
  className: string;
  constructorParams?: Array<{ name: string; type: string }>;
  methods: Array<{
    name: string;
    params: Array<{ name: string; type: string }>;
    returnType: string;
  }>;
  publicCases: AdminCodingDesignCase[];
  hiddenCases: AdminCodingDesignCase[];
}

export interface AdminCodingProblemDetail {
  problemId: string;
  title: string;
  statement: string;
  categories: string[];
  difficulty: CodingDifficulty;
  companyTierTags: CompanyTierTag[];
  skillTags: string[];
  starterCode: Partial<Record<CodingLanguage, string>>;
  referenceSolution: Partial<Record<CodingLanguage, string>>;
  publicTests: AdminCodingTestCase[];
  hiddenTests: AdminCodingTestCase[];
  executionMode?: "stdin" | "snippet";
  snippetMeta?: AdminCodingSnippetMeta;
  designMeta?: AdminCodingDesignMeta;
  timeLimitMs?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  stats: AdminCodingProblemStats;
}

export interface AdminCodingProblemListResponse {
  items: AdminCodingProblemListItem[];
  total: number;
  page: number;
  limit: number;
  summary: {
    totalActive: number;
    totalAttempts: number;
  };
}

export interface AdminCodingProblemUpsertBody {
  problemId?: string;
  title: string;
  statement: string;
  categories?: string[];
  difficulty: CodingDifficulty;
  companyTierTags?: CompanyTierTag[];
  skillTags?: string[];
  starterCode?: Partial<Record<CodingLanguage, string>>;
  referenceSolution?: Partial<Record<CodingLanguage, string>>;
  publicTests?: AdminCodingTestCase[];
  hiddenTests?: AdminCodingTestCase[];
  executionMode?: "stdin" | "snippet";
  snippetMeta?: AdminCodingSnippetMeta;
  designMeta?: AdminCodingDesignMeta;
  timeLimitMs?: number;
  isActive?: boolean;
}

export interface AdminCodingProblemListQuery {
  search?: string;
  category?: string;
  difficulty?: CodingDifficulty;
  isActive?: boolean;
  page?: number;
  limit?: number;
  sortBy?: "title" | "attemptCount" | "averageSubmitScore" | "updatedAt";
  sortDir?: "asc" | "desc";
}

export interface AdminCodingValidateTestsBody {
  language: CodingLanguage;
  code?: string;
  visibility?: "public" | "hidden" | "all";
}

export interface AdminCodingValidateTestsResult {
  passed: number;
  total: number;
  results: Array<{
    index: number;
    passed: boolean;
    expected?: string;
    actual?: string;
    stderr?: string;
    compileOutput?: string;
    status?: string;
    error?: string;
    visibility: "public" | "hidden";
    inputs?: Array<{ name: string; value: string }>;
  }>;
}

export interface AdminCodingStarterTemplateItem {
  id: string;
  label: string;
  starters: Partial<Record<CodingLanguage, string>>;
}

export const adminCodingProblemApi = {
  list: (params?: AdminCodingProblemListQuery) =>
    unwrap<AdminCodingProblemListResponse>(
      apiClient.get("/admin/coding-problems", { params }),
    ),
  get: (problemId: string) =>
    unwrap<AdminCodingProblemDetail>(
      apiClient.get(`/admin/coding-problems/${encodeURIComponent(problemId)}`),
    ),
  create: (body: AdminCodingProblemUpsertBody) =>
    unwrap<AdminCodingProblemDetail>(
      apiClient.post("/admin/coding-problems", body),
    ),
  update: (problemId: string, body: AdminCodingProblemUpsertBody) =>
    unwrap<AdminCodingProblemDetail>(
      apiClient.put(
        `/admin/coding-problems/${encodeURIComponent(problemId)}`,
        body,
      ),
    ),
  remove: (problemId: string) =>
    unwrap<void>(
      apiClient.delete(
        `/admin/coding-problems/${encodeURIComponent(problemId)}`,
      ),
    ),
  removeBulk: (problemIds: string[]) =>
    unwrap<{ deleted: number; notFound: string[] }>(
      apiClient.post("/admin/coding-problems/bulk-delete", { problemIds }),
    ),
  restore: (problemId: string) =>
    unwrap<AdminCodingProblemDetail>(
      apiClient.post(
        `/admin/coding-problems/${encodeURIComponent(problemId)}/restore`,
      ),
    ),
  listCategories: () =>
    unwrap<{ categories: string[] }>(
      apiClient.get("/admin/coding-problems/categories"),
    ).then((r) => r.categories ?? []),
  listStarterTemplates: () =>
    unwrap<{ templates: AdminCodingStarterTemplateItem[] }>(
      apiClient.get("/admin/coding-problems/starter-templates"),
    ).then((r) => r.templates ?? []),
  validateTests: (problemId: string, body: AdminCodingValidateTestsBody) =>
    unwrap<AdminCodingValidateTestsResult>(
      apiClient.post(
        `/admin/coding-problems/${encodeURIComponent(problemId)}/validate-tests`,
        body,
      ),
    ),
};

// --- Blog CMS ---

export type BlogStatus = "draft" | "published" | "archived";

export interface AdminBlogListItem {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  thumbnailUrl: string;
  categories: string[];
  status: BlogStatus;
  authorName: string;
  publishedAt: string | null;
  readingTimeMinutes: number;
  isActive: boolean;
  updatedAt: string;
}

export interface AdminBlogDetail extends AdminBlogListItem {
  content: string;
  seoTitle: string;
  metaDescription: string;
  focusKeyword: string;
  keywords: string[];
  canonicalUrl: string;
  authorId: string;
  createdAt: string;
}

export interface AdminBlogListResponse {
  items: AdminBlogListItem[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminBlogUpsertBody {
  slug?: string;
  title: string;
  excerpt?: string;
  content?: string;
  thumbnailUrl?: string;
  categories?: string[];
  status?: BlogStatus;
  seoTitle?: string;
  metaDescription?: string;
  focusKeyword?: string;
  keywords?: string[];
  canonicalUrl?: string;
}

export interface AdminBlogListQuery {
  search?: string;
  category?: string;
  status?: BlogStatus;
  isActive?: boolean;
  page?: number;
  limit?: number;
  sortBy?: "title" | "publishedAt" | "updatedAt";
  sortDir?: "asc" | "desc";
}

export interface PublicBlogListItem {
  slug: string;
  title: string;
  excerpt: string;
  thumbnailUrl: string;
  categories: string[];
  authorName: string;
  publishedAt: string;
  readingTimeMinutes: number;
  updatedAt: string;
}

export interface PublicBlogDetail extends PublicBlogListItem {
  content: string;
  seoTitle: string;
  metaDescription: string;
  focusKeyword: string;
  keywords: string[];
  canonicalUrl: string;
}

export interface PublicBlogListResponse {
  items: PublicBlogListItem[];
  total: number;
  page: number;
  limit: number;
}

export interface BlogImageUploadBody {
  filename: string;
  contentType: string;
}

export interface BlogImageUploadResponse {
  uploadUrl: string;
  publicUrl: string;
  s3Key: string;
}

export const adminBlogApi = {
  list: (params?: AdminBlogListQuery) =>
    unwrap<AdminBlogListResponse>(apiClient.get("/admin/blogs", { params })),
  get: (blogId: string) =>
    unwrap<AdminBlogDetail>(
      apiClient.get(`/admin/blogs/${encodeURIComponent(blogId)}`),
    ),
  create: (body: AdminBlogUpsertBody) =>
    unwrap<AdminBlogDetail>(apiClient.post("/admin/blogs", body)),
  update: (blogId: string, body: AdminBlogUpsertBody) =>
    unwrap<AdminBlogDetail>(
      apiClient.put(`/admin/blogs/${encodeURIComponent(blogId)}`, body),
    ),
  remove: (blogId: string) =>
    unwrap<void>(apiClient.delete(`/admin/blogs/${encodeURIComponent(blogId)}`)),
  restore: (blogId: string) =>
    unwrap<AdminBlogDetail>(
      apiClient.post(`/admin/blogs/${encodeURIComponent(blogId)}/restore`),
    ),
  publish: (blogId: string) =>
    unwrap<AdminBlogDetail>(
      apiClient.post(`/admin/blogs/${encodeURIComponent(blogId)}/publish`),
    ),
  listCategories: () =>
    unwrap<{ categories: string[] }>(
      apiClient.get("/admin/blogs/categories"),
    ).then((r) => r.categories ?? []),
  getUploadUrl: (body: BlogImageUploadBody) =>
    unwrap<BlogImageUploadResponse>(
      apiClient.post("/admin/blogs/upload-image", body),
    ),
  uploadImage: async (file: File): Promise<{ publicUrl: string; s3Key: string }> => {
    const blob = await snapshotImageForUpload(file);
    const formData = new FormData();
    formData.append("file", blob, file.name);
    return unwrap<{ publicUrl: string; s3Key: string }>(
      apiClient.post("/admin/blogs/upload-image", formData),
    );
  },
};

export const blogApi = {
  list: (params?: { page?: number; limit?: number; category?: string }) =>
    unwrap<PublicBlogListResponse>(apiClient.get("/blogs", { params })),
  getBySlug: (slug: string) =>
    unwrap<PublicBlogDetail>(
      apiClient.get(`/blogs/${encodeURIComponent(slug)}`),
    ),
  listCategories: () =>
    unwrap<{ categories: string[] }>(apiClient.get("/blogs/categories")).then(
      (r) => r.categories ?? [],
    ),
};

export const notificationAdminApi = {
  listTemplates: (channel?: NotificationChannelKey) =>
    unwrap<NotificationTemplate[]>(
      apiClient.get("/admin/notifications/templates", {
        params: channel ? { channel } : {},
      }),
    ),
  getTemplate: (id: string) =>
    unwrap<NotificationTemplate>(
      apiClient.get(`/admin/notifications/templates/${id}`),
    ),
  updateTemplate: (id: string, input: UpdateNotificationTemplateInput) =>
    unwrap<NotificationTemplate>(
      apiClient.put(`/admin/notifications/templates/${id}`, input),
    ),
  previewTemplate: (
    id: string,
    input: Pick<
      UpdateNotificationTemplateInput,
      "subject" | "content" | "emailTheme" | "useCustomEmailTheme"
    > & { variables?: Record<string, string> },
  ) =>
    unwrap<TemplatePreviewResult>(
      apiClient.post(`/admin/notifications/templates/${id}/preview`, input),
    ),
  getTemplateSampleVariables: (id: string) =>
    unwrap<Record<string, string>>(
      apiClient.get(`/admin/notifications/templates/${id}/sample-variables`),
    ),
  sendTestTemplate: (
    id: string,
    input: Pick<
      UpdateNotificationTemplateInput,
      "subject" | "content" | "emailTheme" | "useCustomEmailTheme"
    > & {
      to: string;
      variables?: Record<string, string>;
    },
  ) =>
    unwrap<SendTestTemplateResult>(
      apiClient.post(`/admin/notifications/templates/${id}/send-test`, input),
    ),
  getConfig: () =>
    unwrap<NotificationConfig>(apiClient.get("/admin/notifications/config")),
  updateConfig: (input: UpdateNotificationConfigInput) =>
    unwrap<NotificationConfig>(
      apiClient.put("/admin/notifications/config", input),
    ),
};

export default apiClient;

export type ConnectorTokenRow = {
  tokenId: string;
  name: string;
  prefix: string;
  scopes: string[];
  lastUsedAt?: string;
  createdAt: string;
  expiresAt?: string;
};

export const connectorApi = {
  listTokens: async () => {
    const response = await apiClient.get<{
      success: boolean;
      data: ConnectorTokenRow[];
      mcp_url: string;
      openapi_url: string;
    }>("/connector/v1/tokens");
    return response.data;
  },
  createToken: async (name?: string) => {
    const response = await apiClient.post<{
      success: boolean;
      data: {
        tokenId: string;
        token: string;
        name: string;
        prefix: string;
        mcp_url: string;
        openapi_url: string;
      };
      message?: string;
    }>("/connector/v1/tokens", { name });
    return response.data;
  },
  revokeToken: async (tokenId: string) => {
    const response = await apiClient.delete<{ success: boolean }>(
      `/connector/v1/tokens/${tokenId}`,
    );
    return response.data;
  },
  getOAuthRequest: async (requestId: string) => {
    const response = await apiClient.get<{
      success: boolean;
      data: {
        requestId: string;
        clientId: string;
        redirectUri: string;
        scopes: string[];
      };
    }>(`/connector/v1/oauth/requests/${requestId}`);
    return response.data;
  },
  consentOAuth: async (requestId: string, approve: boolean) => {
    const response = await apiClient.post<{
      success: boolean;
      data: { redirectTo: string };
    }>("/connector/v1/oauth/consent", { requestId, approve });
    return response.data;
  },
};

export type PublicPlatformStats = {
  users: number;
  resumes: number;
  interviews: number;
};

export const marketingApi = {
  getPublicStats: async (): Promise<PublicPlatformStats> => {
    const response = await apiClient.get<{
      success: boolean;
      data: PublicPlatformStats;
    }>("/marketing/stats");
    return response.data.data;
  },
};

export const configApi = {
  getResumeAnalysisConfig: async (): Promise<ResumeAnalysisConfig> => {
    const response = await apiClient.get<{ success: boolean; data: Partial<ResumeAnalysisConfig> }>(
      "/config/resume-analysis",
    );
    const lists = (raw?: Partial<AnalysisItemLists>): AnalysisItemLists => ({
      atsChecks: raw?.atsChecks ?? [],
      jobMatchChecks: raw?.jobMatchChecks ?? [],
      features: raw?.features ?? [],
    });
    return { off: lists(response.data.data?.off), beta: lists(response.data.data?.beta) };
  },

  getClientCacheVersion: async (): Promise<{
    version: number;
    updatedAt: string;
  }> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { version: number; updatedAt: string };
    }>("/config/client-cache");
    return response.data.data;
  },

  getResumeTemplateAvailability: async (): Promise<ResumeTemplateAvailability> => {
    const response = await apiClient.get<{
      success: boolean;
      data: Partial<ResumeTemplateAvailability>;
    }>("/config/resume-templates");
    return {
      disabledTemplateIds: response.data.data.disabledTemplateIds ?? [],
      templateOrder: response.data.data.templateOrder ?? [],
      overrides: response.data.data.overrides ?? {},
    };
  },

  getDisabledResumeTemplateIds: async (): Promise<string[]> => {
    const { disabledTemplateIds } = await configApi.getResumeTemplateAvailability();
    return disabledTemplateIds;
  },

  getFeatures: async (): Promise<import("@/lib/platform-features").PlatformFeature[]> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { features: import("@/lib/platform-features").PlatformFeature[] };
    }>("/config/features");
    return response.data.data.features;
  },

  getIntegritySettings: async (): Promise<
    import("@/lib/integrity/settings").IntegritySettings
  > => {
    const response = await apiClient.get<{
      success: boolean;
      data: import("@/lib/integrity/settings").IntegritySettings;
    }>("/config/integrity");
    return response.data.data;
  },

  getInterviewCategories: async (): Promise<
    import("@/lib/interviewCategories").InterviewCategoryCatalog
  > => {
    const response = await apiClient.get<{
      success: boolean;
      data: import("@/lib/interviewCategories").InterviewCategoryCatalog;
    }>("/config/interview-categories");
    return response.data.data;
  },

  getAiInterviewers: async (): Promise<
    import("@/lib/aiInterviewers").PublicInterviewerCatalog
  > => {
    const response = await apiClient.get<{
      success: boolean;
      data: import("@/lib/aiInterviewers").PublicInterviewerCatalog;
    }>("/config/ai-interviewers");
    return response.data.data;
  },
};

function jobTrackerQuery(params?: JobTrackerListFilters & { page?: number; pageSize?: number }) {
  const search = new URLSearchParams();
  if (!params) return "";
  if (params.q?.trim()) search.set("q", params.q.trim());
  if (params.status) search.set("status", params.status);
  if (params.jobType) search.set("jobType", params.jobType);
  if (params.workMode) search.set("workMode", params.workMode);
  if (params.favorite) search.set("favorite", "true");
  if (params.archived) search.set("archived", "true");
  if (params.appliedFrom) search.set("appliedFrom", params.appliedFrom);
  if (params.appliedUntil) search.set("appliedUntil", params.appliedUntil);
  if (params.page) search.set("page", String(params.page));
  if (params.pageSize) search.set("pageSize", String(params.pageSize));
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export const jobTrackerApi = {
  list: async (
    params?: JobTrackerListFilters & { page?: number; pageSize?: number },
  ): Promise<JobTrackerListResponse> => {
    const response = await apiClient.get<{
      success: boolean;
      data: JobTrackerListResponse;
    }>(`/job-tracker/applications${jobTrackerQuery(params)}`);
    return response.data.data;
  },

  board: async (
    params?: JobTrackerListFilters,
  ): Promise<JobTrackerBoardResponse> => {
    const response = await apiClient.get<{
      success: boolean;
      data: JobTrackerBoardResponse;
    }>(`/job-tracker/applications/board${jobTrackerQuery(params)}`);
    return response.data.data;
  },

  get: async (id: string): Promise<JobTrackerDetail> => {
    const response = await apiClient.get<{
      success: boolean;
      data: JobTrackerDetail;
    }>(`/job-tracker/applications/${id}`);
    return response.data.data;
  },

  create: async (body: Record<string, unknown>): Promise<JobTrackerDetail> => {
    const response = await apiClient.post<{
      success: boolean;
      data: JobTrackerDetail;
    }>("/job-tracker/applications", body);
    return response.data.data;
  },

  patch: async (
    id: string,
    body: Record<string, unknown>,
  ): Promise<JobTrackerDetail> => {
    const response = await apiClient.patch<{
      success: boolean;
      data: JobTrackerDetail;
    }>(`/job-tracker/applications/${id}`, body);
    return response.data.data;
  },

  updateStatus: async (
    id: string,
    status: JobTrackerStatus,
  ): Promise<JobTrackerDetail> => {
    const response = await apiClient.patch<{
      success: boolean;
      data: JobTrackerDetail;
    }>(`/job-tracker/applications/${id}/status`, { status });
    return response.data.data;
  },

  remove: async (id: string): Promise<void> => {
    await apiClient.delete(`/job-tracker/applications/${id}`);
  },

  attachResumes: async (
    id: string,
    resumeIds: string[],
  ): Promise<JobTrackerDetail> => {
    const response = await apiClient.post<{
      success: boolean;
      data: JobTrackerDetail;
    }>(`/job-tracker/applications/${id}/resumes`, { resumeIds });
    return response.data.data;
  },

  detachResume: async (
    id: string,
    resumeId: string,
  ): Promise<JobTrackerDetail> => {
    const response = await apiClient.delete<{
      success: boolean;
      data: JobTrackerDetail;
    }>(`/job-tracker/applications/${id}/resumes/${resumeId}`);
    return response.data.data;
  },

  score: async (id: string, resumeId?: string): Promise<JobTrackerDetail> => {
    const response = await apiClient.post<{
      success: boolean;
      data: JobTrackerDetail;
    }>(
      `/job-tracker/applications/${id}/score`,
      { resumeId },
      { timeout: 120000 },
    );
    return response.data.data;
  },

  practiceInterview: async (
    id: string,
  ): Promise<{
    jobApplicationId: string;
    title: string;
    company: string;
    location: string;
    jobDescription: string;
    sourceUrl: string;
    sourceResumeId?: string;
  }> => {
    const response = await apiClient.post<{
      success: boolean;
      data: {
        jobApplicationId: string;
        title: string;
        company: string;
        location: string;
        jobDescription: string;
        sourceUrl: string;
        sourceResumeId?: string;
      };
    }>(`/job-tracker/applications/${id}/practice-interview`);
    return response.data.data;
  },
};


/** What ATS software reads from a resume (see interview-core atsParseSimulation). */
export type AtsReader = "modern" | "basic" | "legacy";
export interface AtsParseResult {
  /** 0–100 for layout-aware parsers (most current ATS). */
  parseRate: number;
  readers: Record<AtsReader, number>;
  fields: Array<{ key: string; label: string; found: boolean; missedBy: AtsReader[] }>;
  problems: string[];
  text: string;
  columns: boolean;
  pages: number;
  templateId?: string;
}
