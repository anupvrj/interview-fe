/**
 * Typed client for the B2B endpoints (institute control plane and institute portal).
 * Mirrors interview-core/src/services/institution/contract.ts.
 */
import axios from "axios";
import { apiClient } from "@/lib/api";

export const INTERVIEW_TYPE_KEYS = [
  "general_screening",
  "technical_screening",
  "managerial",
  "salary_negotiation",
  "culture_fit_hr",
  "all_round",
  "coding_practice",
  "system_design",
] as const;
export type InterviewTypeKey = (typeof INTERVIEW_TYPE_KEYS)[number];

export const PRODUCT_KEYS = ["resume_builder", "ai_interview", "coding_practice", "system_design", "job_tracker", "analytics", "ix_report", "api_connector"] as const;
export type ProductKey = (typeof PRODUCT_KEYS)[number];

export const PRODUCT_LABELS: Record<ProductKey, string> = {
  resume_builder: "Resume builder",
  ai_interview: "AI mock interviews",
  coding_practice: "Coding rounds",
  system_design: "System design rounds",
  job_tracker: "Job tracker",
  analytics: "Student analytics",
  ix_report: "iX Report",
  api_connector: "AI connectors (ChatGPT/API)",
};

import type { StudentMenuKey } from "./studentMenu";

export const PORTAL_TABS = ["overview", "students", "batches", "schedules", "analytics", "reports", "settings"] as const;
export type PortalTab = (typeof PORTAL_TABS)[number];
export const PORTAL_TAB_LABELS: Record<PortalTab, string> = {
  overview: "Overview",
  students: "Students",
  batches: "Batches",
  schedules: "Scheduled interviews",
  analytics: "Analytics",
  reports: "Interview reports",
  settings: "Settings",
};

export type UsageWindow = "day" | "week" | "month" | "total" | "unlimited";
export const WINDOW_LABELS: Record<UsageWindow, string> = { day: "per day", week: "per week", month: "per month", total: "in total", unlimited: "unlimited" };

export type ResumeMode = "off" | "unlimited" | "limit";
export type ResumeFeatureKey = "aiWriter" | "atsCheck" | "coverLetter" | "jobMatch";
export const RESUME_FEATURE_LABELS: Record<ResumeFeatureKey, string> = { aiWriter: "AI writing & rewrite", atsCheck: "ATS score check", coverLetter: "Cover letters", jobMatch: "Job match (compare with a job post)" };

export type InterviewTypePolicy = { enabled: boolean; selfPractice: { window: UsageWindow; limit: number | null } };

export interface InstitutionContract {
  seats: number;
  maxActiveBatches: number | null;
  products: Record<ProductKey, boolean>;
  resume: { mode: ResumeMode; limit: number | null };
  resumeFeatures: Record<ResumeFeatureKey, boolean>;
  interviewTypes: Record<InterviewTypeKey, InterviewTypePolicy>;
  selfPracticeAllowed: boolean;
  portalTabs: Record<PortalTab, boolean>;
  /** Personal-account items students see in the institute workspace (default off). */
  studentMenu: Record<StudentMenuKey, boolean>;
  maxScheduledPerMonth: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
}

export interface InstitutionSettings {
  timezone: string;
  selfPracticeEnabled: boolean;
  interviewLimits: Partial<Record<InterviewTypeKey, number | null>>;
  hiddenProducts: ProductKey[];
  resumeEnabled: boolean;
  resumeLimit: number | null;
}

export type InterviewTypeCatalogItem = {
  key: InterviewTypeKey;
  label: string;
  description: string;
  kind: "round" | "all_round" | "coding" | "system_design";
  durations: number[];
  platformAvailable: boolean;
};

export type InstitutionUsage = { students: number; invitedStudents: number; staff: number; activeBatches: number; archivedBatches: number };

export type InstitutionProfile = {
  institutionType?: string;
  city?: string;
  state?: string;
  country?: string;
  website?: string;
  primaryContact?: { name?: string; email?: string; phone?: string };
  notes?: string;
};

export type EffectivePolicy = {
  timezone: string;
  seats: number;
  maxActiveBatches: number | null;
  maxScheduledPerMonth: number | null;
  products: Record<ProductKey, boolean>;
  portalTabs: Record<PortalTab, boolean>;
  studentMenu: Record<StudentMenuKey, boolean>;
  selfPractice: boolean;
  interviewTypes: Record<InterviewTypeKey, { key: InterviewTypeKey; enabled: boolean; selfPractice: { allowed: boolean; window: UsageWindow; limit: number | null } }>;
  resume: { enabled: boolean; unlimited: boolean; limit: number | null; features: Record<ResumeFeatureKey, boolean> };
  catalogue: InterviewTypeCatalogItem[];
};

export interface InstitutionDto {
  id: string;
  name: string;
  slug: string;
  domain: string | null;
  contactEmail: string | null;
  mode: "demo" | "live";
  accountStatus: "active" | "suspended" | "archived";
  suspension: { reason?: string; at?: string } | null;
  profile: InstitutionProfile;
  platformFlags?: { biometricVerification: boolean; integrity: Record<string, unknown> | null };
  contract: InstitutionContract;
  settings: InstitutionSettings;
  liveAt: string | null;
  createdAt: string;
  updatedAt: string;
  usage?: InstitutionUsage;
  effective?: EffectivePolicy;
  warnings?: string[];
}

export type AuditEventDto = {
  _id: string;
  /** Only returned to InterviewTrix admins; null for institute staff. */
  actorClerkId: string | null;
  actorRole: string;
  /** "InterviewTrix admin" for platform admins, else the person's name (when known). */
  actorName?: string | null;
  action: string;
  target?: { type: string; id?: string; label?: string };
  note?: string;
  /** Values before/after the change (secrets scrubbed on the server). */
  before?: unknown;
  after?: unknown;
  createdAt: string;
};

export type LifecycleAction = "go_live" | "mark_demo" | "suspend" | "reactivate" | "archive";

export type ProfileInput = Partial<Omit<InstitutionProfile, "primaryContact">> & {
  name?: string;
  slug?: string;
  domain?: string | null;
  contactEmail?: string | null;
  primaryContact?: InstitutionProfile["primaryContact"];
};

/** API error with the field to highlight, when the server names one. */
export class B2BApiError extends Error {
  constructor(message: string, public readonly code?: string, public readonly field?: string, public readonly status?: number) {
    super(message);
  }
}

export function toB2BError(err: unknown): B2BApiError {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string; code?: string; field?: string } | undefined;
    if (!err.response) return new B2BApiError("We couldn't reach the server. Check your connection and try again.", "NETWORK");
    return new B2BApiError(data?.message || "Something went wrong. Please try again.", data?.code, data?.field, err.response.status);
  }
  return new B2BApiError(err instanceof Error ? err.message : "Something went wrong.");
}

async function call<T>(p: Promise<{ data: { data: T } }>): Promise<T> {
  try {
    return (await p).data.data;
  } catch (e) {
    throw toB2BError(e);
  }
}

/** Super admin: institute control plane. */
export const superAdminB2BApi = {
  catalogue: () => call<InterviewTypeCatalogItem[]>(apiClient.get("/admin/institution-catalogue")),
  list: (params: { q?: string; status?: string; mode?: string } = {}) => call<InstitutionDto[]>(apiClient.get("/admin/b2b/institutions", { params })),
  get: (id: string) => call<InstitutionDto>(apiClient.get(`/admin/b2b/institutions/${id}`)),
  create: (body: ProfileInput & { contract?: Partial<InstitutionContract>; activate?: boolean }) => call<InstitutionDto>(apiClient.post("/admin/b2b/institutions", body)),
  updateProfile: (id: string, body: ProfileInput) => call<InstitutionDto>(apiClient.put(`/admin/b2b/institutions/${id}/profile`, body)),
  updateContract: (id: string, body: Partial<InstitutionContract>) => call<InstitutionDto>(apiClient.put(`/admin/b2b/institutions/${id}/contract`, body)),
  lifecycle: (id: string, action: LifecycleAction, reason?: string) => call<InstitutionDto>(apiClient.post(`/admin/b2b/institutions/${id}/lifecycle`, { action, reason })),
  audit: (id: string) => call<AuditEventDto[]>(apiClient.get(`/institute/${id}/audit`)),
};

export type InstitutePolicyDto = {
  institution: { id: string; name: string; mode: "demo" | "live"; accountStatus: string; domain?: string | null; contactEmail?: string | null };
  contract: InstitutionContract;
  settings: InstitutionSettings;
  effective: EffectivePolicy;
  usage: InstitutionUsage;
  clamped?: string[];
};

/** Institute staff. */
export const instituteApi = {
  policy: (institutionId: string) => call<InstitutePolicyDto>(apiClient.get(`/institute/${institutionId}/policy`)),
  updateSettings: (institutionId: string, body: Partial<InstitutionSettings>) => call<InstitutePolicyDto>(apiClient.put(`/institute/${institutionId}/settings`, body)),
  audit: (institutionId: string, q: { before?: string; limit?: number } = {}) => call<AuditEventDto[]>(apiClient.get(`/institute/${institutionId}/audit`, { params: q })),
};

export type InvitePreview =
  | { status: "invalid" }
  | {
      status: "valid" | "expired" | "revoked" | "used";
      institutionName: string;
      institutePaused: boolean;
      /** The invited email (shown in full only while the link is valid). */
      email: string;
      /** True when this email already has an InterviewTrix account (sign in to join, no new password). */
      hasAccount?: boolean;
      /** Name the institute typed when inviting, to prefill. */
      name?: string | null;
      role: "student" | "institution_admin" | "institution_interview_manager" | "institution_moderator";
      roleLabel: string;
      expiresAt: string;
    };

export type InvitationDto = {
  id: string;
  email: string;
  name: string | null;
  role: InvitePreview extends { role: infer R } ? R : string;
  batchIds: string[];
  status: "pending" | "accepted" | "revoked" | "expired";
  expiresAt: string;
  sentCount: number;
  lastSentAt: string;
  createdAt: string;
};

export type SeatsDto = { seats: number; used: number; reserved: number; left: number };

/** Invitations, temporary-password accounts and seats. */
export const membersApi = {
  seats: (institutionId: string) => call<SeatsDto>(apiClient.get(`/institute/${institutionId}/seats`)),
  invitations: (institutionId: string, status?: string) => call<InvitationDto[]>(apiClient.get(`/institute/${institutionId}/invitations`, { params: status ? { status } : {} })),
  invite: (institutionId: string, body: { email: string; name?: string; role?: string; batchIds?: string[] }) =>
    call<{ invitation: InvitationDto; inviteUrl?: string }>(apiClient.post(`/institute/${institutionId}/invitations`, body)),
  resend: (institutionId: string, inviteId: string) => call<{ invitation: InvitationDto; inviteUrl?: string }>(apiClient.post(`/institute/${institutionId}/invitations/${inviteId}/resend`)),
  revoke: (institutionId: string, inviteId: string) => call<InvitationDto>(apiClient.delete(`/institute/${institutionId}/invitations/${inviteId}`)),
  createWithPassword: (institutionId: string, body: { email: string; name: string; batchIds?: string[]; password?: string }) =>
    call<{ clerkId: string; email: string; name: string; temporaryPassword: string }>(apiClient.post(`/institute/${institutionId}/students/with-password`, body)),
  /** A new temporary password for a student who hasn't chosen their own (temporary ones expire after 7 days). */
  reissueTemporaryPassword: (institutionId: string, clerkId: string) =>
    call<{ clerkId: string; email: string; temporaryPassword: string; temporaryPasswordExpiresAt: string }>(
      apiClient.post(`/institute/${institutionId}/students/${encodeURIComponent(clerkId)}/temporary-password`, {}),
    ),
  /** Public. */
  previewInvite: (token: string) => call<InvitePreview>(apiClient.get(`/b2b/invitations/${encodeURIComponent(token)}`)),
  acceptInvite: (token: string) =>
    call<{ institutionId: string; role: string; alreadyAccepted: boolean; linkedExistingAccount: boolean }>(apiClient.post(`/b2b/invitations/${encodeURIComponent(token)}/accept`)),
  /** New person from the emailed link: name + password → account, joined, and a one-time sign-in ticket. */
  registerInvite: (token: string, body: { name: string; password: string }) =>
    call<{ institutionId: string; role: string; alreadyAccepted: boolean; linkedExistingAccount: boolean; ticket: string }>(
      apiClient.post(`/b2b/invitations/${encodeURIComponent(token)}/register`, body),
    ),
  /** First sign-in: choose your own password. The temporary one is optional (this session already proves it). */
  changeTemporaryPassword: (currentPassword: string, newPassword: string) =>
    apiClient.post("/users/me/temporary-password", { currentPassword, newPassword }).then(() => undefined).catch((e) => {
      throw toB2BError(e);
    }),
};

// ---------- Phase 6: batches, students, import, exports ----------

export type AcademicConfig = { departments: string[]; degrees: string[]; specialisations: string[]; sections: string[] };

export type BatchDto = {
  id: string;
  name: string;
  code: string | null;
  department: string | null;
  degree: string | null;
  specialisation: string | null;
  academicYear: string | null;
  graduationYear: number | null;
  studyYear: number | null;
  semester: number | null;
  section: string | null;
  maxStudents: number | null;
  startDate: string | null;
  endDate: string | null;
  notes: string | null;
  status: "active" | "archived";
  archivedAt: string | null;
  memberCount: number;
  coordinators: { clerkId: string; name: string | null; email: string | null }[];
  createdAt: string;
  updatedAt: string;
};

export type BatchInput = Partial<Omit<BatchDto, "id" | "status" | "archivedAt" | "memberCount" | "coordinators" | "createdAt" | "updatedAt">> & { coordinatorClerkIds?: string[] };

export type BatchListDto = {
  items: BatchDto[];
  total: number;
  page: number;
  pageSize: number;
  summary: { active: number; archived: number; limit: number | null; studentsInActiveBatches: number };
};

export type StudentRow = {
  clerkId: string;
  name: string | null;
  email: string | null;
  status: "active" | "suspended";
  linkedExistingAccount: boolean;
  batches: { id: string; name: string; status: string; department: string | null }[];
  joinedAt: string | null;
  interviewsCompleted: number;
  interviewsStarted: number;
  lastInterviewAt: string | null;
  resumes: number;
  mustChangePassword: boolean;
};

export type StudentListDto = {
  items: StudentRow[];
  total: number;
  page: number;
  pageSize: number;
  summary: { seats: SeatsDto; active: number; suspended: number; pendingInvites: number };
};

export type ImportRowStatus =
  | "invite"
  | "invite_link"
  | "add_to_batch"
  | "already_invited"
  | "other_institute"
  | "staff"
  | "invalid_email"
  | "duplicate"
  | "unknown_batch"
  | "batch_required"
  | "missing_email";
export type ImportPreviewDto = {
  rows: { line: number; email: string; name: string | null; batch: string | null; batchId: string | null; status: ImportRowStatus; message: string }[];
  counts: Partial<Record<ImportRowStatus, number>>;
  seats: SeatsDto;
  needSeats: number;
  fitsSeats: boolean;
  actionable: number;
};
export type ImportResultDto = {
  method: "invite" | "password";
  results: { line: number; email: string; outcome: "invited" | "created" | "added" | "resent" | "skipped" | "failed"; message?: string; temporaryPassword?: string }[];
  summary: Record<string, number>;
};

type Query = Record<string, string | number | boolean | undefined>;
const clean = (q: Query) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== "" && v !== false));

/** Downloads a CSV export through the signed-in API client and saves it with the server's file name. */
export async function downloadCsv(path: string, params: Query = {}): Promise<{ rows: number; truncated: boolean }> {
  try {
    const res = await apiClient.get(path, { params: clean(params), responseType: "blob" });
    const disposition = String(res.headers["content-disposition"] ?? "");
    const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "export.csv";
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return { rows: Number(res.headers["x-export-rows"] ?? 0), truncated: res.headers["x-export-truncated"] === "1" };
  } catch (e) {
    // Blob error bodies: read the JSON message.
    if (axios.isAxiosError(e) && e.response?.data instanceof Blob) {
      try {
        const body = JSON.parse(await e.response.data.text()) as { message?: string; code?: string };
        throw new B2BApiError(body.message || "The export failed.", body.code, undefined, e.response.status);
      } catch (inner) {
        if (inner instanceof B2BApiError) throw inner;
      }
    }
    throw toB2BError(e);
  }
}

export const rosterApi = {
  academicConfig: (id: string) => call<AcademicConfig>(apiClient.get(`/institute/${id}/academic-config`)),
  updateAcademicConfig: (id: string, body: Partial<AcademicConfig>) => call<AcademicConfig>(apiClient.put(`/institute/${id}/academic-config`, body)),

  batches: (id: string, q: Query = {}) => call<BatchListDto>(apiClient.get(`/institute/${id}/batches`, { params: clean(q) })),
  batch: (id: string, batchId: string) => call<BatchDto>(apiClient.get(`/institute/${id}/batches/${batchId}`)),
  createBatch: (id: string, body: BatchInput) => call<BatchDto>(apiClient.post(`/institute/${id}/batches`, body)),
  updateBatch: (id: string, batchId: string, body: BatchInput) => call<BatchDto>(apiClient.patch(`/institute/${id}/batches/${batchId}`, body)),
  archiveBatch: (id: string, batchId: string) => call<BatchDto>(apiClient.post(`/institute/${id}/batches/${batchId}/archive`)),
  restoreBatch: (id: string, batchId: string) => call<BatchDto>(apiClient.post(`/institute/${id}/batches/${batchId}/restore`)),
  addMembers: (id: string, batchId: string, clerkIds: string[]) =>
    call<{ added: number; skipped: { clerkId: string; reason: string }[] }>(apiClient.post(`/institute/${id}/batches/${batchId}/members`, { clerkIds })),
  removeMember: (id: string, batchId: string, clerkId: string) => call<{ removed: boolean }>(apiClient.delete(`/institute/${id}/batches/${batchId}/members/${clerkId}`)),

  students: (id: string, q: Query = {}) => call<StudentListDto>(apiClient.get(`/institute/${id}/students`, { params: clean(q) })),
  updateStudent: (id: string, clerkId: string, body: { status?: "active" | "suspended"; batchIds?: string[] }) =>
    call<{ status?: string; batchIds?: string[] }>(apiClient.patch(`/institute/${id}/students/${clerkId}`, body)),
  removeStudent: (id: string, clerkId: string) => call<{ removed: boolean }>(apiClient.delete(`/institute/${id}/students/${clerkId}`)),
  importPreview: (id: string, csv: string, batchId?: string) => call<ImportPreviewDto>(apiClient.post(`/institute/${id}/students/import/preview`, { csv, batchId })),
  importCommit: (id: string, csv: string, method: "invite" | "password", batchId?: string) =>
    call<ImportResultDto>(apiClient.post(`/institute/${id}/students/import`, { csv, method, batchId })),

  exportBatches: (id: string, q: Query = {}) => downloadCsv(`/institute/${id}/exports/batches.csv`, q),
  exportStudents: (id: string, q: Query = {}) => downloadCsv(`/institute/${id}/exports/students.csv`, q),
  exportBatchRoster: (id: string, batchId: string) => downloadCsv(`/institute/${id}/exports/batches/${batchId}/students.csv`),
};

// ---------- Academic structure: degrees, departments, specialisations, sections, academic years ----------

export const ACADEMIC_LEVELS = ["degrees", "departments", "specialisations", "sections", "academicYears"] as const;
export type AcademicLevel = (typeof ACADEMIC_LEVELS)[number];
export type AcademicItemStatus = "active" | "archived";

export type AcademicItem = {
  id: string;
  level: AcademicLevel;
  name: string;
  code: string;
  parentId: string | null;
  status: AcademicItemStatus;
  order: number;
  notes: string | null;
  updatedAt: string;
  usage: { batches: number; students: number };
  /** Items that sit under this one (e.g. departments under a degree). */
  children: number;
};

export type AcademicListDto = { items: AcademicItem[]; counts: Record<AcademicLevel, { active: number; archived: number }> };
export type AcademicItemInput = { level: AcademicLevel; name: string; code?: string; parentId?: string | null; notes?: string | null };
export type AcademicItemPatch = Partial<{ name: string; code: string; parentId: string | null; notes: string | null; order: number }>;
export type AcademicImportRowInput = { name: string; code?: string; parent?: string };
export type AcademicImportResult = "ready" | "exists" | "error";
export type AcademicImportDto = {
  rows: { row: number; name: string; code: string; parent: string; result: AcademicImportResult; message?: string }[];
  summary: { ready: number; exists: number; errors: number };
  created: number;
};

/**
 * Errors (surfaced as B2BApiError with the server's message): 400 VALIDATION (with `field`), 409 DUPLICATE (`field` name|code),
 * 409 HAS_CHILDREN, 409 IN_USE, 409 PARENT_ARCHIVED (restore), 409 LIMIT_REACHED (200 per level).
 * Departments and specialisations need a parent; sections may have none. Import defaults to a dry run server-side.
 */
export const academicApi = {
  list: (id: string) => call<AcademicListDto>(apiClient.get(`/institute/${id}/academic-items`)),
  create: (id: string, body: AcademicItemInput) => call<AcademicItem>(apiClient.post(`/institute/${id}/academic-items`, body)),
  update: (id: string, itemId: string, body: AcademicItemPatch) => call<AcademicItem>(apiClient.patch(`/institute/${id}/academic-items/${itemId}`, body)),
  archive: (id: string, itemId: string) => call<AcademicItem>(apiClient.post(`/institute/${id}/academic-items/${itemId}/archive`)),
  restore: (id: string, itemId: string) => call<AcademicItem>(apiClient.post(`/institute/${id}/academic-items/${itemId}/restore`)),
  remove: (id: string, itemId: string) => call<{ id: string; deleted: true }>(apiClient.delete(`/institute/${id}/academic-items/${itemId}`)),
  importRows: (id: string, body: { level: AcademicLevel; rows: AcademicImportRowInput[]; dryRun: boolean }) =>
    call<AcademicImportDto>(apiClient.post(`/institute/${id}/academic-items/import`, body)),
};

// ---------- Phase 7: scheduling (API-A) and student practice limits (API-B) ----------
// Contract: interview-core/docs/b2b/phase7/CONTRACT.md

export type ScheduleTopic = { name: string; weight: 1 | 2 | 3 | 4 | 5; depth: "basic" | "intermediate" | "advanced" };
export type ScheduleQuestion = { text: string; required: boolean };
export type AssignmentStatus = "draft" | "published" | "cancelled";
export type WindowState = "upcoming" | "open" | "closed";
export type ScheduleDisplayStatus = "upcoming" | "available" | "in_progress" | "completed" | "missed" | "cancelled";

export type ScheduleOptionsDto = {
  types: { key: InterviewTypeKey; label: string; description: string; kind: InterviewTypeCatalogItem["kind"]; durations: number[]; enabled: boolean }[];
  timezone: string;
  maxScheduledPerMonth: number | null;
  usedThisMonth: number;
  /** Phase 8: active rubrics that can be picked (AI interview types only). */
  rubrics?: { familyId: string; name: string; interviewTypes: RubricInterviewType[] }[];
};

export type AssignmentInput = {
  title: string;
  interviewType: InterviewTypeKey;
  durationMinutes: number;
  role?: string;
  experience?: number;
  language?: "en" | "hi";
  targetCompany?: string | null;
  jobDescription?: string | null;
  topics?: ScheduleTopic[];
  questions?: ScheduleQuestion[];
  passingScore?: number | null;
  codingProblemIds?: string[];
  systemDesignProblemId?: string | null;
  audience: { batchIds?: string[]; clerkIds?: string[] };
  opensAt: string;
  closesAt: string;
  notes?: string | null;
  /** Phase 8: scoring rubric (AI interview types only); null clears it. */
  rubricFamilyId?: string | null;
};

export type AssignmentListItem = {
  id: string;
  title: string;
  interviewType: InterviewTypeKey;
  interviewTypeLabel: string;
  durationMinutes: number;
  status: AssignmentStatus;
  opensAt: string;
  closesAt: string;
  windowState: WindowState;
  audienceSummary: string;
  recipients: number;
  counts: { completed: number; inProgress: number; missed: number; pending: number };
  createdAt: string;
};

export type AssignmentSnapshot = Omit<AssignmentInput, "title" | "audience" | "notes"> & { recipients: { clerkId: string; batchId: string | null }[] };

export type AssignmentDto = AssignmentListItem &
  Omit<AssignmentInput, "audience"> & {
    audience: { batchIds: string[]; clerkIds: string[]; batches: { id: string; name: string }[]; students: { clerkId: string; name: string | null; email: string | null }[] };
    snapshot: AssignmentSnapshot | null;
    publishedAt: string | null;
    cancelledAt: string | null;
    notes: string | null;
    createdBy: { clerkId: string; name: string | null };
    /** Phase 8: version is the frozen one once published, null for a draft. */
    rubric: { familyId: string; version: number | null; name: string } | null;
  };

export type AssignmentListDto = {
  items: AssignmentListItem[];
  total: number;
  page: number;
  pageSize: number;
  summary: { drafts: number; open: number; upcoming: number; closed: number; cancelled: number };
};

export type AssignmentPreviewDto = {
  recipients: { clerkId: string; name: string | null; email: string | null; batchNames: string[] }[];
  skipped: { clerkId?: string; email?: string; reason: "suspended" | "not_a_student" | "duplicate" }[];
  count: number;
};

export type AssignmentStudentRow = {
  scheduleId: string;
  clerkId: string;
  name: string | null;
  email: string | null;
  batchName: string | null;
  displayStatus: ScheduleDisplayStatus;
  startedAt: string | null;
  completedAt: string | null;
  interviewId: string | null;
  score: number | null;
};

export const scheduleApi = {
  options: (id: string) => call<ScheduleOptionsDto>(apiClient.get(`/institute/${id}/schedule-options`)),
  list: (id: string, q: Query = {}) => call<AssignmentListDto>(apiClient.get(`/institute/${id}/assignments`, { params: clean(q) })),
  get: (id: string, assignmentId: string) => call<AssignmentDto>(apiClient.get(`/institute/${id}/assignments/${assignmentId}`)),
  create: (id: string, body: AssignmentInput & { publish?: boolean }) => call<AssignmentDto>(apiClient.post(`/institute/${id}/assignments`, body)),
  update: (id: string, assignmentId: string, body: Partial<AssignmentInput>) => call<AssignmentDto>(apiClient.patch(`/institute/${id}/assignments/${assignmentId}`, body)),
  preview: (id: string, assignmentId: string) => call<AssignmentPreviewDto>(apiClient.post(`/institute/${id}/assignments/${assignmentId}/preview`)),
  publish: (id: string, assignmentId: string) => call<AssignmentDto>(apiClient.post(`/institute/${id}/assignments/${assignmentId}/publish`)),
  cancel: (id: string, assignmentId: string) => call<AssignmentDto>(apiClient.post(`/institute/${id}/assignments/${assignmentId}/cancel`)),
  students: (id: string, assignmentId: string, status?: ScheduleDisplayStatus) =>
    call<{ items: AssignmentStudentRow[]; counts: Record<ScheduleDisplayStatus, number> }>(apiClient.get(`/institute/${id}/assignments/${assignmentId}/students`, { params: clean({ status }) })),
  exportList: (id: string, q: Query = {}) => downloadCsv(`/institute/${id}/exports/assignments.csv`, q),
  exportStudents: (id: string, assignmentId: string) => downloadCsv(`/institute/${id}/exports/assignments/${assignmentId}/students.csv`),
};

export type PracticeBlockReason = "SELF_PRACTICE_OFF" | "TYPE_DISABLED" | "SELF_PRACTICE_LIMIT";
export type PracticeTypeDto = {
  key: InterviewTypeKey;
  label: string;
  enabled: boolean;
  allowed: boolean;
  window: UsageWindow;
  limit: number | null;
  used: number;
  remaining: number | null;
  resetsAt: string | null;
  reason: PracticeBlockReason | null;
};
export type PracticeLimitsDto = {
  context: "personal" | "institute";
  institute: { id: string; name: string } | null;
  timezone: string;
  selfPracticeEnabled: boolean;
  types: PracticeTypeDto[];
};
/** 403 body when a self-practice start is refused in the institute workspace. */
export type PracticeLimitErrorDetails = { typeKey: InterviewTypeKey; window: UsageWindow; limit: number | null; used: number; resetsAt: string | null };

export const practiceApi = {
  mine: () => call<PracticeLimitsDto>(apiClient.get("/b2b/me/practice")),
};

/** Reads a self-practice refusal from any API error (axios or B2BApiError); null if it isn't one. */
export function practiceBlockFrom(err: unknown): { code: PracticeBlockReason; message: string; details: PracticeLimitErrorDetails | null } | null {
  const data = axios.isAxiosError(err) ? (err.response?.data as { code?: string; message?: string; details?: PracticeLimitErrorDetails } | undefined) : undefined;
  const code = data?.code ?? (err instanceof B2BApiError ? err.code : undefined);
  if (code !== "SELF_PRACTICE_OFF" && code !== "TYPE_DISABLED" && code !== "SELF_PRACTICE_LIMIT") return null;
  return { code, message: data?.message ?? (err as Error).message ?? "Not available in your institute workspace", details: data?.details ?? null };
}

// ---------- Phase 8: rubrics (API-R), results and coverage (API-S) ----------
// Contract: interview-core/docs/b2b/phase8/CONTRACT.md. Shapes mirror BE src/services/institution/assessmentTypes.ts.

export const RUBRIC_LIMITS = { nameMax: 80, descriptionMax: 500, criterionLabelMax: 80, criterionDescriptionMax: 400, criteriaMin: 1, criteriaMax: 12, activePerInstitute: 50 } as const;
export const RUBRIC_INTERVIEW_TYPES = ["general_screening", "technical_screening", "managerial", "salary_negotiation", "culture_fit_hr", "all_round"] as const;
export type RubricInterviewType = (typeof RUBRIC_INTERVIEW_TYPES)[number];
export const isRubricInterviewType = (t: unknown): t is RubricInterviewType => (RUBRIC_INTERVIEW_TYPES as readonly string[]).includes(String(t));

export type RubricWeight = 1 | 2 | 3 | 4 | 5;
export type RubricCriterion = { key: string; label: string; description: string; weight: RubricWeight };
export type RubricCriterionInput = { key?: string; label: string; description: string; weight: RubricWeight };
export type RubricStatus = "active" | "archived";
export type RubricDto = {
  familyId: string;
  version: number;
  name: string;
  description: string;
  interviewTypes: RubricInterviewType[];
  criteria: RubricCriterion[];
  status: RubricStatus;
  usedBy: number;
  createdAt: string;
  updatedAt: string;
};
export type RubricDetailDto = RubricDto & { versions: { version: number; createdAt: string; updatedByName: string | null }[] };
export type RubricInput = { name: string; description?: string; interviewTypes?: RubricInterviewType[]; criteria: RubricCriterionInput[] };

export const COVERAGE_STATUSES = ["covered", "partial", "not_covered", "not_asked", "insufficient_evidence", "not_applicable"] as const;
export type CoverageStatus = (typeof COVERAGE_STATUSES)[number];
export const COVERAGE_LABELS: Record<CoverageStatus, string> = {
  covered: "Covered",
  partial: "Partly covered",
  not_covered: "Not covered by student",
  not_asked: "Not asked by interviewer",
  insufficient_evidence: "Not enough evidence",
  not_applicable: "Not applicable",
};

export type Evidence = { speaker: "candidate" | "interviewer"; quote: string; turnIndex: number };
export type CriterionAssessment = { key: string; label: string; weight: RubricWeight; score: number | null; status: "scored" | "insufficient_evidence"; reason: string; evidence: Evidence[] };
export type TopicCoverage = { name: string; weight: number; depth: "basic" | "intermediate" | "advanced"; status: CoverageStatus; note: string; evidence: Evidence[] };
export type QuestionCoverage = { text: string; required: boolean; status: CoverageStatus; note: string; evidence: Evidence[] };
export type InstitutionAssessment = {
  version: 1;
  status: "complete" | "failed";
  error?: string;
  generatedAt: string;
  model: string;
  rubric: { familyId: string; version: number; name: string } | null;
  overall: number | null;
  passingScore: number | null;
  passed: boolean | null;
  criteria: CriterionAssessment[];
  topics: TopicCoverage[];
  questions: QuestionCoverage[];
  missed: { requiredNotAsked: number; notCovered: number; partial: number };
};

export type AssessmentRowStatus = "none" | "pending" | "complete" | "failed";
export type AssignmentResultsDto = {
  assignment: {
    id: string;
    title: string;
    interviewType: InterviewTypeKey;
    interviewTypeLabel: string;
    rubric: { familyId: string; version: number; name: string; criteria: RubricCriterion[] } | null;
    passingScore: number | null;
    topics: { name: string; weight: number; depth: string }[];
    questions: { text: string; required: boolean }[];
  };
  summary: {
    recipients: number;
    completed: number;
    assessed: number;
    averageOverall: number | null;
    averageReportScore: number | null;
    passRate: number | null;
    criteria: { key: string; label: string; weight: number; average: number | null; scored: number }[];
    questions: { text: string; required: boolean; counts: Record<CoverageStatus, number> }[];
    topics: { name: string; counts: Record<CoverageStatus, number> }[];
  };
  rows: {
    clerkId: string;
    name: string;
    email: string;
    batchName: string | null;
    displayStatus: ScheduleDisplayStatus;
    interviewId: string | null;
    completedAt: string | null;
    reportScore: number | null;
    overall: number | null;
    passed: boolean | null;
    assessmentStatus: AssessmentRowStatus;
    missedCount: number;
  }[];
};
export type StudentAssessmentDto = {
  student: { clerkId: string; name: string; email: string };
  interviewId: string | null;
  reportId: string | null;
  reportScore: number | null;
  completedAt: string | null;
  assessment: InstitutionAssessment | null;
};

export const rubricApi = {
  list: (id: string, q: { status?: RubricStatus | "all"; interviewType?: InterviewTypeKey } = {}) =>
    call<{ items: RubricDto[] }>(apiClient.get(`/institute/${id}/rubrics`, { params: clean(q) })),
  get: (id: string, familyId: string) => call<RubricDetailDto>(apiClient.get(`/institute/${id}/rubrics/${familyId}`)),
  create: (id: string, body: RubricInput) => call<RubricDto>(apiClient.post(`/institute/${id}/rubrics`, body)),
  update: (id: string, familyId: string, body: RubricInput & { expectedVersion: number }) => call<RubricDto>(apiClient.put(`/institute/${id}/rubrics/${familyId}`, body)),
  archive: (id: string, familyId: string) => call<RubricDto>(apiClient.post(`/institute/${id}/rubrics/${familyId}/archive`)),
  restore: (id: string, familyId: string) => call<RubricDto>(apiClient.post(`/institute/${id}/rubrics/${familyId}/restore`)),
};

export const resultsApi = {
  results: (id: string, assignmentId: string) => call<AssignmentResultsDto>(apiClient.get(`/institute/${id}/assignments/${assignmentId}/results`)),
  student: (id: string, assignmentId: string, clerkId: string) =>
    call<StudentAssessmentDto>(apiClient.get(`/institute/${id}/assignments/${assignmentId}/students/${clerkId}/assessment`)),
  regenerate: (id: string, assignmentId: string, clerkId: string) =>
    call<{ status: "complete" | "failed" }>(apiClient.post(`/institute/${id}/assignments/${assignmentId}/students/${clerkId}/assessment/regenerate`)),
  exportResults: (id: string, assignmentId: string) => downloadCsv(`/institute/${id}/exports/assignments/${assignmentId}/results.csv`),
  exportCoverage: (id: string, assignmentId: string) => downloadCsv(`/institute/${id}/exports/assignments/${assignmentId}/coverage.csv`),
};


// ---------- Phase 9: resume policy and student profile ----------
// Contract: interview-core/docs/b2b/phase9/CONTRACT.md

export type ResumeFeatureFlags = { aiWriter: boolean; atsCheck: boolean; coverLetter: boolean; jobMatch?: boolean };
export type ResumePolicyDto = {
  context: "personal" | "institute";
  institute: { id: string; name: string } | null;
  enabled: boolean;
  limit: number | null;
  used: number;
  remaining: number | null;
  features: ResumeFeatureFlags;
};
export type ResumeBlockCode = "RESUME_OFF" | "RESUME_LIMIT" | "RESUME_FEATURE_OFF";

export type StudentInterviewStatus = "upcoming" | "available" | "in_progress" | "completed" | "missed" | "cancelled" | "abandoned";
export type StudentProfileDto = {
  student: {
    clerkId: string;
    name: string;
    email: string;
    status: "invited" | "active" | "suspended" | "removed";
    role: string;
    linkedPersonalAccount: boolean;
    invitedAt: string | null;
    activatedAt: string | null;
  };
  batches: { id: string; name: string; code: string | null; status: "active" | "archived" }[];
  usage: {
    timezone: string;
    practice: {
      key: InterviewTypeKey;
      label: string;
      enabled: boolean;
      allowed: boolean;
      window: UsageWindow;
      limit: number | null;
      used: number;
      remaining: number | null;
      resetsAt: string | null;
      reason: string | null;
    }[];
    resumes: { enabled: boolean; limit: number | null; used: number; remaining: number | null };
  };
  summary: {
    scheduledAssigned: number;
    scheduledCompleted: number;
    scheduledMissed: number;
    practiceCompleted: number;
    averageScore: number | null;
    resumes: number;
  };
  interviews: {
    kind: "scheduled" | "practice";
    interviewId: string | null;
    systemDesignSessionId: string | null;
    assignmentId: string | null;
    title: string;
    interviewType: InterviewTypeKey | null;
    interviewTypeLabel: string;
    status: StudentInterviewStatus;
    startedAt: string | null;
    completedAt: string | null;
    opensAt: string | null;
    closesAt: string | null;
    reportScore: number | null;
    rubricOverall: number | null;
    passed: boolean | null;
  }[];
  resumes: { resumeId: string; title: string; createdAt: string; updatedAt: string; atsScore: number | null }[];
  trend: { date: string; score: number; kind: "scheduled" | "practice"; interviewId: string | null }[];
  timeline: {
    at: string;
    type: "joined" | "interview_assigned" | "interview_completed" | "interview_missed" | "practice_completed" | "resume_created";
    text: string;
    interviewId?: string | null;
    assignmentId?: string | null;
    resumeId?: string | null;
  }[];
};

export const resumePolicyApi = {
  get: () => call<ResumePolicyDto>(apiClient.get(`/b2b/me/resume-policy`)),
};

export const studentProfileApi = {
  get: (id: string, clerkId: string) => call<StudentProfileDto>(apiClient.get(`/institute/${id}/students/${clerkId}/profile`)),
  exportActivity: (id: string, clerkId: string) => downloadCsv(`/institute/${id}/exports/students/${clerkId}/activity.csv`),
  /** One resume (full document) for the staff preview. */
  resume: (id: string, clerkId: string, resumeId: string) => call<Record<string, unknown>>(apiClient.get(`/institute/${id}/students/${clerkId}/resumes/${encodeURIComponent(resumeId)}`)),
  /** One interview's stored report; coordinators get it for students of their batches. */
  interviewReport: (id: string, clerkId: string, interviewId: string) =>
    call<StudentInterviewReportDto>(apiClient.get(`/institute/${id}/students/${clerkId}/interviews/${encodeURIComponent(interviewId)}/report`)),
};

export type StudentInterviewReportDto = {
  interview: { interviewId: string; role: string | null; interviewCategory: string | null; status: string | null; createdAt: string | null; completedAt: string | null };
  report: import("@/lib/api").InterviewReport;
};

// ---------- Phase 10: analytics, toppers, drill-down, super-admin usage ----------
// Contract: interview-core/docs/b2b/phase10/CONTRACT.md. Shapes mirror BE services/institution/analyticsTypes.ts.

export const SCORE_BUCKETS = ["0-39", "40-59", "60-74", "75-89", "90-100"] as const;
export type ScoreBucketKey = (typeof SCORE_BUCKETS)[number];
export const DRILL_METRICS = [
  "active_students",
  "activated_students",
  "participating_students",
  "scheduled",
  "started",
  "completed",
  "missed",
  "self_practice",
  "resumes_created",
  "score_bucket",
] as const;
export type DrillMetric = (typeof DRILL_METRICS)[number];
export const ANALYTICS_DATASETS = ["summary", "trend", "by_type", "distribution", "batches", "departments", "toppers", "records"] as const;
export type AnalyticsDataset = (typeof ANALYTICS_DATASETS)[number];
export const TOPPER_MIN_COMPLETED = 2;

export type AnalyticsFiltersInput = {
  from?: string;
  to?: string;
  batchId?: string;
  department?: string;
  programme?: string;
  graduationYear?: number;
  studyYear?: number;
  semester?: number;
  interviewType?: InterviewTypeKey;
  source?: "scheduled" | "practice";
};
export type AnalyticsFiltersApplied = AnalyticsFiltersInput & { from: string; to: string };

export type AnalyticsNum = { value: number | null; drill?: { metric: DrillMetric; bucket?: ScoreBucketKey } };
export type AnalyticsOverviewDto = {
  generatedAt: string;
  timezone: string;
  filters: AnalyticsFiltersApplied;
  granularity: "day" | "week";
  adoption: {
    students: number;
    invited: AnalyticsNum;
    activated: AnalyticsNum;
    active: AnalyticsNum;
    activationRate: number | null;
    seats: { total: number; used: number; reserved: number; available: number };
    activeBatches: { count: number; limit: number | null };
  };
  interviews: {
    scheduled: AnalyticsNum;
    started: AnalyticsNum;
    completed: AnalyticsNum;
    missed: AnalyticsNum;
    selfPractice: AnalyticsNum;
    participating: AnalyticsNum;
    completionRate: number | null;
    averageScore: number | null;
    medianScore: number | null;
    improvement: number | null;
  };
  resumes: { created: AnalyticsNum; atsChecked: number | null; averageAts: number | null };
  trend: { period: string; started: number; completed: number; averageScore: number | null }[];
  byType: { interviewType: InterviewTypeKey; label: string; started: number; completed: number; averageScore: number | null }[];
  distribution: { bucket: ScoreBucketKey; count: number }[];
  batches: { batchId: string; name: string; status: "active" | "archived"; students: number; participating: number; completed: number; completionRate: number | null; averageScore: number | null }[];
  departments: { department: string; students: number; participating: number; completed: number; averageScore: number | null }[];
};
export type ToppersDto = {
  generatedAt: string;
  timezone: string;
  filters: AnalyticsFiltersApplied;
  period: "week" | "month";
  start: string;
  end: string;
  ranked: { rank: number; clerkId: string; name: string; email: string; batchName: string | null; completed: number; average: number; best: number; lastCompletedAt: string }[];
  /** Up to 50 students with fewer than TOPPER_MIN_COMPLETED completed interviews; notEnoughTotal is the full count. */
  notEnough: { clerkId: string; name: string; email: string; completed: number }[];
  notEnoughTotal?: number;
};
export type AnalyticsRecordsDto = {
  generatedAt: string;
  timezone: string;
  filters: AnalyticsFiltersApplied;
  metric: DrillMetric;
  total: number;
  page: number;
  pageSize: number;
  kind: "students" | "interviews" | "resumes" | "schedules";
  rows: {
    clerkId: string;
    name: string;
    email: string;
    batchName: string | null;
    interviewId?: string | null;
    assignmentId?: string | null;
    title?: string | null;
    interviewType?: InterviewTypeKey | null;
    source?: "scheduled" | "practice";
    status?: string | null;
    at?: string | null;
    score?: number | null;
    resumeId?: string | null;
    resumeTitle?: string | null;
  }[];
};
export type AnalyticsFilterOptionsDto = {
  batches: { id: string; name: string; status: "active" | "archived" }[];
  departments: string[];
  programmes: string[];
  graduationYears: number[];
  studyYears: number[];
  semesters: number[];
  interviewTypes: { key: InterviewTypeKey; label: string }[];
};
export type PlatformUsageDto = {
  generatedAt: string;
  from: string;
  to: string;
  institutes: {
    id: string;
    name: string;
    accountStatus: string;
    seats: number;
    studentsActive: number;
    studentsTotal: number;
    interviewsCompleted: number;
    scheduledRecipients: number;
    practiceCompleted: number;
    resumesCreated: number;
    averageScore: number | null;
    /** Completed interviews with a valid score (the averageScore denominator), for platform-wide averages. */
    scoredAttempts: number;
    lastActivityAt: string | null;
  }[];
};

const analyticsParams = (f: AnalyticsFiltersInput & Record<string, string | number | undefined>) => clean(f as Query);

export const analyticsApi = {
  overview: (id: string, f: AnalyticsFiltersInput = {}) => call<AnalyticsOverviewDto>(apiClient.get(`/institute/${id}/analytics/overview`, { params: analyticsParams(f) })),
  toppers: (id: string, f: AnalyticsFiltersInput & { period?: "week" | "month"; at?: string } = {}) =>
    call<ToppersDto>(apiClient.get(`/institute/${id}/analytics/toppers`, { params: analyticsParams(f) })),
  records: (id: string, f: AnalyticsFiltersInput & { metric: DrillMetric; bucket?: ScoreBucketKey; page?: number; pageSize?: number }) =>
    call<AnalyticsRecordsDto>(apiClient.get(`/institute/${id}/analytics/records`, { params: analyticsParams(f) })),
  filterOptions: (id: string) => call<AnalyticsFilterOptionsDto>(apiClient.get(`/institute/${id}/analytics/filter-options`)),
  exportDataset: (id: string, dataset: AnalyticsDataset, f: AnalyticsFiltersInput & { period?: "week" | "month"; at?: string; metric?: DrillMetric; bucket?: ScoreBucketKey } = {}) =>
    downloadCsv(`/institute/${id}/exports/analytics/${dataset}.csv`, analyticsParams(f)),
};

export const platformUsageApi = {
  get: (q: { from?: string; to?: string } = {}) => call<PlatformUsageDto>(apiClient.get(`/admin/b2b/analytics/usage`, { params: clean(q) })),
  export: (q: { from?: string; to?: string } = {}) => downloadCsv(`/admin/b2b/exports/usage.csv`, clean(q)),
};
