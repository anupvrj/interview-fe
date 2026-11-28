"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Settings2, ShieldCheck } from "lucide-react";
import { userApi, adminApi } from "@/lib/api";
import { canAccessInstituteShell } from "@/lib/institute-access";
import { dash2026Scope } from "@/components/dashboard-2026/ui";
import { BlockedState, ErrorState, Skeleton } from "@/components/b2b";
import { cn } from "@/lib/utils";

type ShellState =
  | { kind: "loading" }
  | { kind: "ready"; name: string; superAdmin: boolean }
  | { kind: "error"; message: string }
  | { kind: "suspended"; name: string; reason: string | null };

/**
 * B2B shell for every institute page. Navigation lives in the main app sidebar (built from
 * src/lib/institute-nav.ts and filtered by role), so this layout only:
 * - checks the viewer may open this institute (staff of this institute, or InterviewTrix admin);
 * - shows a slim bar when an InterviewTrix admin is viewing an institute;
 * - shows a skeleton while loading and a retry on failure (never a redirect loop).
 * The server checks access on every API call; this is only the page-level guard.
 */
export default function InstituteLayout({ children }: { children: React.ReactNode }) {
  const params = useParams();
  const router = useRouter();
  const institutionId = params.institutionId as string;
  const [state, setState] = useState<ShellState>({ kind: "loading" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    let profile: Awaited<ReturnType<typeof userApi.getMyProfile>>;
    try {
      profile = await userApi.getMyProfile();
    } catch {
      setState({ kind: "error", message: "We couldn't check your access. Please try again." });
      return;
    }
    const role = profile.accessRole || "user";
    const superAdmin = role === "super_admin";
    const ownInstitute = profile.institutionId ? String(profile.institutionId) === institutionId : false;
    if (!canAccessInstituteShell(role) || (!superAdmin && !ownInstitute)) {
      router.replace("/dashboard");
      return;
    }
    // Paused by InterviewTrix: staff see why instead of a page of failed requests.
    if (!superAdmin && profile.institute && profile.institute.accountStatus !== "active") {
      setState({ kind: "suspended", name: profile.institute.name, reason: profile.institute.suspensionReason });
      return;
    }
    let name = "Your institute";
    try {
      const dash = await adminApi.getInstitutionDashboard(institutionId);
      name = String((dash.institution as { name?: string } | undefined)?.name || name);
    } catch {
      // The name is only a label; pages show their own errors if the institute can't load.
    }
    setState({ kind: "ready", name, superAdmin });
  }, [institutionId, router]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.kind === "loading") {
    return (
      <div className={cn(dash2026Scope, "mx-auto w-full max-w-7xl space-y-5")} aria-busy="true" aria-label="Loading institute">
        <Skeleton className="h-[220px] w-full rounded-[22px]" />
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-[180px] rounded-[18px]" />
          <Skeleton className="h-[180px] rounded-[18px]" />
        </div>
      </div>
    );
  }

  if (state.kind === "suspended") {
    return (
      <div className={cn(dash2026Scope, "mx-auto w-full max-w-3xl")}>
        <BlockedState
          title={`${state.name}'s access is paused`}
          description={state.reason ? `Reason: ${state.reason}` : "Your institute's workspace is paused. Nothing has been deleted."}
          who="Contact InterviewTrix to restore access."
        />
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className={cn(dash2026Scope, "mx-auto w-full max-w-3xl rounded-[18px] border border-border bg-card")}>
        <ErrorState message={state.message} onRetry={() => void load()} />
      </div>
    );
  }

  return (
    <div className="min-w-0">
      {state.superAdmin ? (
        <div
          className={cn(
            dash2026Scope,
            "mx-auto mb-4 flex w-full max-w-7xl flex-col gap-2 rounded-[14px] border border-primary/30 bg-primary/5 px-4 py-2.5 text-[13px] sm:flex-row sm:items-center sm:justify-between",
          )}
        >
          <span className="flex min-w-0 items-center gap-2 text-foreground">
            <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden />
            <span className="truncate">
              Viewing <span className="font-semibold">{state.name}</span> as InterviewTrix admin
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-3">
            <Link href={`/super-admin/institutions/${institutionId}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              <Settings2 className="size-3.5" aria-hidden /> Contract and access
            </Link>
            <Link href="/super-admin/institutions" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
              <ArrowLeft className="size-3.5" aria-hidden /> All institutes
            </Link>
          </span>
        </div>
      ) : null}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
