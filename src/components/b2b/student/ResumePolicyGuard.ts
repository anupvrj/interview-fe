"use client";

import { useCallback, useMemo } from "react";
import axios from "axios";
import { toast } from "sonner";
import { B2BApiError, type ResumeBlockCode, type ResumeFeatureFlags, type ResumePolicyDto } from "@/lib/b2b/api";
import { useEntitlementsQuery } from "@/hooks/queries/useEntitlementsQuery";
import { useResumePolicyQuery } from "@/hooks/queries/useResumePolicyQuery";
import { readContextCookie } from "@/lib/b2b/context";

export type ResumeFeature = keyof ResumeFeatureFlags;
/** Why something can't be done in the institute workspace, in plain words. */
export type ResumeRefusal = { code: ResumeBlockCode; title: string; message: string };

/** Short label next to a switched-off control. */
export const NOT_IN_PLAN = "Not part of your institute plan";
export const ASK_PLACEMENT_OFFICE = "Ask your placement office if you need it.";
export const RESUME_OFF_TITLE = "Resume builder isn't part of your institute plan";

const FEATURE_OFF: Record<ResumeFeature, string> = {
  aiWriter: "AI writing isn't part of your institute plan.",
  atsCheck: "ATS check isn't part of your institute plan.",
  coverLetter: "Cover letters aren't part of your institute plan.",
  jobMatch: "Job match isn't part of your institute plan.",
};

export const featureOffMessage = (feature: ResumeFeature) => FEATURE_OFF[feature];

export function resumeLimitMessage(limit: number | null | undefined): string {
  if (typeof limit !== "number") return "You've reached your institute's resume limit. Delete one to make a new one.";
  return `Your institute allows ${limit} resume${limit === 1 ? "" : "s"} per student. Delete one to make a new one.`;
}

/** "2 of 3 resumes used", or "Unlimited resumes". */
export function resumeAllowanceText(policy: Pick<ResumePolicyDto, "limit" | "used">): string {
  if (policy.limit === null) return "Unlimited resumes";
  return `${policy.used} of ${policy.limit} resume${policy.limit === 1 ? "" : "s"} used`;
}

const OFF: ResumeRefusal = {
  code: "RESUME_OFF",
  title: RESUME_OFF_TITLE,
  message: "Your existing resumes still open, and you can edit and download them.",
};

/** Why a new resume can't be made right now (builder off, or at the limit); null when it can. */
export function resumeCreateBlock(policy: ResumePolicyDto | null): ResumeRefusal | null {
  if (!policy || policy.context !== "institute") return null;
  if (!policy.enabled) return OFF;
  if (policy.limit !== null && policy.used >= policy.limit) {
    return { code: "RESUME_LIMIT", title: "You've used all your resumes", message: resumeLimitMessage(policy.limit) };
  }
  return null;
}

/** True when the institute has this AI feature off (a builder that is off switches all of them off). */
export function resumeFeatureOff(policy: ResumePolicyDto | null, feature: ResumeFeature): boolean {
  if (!policy || policy.context !== "institute") return false;
  // Job match is newer: a policy that doesn't mention it (older server) leaves it on.
  const on = feature === "jobMatch" ? policy.features.jobMatch !== false : Boolean(policy.features[feature]);
  return !policy.enabled || !on;
}

/** Resume home intro for the institute workspace: only promises the tools that are on. */
export function instituteResumeIntro(off: Pick<Record<ResumeFeature, boolean>, "aiWriter" | "atsCheck">): string {
  const build = off.aiWriter
    ? "Pick a template and bring in an old CV; we fill the sections in."
    : "Pick a template, bring in your LinkedIn or an old CV, and paste the job you're applying for.";
  if (!off.aiWriter && !off.atsCheck) return `${build} You get a tailored draft and an ATS score to push past 80.`;
  if (!off.aiWriter) return `${build} You get a draft tailored to that job.`;
  if (!off.atsCheck) return `${build} Then check its ATS score and push it past 80.`;
  return build;
}

/**
 * Reads a server refusal (403 RESUME_OFF / RESUME_LIMIT / RESUME_FEATURE_OFF) from any API error.
 * Returns our own plain copy, never a plan or upgrade message; null when it isn't one.
 */
export function resumeRefusalFrom(err: unknown): ResumeRefusal | null {
  const data = axios.isAxiosError(err)
    ? (err.response?.data as { code?: string; details?: { limit?: number; feature?: string } } | undefined)
    : undefined;
  const code = data?.code ?? (err instanceof B2BApiError ? err.code : undefined);
  if (code === "RESUME_OFF") return { code, title: RESUME_OFF_TITLE, message: `${RESUME_OFF_TITLE}.` };
  if (code === "RESUME_LIMIT") return { code, title: "You've used all your resumes", message: resumeLimitMessage(data?.details?.limit) };
  if (code === "RESUME_FEATURE_OFF") {
    const feature = data?.details?.feature as ResumeFeature | undefined;
    const message = feature && feature in FEATURE_OFF ? FEATURE_OFF[feature] : "This isn't part of your institute plan.";
    return { code, title: NOT_IN_PLAN, message };
  }
  return null;
}

/**
 * Resume rules for the current workspace.
 * - `institute`: a student in the institute workspace (true as soon as entitlements say so, before
 *   the policy loads). The institute decides there: no paywall, trial or upgrade UI, ever. Staff
 *   and personal context keep the personal plan checks, so this is false for them.
 * - `ready`: wait for it before starting work the policy may forbid (e.g. an automatic ATS run).
 * - `policy`, `createBlock`, `featureOff`: from the institute's policy. Null / false everywhere
 *   else, so personal screens behave exactly as before.
 */
export function useResumePolicyGuard() {
  const { data: entitlements, isFetched: entitlementsFetched } = useEntitlementsQuery();
  const { data, refetch, isFetched } = useResumePolicyQuery();
  const institute = entitlements?.workspace?.role === "student";
  const policy = data?.context === "institute" ? data : null;

  const featureOff = useMemo<Record<ResumeFeature, boolean>>(
    () => ({
      aiWriter: resumeFeatureOff(policy, "aiWriter"),
      atsCheck: resumeFeatureOff(policy, "atsCheck"),
      coverLetter: resumeFeatureOff(policy, "coverLetter"),
      jobMatch: resumeFeatureOff(policy, "jobMatch"),
    }),
    [policy],
  );

  /** Shows a server refusal as a plain toast and refreshes the allowance. True when it was one. */
  const handleRefusal = useCallback(
    (err: unknown): boolean => {
      const refusal = resumeRefusalFrom(err);
      if (!refusal) return false;
      toast(refusal.message, { id: `resume-policy:${refusal.code}` });
      if (policy) void refetch();
      return true;
    },
    [policy, refetch],
  );

  return {
    institute,
    /**
     * False only while an institute-context browser is still loading who it is and the policy.
     * Personal context (by the remembered-context cookie) is ready at once: nothing waits there.
     */
    ready: readContextCookie() !== "institute" || (entitlementsFetched && (!institute || isFetched)),
    policy,
    createBlock: resumeCreateBlock(policy),
    featureOff,
    handleRefusal,
  };
}
