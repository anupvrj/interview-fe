"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Building2, Loader2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  switchToPersonalAccount,
  useCanSwitchToPersonal,
  useInstituteWorkspace,
} from "./useInstituteWorkspace";

function copyFor(role: "student" | "staff" | undefined) {
  return role === "staff"
    ? "Plans, usage limits and billing for this workspace are covered by your institute's contract, so there's nothing to buy here."
    : "Your plan, usage limits and billing are managed by your institute. Contact your placement office if you need more.";
}

type ManagedByInstituteProps = {
  /** "page" fills a whole route; "inline" sits inside a screen in place of an upgrade prompt. */
  variant?: "page" | "inline";
  /** Optional heading, e.g. the locked feature's name; defaults to "Your plan is managed by …". */
  title?: string;
  className?: string;
};

/**
 * Shown in the institute workspace wherever personal context would show plans, prices, credits,
 * a trial or checkout. Renders nothing outside the workspace.
 */
export function ManagedByInstitute({ variant = "page", title, className }: ManagedByInstituteProps) {
  const { workspace, institutionName } = useInstituteWorkspace();
  const canSwitch = useCanSwitchToPersonal(workspace);
  if (!workspace) return null;
  const name = institutionName ?? "your institute";
  const heading = title ?? `Your plan is managed by ${name}`;
  const isPage = variant === "page";

  const card = (
    <section
      role="status"
      aria-label={heading}
      data-testid="managed-by-institute"
      className={cn(
        "flex w-full flex-col items-center rounded-xl border border-border/60 bg-card text-center",
        isPage ? "max-w-xl px-6 py-10 shadow-sm sm:px-10" : "px-5 py-8 sm:px-8",
        !isPage && className,
      )}
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-muted/40">
        <Building2 className="h-6 w-6 text-muted-foreground" aria-hidden />
      </div>
      <h2 className="max-w-md text-lg font-semibold text-foreground sm:text-xl">{heading}</h2>
      {title ? (
        <p className="mt-2 max-w-lg text-sm font-medium text-foreground/80">Your plan is managed by {name}.</p>
      ) : null}
      <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground">{copyFor(workspace.role)}</p>
      <div className="mt-6 flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center sm:justify-center">
        {isPage ? (
          <Button asChild>
            <Link href="/dashboard">
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden />
              Back to dashboard
            </Link>
          </Button>
        ) : null}
        {canSwitch ? (
          <Button type="button" variant="outline" onClick={switchToPersonalAccount}>
            <UserRound className="mr-2 h-4 w-4" aria-hidden />
            Switch to your personal account to manage your own plan
          </Button>
        ) : null}
      </div>
    </section>
  );

  if (!isPage) return card;
  return (
    <div className={cn("flex min-h-[60vh] w-full items-center justify-center px-4 py-10", className)}>{card}</div>
  );
}

/** A short managed note (no buttons) for small places like limit modals. */
export function ManagedByInstituteNote({ className }: { className?: string }) {
  const { workspace, institutionName } = useInstituteWorkspace();
  if (!workspace) return null;
  return (
    <p className={cn("text-sm leading-relaxed text-muted-foreground", className)}>
      Your plan is managed by {institutionName ?? "your institute"}. {workspace.role === "staff" ? "There's nothing to buy here." : "Contact your placement office if you need more."}
    </p>
  );
}

/** Dialog form, used where personal context would open a trial or upgrade dialog. */
export function ManagedByInstituteDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { workspace, institutionName } = useInstituteWorkspace();
  const canSwitch = useCanSwitchToPersonal(workspace);
  if (!workspace) return null;
  const name = institutionName ?? "your institute";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-muted/40">
            <Building2 className="h-6 w-6 text-muted-foreground" aria-hidden />
          </div>
          <DialogTitle className="text-center">Your plan is managed by {name}</DialogTitle>
          <DialogDescription className="text-center">{copyFor(workspace.role)}</DialogDescription>
        </DialogHeader>
        <div className="mt-2 flex flex-col gap-2">
          {canSwitch ? (
            <Button type="button" variant="outline" onClick={switchToPersonalAccount}>
              <UserRound className="mr-2 h-4 w-4" aria-hidden />
              Switch to your personal account to manage your own plan
            </Button>
          ) : null}
          <Button type="button" onClick={() => onOpenChange(false)}>
            OK
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Route guard for subscription / billing / plan / pricing / checkout / credit pages: in the
 * workspace it shows the managed card instead of the page. Outside it, the page renders as today.
 * `waitForEntitlements` holds the page until the context is known (dashboard pages); public
 * marketing pages pass false so signed-out and server rendering are untouched.
 */
export function InstituteManagedGate({
  children,
  waitForEntitlements = true,
  className,
}: {
  children: ReactNode;
  waitForEntitlements?: boolean;
  className?: string;
}) {
  const { inWorkspace, loading } = useInstituteWorkspace();
  if (inWorkspace) return <ManagedByInstitute variant="page" className={className} />;
  if (waitForEntitlements && loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-label="Loading">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden />
      </div>
    );
  }
  return <>{children}</>;
}
