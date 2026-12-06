"use client";

import { useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { ArrowRight, Loader2 } from "lucide-react";
import { InterviewTrixLogo } from "@/components/InterviewTrixLogo";
import { userApi, type User } from "@/lib/api";
import { safeAppRedirectPath } from "@/lib/post-sign-in-redirect";
import {
  ROLE_META,
  defaultStaffRole,
  deriveAvailableRoles,
  isPathAllowedForRole,
  readStoredRole,
  roleHome,
  writeStoredRole,
  type ActiveRole,
} from "@/lib/roles";
import { cn } from "@/lib/utils";

/** The page the person was opening before being asked for a role (?next=…), if that role may view it. */
function destinationFor(role: ActiveRole, profile: User | null): string {
  const next =
    typeof window !== "undefined"
      ? safeAppRedirectPath(new URLSearchParams(window.location.search).get("next"))
      : null;
  if (next && !next.startsWith("/select-role")) {
    const path = next.split(/[?#]/)[0];
    if (isPathAllowedForRole(role, path, profile)) return next;
  }
  return roleHome(role, profile);
}

export default function SelectRolePage() {
  const { user, isLoaded } = useUser();
  const [profile, setProfile] = useState<User | null>(null);
  const [roles, setRoles] = useState<ActiveRole[] | null>(null);

  useEffect(() => {
    if (!isLoaded) return;
    if (!user) {
      window.location.replace("/sign-in");
      return;
    }

    let cancelled = false;
    userApi
      .getMyProfile()
      .then((p) => {
        if (cancelled) return;
        const available = deriveAvailableRoles(p);
        const stored = readStoredRole(user.id);

        if (available.length <= 1) {
          const only = available[0] ?? "candidate";
          writeStoredRole(user.id, only);
          window.location.replace(destinationFor(only, p));
          return;
        }
        if (stored && available.includes(stored)) {
          window.location.replace(destinationFor(stored, p));
          return;
        }
        const staff = defaultStaffRole(available);
        if (staff) {
          writeStoredRole(user.id, staff);
          window.location.replace(destinationFor(staff, p));
          return;
        }
        setProfile(p);
        setRoles(available);
      })
      .catch(() => {
        if (cancelled) return;
        writeStoredRole(user.id, "candidate");
        window.location.replace(destinationFor("candidate", null));
      });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, user]);

  const displayName = useMemo(
    () => user?.firstName?.trim() || user?.fullName?.trim() || "there",
    [user],
  );

  const choose = (role: ActiveRole) => {
    if (!user) return;
    writeStoredRole(user.id, role);
    window.location.replace(destinationFor(role, profile));
  };

  if (!roles) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="mb-8 flex flex-col items-center text-center">
        <InterviewTrixLogo
          variant="onLightBg"
          className="mb-6 h-8 w-auto dark:hidden"
        />
        <InterviewTrixLogo
          variant="white"
          className="mb-6 hidden h-8 w-auto dark:block"
        />
        <h1 className="text-2xl font-bold text-foreground sm:text-3xl">
          Welcome back, {displayName}
        </h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          You have access to multiple workspaces. Choose how you&apos;d like to
          continue - you can switch anytime from the header or your profile menu.
        </p>
      </div>

      <div className="grid w-full max-w-3xl gap-4 sm:grid-cols-2">
        {roles.map((role) => {
          const meta = ROLE_META[role];
          const Icon = meta.icon;
          return (
            <button
              key={role}
              type="button"
              onClick={() => choose(role)}
              className={cn(
                "group flex items-start gap-4 rounded-2xl border border-border bg-card p-5 text-left shadow-sm transition-all",
                "hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
              )}
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#7367F0]/10 text-[#7367F0]">
                <Icon className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-base font-semibold text-foreground">
                    {meta.label}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                </span>
                <span className="mt-1 block text-sm text-muted-foreground">
                  {meta.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
