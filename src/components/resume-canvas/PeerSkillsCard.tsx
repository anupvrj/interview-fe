"use client";

import { useState } from "react";
import { EyeOff, Loader2, Plus, RefreshCw } from "lucide-react";
import { OverflowMenu } from "@/components/ui/overflow-menu";
import { Chip } from "@/components/ui/chip";
import { BetaBadge } from "@/components/ui/beta-badge";

export type PeerSkill = { name: string; type?: "technical" | "soft" };

/**
 * Inside the ATS panel: skills recruiters for this role usually look for that aren't on the
 * resume yet, as the AI judged them for this role (technical skills first, then the ways of
 * working the role calls for). Only the person knows which they have, so they tick them;
 * nothing is added for them. If the AI couldn't work them out, it says so and offers a re-run.
 */
export function PeerSkillsCard({
  skills,
  role,
  unavailable,
  rerunning,
  onRerun,
  onAdd,
  onDismiss,
  beta = false,
}: {
  skills: PeerSkill[];
  /** Super Admin marked this card Beta. */
  beta?: boolean;
  role?: string;
  /** The AI check didn't return skills for this role (or the report predates it). */
  unavailable?: boolean;
  rerunning?: boolean;
  onRerun?: () => void;
  onAdd: (skills: string[]) => void;
  onDismiss: () => void;
}) {
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const chosen = skills.filter((s) => picked[s.name]).map((s) => s.name);
  if (!unavailable && !skills.length) return null;

  const heading = (
    <div className="flex items-start gap-2">
      <p className="min-w-0 flex-1 text-[13px] font-semibold text-foreground">
        Skills recruiters want{role ? ` for ${role}` : ""}
        {beta ? <BetaBadge className="ml-1.5 align-middle" /> : null}
        {!unavailable ? (
          <span className="mt-0.5 block text-[11.5px] font-normal text-muted-foreground">Pick the ones you really have. We&apos;ll add them to your Skills.</span>
        ) : null}
      </p>
      <OverflowMenu label="More for these skills" className="-my-1 -mr-1" groups={[[{ label: "Not for me", icon: <EyeOff />, onSelect: onDismiss }]]} />
    </div>
  );

  if (unavailable) {
    return (
      <div data-testid="peer-skills-card" className="rounded-xl border border-border bg-card p-3">
        {heading}
        <p role="status" className="mt-1.5 text-[12px] text-muted-foreground">
          We couldn&apos;t load these skills right now. Click the button below to try again.
        </p>
        {onRerun ? (
          <button
            type="button"
            disabled={rerunning}
            onClick={onRerun}
            className="mt-2.5 inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-2.5 text-[12px] font-semibold text-white hover:bg-primary/90 disabled:opacity-60"
          >
            {rerunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {rerunning ? "Checking again…" : "Try again"}
          </button>
        ) : null}
      </div>
    );
  }

  const technical = skills.filter((s) => s.type !== "soft");
  const soft = skills.filter((s) => s.type === "soft");
  const group = (label: string, list: PeerSkill[]) =>
    list.length ? (
      <div className="mt-2">
        {technical.length && soft.length ? <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p> : null}
        <div className="flex flex-wrap gap-1.5" data-testid="peer-skills">
          {list.map((s) => (
            <Chip key={s.name} selected={!!picked[s.name]} onClick={() => setPicked((p) => ({ ...p, [s.name]: !p[s.name] }))}>
              {s.name}
            </Chip>
          ))}
        </div>
      </div>
    ) : null;

  return (
    <div data-testid="peer-skills-card" className="rounded-xl border border-border bg-card p-3">
      {heading}
      {group("Technical skills", technical)}
      {group("Soft skills", soft)}
      <button
        type="button"
        disabled={!chosen.length}
        onClick={() => onAdd(chosen)}
        className="mt-2.5 inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2.5 text-[12px] font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
      >
        <Plus className="h-3.5 w-3.5" /> {chosen.length ? `Add ${chosen.length} to Skills` : "Pick skills to add"}
      </button>
    </div>
  );
}
