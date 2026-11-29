"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useClerk, useUser } from "@clerk/nextjs";
import { Building2, CircleAlert, Loader2, LogIn, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthCardLayout } from "@/components/app/AuthCardLayout";
import { membersApi, type InvitePreview, B2BApiError } from "@/lib/b2b/api";
import { writeContextCookie } from "@/lib/b2b/context";

const STATE_TEXT: Record<string, { title: string; body: string }> = {
  invalid: { title: "This link isn't valid", body: "Check you opened the whole link from the email, or ask your placement office for a new one." },
  expired: { title: "This invitation has expired", body: "Invitations last 7 days. Ask your placement office to send it again." },
  revoked: { title: "This invitation was cancelled", body: "Ask your placement office if you should have access." },
  used: { title: "This invitation was already used", body: "If it was you, just sign in." },
};

/** Accept an institute invitation: sign in (or create an account) with the invited email, then join. */
export default function InvitePage() {
  const { token } = useParams() as { token: string };
  const router = useRouter();
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<B2BApiError | null>(null);
  const back = `/invite/${encodeURIComponent(token)}`;

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setPreview(await membersApi.previewInvite(token));
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);

  const join = async () => {
    setJoining(true);
    setJoinError(null);
    try {
      const res = await membersApi.acceptInvite(token);
      if (res.role !== "student") {
        writeContextCookie("institute");
        router.replace(`/dashboard/institute/${res.institutionId}`);
      } else if (res.linkedExistingAccount) {
        // They also have a personal account: let them choose (remembered afterwards).
        router.replace("/choose-context?next=%2Fdashboard");
      } else {
        writeContextCookie("institute");
        router.replace("/dashboard");
      }
    } catch (e) {
      setJoinError(e instanceof B2BApiError ? e : new B2BApiError((e as Error).message));
    } finally {
      setJoining(false);
    }
  };

  if (loadError) {
    return (
      <AuthCardLayout documentTitle="Accept invitation" title="We couldn't open this invitation" subtitle={loadError}>
        <Button className="h-11 w-full rounded-xl" onClick={() => void load()}>
          Try again
        </Button>
      </AuthCardLayout>
    );
  }
  if (!preview || !isLoaded) {
    return (
      <AuthCardLayout documentTitle="Accept invitation" title="Opening your invitation…">
        <div className="flex justify-center py-6">
          <Loader2 className="size-6 animate-spin text-primary" aria-label="Loading" />
        </div>
      </AuthCardLayout>
    );
  }

  if (preview.status !== "valid") {
    const t = STATE_TEXT[preview.status];
    return (
      <AuthCardLayout documentTitle="Accept invitation" title={t.title} subtitle={t.body}>
        <Button asChild variant="outline" className="h-11 w-full rounded-xl">
          <Link href="/sign-in">Go to sign in</Link>
        </Button>
      </AuthCardLayout>
    );
  }

  if (preview.institutePaused) {
    return (
      <AuthCardLayout documentTitle="Accept invitation" title={`${preview.institutionName}'s access is paused`} subtitle="Please try again later, or contact your placement office.">
        <span />
      </AuthCardLayout>
    );
  }

  const signedInEmail = user?.primaryEmailAddress?.emailAddress;
  return (
    <AuthCardLayout documentTitle="Accept invitation" title={`Join ${preview.institutionName}`} subtitle={`You've been invited as ${preview.roleLabel.toLowerCase()} on InterviewTrix.`}>
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 p-3 text-[13.5px]">
          <Building2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <p className="text-foreground">
            Invitation for <span className="font-semibold">{preview.email}</span>
            <span className="mt-0.5 block text-[12.5px] text-muted-foreground">
              Use this email to sign in. {preview.role === "student" ? "Your institute will see only what you do in the institute workspace." : ""}
            </span>
          </p>
        </div>

        {joinError ? (
          <div role="alert" className="flex gap-2 rounded-xl border border-red-300/60 bg-red-50/60 p-3 text-[13px] text-foreground dark:border-red-500/30 dark:bg-red-500/5">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden />
            <div>
              <p>{joinError.message}</p>
              {joinError.code === "WRONG_ACCOUNT" ? (
                <button type="button" className="mt-1 font-semibold text-primary hover:underline" onClick={() => void signOut({ redirectUrl: `/sign-in?redirect_url=${encodeURIComponent(back)}` })}>
                  Sign out and use the invited email
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {isSignedIn ? (
          <>
            <p className="text-[13px] text-muted-foreground">
              Signed in as <span className="font-medium text-foreground">{signedInEmail}</span>
            </p>
            <Button className="h-11 w-full rounded-xl" disabled={joining} onClick={() => void join()}>
              {joining ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null}
              Join {preview.institutionName}
            </Button>
            <button type="button" className="w-full text-center text-[13px] font-medium text-muted-foreground hover:text-foreground" onClick={() => void signOut({ redirectUrl: `/sign-in?redirect_url=${encodeURIComponent(back)}` })}>
              Not you? Use a different account
            </button>
          </>
        ) : (
          <div className="grid gap-2">
            <Button asChild className="h-11 rounded-xl">
              <Link href={`/sign-in?redirect_url=${encodeURIComponent(back)}`}>
                <LogIn className="mr-2 size-4" aria-hidden /> I have an account — sign in
              </Link>
            </Button>
            <Button asChild variant="outline" className="h-11 rounded-xl">
              <Link href={`/sign-up?redirect_url=${encodeURIComponent(back)}`}>
                <UserPlus className="mr-2 size-4" aria-hidden /> Create my account
              </Link>
            </Button>
            <p className="text-center text-[12px] text-muted-foreground">Google or email and password both work — just use the invited email.</p>
          </div>
        )}
      </div>
    </AuthCardLayout>
  );
}
