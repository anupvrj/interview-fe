"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resumeBuilderPrimaryButton } from "@/components/resume-builder/resumeBuilderStyles";
import { cn } from "@/lib/utils";

/*
 * Shared pieces of the create-resume journey (/dashboard/resumes/new): one thing on screen at a
 * time, two steps ("Start", "Check and build"). Phone: the main button stays in a bar at the
 * bottom. Desktop: it sits right under what was just filled in.
 */

/** One column of content, the same width on every screen with a single card. */
export const flowColumn = "mx-auto w-full max-w-[560px]";
export const flowCard = "rounded-[18px] border border-border bg-card text-card-foreground";
export const flowSecondaryButton =
  "h-12 w-full rounded-xl border border-border bg-transparent text-[14.5px] font-semibold text-foreground hover:border-primary/50 hover:bg-primary/[0.06] hover:text-foreground";

const STEPS = ["Start", "Check and build"];

function StepMarker({ step }: Readonly<{ step: 1 | 2 | 3 }>) {
  return (
    <>
      <p className="text-[13px] text-muted-foreground md:hidden">Step {Math.min(step, 2)} of 2</p>
      <ol className="hidden items-center gap-2.5 text-[13.5px] md:flex" aria-label="Steps">
        {STEPS.map((label, i) => {
          const done = i + 1 < step;
          const now = i + 1 === step;
          return (
            <li key={label} className="flex items-center gap-2.5" aria-current={now ? "step" : undefined}>
              {i ? <span aria-hidden className={cn("h-px w-8", step > 1 ? "bg-primary" : "bg-border")} /> : null}
              <span
                aria-hidden
                className={cn(
                  "grid size-6 place-items-center rounded-full text-[12px] font-semibold",
                  done || now ? "bg-primary text-white" : "bg-muted text-muted-foreground",
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span className={now ? "font-semibold text-foreground" : "text-muted-foreground"}>{label}</span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Back, where you are, the one question of this screen, and its content. */
export function FlowFrame({
  step,
  title,
  subtitle,
  subtitleOnPhone = true,
  backLabel = "Back",
  onBack,
  children,
}: Readonly<{
  /** 3: both steps done, the resume is being built. */
  step: 1 | 2 | 3;
  title: string;
  subtitle: string;
  subtitleOnPhone?: boolean;
  backLabel?: string;
  onBack?: () => void;
  children: ReactNode;
}>) {
  // A new screen replaced the one with the button they pressed: move to its title, so the keyboard
  // and screen readers go on from there (unless the screen focused its own field).
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(title);
  useEffect(() => {
    if (shown.current === title) return;
    shown.current = title;
    if (!document.activeElement || document.activeElement === document.body) heading.current?.focus();
  }, [title]);

  return (
    <div className="mx-auto w-full max-w-[1060px]">
      <div className="flex min-h-9 items-center justify-between gap-3">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="-ml-2 inline-flex h-9 items-center gap-2 rounded-lg px-2 text-[14px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <ArrowLeft className="size-4" aria-hidden /> {backLabel}
          </button>
        ) : (
          <span />
        )}
        <StepMarker step={step} />
      </div>
      <header className="mt-2 md:mt-3 md:text-center">
        <h1 ref={heading} tabIndex={-1} className="text-balance text-[24px] font-extrabold leading-tight tracking-[-0.03em] text-foreground outline-none md:text-[30px]">
          {title}
        </h1>
        <p className={cn("mt-1.5 text-[14.5px] text-muted-foreground md:mt-2 md:text-[15px]", !subtitleOnPhone && "max-md:hidden")}>{subtitle}</p>
      </header>
      {/* Room under the content for the phone's bar, only when there is one. */}
      <div className="mt-5 max-md:has-[[data-main-action]]:pb-24 md:mt-7">{children}</div>
    </div>
  );
}

/** The one main button of a screen: a bar at the bottom on phones, full width of the column on desktop. */
export function MainAction({
  children,
  onClick,
  type = "button",
  disabled,
  busy = false,
  className,
}: Readonly<{
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  disabled?: boolean;
  busy?: boolean;
  className?: string;
}>) {
  return (
    <div
      data-main-action
      className={cn(
        "fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 backdrop-blur",
        "md:static md:z-auto md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none",
        className,
      )}
    >
      <Button type={type} onClick={onClick} disabled={disabled || busy} className={cn(resumeBuilderPrimaryButton, "h-12 w-full")}>
        {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null}
        {children}
        {busy ? null : <ArrowRight className="ml-2 size-4" aria-hidden />}
      </Button>
    </div>
  );
}

const TILE_TONES = {
  soft: "bg-primary/15 text-primary",
  linkedin: "bg-[#0A66C2] text-white",
  ai: "bg-gradient-to-br from-[#7367F0] to-[#1F8FFF] text-white",
  error: "bg-destructive/15 text-destructive",
} as const;

export function IconTile({ icon: Icon, tone = "soft", className }: Readonly<{ icon: LucideIcon; tone?: keyof typeof TILE_TONES; className?: string }>) {
  return (
    <span aria-hidden className={cn("grid size-11 shrink-0 place-items-center rounded-xl", TILE_TONES[tone], className)}>
      <Icon className="size-5" />
    </span>
  );
}

/** A list that ticks off as the work happens. */
export function TickList({ labels, current, className }: Readonly<{ labels: readonly string[]; /** Index of the step running now (labels.length: all done). */ current: number; className?: string }>) {
  return (
    <ul role="status" aria-live="polite" className={cn("space-y-4", labels.length > 6 && "space-y-2.5", className)}>
      {labels.map((label, i) => (
        <li key={label} className="flex items-center gap-3 text-[14.5px]">
          <span
            aria-hidden
            className={cn(
              "grid size-7 shrink-0 place-items-center rounded-full",
              i < current ? "bg-primary text-white" : i === current ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground",
            )}
          >
            {i < current ? <Check className="size-4" strokeWidth={2.5} /> : i === current ? <Loader2 className="size-4 animate-spin" /> : <span className="size-1.5 rounded-full bg-current" />}
          </span>
          <span className={i === current ? "font-semibold text-foreground" : i < current ? "text-foreground" : "text-muted-foreground"}>{label}</span>
        </li>
      ))}
    </ul>
  );
}
