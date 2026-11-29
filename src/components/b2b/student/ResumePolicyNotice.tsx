"use client";

import type { ReactNode } from "react";
import { BlockedState } from "@/components/b2b/states";
import type { ResumePolicyDto } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import {
  ASK_PLACEMENT_OFFICE,
  featureOffMessage,
  resumeAllowanceText,
  useResumePolicyGuard,
  type ResumeFeature,
  type ResumeRefusal,
} from "./ResumePolicyGuard";

/**
 * "2 of 3 resumes used · set by X". Institute workspace only.
 * Unlimited limits render nothing — there's no allowance to report.
 */
export function ResumeAllowance({ policy, className }: { policy: ResumePolicyDto; className?: string }) {
  if (policy.limit === null) return null;
  return (
    <p className={cn("text-[13.5px] text-muted-foreground", className)} data-testid="resume-allowance">
      <span className="font-semibold text-foreground">{resumeAllowanceText(policy)}</span>
      {policy.institute ? <> · set by {policy.institute.name}</> : null}
    </p>
  );
}

/** Why "New resume" is off: the builder isn't in the plan, or the student is at the limit. */
export function ResumeCreateBlockedNotice({ block, id, className }: { block: ResumeRefusal; id?: string; className?: string }) {
  return (
    <div id={id} className={className}>
      <BlockedState
        tone="neutral"
        title={block.title}
        description={block.message}
        who={block.code === "RESUME_OFF" ? ASK_PLACEMENT_OFFICE : undefined}
      />
    </div>
  );
}

/** Shown in place of an AI writer / ATS check / cover letter tool the institute has switched off. */
export function ResumeFeatureOffNotice({ feature, className }: { feature: ResumeFeature; className?: string }) {
  return (
    <BlockedState
      tone="neutral"
      className={className}
      title={featureOffMessage(feature).replace(/\.$/, "")}
      who={ASK_PLACEMENT_OFFICE}
    />
  );
}

/** Renders `children`, or the "not part of your institute plan" notice when the feature is off. */
export function ResumeFeatureGate({ feature, className, children }: { feature: ResumeFeature; className?: string; children: ReactNode }) {
  const { featureOff } = useResumePolicyGuard();
  if (!featureOff[feature]) return <>{children}</>;
  return <ResumeFeatureOffNotice feature={feature} className={className} />;
}
