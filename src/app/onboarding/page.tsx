"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InterviewTrixLogo } from "@/components/InterviewTrixLogo";
import { CandidateOnboardingForm } from "@/components/onboarding/CandidateOnboardingForm";
import { OnboardingPageGraphics } from "@/components/onboarding/OnboardingAnimatedGraphics";
import {
  OnboardingPathChooser,
  type OnboardingPath,
} from "@/components/onboarding/OnboardingPathChooser";
import {
  isInstituteStudent,
  leaveOnboarding,
  leaveOnboardingToInstitute,
  resolveCompletedOnboardingPath,
} from "@/lib/post-onboarding-redirect";
import {
  hackathonProfilePathFromReturn,
  isHackathonSignupPath,
  persistPostAuthReturnPath,
  safeAppRedirectPath,
} from "@/lib/post-sign-in-redirect";
import { userApi } from "@/lib/api";
import { GUEST_CHECK_CLAIM_PATH, hasUnclaimedGuestCheck } from "@/lib/atsGuestState";
import { RESUME_BUILDER_FLOW_PATH, inResumeBuilderFlow } from "@/lib/resumeBuilderFlow";

function OnboardingFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );
}

function OnboardingPageContent() {
  const { user, isLoaded } = useUser();
  const searchParams = useSearchParams();
  const hackathonLeavePath = useMemo(() => {
    const next = safeAppRedirectPath(searchParams.get("redirect_url"));
    if (!next) return null;
    const profile = hackathonProfilePathFromReturn(next);
    if (profile) return profile;
    if (isHackathonSignupPath(next)) return next;
    return null;
  }, [searchParams]);
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [onboardingPath, setOnboardingPath] = useState<OnboardingPath | null>(
    null,
  );
  // Institute students are always candidates: skip the chooser and land back in the institute
  // workspace when they finish (never the personal role picker / trial upsell).
  const [instituteStudent, setInstituteStudent] = useState(false);

  useEffect(() => {
    if (hackathonLeavePath) {
      leaveOnboarding(hackathonLeavePath);
      return;
    }
    // Came for a free ATS check they just ran: the report first, onboarding later.
    if (hasUnclaimedGuestCheck()) {
      leaveOnboarding(GUEST_CHECK_CLAIM_PATH);
      return;
    }
    // Signed up from the resume builder: their resume first, onboarding later.
    if (inResumeBuilderFlow()) {
      leaveOnboarding(RESUME_BUILDER_FLOW_PATH);
      return;
    }
    const next = safeAppRedirectPath(searchParams.get("redirect_url"));
    if (next) persistPostAuthReturnPath(next);
  }, [hackathonLeavePath, searchParams]);

  const checkOnboardingStatus = async () => {
    let didRedirect = false;
    if (!user) {
      setCheckingStatus(false);
      return;
    }
    try {
      localStorage.setItem("clerk-user-id", user.id);
      const createdUser = await userApi.createOrGetUser(
        user.id,
        user.primaryEmailAddress?.emailAddress || "",
        user.fullName || user.firstName || "User",
      );

      if (createdUser.onboardingCompleted) {
        didRedirect = true;
        leaveOnboarding(resolveCompletedOnboardingPath());
        return;
      }

      // Institute students skip the path chooser (always a candidate) and finish in the institute
      // workspace. The full profile carries the membership the created-user response doesn't.
      try {
        const profile = await userApi.getMyProfile();
        if (isInstituteStudent(profile)) {
          setInstituteStudent(true);
          setOnboardingPath("candidate");
        }
      } catch {
        /* no profile / non-institute sign-up: keep the full flow */
      }
    } catch (error) {
      console.error("Error checking onboarding status:", error);
    } finally {
      if (!didRedirect) setCheckingStatus(false);
    }
  };

  useEffect(() => {
    if (hackathonLeavePath) return;
    if (isLoaded && user) {
      void checkOnboardingStatus();
    } else if (isLoaded && !user) {
      setCheckingStatus(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hackathonLeavePath, isLoaded, user]);

  const handleOnboardingPathChoice = (path: OnboardingPath) => {
    void userApi.sendWelcomeSignup(path).catch((error) => {
      console.error("Failed to send welcome email:", error);
    });

    if (path === "interviewer") {
      leaveOnboarding("/dashboard/peer-interviews/interviewer");
      return;
    }
    if (path === "recruiter") {
      leaveOnboarding("/dashboard/ix-recruiter/apply");
      return;
    }
    setOnboardingPath("candidate");
  };

  if (hackathonLeavePath || !isLoaded || checkingStatus) {
    return <OnboardingFallback />;
  }

  if (onboardingPath === null) {
    const displayName =
      user?.firstName?.trim() || user?.fullName?.trim() || "there";
    return (
      <div className="relative min-h-screen bg-background">
        <OnboardingPageGraphics />
        <div className="relative z-10">
          <OnboardingPathChooser
            displayName={displayName}
            onChoose={handleOnboardingPathChoice}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-background px-4 py-8 sm:px-6 sm:py-10">
      <OnboardingPageGraphics />
      <div className="relative z-10 mx-auto mb-8 flex justify-center">
        <InterviewTrixLogo
          variant="onLightBg"
          className="h-8 w-auto dark:hidden"
        />
        <InterviewTrixLogo
          variant="white"
          className="hidden h-8 w-auto dark:block"
        />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-3xl space-y-4">
        {instituteStudent ? null : (
          <Button
            type="button"
            variant="ghost"
            onClick={() => setOnboardingPath(null)}
            className="-ml-2 text-muted-foreground"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Choose a different path
          </Button>
        )}
        <CandidateOnboardingForm
          onComplete={instituteStudent ? leaveOnboardingToInstitute : undefined}
        />
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<OnboardingFallback />}>
      <OnboardingPageContent />
    </Suspense>
  );
}
