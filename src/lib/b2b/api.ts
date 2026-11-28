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

export const PRODUCT_KEYS = ["resume_builder", "ai_interview", "coding_practice", "system_design", "job_tracker", "analytics", "ix_report"] as const;
export type ProductKey = (typeof PRODUCT_KEYS)[number];

export const PRODUCT_LABELS: Record<ProductKey, string> = {
  resume_builder: "Resume builder",
  ai_interview: "AI mock interviews",
  coding_practice: "Coding rounds",
  system_design: "System design rounds",
  job_tracker: "Job tracker",
  analytics: "Student analytics",
  ix_report: "iX Report",
};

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
export type ResumeFeatureKey = "aiWriter" | "atsCheck" | "coverLetter";
export const RESUME_FEATURE_LABELS: Record<ResumeFeatureKey, string> = { aiWriter: "AI writing & rewrite", atsCheck: "ATS score check", coverLetter: "Cover letters" };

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
  actorClerkId: string;
  actorRole: string;
  action: string;
  target?: { type: string; id?: string; label?: string };
  note?: string;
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
  institution: { id: string; name: string; mode: "demo" | "live"; accountStatus: string };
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
  audit: (institutionId: string) => call<AuditEventDto[]>(apiClient.get(`/institute/${institutionId}/audit`)),
};

export type InvitePreview =
  | { status: "invalid" }
  | {
      status: "valid" | "expired" | "revoked" | "used";
      institutionName: string;
      institutePaused: boolean;
      email: string;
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
  /** Public. */
  previewInvite: (token: string) => call<InvitePreview>(apiClient.get(`/b2b/invitations/${encodeURIComponent(token)}`)),
  acceptInvite: (token: string) =>
    call<{ institutionId: string; role: string; alreadyAccepted: boolean; linkedExistingAccount: boolean }>(apiClient.post(`/b2b/invitations/${encodeURIComponent(token)}/accept`)),
  /** First sign-in: swap the temporary password for the student's own (checked and set on the server). */
  changeTemporaryPassword: (currentPassword: string, newPassword: string) =>
    apiClient.post("/users/me/temporary-password", { currentPassword, newPassword }).then(() => undefined).catch((e) => {
      throw toB2BError(e);
    }),
};
