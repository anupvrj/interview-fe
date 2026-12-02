"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, ChevronRight, Info } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDocumentTitle } from "@/lib/a11y/useDocumentTitle";
import { Mono } from "@/components/marketing-2026/primitives";
import { EASE, Eyebrow, dash2026Scope } from "@/components/dashboard-2026/ui";
import { dashboardInsightThemes, type DashboardStatThemeKey } from "@/lib/dashboard-stat-themes";

/**
 * B2B page wrapper: the 2026 type scope and the same width/spacing as the candidate dashboard.
 * Every institute and super-admin page renders inside one of these.
 */
export function B2BPage({ children, className, breadcrumb, title }: { children: React.ReactNode; className?: string; breadcrumb?: Crumb[]; title?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [heading, setHeading] = useState<string | null>(null);
  // Page title (WCAG 2.4.2): `title` if given, else the page's h1 (kept in sync as data loads).
  useEffect(() => {
    if (title) return;
    const root = ref.current;
    if (!root) return;
    const read = () => setHeading(root.querySelector("h1")?.textContent?.trim() || null);
    read();
    const mo = new MutationObserver(read);
    mo.observe(root, { childList: true, subtree: true, characterData: true });
    return () => mo.disconnect();
  }, [title]);
  useDocumentTitle(title ?? heading ?? breadcrumb?.[breadcrumb.length - 1]?.label);
  return (
    <div ref={ref} className={cn(dash2026Scope, "mx-auto w-full max-w-7xl space-y-5 lg:space-y-6", className)}>
      {breadcrumb?.length ? <Breadcrumb items={breadcrumb} /> : null}
      {children}
    </div>
  );
}

export type Crumb = { label: string; href?: string };

export function Breadcrumb({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 flex-wrap items-center gap-1 text-[13px] text-muted-foreground">
      {items.map((item, i) => (
        <span key={`${item.label}-${i}`} className="flex min-w-0 items-center gap-1">
          {i > 0 ? <ChevronRight className="size-3.5 shrink-0" aria-hidden /> : null}
          {item.href && i < items.length - 1 ? (
            <Link href={item.href} className="truncate hover:text-foreground">
              {item.label}
            </Link>
          ) : (
            <span aria-current={i === items.length - 1 ? "page" : undefined} className="truncate text-foreground/80">
              {item.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}

export type Kpi = {
  label: string;
  value: string;
  hint?: string;
  /** Plain-language definition, shown on hover/focus (from the metric dictionary). */
  definition?: string;
  href?: string;
  /** Optional icon badge (candidate-dashboard style: tinted square + coloured glyph). */
  icon?: LucideIcon;
  /** Colour for the icon badge; defaults to the primary tint. */
  accent?: DashboardStatThemeKey;
  /** Change against the previous period ("▲ 12%"); good=null is neutral. */
  delta?: { text: string; good: boolean | null; title?: string } | null;
};

/**
 * Page hero in the 2026 style: blueprint grid, two soft glows, eyebrow, big title with a gradient
 * accent, short description, actions and an optional right-hand summary. KPIs sit in a strip
 * along the bottom (2×2 on phones, 4 across from md).
 */
export function PageHero({
  eyebrow,
  title,
  accent,
  description,
  actions,
  aside,
  kpis,
}: {
  eyebrow: string;
  title: string;
  accent?: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  aside?: React.ReactNode;
  kpis?: Kpi[];
}) {
  const reduce = useReducedMotion();
  const rise = (delay: number) => ({
    initial: reduce ? false : { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { delay, duration: 0.5, ease: EASE },
  });
  return (
    <section className="relative overflow-hidden rounded-[22px] border border-border bg-card">
      <div aria-hidden className="bg-blueprint mask-fade pointer-events-none absolute inset-0 opacity-70" />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(45%_60%_at_10%_0%,rgba(115,103,240,.14),transparent_70%),radial-gradient(40%_60%_at_95%_30%,rgba(31,143,255,.10),transparent_70%)]"
      />
      <div className={cn("relative grid items-center gap-6 p-5 sm:p-6 md:p-8", aside && "lg:grid-cols-[minmax(0,1fr)_340px]")}>
        <motion.div {...rise(0)} className="min-w-0">
          <Eyebrow>{eyebrow}</Eyebrow>
          <h1 className="mt-3 break-words text-[28px] font-black leading-[1.05] tracking-[-0.05em] text-foreground sm:text-[36px] xl:text-[42px]">
            {title}
            {accent ? (
              <>
                {" "}
                <span className="bg-gradient-to-r from-[#7367F0] to-[#1F8FFF] bg-clip-text text-transparent">{accent}</span>
              </>
            ) : null}
          </h1>
          {description ? <div className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-muted-foreground">{description}</div> : null}
          {actions ? <div className="mt-5 grid grid-cols-1 gap-2 min-[420px]:flex min-[420px]:flex-wrap">{actions}</div> : null}
        </motion.div>
        {aside ? (
          <motion.div
            {...rise(0.1)}
            className="min-w-0 rounded-2xl border border-border bg-background/70 p-5 shadow-[0_24px_50px_-30px_rgba(47,43,61,.45)] backdrop-blur"
          >
            {aside}
          </motion.div>
        ) : null}
      </div>
      {kpis?.length ? <KpiStrip kpis={kpis} className="relative border-t border-border" /> : null}
    </section>
  );
}

/** KPI strip: 2×2 on phones, 4 (or fewer) across from md. Each KPI can link to its records. */
export function KpiStrip({ kpis, className }: { kpis: Kpi[]; className?: string }) {
  const cols = kpis.length >= 4 ? "md:grid-cols-4" : kpis.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2";
  return (
    <dl
      className={cn(
        "grid grid-cols-2 md:divide-x md:divide-border",
        cols,
        "[&>*:nth-child(-n+2)]:max-md:border-b [&>*:nth-child(odd)]:max-md:border-r [&>*]:border-border",
        className,
      )}
    >
      {kpis.map((k) => {
        const Icon = k.icon;
        const accentIcon = k.accent ? dashboardInsightThemes[k.accent].icon : "bg-primary/10 text-primary";
        const body = (
          <>
            {Icon || k.href ? (
              <div className="mb-2.5 flex items-start justify-between gap-2">
                {Icon ? (
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", accentIcon)} aria-hidden>
                    <Icon className="size-[18px]" strokeWidth={2} />
                  </span>
                ) : (
                  <span aria-hidden />
                )}
                {k.href ? (
                  <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" aria-hidden />
                ) : null}
              </div>
            ) : null}
            <dt className="flex items-center gap-1 text-[12.5px] text-muted-foreground">
              <span className="truncate">{k.label}</span>
              {k.definition ? (
                <span title={k.definition} aria-label={`${k.label}: ${k.definition}`} className="inline-flex shrink-0 text-muted-foreground">
                  <Info className="size-3.5" aria-hidden />
                </span>
              ) : null}
            </dt>
            <dd className="mt-1">
              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <Mono className="text-[22px] text-foreground sm:text-[24px]">{k.value}</Mono>
                {k.delta ? (
                  <span
                    title={k.delta.title}
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11.5px] font-medium",
                      k.delta.good == null ? "bg-muted text-muted-foreground" : k.delta.good ? "bg-emerald-500/14 text-emerald-700 dark:text-emerald-300" : "bg-red-500/12 text-red-700 dark:text-red-300",
                    )}
                  >
                    {k.delta.text}
                    {k.delta.title ? <span className="sr-only"> ({k.delta.title})</span> : null}
                  </span>
                ) : null}
              </span>
              {k.hint ? <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">{k.hint}</p> : null}
            </dd>
          </>
        );
        return k.href ? (
          <Link
            key={k.label}
            href={k.href}
            className="group block min-w-0 px-4 py-4 transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none sm:px-5"
          >
            {body}
          </Link>
        ) : (
          <div key={k.label} className="min-w-0 px-4 py-4 sm:px-5">
            {body}
          </div>
        );
      })}
    </dl>
  );
}

/** Content card with a small mono eyebrow, a title and optional actions. */
export function SectionCard({
  eyebrow,
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  id,
  headingLevel = 2,
}: {
  eyebrow?: string;
  title?: string;
  /** 1 when this card's title is the page's main heading (pages without a PageHero). */
  headingLevel?: 1 | 2;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  const hasHeader = eyebrow || title || actions;
  return (
    <section id={id} className={cn("min-w-0 rounded-[18px] border border-border bg-card", className)}>
      {hasHeader ? (
        <header className="flex flex-col gap-3 px-5 pt-5 sm:flex-row sm:items-start sm:justify-between md:px-6 md:pt-6">
          <div className="min-w-0">
            {eyebrow ? <Mono className="text-[11px] uppercase tracking-wider text-muted-foreground">{eyebrow}</Mono> : null}
            {title ? (
              headingLevel === 1 ? (
                <h1 className="mt-1 text-[17px] font-bold tracking-tight text-foreground">{title}</h1>
              ) : (
                <h2 className="mt-1 text-[17px] font-bold tracking-tight text-foreground">{title}</h2>
              )
            ) : null}
            {description ? <p className="mt-1 text-[13px] text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cn("p-5 md:p-6", hasHeader && "pt-4 md:pt-4", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Search + actions row above a table; stacks on phones. */
export function Toolbar({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between", className)}>{children}</div>;
}

/** "Updated 10:42 · times in IST" line under analytics. */
export function FreshnessNote({ generatedAt, tz }: { generatedAt?: string | Date | null; tz?: string }) {
  if (!generatedAt) return null;
  const d = new Date(generatedAt);
  const time = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: tz || undefined });
  return (
    <p className="text-[12px] text-muted-foreground">
      Updated {time}
      {tz ? ` · times in ${tz.replace("Asia/Kolkata", "IST")}` : ""}
    </p>
  );
}
