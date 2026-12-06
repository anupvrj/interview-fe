"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { Lock, Minus, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BlockedState, ErrorState, SectionCard, SelectControl, SkeletonRows, ToggleRow } from "@/components/b2b";
import { SaveBar } from "@/components/b2b/SaveBar";
import { PRODUCT_KEYS, PRODUCT_LABELS, RESUME_FEATURE_LABELS, WINDOW_LABELS, instituteApi, type InstitutePolicyDto, type InstitutionSettings, type InterviewTypeKey, type ResumeFeatureKey } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import { PRESETS, applyPreset, countChanges, matchingPreset, ownLimit, weeklyPerStudent } from "./limits";

const COMMON_TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Asia/Dhaka", "Asia/Kathmandu", "Europe/London", "America/New_York", "UTC"];

function allTimezones(current: string): string[] {
  let list: string[] = [];
  try {
    list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    list = [];
  }
  return [...new Set([current, ...COMMON_TIMEZONES, ...list])];
}

function tzLabel(tz: string): string {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value;
    const name = tz === "Asia/Kolkata" ? "India Standard Time — Kolkata" : tz.replace(/_/g, " ");
    return part ? `(${part.replace("GMT", "GMT")}) ${name}` : name;
  } catch {
    return tz;
  }
}

/** Configuration: self-practice and per-type limits inside the plan, resume builder, student visibility, time zone. */
export function ConfigurationForm({ institutionId, canEdit }: { institutionId: string; canEdit: boolean }) {
  const [data, setData] = useState<InstitutePolicyDto | null>(null);
  const [draft, setDraft] = useState<InstitutionSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const d = await instituteApi.policy(institutionId);
      setData(d);
      setDraft(d.settings);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [institutionId]);
  useEffect(() => {
    void load();
  }, [load]);

  const changes = useMemo(() => (data && draft ? countChanges(data.settings, draft) : 0), [data, draft]);

  if (error) return <SectionCard><ErrorState message={error} onRetry={() => void load()} /></SectionCard>;
  if (!data || !draft) return <SkeletonRows rows={6} />;

  const { contract, effective, usage } = data;
  const set = (patch: Partial<InstitutionSettings>) => setDraft({ ...draft, ...patch });
  const types = effective.catalogue.filter((t) => contract.interviewTypes[t.key]?.enabled);
  const keys = types.map((t) => t.key);
  const limitedKeys = keys.filter((k) => contract.interviewTypes[k]?.selfPractice.window !== "unlimited");
  const preset = matchingPreset(contract, draft, limitedKeys);
  const effect = weeklyPerStudent(contract, draft, keys);
  const setLimit = (k: InterviewTypeKey, v: number | null) => set({ interviewLimits: { ...draft.interviewLimits, [k]: v } });

  const save = async () => {
    setSaving(true);
    try {
      const next = await instituteApi.updateSettings(institutionId, draft);
      setData(next);
      setDraft(next.settings);
      toast.success(next.clamped?.length ? "Saved. Some values were lowered to fit your plan." : "Configuration saved.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const features = (Object.keys(RESUME_FEATURE_LABELS) as ResumeFeatureKey[]).filter((k) => contract.resumeFeatures?.[k]);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (changes) void save();
      }}
      className="space-y-5 lg:space-y-6"
    >
      {!canEdit ? <BlockedState tone="neutral" title="Read only" description="Only the placement head can change the configuration." /> : null}

      <div className="flex flex-col gap-3 rounded-[18px] border border-primary/35 bg-primary/[0.07] px-4 py-4 sm:flex-row sm:items-center sm:px-5">
        <Lock className="size-[18px] shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-foreground">
            Your plan: {contract.seats} student seats{contract.endsAt ? ` · renews ${new Date(contract.endsAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}
          </p>
          <p className="text-[12.5px] text-muted-foreground">“Plan max” numbers are set by InterviewTrix. You can lower them for your students, never raise them.</p>
        </div>
        <Button asChild variant="outline" className="h-10 rounded-xl">
          <Link href={`/dashboard/institute/${institutionId}/billing`}>View plan</Link>
        </Button>
      </div>

      <SectionCard
        title="Self-practice"
        description="When on, students can start practice interviews on their own, within these limits. Interviews you schedule never count against them."
      >
        {!contract.selfPracticeAllowed ? (
          <BlockedState title="Your plan includes scheduled interviews only" who="Contact InterviewTrix if you want students to practise on their own." />
        ) : (
          <div className="space-y-5">
            <div className="rounded-xl border border-border px-4">
              <ToggleRow
                label="Students can start practice interviews"
                description="When off, students only see the interviews you schedule."
                checked={draft.selfPracticeEnabled}
                disabled={!canEdit}
                onChange={(on) => set({ selfPracticeEnabled: on })}
              />
            </div>

            {draft.selfPracticeEnabled ? (
              <>
                {limitedKeys.length ? (
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quick presets">
                    <span className="mr-1 text-[13px] font-medium text-muted-foreground">Quick presets</span>
                    {PRESETS.map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        disabled={!canEdit}
                        aria-pressed={preset === p.key}
                        onClick={() => set({ interviewLimits: { ...draft.interviewLimits, ...applyPreset(contract, limitedKeys, p.share) } })}
                        className={cn(
                          "rounded-xl border px-3.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                          preset === p.key ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/50",
                        )}
                      >
                        <span className={cn("block text-[13.5px] font-semibold", preset === p.key ? "text-primary" : "text-foreground")}>{p.label}</span>
                        <span className="block text-[11.5px] text-muted-foreground">{p.hint}</span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="overflow-hidden rounded-[14px] border border-border">
                  <div className="hidden grid-cols-[56px_minmax(0,1fr)_150px_120px] gap-4 bg-muted/60 px-4 py-2.5 text-[11.5px] font-medium uppercase tracking-wider text-muted-foreground md:grid">
                    <span>On</span>
                    <span>Interview type</span>
                    <span>Your limit</span>
                    <span>Period</span>
                  </div>
                  <ul aria-label="Practice limit per interview type">
                    {types.map((t) => (
                      <LimitRow
                        key={t.key}
                        label={t.label}
                        windowKey={contract.interviewTypes[t.key].selfPractice.window}
                        planLimit={contract.interviewTypes[t.key].selfPractice.limit}
                        value={ownLimit(draft, contract, t.key)}
                        disabled={!canEdit}
                        onChange={(v) => setLimit(t.key, v)}
                      />
                    ))}
                  </ul>
                </div>

                <p className="flex items-start gap-2.5 rounded-xl border border-border bg-background px-3.5 py-3 text-[13px] text-foreground">
                  <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  <span>
                    <span className="font-semibold">What this means:</span> each student can do up to {effect.perWeek} practice interview{effect.perWeek === 1 ? "" : "s"} a week
                    {effect.hasUnlimited ? " (plus unlimited ones where your plan has no limit)" : ""}
                    {usage.students ? `. With ${usage.students.toLocaleString("en-IN")} active students that is at most about ${Math.round(effect.perWeek * usage.students).toLocaleString("en-IN")} a week.` : "."}
                  </span>
                </p>
              </>
            ) : null}
          </div>
        )}
      </SectionCard>

      <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
        <SectionCard title="Resume builder" description="Students build and check resumes inside your workspace. Their personal plan is not affected.">
          {contract.resume.mode === "off" ? (
            <BlockedState title="The resume builder isn't in your plan" who="Contact InterviewTrix to add it." />
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-border px-4">
                <ToggleRow label="Students can build resumes" checked={draft.resumeEnabled} disabled={!canEdit} onChange={(on) => set({ resumeEnabled: on })} />
              </div>
              {draft.resumeEnabled ? (
                <ResumeLimit
                  value={draft.resumeLimit}
                  planUnlimited={contract.resume.mode === "unlimited"}
                  planLimit={contract.resume.limit}
                  disabled={!canEdit}
                  onChange={(v) => set({ resumeLimit: v })}
                />
              ) : null}
              {features.length ? (
                <p className="text-[12.5px] text-muted-foreground">Included in your plan: {features.map((k) => RESUME_FEATURE_LABELS[k]).join(" · ")}</p>
              ) : null}
            </div>
          )}
        </SectionCard>

        <SectionCard title="What students see" description="Hide tools you don't want students to use yet. Only tools in your plan are listed.">
          <div className="divide-y divide-border rounded-xl border border-border px-4">
            {PRODUCT_KEYS.filter((k) => contract.products[k]).map((k) => (
              <ToggleRow
                key={k}
                label={PRODUCT_LABELS[k]}
                checked={!draft.hiddenProducts.includes(k)}
                disabled={!canEdit}
                onChange={(on) => set({ hiddenProducts: on ? draft.hiddenProducts.filter((p) => p !== k) : [...draft.hiddenProducts, k] })}
              />
            ))}
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Time zone" description="Daily, weekly and monthly limits reset at midnight in this time zone. Deadlines and reports use it too.">
        <label className="block max-w-xl text-[13.5px] font-medium text-foreground">
          Time zone
          <SelectControl
            ariaLabel="Time zone"
            disabled={!canEdit}
            value={draft.timezone}
            onChange={(v) => set({ timezone: v })}
            className="mt-1.5"
            options={allTimezones(draft.timezone).map((tz) => ({ value: tz, label: tzLabel(tz) }))}
          />
        </label>
      </SectionCard>

      {canEdit ? (
        <SaveBar
          dirty={changes > 0}
          saving={saving}
          onDiscard={() => setDraft(data.settings)}
          detail={`${changes} setting${changes === 1 ? "" : "s"} edited · students see the change right after you save`}
        />
      ) : null}
    </form>
  );
}

function LimitRow({
  label,
  windowKey,
  planLimit,
  value,
  disabled,
  onChange,
}: {
  label: string;
  windowKey: keyof typeof WINDOW_LABELS;
  planLimit: number | null;
  value: number | null;
  disabled: boolean;
  onChange: (v: number | null) => void;
}) {
  const inputId = useId();
  const unlimited = windowKey === "unlimited";
  const on = unlimited || (value ?? 0) > 0;
  const max = planLimit ?? 9999;
  const clamp = (n: number) => Math.min(max, Math.max(0, Math.floor(Number.isFinite(n) ? n : 0)));
  return (
    <li className={cn("grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 border-t border-border px-4 py-3.5 first:border-t-0 md:grid-cols-[56px_minmax(0,1fr)_150px_120px] md:first:border-t", !on && "opacity-70")}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={`${label}: ${on ? "on" : "off"}`}
        disabled={disabled || unlimited}
        onClick={() => onChange(on ? 0 : planLimit ?? 1)}
        className={cn("relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed", on ? "bg-primary" : "bg-muted-foreground/30")}
      >
        <span className={cn("inline-block size-[18px] rounded-full bg-white shadow transition-transform", on ? "translate-x-[23px]" : "translate-x-[3px]")} />
      </button>
      <div className="min-w-0">
        <label htmlFor={inputId} className="text-[14px] font-semibold text-foreground">{label}</label>
        <p className="text-[12.5px] text-muted-foreground">{unlimited ? "Plan allows unlimited practice" : `Plan allows up to ${planLimit} ${WINDOW_LABELS[windowKey]}`}</p>
      </div>
      {unlimited ? (
        <p className="col-span-2 text-[13px] font-medium text-emerald-700 dark:text-emerald-400 md:col-span-1">No limit</p>
      ) : (
        <div className="col-span-2 flex h-11 items-center rounded-xl border border-input bg-background md:col-span-1">
          <button type="button" aria-label={`Lower ${label} limit`} disabled={disabled || (value ?? 0) <= 0} onClick={() => onChange(clamp((value ?? 0) - 1))} className="grid h-full w-10 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-40">
            <Minus className="size-4" aria-hidden />
          </button>
          <input
            id={inputId}
            type="number"
            inputMode="numeric"
            min={0}
            max={max}
            disabled={disabled}
            value={value ?? 0}
            onChange={(e) => onChange(clamp(Number(e.target.value)))}
            className="h-full w-full min-w-0 bg-transparent text-center font-mono text-[15px] text-foreground [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none"
            aria-describedby={`${inputId}-hint`}
          />
          <button type="button" aria-label={`Raise ${label} limit`} disabled={disabled || (value ?? 0) >= max} onClick={() => onChange(clamp((value ?? 0) + 1))} className="grid h-full w-10 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-40">
            <Plus className="size-4" aria-hidden />
          </button>
        </div>
      )}
      {unlimited ? null : (
        <span id={`${inputId}-hint`} className="col-span-2 w-fit rounded-lg bg-primary/10 px-2.5 py-1 text-[12.5px] font-medium text-primary md:col-span-1" title="The period is set by your plan">
          {WINDOW_LABELS[windowKey]}
        </span>
      )}
    </li>
  );
}

function ResumeLimit({ value, planUnlimited, planLimit, disabled, onChange }: { value: number | null; planUnlimited: boolean; planLimit: number | null; disabled: boolean; onChange: (v: number | null) => void }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[13.5px] font-medium text-foreground">Resumes per student</label>
      <div className="flex items-center gap-3">
        <input
          id={id}
          type="number"
          min={0}
          disabled={disabled || (planUnlimited && value === null)}
          placeholder={planUnlimited ? "No limit" : String(planLimit)}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? null : Math.max(0, Math.floor(Number(e.target.value))))}
          className="h-11 w-full max-w-[200px] rounded-xl border border-input bg-background px-3.5 text-[14px] text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/60 disabled:opacity-60"
          aria-describedby={`${id}-hint`}
        />
        {planUnlimited ? (
          <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <input type="checkbox" className="size-4 accent-[hsl(var(--primary))]" checked={value === null} disabled={disabled} onChange={(e) => onChange(e.target.checked ? null : 5)} />
            No limit
          </label>
        ) : null}
      </div>
      <p id={`${id}-hint`} className="text-[12.5px] text-muted-foreground">
        {planUnlimited ? "Your plan has no limit. Set a number to cap it for your students." : `Your plan allows up to ${planLimit}. Leave empty for the plan maximum.`}
      </p>
    </div>
  );
}
