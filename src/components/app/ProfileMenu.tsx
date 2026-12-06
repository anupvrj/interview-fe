"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useClerk, useUser } from "@clerk/nextjs";
import { Check, LayoutDashboard, LogOut, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { ROLE_META } from "@/lib/roles";

const menuItemClass =
  "flex w-full items-center gap-3 rounded-[0.625rem] px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/50";

type ProfileMenuProps = {
  className?: string;
  /** Where the panel opens relative to the avatar trigger */
  placement?: "bottom-end" | "top-start";
  avatarClassName?: string;
};

function getInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function ProfileMenu({
  className,
  placement = "bottom-end",
  avatarClassName,
}: ProfileMenuProps) {
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();
  const roleCtx = useActiveRole();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Institute staff in their workspace get the staff profile (name, photo, sign-in), not the candidate one.
  const staffInstitutionId =
    roleCtx?.activeRole === "institution_admin" ? (roleCtx.profile?.institutionId ?? null) : null;
  const profileHref = staffInstitutionId ? `/dashboard/institute/${staffInstitutionId}/profile` : "/dashboard/profile";

  const canSwitchRole =
    Boolean(roleCtx?.activeRole) && (roleCtx?.availableRoles.length ?? 0) > 1;

  const displayName =
    user?.fullName?.trim() ||
    [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() ||
    "Account";
  const email = user?.primaryEmailAddress?.emailAddress ?? "";
  const initials = getInitials(displayName) || "U";

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut({ redirectUrl: "/" });
    } finally {
      setSigningOut(false);
      setOpen(false);
    }
  };

  if (!isLoaded || !user) return null;

  const panelPositionClass =
    placement === "top-start"
      ? "bottom-full left-0 pb-2"
      : "right-0 top-full pt-2";

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      {/* A disclosure (button + panel of links/buttons), not an ARIA menu: it has no arrow-key
          menu behaviour, so menu roles would promise keyboard support it doesn't have. */}
      <button
        ref={triggerRef}
        type="button"
        className={cn(
          "inline-flex rounded-full ring-2 ring-primary/20 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          avatarClassName,
        )}
        aria-label="Account menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        {user.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={user.imageUrl}
            alt=""
            className="h-9 w-9 rounded-full object-cover"
          />
        ) : (
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
            {initials}
          </span>
        )}
      </button>

      {open ? (
        <div
          className={cn("absolute z-[80] w-[min(18rem,calc(100vw-2rem))]", panelPositionClass)}
        >
          <div
            id={menuId}
            role="group"
            aria-label="Account"
            className="overflow-hidden rounded-xl border border-border bg-card shadow-header"
          >
            <div className="border-b border-border px-4 py-4">
              <div className="flex items-center gap-3">
                {user.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.imageUrl}
                    alt=""
                    className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-primary/20"
                  />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary ring-2 ring-primary/20">
                    {initials}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {displayName}
                  </p>
                  {email ? (
                    <p className="truncate text-xs text-muted-foreground">{email}</p>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="space-y-0.5 p-2">
              <Link
                href="/dashboard"
                className={menuItemClass}
                onClick={() => setOpen(false)}
              >
                <LayoutDashboard className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                Dashboard
              </Link>
              <Link
                href={profileHref}
                className={menuItemClass}
                onClick={() => setOpen(false)}
              >
                <UserRound className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                My Profile
              </Link>
            </div>

            {canSwitchRole && roleCtx ? (
              <div className="border-t border-border p-2">
                <p id={`${menuId}-roles`} className="px-3 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Continue as
                </p>
                {roleCtx.availableRoles.map((role) => {
                  const meta = ROLE_META[role];
                  const RoleIcon = meta.icon;
                  const isActiveRole = role === roleCtx.activeRole;
                  return (
                    <button
                      key={role}
                      type="button"
                      aria-pressed={isActiveRole}
                      onClick={() => {
                        setOpen(false);
                        if (!isActiveRole) roleCtx.setActiveRole(role);
                      }}
                      className={cn(
                        menuItemClass,
                        isActiveRole && "bg-muted/40",
                      )}
                    >
                      <RoleIcon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-left">
                        {meta.label}
                      </span>
                      {isActiveRole ? (
                        <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div className="border-t border-border p-2">
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
                className={cn(
                  menuItemClass,
                  "text-destructive hover:bg-destructive/10 disabled:opacity-60",
                )}
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden />
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
