"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import { Building2, Loader2, UserRound } from "lucide-react";
import { AuthCardLayout } from "@/components/app/AuthCardLayout";
import { userApi, type User } from "@/lib/api";
import { writeContextCookie, type IxContext } from "@/lib/b2b/context";
import { safeAppRedirectPath } from "@/lib/post-sign-in-redirect";
import { cn } from "@/lib/utils";

/** Personal or institute workspace, for people who have both. Remembered in a cookie. */
function ChooseContext() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeAppRedirectPath(params.get("next")) || "/dashboard";
  const [profile, setProfile] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<IxContext | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { signOut } = useClerk();

  useEffect(() => {
    userApi
      .getMyProfile()
      .then(setProfile)
      .catch(() => setError("We couldn't load your account. Try again, or sign out and back in."));
  }, [attempt]);

  const choose = (ctx: IxContext) => {
    setPicking(ctx);
    writeContextCookie(ctx);
    // Full navigation so every request from now on carries the new context.
    window.location.assign(next);
  };

  if (error) {
    return (
      <AuthCardLayout title="Something went wrong" subtitle={error} documentTitle="Choose a workspace">
        <div role="alert" className="flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button
            type="button"
            onClick={() => {
              setError(null);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
          <Button type="button" variant="outline" onClick={() => void signOut({ redirectUrl: "/sign-in" })}>
            Sign out
          </Button>
        </div>
      </AuthCardLayout>
    );
  }
  if (!profile) {
    return (
      <AuthCardLayout title="Loading your workspaces…" documentTitle="Choose a workspace">
        <div className="flex justify-center py-6">
          <Loader2 className="size-6 animate-spin text-primary" aria-label="Loading" />
        </div>
      </AuthCardLayout>
    );
  }
  const institute = profile.institute;
  if (!institute || profile.membership?.status !== "active") {
    router.replace(next);
    return null;
  }

  const options: { ctx: IxContext; title: string; body: string; icon: typeof UserRound }[] = [
    {
      ctx: "institute",
      title: institute.name,
      body: "Interviews your placement office schedules, practice they allow, and your institute resumes. Your institute sees this activity.",
      icon: Building2,
    },
    {
      ctx: "personal",
      title: "My personal account",
      body: "Your own resumes, interviews and plan. Private — your institute doesn't see it.",
      icon: UserRound,
    },
  ];
  return (
    <AuthCardLayout title={`Welcome, ${profile.name?.split(" ")[0] || "there"}`} subtitle="Where would you like to continue? You can switch any time from the top bar." documentTitle="Choose a workspace">
      <ul className="grid gap-3" aria-label="Workspaces">
        {options.map((o) => (
          <li key={o.ctx}>
          <button
            type="button"
            onClick={() => choose(o.ctx)}
            disabled={!!picking}
            className={cn(
              "flex w-full items-start gap-3 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              picking === o.ctx && "border-primary",
            )}
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <o.icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-foreground">{o.title}</span>
              <span className="mt-0.5 block text-[12.5px] text-muted-foreground">{o.body}</span>
            </span>
            {picking === o.ctx ? <Loader2 className="ml-auto size-4 animate-spin text-primary" aria-hidden /> : null}
          </button>
          </li>
        ))}
      </ul>
    </AuthCardLayout>
  );
}

export default function ChooseContextPage() {
  return (
    <Suspense fallback={null}>
      <ChooseContext />
    </Suspense>
  );
}
