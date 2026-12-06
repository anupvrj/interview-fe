"use client";

import { SignIn } from "@clerk/nextjs";
import { useRedirectIfSignedIn } from "@/hooks/useRedirectIfSignedIn";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { HackathonAuthAnalytics } from "@/features/hackathon/components/HackathonAuthAnalytics";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AuthCardLayout } from "@/components/app/AuthCardLayout";
import { clerkAuthAppearance } from "@/lib/clerk-appearance";
import {
  persistPostAuthReturnPath,
  resolvePostAuthRedirectPath,
  safeAppRedirectPath,
} from "@/lib/post-sign-in-redirect";

export default function SignInPage() {
  const searchParams = useSearchParams();
  const redirectUrl = safeAppRedirectPath(searchParams.get("redirect_url"));
  const afterAuth = resolvePostAuthRedirectPath(redirectUrl);
  const signedIn = useRedirectIfSignedIn(afterAuth);
  const signUpHref = redirectUrl
    ? `/sign-up?redirect_url=${encodeURIComponent(redirectUrl)}`
    : "/sign-up";

  // Persist before paint so a fast Google/SSO click does not drop the extension return path.
  if (typeof window !== "undefined") {
    persistPostAuthReturnPath(redirectUrl);
  }

  useEffect(() => {
    persistPostAuthReturnPath(redirectUrl);
  }, [redirectUrl]);

  return (
    <AuthCardLayout
      title="Welcome back"
      documentTitle="Sign in"
      subtitle="Sign in to continue your interview prep journey"
      footer={
        <>
          <p>
            Don&apos;t have an account?{" "}
            <Link
              href={signUpHref}
              className="font-semibold text-primary hover:underline"
            >
              Sign up
            </Link>
          </p>
          <p className="mt-2">
            Joined through your college?{" "}
            <Link href="/sign-in-email" className="font-semibold text-primary hover:underline">
              Sign in with email
            </Link>
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex items-center gap-2 text-muted-foreground transition-colors hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
        </>
      }
    >
      <HackathonAuthAnalytics pageType="sign_in" redirectUrl={redirectUrl}>
        {/* A new email carries on into creating the account instead of "account not found". */}
        {!signedIn && <SignIn
          withSignUp
          routing="path"
          path="/sign-in"
          forceRedirectUrl={afterAuth}
          fallbackRedirectUrl={afterAuth}
          signUpForceRedirectUrl={afterAuth}
          signUpFallbackRedirectUrl={afterAuth}
          appearance={clerkAuthAppearance}
        />}
      </HackathonAuthAnalytics>
    </AuthCardLayout>
  );
}
