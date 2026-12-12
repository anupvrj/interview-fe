"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Briefcase, Check, FileText, LayoutTemplate, Linkedin, MessageCircle, Plus, Sparkles, type LucideIcon } from "lucide-react";
import { TemplatePreview } from "@/components/TemplatePreview";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { dash2026Scope } from "@/components/dashboard-2026/ui";
import { resumeBuilderPrimaryButton } from "@/components/resume-builder/resumeBuilderStyles";
import type { ResumeTemplate } from "@/lib/api";
import { getJobDescriptionOverflow } from "@/lib/job-description-limits";
import { cn } from "@/lib/utils";
import { flowCard, IconTile, MainAction, TickList } from "./parts";

/** A job post shorter than this says too little to fit a resume to (the build leaves it out too). */
export const MIN_JOB_CHARS = 50;

function TemplatePicture({ template, sizes, className }: Readonly<{ template: ResumeTemplate; sizes: string; className?: string }>) {
  return (
    <span className={cn("relative block aspect-[1/1.35] overflow-hidden rounded-xl bg-white", className)}>
      {template.preview?.startsWith("/resume-template-images/") ? (
        <Image src={template.preview} alt="" fill sizes={sizes} className="object-cover object-top" />
      ) : (
        <span className="pointer-events-none block origin-top scale-[.9]">
          <TemplatePreview template={template} isSelected={false} hideBadges />
        </span>
      )}
    </span>
  );
}

/** A centred window on desktop, a sheet from the bottom on a phone. */
function FlowDialog({
  open,
  onOpenChange,
  title,
  description,
  className,
  children,
}: Readonly<{ open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string; className?: string; children: React.ReactNode }>) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeVariant="round"
        className={cn(
          dash2026Scope,
          "flex max-h-[92svh] flex-col gap-0 rounded-[22px] border border-border bg-card p-5 md:p-7",
          "max-md:bottom-0 max-md:left-0 max-md:top-auto max-md:h-[88svh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:data-[state=open]:slide-in-from-bottom-10 max-md:data-[state=open]:slide-in-from-left-0",
          className,
        )}
      >
        <DialogHeader className="pr-12 text-left">
          <DialogTitle className="text-[20px] font-extrabold tracking-[-0.03em] text-foreground md:text-[22px]">{title}</DialogTitle>
          <DialogDescription className="text-[14px] text-muted-foreground">{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function DesignDialog({
  open,
  onOpenChange,
  templates,
  selectedId,
  closestFirst,
  onPick,
}: Readonly<{ open: boolean; onOpenChange: (open: boolean) => void; templates: ResumeTemplate[]; selectedId: string | null; closestFirst: boolean; onPick: (id: string) => void }>) {
  return (
    <FlowDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Choose a design"
      description={`Pick one to use it. ${closestFirst ? "Closest to yours first. " : ""}You can switch any time in the editor.`}
      className="md:max-w-[1000px]"
    >
      <div className="-mx-5 mt-5 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-2 pt-1 md:-mx-7 md:px-7">
        <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 md:gap-x-5 lg:grid-cols-5">
          {templates.map((t) => {
            const selected = t.id === selectedId;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  onPick(t.id);
                  onOpenChange(false);
                }}
                className="group rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card"
              >
                <span className={cn("relative block rounded-xl ring-1 transition-shadow", selected ? "ring-[3px] ring-primary" : "ring-border group-hover:ring-2 group-hover:ring-primary/60")}>
                  <TemplatePicture template={t} sizes="(min-width:1024px) 180px, (min-width:640px) 30vw, 45vw" />
                  {selected ? (
                    <span aria-hidden className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-primary text-white shadow-lg">
                      <Check className="size-4" strokeWidth={3} />
                    </span>
                  ) : null}
                </span>
                <span className={cn("mt-2 block truncate text-[14px]", selected ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}>{t.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </FlowDialog>
  );
}

function JobDialog({
  open,
  onOpenChange,
  saved,
  onUse,
  onRemove,
}: Readonly<{ open: boolean; onOpenChange: (open: boolean) => void; saved: string; onUse: (text: string) => void; onRemove: () => void }>) {
  const [text, setText] = useState(saved);
  useEffect(() => {
    if (open) setText(saved);
  }, [open, saved]);
  const length = text.trim().length;
  const overflow = getJobDescriptionOverflow(text);
  return (
    <FlowDialog
      open={open}
      onOpenChange={onOpenChange}
      title={saved ? "Change the job post" : "Add a job post"}
      description="Paste it here. We fit your summary, bullets and skills to it."
      className="md:max-w-[610px]"
    >
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        autoFocus
        aria-label="Job post"
        placeholder="The whole post: the role, what you would do, and the skills they ask for."
        className="mt-5 min-h-[180px] flex-1 resize-none rounded-xl border-2 border-border bg-background px-4 py-3.5 text-[16px] leading-relaxed focus-visible:border-primary focus-visible:ring-0 md:min-h-[300px] md:text-[14.5px]"
      />
      {length > 0 && length <= MIN_JOB_CHARS ? <p className="mt-2 text-[13px] text-muted-foreground">Paste the whole post. A few words are not enough.</p> : null}
      {overflow ? <p className="mt-2 text-[13px] text-muted-foreground">It&apos;s long, so we leave out the last {overflow.toLocaleString()} characters.</p> : null}
      <Button
        type="button"
        className={cn(resumeBuilderPrimaryButton, "mt-4 h-12 w-full shrink-0")}
        disabled={length <= MIN_JOB_CHARS}
        onClick={() => {
          onUse(text);
          onOpenChange(false);
        }}
      >
        Use this job
      </Button>
      {saved ? (
        <Button
          type="button"
          variant="ghost"
          className="mt-1.5 h-11 w-full shrink-0 rounded-xl text-[14px] text-muted-foreground hover:text-foreground"
          onClick={() => {
            onRemove();
            onOpenChange(false);
          }}
        >
          Build without a job
        </Button>
      ) : null}
    </FlowDialog>
  );
}

function Row({ icon, title, hint, children, className }: Readonly<{ icon: LucideIcon; title: string; hint: React.ReactNode; children?: React.ReactNode; className?: string }>) {
  return (
    <div className={cn("flex min-h-[72px] items-center gap-3 border-t border-border px-4 py-3 first:border-t-0 md:px-5", className)}>
      <IconTile icon={icon} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold text-foreground md:text-[16px]" title={title}>
          {title}
        </p>
        <p className="text-[13.5px] leading-snug text-muted-foreground">{hint}</p>
      </div>
      {children}
    </div>
  );
}

function ChangeButton({ what, onClick }: Readonly<{ what: string; onClick: () => void }>) {
  return (
    <button
      type="button"
      aria-label={`Change ${what}`}
      onClick={onClick}
      className="-mr-2 h-11 shrink-0 rounded-lg px-2 text-[14.5px] font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      Change
    </button>
  );
}

const SOURCE_ICONS = { pdf: FileText, linkedin: Linkedin, chat: MessageCircle } as const;

export interface CheckStepProps {
  source: keyof typeof SOURCE_ICONS;
  sourceTitle: string;
  sourceHint: string;
  onChangeSource: () => void;
  /** Rewrite the uploaded text, or keep it word for word. Null: not a choice here. */
  enhance: boolean | null;
  onEnhanceChange: (on: boolean) => void;
  /** In the order to show them; empty when they couldn't be loaded. */
  templates: ResumeTemplate[];
  template: ResumeTemplate | null;
  designHint: string;
  /** The design came with the link (or the hackathon): shown, not changed. */
  designFixed: boolean;
  closestFirst: boolean;
  onPickTemplate: (id: string) => void;
  onReloadTemplates: () => void;
  /** Null: no target job here (an institute without the AI writer, or the hackathon). */
  job: { text: string; title: string; reading: boolean } | null;
  onUseJob: (text: string) => void;
  onRemoveJob: () => void;
  busy: boolean;
  onBuild: () => void;
}

/** Step 2: everything already filled in. Change a line, or just build. */
export function CheckStep({
  source,
  sourceTitle,
  sourceHint,
  onChangeSource,
  enhance,
  onEnhanceChange,
  templates,
  template,
  designHint,
  designFixed,
  closestFirst,
  onPickTemplate,
  onReloadTemplates,
  job,
  onUseJob,
  onRemoveJob,
  busy,
  onBuild,
}: Readonly<CheckStepProps>) {
  const [designOpen, setDesignOpen] = useState(false);
  const [jobOpen, setJobOpen] = useState(false);
  const hasJob = Boolean(job?.text);

  return (
    <div className="mx-auto flex max-w-[560px] flex-col gap-4 xl:grid xl:max-w-none xl:grid-cols-[560px_320px] xl:items-start xl:justify-center xl:gap-6">
      {/* Without room beside the list, the design comes first, with its picture. */}
      {template ? (
        <section aria-label="Your design" className={cn(flowCard, "flex items-center gap-4 p-3 xl:hidden")}>
          <TemplatePicture template={template} sizes="200px" className="w-[42%] max-w-[180px] shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1 py-1">
            <p className="text-[13.5px] text-muted-foreground">Your design</p>
            <p className="mt-1 text-[19px] font-bold leading-tight tracking-[-0.02em] text-foreground">{template.name}</p>
            <p className="mt-1.5 text-[13.5px] leading-snug text-muted-foreground">{designHint}{designHint.endsWith("…") ? "" : "."} Shown with sample text.</p>
            {designFixed ? null : (
              <Button
                type="button"
                variant="outline"
                aria-label="Change design"
                className="mt-3 h-11 w-full max-w-[200px] rounded-xl border border-border bg-transparent text-[14.5px] font-semibold text-foreground hover:border-primary/50 hover:bg-primary/[0.06] hover:text-foreground"
                onClick={() => setDesignOpen(true)}
              >
                Change
              </Button>
            )}
          </div>
        </section>
      ) : null}

      <div className="min-w-0">
        <div className={cn(flowCard, "overflow-hidden")}>
          <Row icon={SOURCE_ICONS[source]} title={sourceTitle} hint={sourceHint}>
            <ChangeButton what="where your details come from" onClick={onChangeSource} />
          </Row>
          {enhance === null ? null : (
            <Row
              icon={Sparkles}
              title="Improve wording with AI"
              hint={
                <>
                  <span className="md:hidden">{enhance ? "Clearer lines, same facts" : "Your exact words"}</span>
                  <span className="max-md:hidden">On: clearer lines, same facts. Off: your exact words.</span>
                </>
              }
            >
              <button
                type="button"
                role="switch"
                aria-checked={enhance}
                aria-label="Improve wording with AI"
                onClick={() => onEnhanceChange(!enhance)}
                className="-mr-1 grid h-11 w-14 shrink-0 place-items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span aria-hidden className={cn("flex h-7 w-12 items-center rounded-full px-[3px] transition-colors", enhance ? "bg-primary" : "bg-muted-foreground/40")}>
                  <span className={cn("size-[22px] rounded-full bg-white shadow-sm transition-transform", enhance && "translate-x-5")} />
                </span>
              </button>
            </Row>
          )}
          {template ? (
            <Row icon={LayoutTemplate} title={`${template.name} design`} hint={designHint} className="max-xl:hidden">
              {designFixed ? null : <ChangeButton what="design" onClick={() => setDesignOpen(true)} />}
            </Row>
          ) : (
            <Row icon={LayoutTemplate} title="Design" hint="We couldn't load the designs">
              <button type="button" onClick={onReloadTemplates} className="-mr-2 h-11 shrink-0 rounded-lg px-2 text-[14.5px] font-semibold text-primary hover:underline">
                Try again
              </button>
            </Row>
          )}
          {job ? (
            <Row
              icon={Briefcase}
              title={hasJob ? job.title : "Target job"}
              hint={hasJob ? (job.reading ? "Reading the job post…" : "We fit your resume to this job") : <>Optional<span className="max-md:hidden">. We fit your resume to it.</span></>}
            >
              {hasJob ? (
                <ChangeButton what="target job" onClick={() => setJobOpen(true)} />
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  aria-label="Add a job post"
                  className="h-11 shrink-0 rounded-xl border border-border bg-transparent px-4 text-[14.5px] font-semibold text-foreground hover:border-primary/50 hover:bg-primary/[0.06] hover:text-foreground"
                  onClick={() => setJobOpen(true)}
                >
                  <Plus className="mr-2 size-4" aria-hidden />
                  <span>Add<span className="max-md:hidden"> a job post</span></span>
                </Button>
              )}
            </Row>
          ) : null}
        </div>

        <MainAction onClick={onBuild} disabled={busy || !template} className="md:mt-4">
          {hasJob ? "Build for this job" : "Build my resume"}
        </MainAction>
        <p className="mt-4 hidden text-center text-[13.5px] text-muted-foreground md:block">You can edit every line after this.</p>
      </div>

      {template ? <TemplateCard template={template} caption={`${template.name}, shown with sample text`} /> : null}

      <DesignDialog open={designOpen} onOpenChange={setDesignOpen} templates={templates} selectedId={template?.id ?? null} closestFirst={closestFirst} onPick={onPickTemplate} />
      {job ? <JobDialog open={jobOpen} onOpenChange={setJobOpen} saved={job.text} onUse={onUseJob} onRemove={onRemoveJob} /> : null}
    </div>
  );
}

function TemplateCard({ template, caption, dimmed = false }: Readonly<{ template: ResumeTemplate; caption: string; dimmed?: boolean }>) {
  return (
    <figure className={cn(flowCard, "hidden p-3 xl:block")}>
      <TemplatePicture template={template} sizes="300px" className={cn("aspect-auto h-[290px] rounded-lg", dimmed && "opacity-70")} />
      <figcaption className="pb-0.5 pt-3 text-center text-[13px] text-muted-foreground">{caption}</figcaption>
    </figure>
  );
}

/** The AI (or the sample) at work. Opens the editor by itself. */
export function BuildingStep({
  labels,
  current,
  template,
  canComeBack,
}: Readonly<{ labels: readonly string[]; current: number; template: ResumeTemplate | null; /** The build goes on without this page, and is picked up when they return. */ canComeBack: boolean }>) {
  return (
    <div className="mx-auto max-w-[560px] xl:grid xl:max-w-none xl:grid-cols-[560px_320px] xl:items-stretch xl:justify-center xl:gap-6">
      <div className={cn(flowCard, "flex flex-col justify-between gap-6 p-5 md:p-7")}>
        <TickList labels={labels.map((l) => l.replace(/[….]+$/, ""))} current={current} />
        {canComeBack ? <p className="text-[13.5px] text-muted-foreground">Closed the page by mistake? Come back here and we pick it up.</p> : null}
      </div>
      {template ? <TemplateCard template={template} caption="Your words go in here" dimmed /> : null}
    </div>
  );
}
