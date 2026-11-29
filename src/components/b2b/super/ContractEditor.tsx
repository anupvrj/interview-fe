"use client";

import { cn } from "@/lib/utils";
import { Mono } from "@/components/marketing-2026/primitives";
import { FormSection, TextField, ToggleRow, controlClass } from "../form";
import {
  PORTAL_TABS,
  PORTAL_TAB_LABELS,
  PRODUCT_KEYS,
  PRODUCT_LABELS,
  RESUME_FEATURE_LABELS,
  WINDOW_LABELS,
  type InstitutionContract,
  type InterviewTypeCatalogItem,
  type InterviewTypeKey,
  type ResumeFeatureKey,
  type ResumeMode,
  type UsageWindow,
} from "@/lib/b2b/api";
import { STUDENT_MENU_KEYS, STUDENT_MENU_LABELS } from "@/lib/b2b/studentMenu";

export type ContractSection = "capacity" | "products" | "studentMenu" | "interviews" | "resumes" | "portal" | "period";

const numOrNull = (v: string): number | null => (v.trim() === "" ? null : Math.max(0, Math.floor(Number(v))));

/**
 * Edit an institute contract (what InterviewTrix sells to the institute). Used by the onboarding
 * wizard (one section per step) and the institute detail page (all sections). The server validates
 * everything again; this form only helps get it right.
 */
export function ContractEditor({
  value,
  onChange,
  catalogue,
  sections = ["capacity", "products", "studentMenu", "interviews", "resumes", "portal", "period"],
  errors = {},
}: {
  value: InstitutionContract;
  onChange: (next: InstitutionContract) => void;
  catalogue: InterviewTypeCatalogItem[];
  sections?: ContractSection[];
  errors?: Record<string, string>;
}) {
  const set = (patch: Partial<InstitutionContract>) => onChange({ ...value, ...patch });
  const setType = (key: InterviewTypeKey, patch: Partial<InstitutionContract["interviewTypes"][InterviewTypeKey]>) =>
    set({ interviewTypes: { ...value.interviewTypes, [key]: { ...value.interviewTypes[key], ...patch } } });
  const show = (s: ContractSection) => sections.includes(s);
  const interviewProductOn = value.products.ai_interview !== false;

  return (
    <div className="space-y-8">
      {show("capacity") ? (
        <FormSection title="Seats and batches" description="How many students can join, and how many batches can be active at once.">
          <TextField
            label="Student seats"
            type="number"
            min={0}
            required
            value={value.seats}
            onChange={(v) => set({ seats: Math.max(0, Math.floor(Number(v) || 0)) })}
            hint="Pending invitations also hold a seat until they expire."
            error={errors.seats}
          />
          <TextField
            label="Active batches allowed"
            type="number"
            min={1}
            value={value.maxActiveBatches ?? ""}
            onChange={(v) => set({ maxActiveBatches: numOrNull(v) || null })}
            hint="Leave empty for no limit. Archived batches don't count."
            error={errors.maxActiveBatches}
          />
          <TextField
            label="Scheduled interviews per month"
            type="number"
            min={1}
            value={value.maxScheduledPerMonth ?? ""}
            onChange={(v) => set({ maxScheduledPerMonth: numOrNull(v) || null })}
            hint="One per student per schedule. Leave empty for no limit."
            error={errors.maxScheduledPerMonth}
          />
        </FormSection>
      ) : null}

      {show("products") ? (
        <FormSection title="Products for students" description="What students of this institute can use. The institute can hide any of these, but can't turn on what's off here." columns={1}>
          <div className="divide-y divide-border rounded-xl border border-border px-4">
            {PRODUCT_KEYS.map((k) => (
              <ToggleRow
                key={k}
                label={PRODUCT_LABELS[k]}
                checked={value.products[k] !== false}
                onChange={(on) => set({ products: { ...value.products, [k]: on } })}
              />
            ))}
          </div>
        </FormSection>
      ) : null}

      {show("interviews") ? (
        <FormSection
          title="Interview types and practice limits"
          description="Which interview types the institute can schedule, and how often each student may practise on their own."
          columns={1}
        >
          <div className="rounded-xl border border-border px-4">
            <ToggleRow
              label="Students can practise on their own"
              description="When off, students can only take interviews the institute schedules."
              checked={value.selfPracticeAllowed}
              onChange={(on) => set({ selfPracticeAllowed: on })}
            />
          </div>
          <ul className="space-y-2" aria-label="Interview types">
            {catalogue.map((t) => {
              const policy = value.interviewTypes[t.key];
              if (!policy) return null;
              const blockedByProduct =
                (t.kind === "round" || t.kind === "all_round") && !interviewProductOn
                  ? "Turn on AI mock interviews first"
                  : t.kind === "coding" && value.products.coding_practice === false
                    ? "Turn on Coding rounds first"
                    : t.kind === "system_design" && value.products.system_design === false
                      ? "Turn on System design rounds first"
                      : null;
              const disabled = !!blockedByProduct;
              return (
                <li key={t.key} className={cn("rounded-[16px] border border-border p-4", disabled && "opacity-60")}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-foreground">
                        {t.label}
                        {!t.platformAvailable ? (
                          <span className="ml-2 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                            Paused for everyone
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-muted-foreground">{blockedByProduct ?? t.description}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={policy.enabled && !disabled}
                      aria-label={`${t.label} allowed`}
                      disabled={disabled}
                      onClick={() => setType(t.key, { enabled: !policy.enabled })}
                      className={cn(
                        "relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed",
                        policy.enabled && !disabled ? "bg-primary" : "bg-muted-foreground/30",
                      )}
                    >
                      <span className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform", policy.enabled && !disabled ? "translate-x-[22px]" : "translate-x-0.5")} />
                    </button>
                  </div>
                  {policy.enabled && !disabled && value.selfPracticeAllowed ? (
                    <div className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-[minmax(0,1fr)_160px] sm:items-end">
                      <label className="block text-[12.5px] text-muted-foreground">
                        Practice limit per student
                        <select
                          className={cn(controlClass, "mt-1")}
                          value={policy.selfPractice.window}
                          onChange={(e) => {
                            const window = e.target.value as UsageWindow;
                            setType(t.key, { selfPractice: { window, limit: window === "unlimited" ? null : policy.selfPractice.limit ?? 3 } });
                          }}
                        >
                          {(Object.keys(WINDOW_LABELS) as UsageWindow[]).map((w) => (
                            <option key={w} value={w}>
                              {w === "unlimited" ? "No limit" : `Limited ${WINDOW_LABELS[w]}`}
                            </option>
                          ))}
                        </select>
                      </label>
                      {policy.selfPractice.window !== "unlimited" ? (
                        <label className="block text-[12.5px] text-muted-foreground">
                          Interviews
                          <input
                            type="number"
                            min={0}
                            className={cn(controlClass, "mt-1")}
                            value={policy.selfPractice.limit ?? 0}
                            onChange={(e) => setType(t.key, { selfPractice: { window: policy.selfPractice.window, limit: Math.max(0, Math.floor(Number(e.target.value) || 0)) } })}
                            aria-label={`${t.label} practice interviews ${WINDOW_LABELS[policy.selfPractice.window]}`}
                          />
                        </label>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </FormSection>
      ) : null}

      {show("resumes") ? (
        <FormSection title="Resume builder" description="How many resumes each student can create in the institute workspace (their personal account is not affected)." columns={1}>
          <div role="radiogroup" aria-label="Resume allowance" className="grid gap-2 sm:grid-cols-3">
            {(
              [
                ["off", "Off", "Students can't build resumes here"],
                ["unlimited", "Unlimited", "No limit per student"],
                ["limit", "Limited", "Set a number per student"],
              ] as [ResumeMode, string, string][]
            ).map(([mode, label, hint]) => {
              const on = value.resume.mode === mode;
              const disabled = mode !== "off" && value.products.resume_builder === false;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={disabled}
                  onClick={() => set({ resume: { mode, limit: mode === "limit" ? value.resume.limit ?? 3 : null } })}
                  className={cn(
                    "rounded-[14px] border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                    on ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "border-border hover:border-primary/50",
                  )}
                >
                  <span className="block text-[14px] font-semibold text-foreground">{label}</span>
                  <span className="mt-0.5 block text-[12px] text-muted-foreground">{hint}</span>
                </button>
              );
            })}
          </div>
          {value.resume.mode === "limit" ? (
            <div className="max-w-xs">
              <TextField
                label="Resumes per student"
                type="number"
                min={1}
                required
                value={value.resume.limit ?? ""}
                onChange={(v) => set({ resume: { mode: "limit", limit: Math.max(1, Math.floor(Number(v) || 1)) } })}
                error={errors["resume.limit"]}
              />
            </div>
          ) : null}
          {value.resume.mode !== "off" ? (
            <div className="divide-y divide-border rounded-xl border border-border px-4">
              {(Object.keys(RESUME_FEATURE_LABELS) as ResumeFeatureKey[]).map((k) => (
                <ToggleRow key={k} label={RESUME_FEATURE_LABELS[k]} checked={value.resumeFeatures[k]} onChange={(on) => set({ resumeFeatures: { ...value.resumeFeatures, [k]: on } })} />
              ))}
            </div>
          ) : null}
        </FormSection>
      ) : null}

      {show("studentMenu") ? (
        <FormSection
          title="Personal-account items for students"
          description="Extras from the personal account. Off by default: most institutes don't want students to see them in the institute workspace. Students who also have a personal account still have them there."
          columns={1}
        >
          <div className="grid gap-x-6 rounded-xl border border-border px-4 sm:grid-cols-2">
            {STUDENT_MENU_KEYS.map((k) => (
              <ToggleRow
                key={k}
                label={STUDENT_MENU_LABELS[k]}
                checked={value.studentMenu?.[k] === true}
                onChange={(on) => set({ studentMenu: { ...value.studentMenu, [k]: on } })}
              />
            ))}
          </div>
        </FormSection>
      ) : null}

      {show("portal") ? (
        <FormSection title="Portal pages for the institute" description="Which pages the institute's staff see. Overview and Settings are always on." columns={1}>
          <div className="grid gap-x-6 rounded-xl border border-border px-4 sm:grid-cols-2">
            {PORTAL_TABS.map((t) => (
              <ToggleRow
                key={t}
                label={PORTAL_TAB_LABELS[t]}
                checked={value.portalTabs[t] !== false}
                disabled={t === "overview" || t === "settings"}
                onChange={(on) => set({ portalTabs: { ...value.portalTabs, [t]: on } })}
              />
            ))}
          </div>
        </FormSection>
      ) : null}

      {show("period") ? (
        <FormSection title="Contract period" description="For your records and renewal reminders. Leave empty if open-ended.">
          <TextField label="Starts" type="date" value={value.startsAt ? value.startsAt.slice(0, 10) : ""} onChange={(v) => set({ startsAt: v || null })} />
          <TextField label="Ends" type="date" value={value.endsAt ? value.endsAt.slice(0, 10) : ""} onChange={(v) => set({ endsAt: v || null })} error={errors.endsAt} />
        </FormSection>
      ) : null}
    </div>
  );
}

/** One-line summary of a contract for tables and the review step. */
export function contractSummary(c: InstitutionContract, catalogue: InterviewTypeCatalogItem[]): { label: string; value: string }[] {
  const types = catalogue.filter((t) => c.interviewTypes[t.key]?.enabled).map((t) => t.label);
  const practice = !c.selfPracticeAllowed
    ? "Scheduled interviews only"
    : catalogue
        .filter((t) => c.interviewTypes[t.key]?.enabled)
        .map((t) => {
          const p = c.interviewTypes[t.key].selfPractice;
          return `${t.label}: ${p.window === "unlimited" ? "no limit" : `${p.limit} ${WINDOW_LABELS[p.window]}`}`;
        })
        .join(" · ");
  return [
    { label: "Seats", value: String(c.seats) },
    { label: "Active batches", value: c.maxActiveBatches == null ? "No limit" : String(c.maxActiveBatches) },
    { label: "Products", value: PRODUCT_KEYS.filter((k) => c.products[k]).map((k) => PRODUCT_LABELS[k]).join(", ") || "None" },
    {
      label: "Personal-account items",
      value: STUDENT_MENU_KEYS.filter((k) => c.studentMenu?.[k]).map((k) => STUDENT_MENU_LABELS[k]).join(", ") || "All hidden",
    },
    { label: "Interview types", value: types.join(", ") || "None" },
    { label: "Practice", value: practice || "—" },
    { label: "Resumes", value: c.resume.mode === "off" ? "Off" : c.resume.mode === "unlimited" ? "Unlimited" : `${c.resume.limit} per student` },
  ];
}

export function SummaryList({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="divide-y divide-border rounded-xl border border-border">
      {items.map((i) => (
        <div key={i.label} className="grid gap-1 px-4 py-3 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4">
          <dt>
            <Mono className="text-[11px] uppercase tracking-wider text-muted-foreground">{i.label}</Mono>
          </dt>
          <dd className="min-w-0 break-words text-[13.5px] text-foreground">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
