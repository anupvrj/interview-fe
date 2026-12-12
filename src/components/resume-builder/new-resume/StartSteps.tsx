"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowRight, Check, ChevronRight, CloudUpload, FileText, Linkedin, MessageCircle, Mic, Sparkles, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { flowCard, flowColumn, flowSecondaryButton, IconTile, MainAction, TickList } from "./parts";

type Choice = {
  key: string;
  icon: LucideIcon;
  tone: "soft" | "linkedin" | "ai";
  title: string;
  text: string;
  phoneText: string;
  action: string;
  onClick: () => void;
};

/** Equal cards side by side on desktop, equal rows on a phone. The whole card is the button. */
function Choices({ choices }: Readonly<{ choices: Choice[] }>) {
  return (
    <div
      className={cn(
        "grid gap-3 md:gap-5",
        choices.length === 3 ? "md:grid-cols-3" : choices.length === 2 ? "mx-auto md:max-w-[700px] md:grid-cols-2" : flowColumn,
      )}
    >
      {choices.map((c) => (
        <button
          key={c.key}
          type="button"
          onClick={c.onClick}
          className={cn(
            flowCard,
            "group flex w-full items-center gap-4 p-4 text-left transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary max-md:min-h-[104px] md:h-full md:flex-col md:items-stretch md:gap-0 md:p-7",
          )}
        >
          <IconTile icon={c.icon} tone={c.tone} className="max-md:size-12 md:size-[52px]" />
          <span className="min-w-0 flex-1 md:mt-6">
            <span className="block text-[17px] font-bold tracking-[-0.02em] text-foreground md:text-[20px]">{c.title}</span>
            <span className="mt-1 block text-[14px] leading-snug text-muted-foreground md:mt-2 md:text-[14.5px] md:leading-relaxed">
              <span className="md:hidden">{c.phoneText}</span>
              <span className="max-md:hidden">{c.text}</span>
            </span>
          </span>
          <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground md:hidden" />
          <span className="mt-7 grid h-[46px] place-items-center rounded-xl bg-primary text-[14.5px] font-semibold text-white transition-colors group-hover:bg-primary/90 max-md:hidden">{c.action}</span>
        </button>
      ))}
    </div>
  );
}

function TextLink({ children, onClick, disabled }: Readonly<{ children: string; onClick: () => void; disabled?: boolean }>) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-11 items-center gap-2 rounded-lg px-1.5 text-[14.5px] font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
    >
      {children} <ArrowRight className="size-4" aria-hidden />
    </button>
  );
}

/** "How do you want to start?": three equal ways in, and a sample for anyone with nothing to bring. */
export function StartStep({
  aiOff,
  busy,
  onUpload,
  onLinkedIn,
  onAi,
  onSample,
}: Readonly<{ aiOff: boolean; busy: boolean; onUpload: () => void; onLinkedIn: () => void; onAi: () => void; onSample: () => void }>) {
  const upload: Choice = {
    key: "pdf",
    icon: CloudUpload,
    tone: "soft",
    title: "Upload a resume",
    text: "We read your PDF and fill in every section. You can also drop it anywhere on this page.",
    phoneText: "We read your PDF and fill in every section.",
    action: "Choose a PDF",
    onClick: onUpload,
  };
  return (
    <>
      <Choices
        choices={
          aiOff
            ? [upload]
            : [
                upload,
                { key: "linkedin", icon: Linkedin, tone: "linkedin", title: "Import from LinkedIn", text: "We bring in your jobs, education and skills from your public profile.", phoneText: "We bring in your jobs, education and skills.", action: "Use LinkedIn", onClick: onLinkedIn },
                { key: "ai", icon: Sparkles, tone: "ai", title: "Build it with AI", text: "Answer a few questions by chat or voice. No old resume needed.", phoneText: "Answer a few questions. No resume needed.", action: "Start with AI", onClick: onAi },
              ]
        }
      />
      <p className="mt-5 text-center text-[14.5px] text-muted-foreground md:mt-8">
        <span className="max-md:hidden">Nothing to bring in? </span>
        <TextLink onClick={onSample} disabled={busy}>
          Start with a sample resume
        </TextLink>
      </p>
    </>
  );
}

export function AiModeStep({
  onSelect,
  onUseAnswers,
}: Readonly<{ onSelect: (mode: "text" | "voice") => void; /** They finished a chat and came back: it can't be reopened, but its answers are kept. */ onUseAnswers?: () => void }>) {
  return (
    <>
      <Choices
        choices={[
          { key: "text", icon: MessageCircle, tone: "soft", title: "Type in chat", text: "Answer by typing. Good for quiet places.", phoneText: "Good for quiet places.", action: "Start the chat", onClick: () => onSelect("text") },
          { key: "voice", icon: Mic, tone: "ai", title: "Talk to Ava", text: "Just speak, like a call with a resume coach.", phoneText: "Speak, like a call with a coach.", action: "Start talking", onClick: () => onSelect("voice") },
        ]}
      />
      {onUseAnswers ? (
        <p className="mt-5 text-center md:mt-8">
          <TextLink onClick={onUseAnswers}>Go on with the answers you gave</TextLink>
        </p>
      ) : null}
    </>
  );
}

/** A pasted profile link becomes just the name in it; anything else stays as typed. */
export function linkedInHandle(value: string): string {
  const name = /linkedin\.com\/(?:[\w-]+\/)*in\/([^/?#\s]+)/i.exec(value)?.[1];
  return name ?? value;
}

/** The name in what's in the box ("asha-rao/", "in/asha-rao"), or null: a company page, or not a profile at all. */
function personalHandle(value: string): string | null {
  if (/linkedin\.com/i.test(value)) return null;
  return /^\/?(?:in\/)?([^/?#\s:]+)\/?(?:[?#].*)?$/i.exec(value.trim())?.[1] ?? null;
}

export function LinkedInStep({ value, onChange, onSubmit }: Readonly<{ value: string; onChange: (value: string) => void; onSubmit: (name: string) => void }>) {
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className={flowColumn}
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.trim()) return;
        const name = personalHandle(value);
        if (!name) {
          setError("That isn't a personal profile link. It looks like linkedin.com/in/your-name.");
          return;
        }
        onSubmit(name);
      }}
    >
      <div className={cn(flowCard, "p-5 md:p-7")}>
        <label htmlFor="linkedin-handle" className="text-[14.5px] font-semibold text-foreground">
          Your LinkedIn link
        </label>
        <div
          className={cn(
            "mt-2.5 flex h-[54px] items-center rounded-xl border-2 bg-background pl-4 focus-within:border-primary",
            error ? "border-destructive/60" : "border-border",
          )}
        >
          <span aria-hidden className="shrink-0 font-[family-name:var(--font-geist-mono)] text-[14px] text-muted-foreground">linkedin.com/in/</span>
          <input
            id="linkedin-handle"
            value={value}
            onChange={(e) => {
              setError(null);
              onChange(linkedInHandle(e.target.value));
            }}
            placeholder="your-name"
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="go"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "linkedin-handle-error" : undefined}
            className="h-full min-w-0 flex-1 rounded-r-xl bg-transparent pr-3 text-[16px] text-foreground outline-none placeholder:text-muted-foreground/60"
          />
        </div>
        {error ? (
          <p id="linkedin-handle-error" role="alert" className="mt-2 text-[13.5px] text-destructive">
            {error}
          </p>
        ) : null}
        <p className="mt-5 text-[13.5px] text-muted-foreground md:hidden">What we bring in</p>
        <ul className="mt-3 flex flex-col gap-3 text-[14px] text-foreground md:mt-5 md:flex-row md:flex-wrap md:gap-x-5 md:gap-y-2">
          {["Jobs and education", "Skills and certificates", "Profile photo"].map((t) => (
            <li key={t} className="flex items-center gap-2">
              <Check className="size-4 text-emerald-500" aria-hidden /> {t}
            </li>
          ))}
        </ul>
        <MainAction type="submit" disabled={!value.trim()} className="md:mt-7">
          Import my profile
        </MainAction>
      </div>
    </form>
  );
}

function FileRow({ name, hint, error = false }: Readonly<{ name: string; hint: string; error?: boolean }>) {
  return (
    <div className="flex items-center gap-4">
      <IconTile icon={error ? AlertCircle : FileText} tone={error ? "error" : "soft"} className="size-[52px]" />
      <div className="min-w-0">
        <p className="truncate text-[16px] font-semibold text-foreground" title={name}>
          {name}
        </p>
        <p className="mt-0.5 text-[13.5px] text-muted-foreground">{hint}</p>
      </div>
    </div>
  );
}

/** They uploaded a CV before (onboarding or a hackathon): offer that one first. */
export function ProfileCvStep({ name, busy, onUse, onChooseAnother }: Readonly<{ name: string; busy: boolean; onUse: () => void; onChooseAnother: () => void }>) {
  return (
    <div className={cn(flowColumn, flowCard, "p-5 md:p-7")}>
      <FileRow name={name} hint="On your profile" />
      <MainAction onClick={onUse} busy={busy} className="md:mt-6">
        {busy ? "Opening it…" : "Use this CV"}
      </MainAction>
      <Button type="button" variant="outline" className={cn(flowSecondaryButton, "mt-5 md:mt-3")} disabled={busy} onClick={onChooseAnother}>
        Choose another PDF
      </Button>
    </div>
  );
}

export function UnreadablePdfStep({
  name,
  hint,
  onChooseAnother,
  onLinkedIn,
  onAi,
}: Readonly<{ name: string; hint: string; onChooseAnother: () => void; /** Missing: not offered (an institute without the AI writer). */ onLinkedIn?: () => void; onAi?: () => void }>) {
  return (
    <div className={cn(flowColumn, flowCard, "p-5 md:p-7")}>
      <FileRow name={name} hint={hint} error />
      <MainAction onClick={onChooseAnother} className="md:mt-6">
        Choose another PDF
      </MainAction>
      {onLinkedIn && onAi ? (
        <div className="mt-5 md:mt-6">
          <p className="text-[14px] text-muted-foreground">Or start another way</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <Button type="button" variant="outline" className={flowSecondaryButton} onClick={onLinkedIn}>
              Import from LinkedIn
            </Button>
            <Button type="button" variant="outline" className={flowSecondaryButton} onClick={onAi}>
              Build it with AI
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const TICK_MS = 350;
/** Matching the design is only a nicety: after this long, go on without it (it lands on the next screen). */
const MATCH_PATIENCE_MS = 5000;

/** Reads the PDF, then moves on by itself. Each tick shows for a moment and never runs ahead of the real work. */
export function ReadingStep({
  fileName,
  fileSize,
  reading,
  sections,
  matching,
  onDone,
}: Readonly<{
  fileName: string;
  fileSize: number;
  /** The text is still being read. */
  reading: boolean;
  /** Sections found in the text, once read. */
  sections: number;
  /** The closest design is still being worked out (null: the design is already fixed). */
  matching: boolean | null;
  onDone: () => void;
}>) {
  const labels = [
    "File opened",
    reading ? "Finding your sections" : sections ? `${sections} ${sections === 1 ? "section" : "sections"} found` : "Text read",
    ...(matching === null ? [] : ["Picking the closest design"]),
  ];
  const [ticked, setTicked] = useState(0);
  const ready = reading ? 1 : matching ? 2 : labels.length;
  useEffect(() => {
    if (ticked >= ready) return;
    const t = window.setTimeout(() => setTicked((n) => n + 1), TICK_MS);
    return () => window.clearTimeout(t);
  }, [ticked, ready]);

  const [waitedLong, setWaitedLong] = useState(false);
  useEffect(() => {
    if (reading) return;
    const t = window.setTimeout(() => setWaitedLong(true), MATCH_PATIENCE_MS);
    return () => window.clearTimeout(t);
  }, [reading]);

  const done = useRef(onDone);
  done.current = onDone;
  const finished = !reading && (ticked >= labels.length || waitedLong);
  useEffect(() => {
    if (!finished) return;
    const t = window.setTimeout(() => done.current(), TICK_MS);
    return () => window.clearTimeout(t);
  }, [finished]);

  return (
    <div className={cn(flowColumn, flowCard, "p-5 md:p-7")}>
      <FileRow name={fileName} hint={fileSize ? `${Math.max(1, Math.round(fileSize / 1024)).toLocaleString()} KB` : "PDF"} />
      <TickList labels={labels} current={ticked} className="mt-6" />
    </div>
  );
}

export function DropOverlay() {
  return (
    <div className="fixed inset-0 z-[60] bg-background/95 p-4">
      <div className="grid h-full place-items-center rounded-[18px] border-2 border-dashed border-primary">
        <div className="text-center">
          <IconTile icon={CloudUpload} className="mx-auto size-14" />
          <p className="mt-5 text-[24px] font-extrabold tracking-[-0.03em] text-foreground">Drop your PDF anywhere</p>
          <p className="mt-2 text-[14.5px] text-muted-foreground">We start reading it straight away.</p>
        </div>
      </div>
    </div>
  );
}
