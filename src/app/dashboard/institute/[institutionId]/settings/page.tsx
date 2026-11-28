"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { B2BPage, BlockedState, DataTable, EmptyState, ErrorState, FormActions, FormSection, PageHero, SectionCard, SkeletonRows, ToggleRow, controlClass, type Column } from "@/components/b2b";
import { AcademicStructure } from "@/components/b2b/AcademicStructure";
import { STAFF_ROLE_LABEL, StaffManager } from "@/components/b2b/StaffManager";
import { instituteCaps } from "@/lib/b2b/caps";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { instituteApi, PRODUCT_KEYS, PRODUCT_LABELS, WINDOW_LABELS, type AuditEventDto, type InstitutePolicyDto, type InstitutionSettings } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "practice", label: "Practice rules" },
  { key: "academic", label: "Academic structure" },
  { key: "team", label: "Team" },
  { key: "activity", label: "Activity" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York", "UTC"];

const ACTION_TEXT: Record<string, string> = {
  "institution.created": "Institute set up by InterviewTrix",
  "institution.profile_updated": "Institute profile updated",
  "institution.contract_updated": "Plan changed by InterviewTrix",
  "institution.settings_updated": "Practice rules changed",
  "institution.go_live": "Went live",
  "institution.mark_demo": "Moved to setup",
  "institution.suspend": "Access suspended",
  "institution.reactivate": "Access restored",
  "academic_config.update": "Academic structure changed",
  "batch.create": "Batch created",
  "batch.update": "Batch edited",
  "batch.archive": "Batch archived",
  "batch.restore": "Batch restored",
  "batch.members_add": "Students added to a batch",
  "batch.members_remove": "Student removed from a batch",
  "student.suspend": "Student suspended",
  "student.restore": "Student restored",
  "student.remove": "Student removed from the institute",
  "student.batches": "Student's batches changed",
  "student.import": "Students imported from CSV",
  "export.batches": "Batches exported (CSV)",
  "export.students": "Students exported (CSV)",
  "export.batch_roster": "Batch roster exported (CSV)",
};

/** Institute settings: practice rules within the plan, team, and activity log. */
export default function InstituteSettingsPage() {
  const { institutionId } = useParams() as { institutionId: string };
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const profile = useActiveRole()?.profile;
  const isHead = profile?.accessRole === "institution_admin" || profile?.accessRole === "super_admin";
  const tab = (TABS.find((t) => t.key === search.get("tab"))?.key ?? "practice") as TabKey;
  const setTab = (t: TabKey) => router.replace(t === "practice" ? pathname : `${pathname}?tab=${t}`, { scroll: false });

  return (
    <B2BPage>
      <PageHero eyebrow="Settings" title="Institute" accent="settings" description="Decide how students practise, manage your team, and see what changed." />
      <div role="tablist" aria-label="Settings sections" className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-background p-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn("h-10 shrink-0 rounded-lg px-4 text-[13.5px] font-medium transition-colors", tab === t.key ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground")}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === "practice" ? <PracticeRules institutionId={institutionId} canEdit={isHead} /> : null}
        {tab === "academic" ? <AcademicStructure institutionId={institutionId} canEdit={instituteCaps(profile).manageBatches} /> : null}
        {tab === "team" ? (
          isHead ? <StaffManager institutionId={institutionId} /> : <BlockedState title="Only the placement head manages the team" who="Ask your placement head to add or remove staff." />
        ) : null}
        {tab === "activity" ? <Activity institutionId={institutionId} /> : null}
      </div>
    </B2BPage>
  );
}

function PracticeRules({ institutionId, canEdit }: { institutionId: string; canEdit: boolean }) {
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

  const dirty = useMemo(() => !!data && !!draft && JSON.stringify(draft) !== JSON.stringify(data.settings), [data, draft]);

  if (error) return <SectionCard><ErrorState message={error} onRetry={() => void load()} /></SectionCard>;
  if (!data || !draft) return <SkeletonRows rows={6} />;

  const { contract, effective } = data;
  const set = (patch: Partial<InstitutionSettings>) => setDraft({ ...draft, ...patch });
  const enabledTypes = effective.catalogue.filter((t) => contract.interviewTypes[t.key]?.enabled);

  const save = async () => {
    setSaving(true);
    try {
      const next = await instituteApi.updateSettings(institutionId, draft);
      setData(next);
      setDraft(next.settings);
      toast.success(next.clamped?.length ? "Saved. Some values were lowered to fit your plan." : "Practice rules saved.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-5"
    >
      {!canEdit ? <BlockedState tone="neutral" title="Read only" description="Only the placement head can change these rules." /> : null}

      <SectionCard title="Practising on their own" description="Scheduled interviews are always available. This decides whether students can also start practice interviews themselves.">
        {!contract.selfPracticeAllowed ? (
          <BlockedState title="Your plan includes scheduled interviews only" who="Contact InterviewTrix if you want students to practise on their own." />
        ) : (
          <div className="space-y-4">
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
              <ul className="space-y-2" aria-label="Practice limit per interview type">
                {enabledTypes.map((t) => {
                  const cap = contract.interviewTypes[t.key].selfPractice;
                  const own = draft.interviewLimits[t.key];
                  const capText = cap.window === "unlimited" ? "No limit in your plan" : `Plan allows up to ${cap.limit} ${WINDOW_LABELS[cap.window]}`;
                  return (
                    <li key={t.key} className="grid gap-2 rounded-[14px] border border-border p-3 sm:grid-cols-[minmax(0,1fr)_200px] sm:items-center">
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-foreground">{t.label}</p>
                        <p className="text-[12px] text-muted-foreground">{capText}</p>
                      </div>
                      {cap.window === "unlimited" ? (
                        <p className="text-[13px] text-muted-foreground sm:text-right">No limit</p>
                      ) : (
                        <label className="block text-[12px] text-muted-foreground">
                          Your limit ({WINDOW_LABELS[cap.window]})
                          <input
                            type="number"
                            min={0}
                            max={cap.limit ?? undefined}
                            disabled={!canEdit}
                            value={own ?? cap.limit ?? 0}
                            onChange={(e) => {
                              const v = Math.max(0, Math.floor(Number(e.target.value) || 0));
                              set({ interviewLimits: { ...draft.interviewLimits, [t.key]: v } });
                            }}
                            className={cn(controlClass, "mt-1")}
                            aria-label={`${t.label} practice limit ${WINDOW_LABELS[cap.window]}`}
                          />
                        </label>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Resume builder" description="Applies in your institute's workspace. Students' personal accounts aren't affected.">
        {contract.resume.mode === "off" ? (
          <BlockedState title="The resume builder isn't in your plan" who="Contact InterviewTrix to add it." />
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-border px-4">
              <ToggleRow label="Students can build resumes" checked={draft.resumeEnabled} disabled={!canEdit} onChange={(on) => set({ resumeEnabled: on })} />
            </div>
            {draft.resumeEnabled ? (
              <FormSection>
                <label className="block text-[13px] font-medium text-foreground">
                  Resumes per student
                  <input
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    placeholder={contract.resume.mode === "unlimited" ? "No limit" : String(contract.resume.limit)}
                    value={draft.resumeLimit ?? ""}
                    onChange={(e) => set({ resumeLimit: e.target.value === "" ? null : Math.max(0, Math.floor(Number(e.target.value))) })}
                    className={cn(controlClass, "mt-1.5")}
                  />
                  <span className="mt-1 block text-[12px] font-normal text-muted-foreground">
                    {contract.resume.mode === "unlimited" ? "Leave empty for no limit." : `Your plan allows up to ${contract.resume.limit}.`}
                  </span>
                </label>
              </FormSection>
            ) : null}
          </div>
        )}
      </SectionCard>

      <SectionCard title="What students can see" description="Hide a product from your students without changing your plan.">
        <div className="grid gap-x-6 rounded-xl border border-border px-4 sm:grid-cols-2">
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

      <SectionCard title="Time zone" description="Used for practice limits (they reset at midnight), deadlines and reports.">
        <label className="block max-w-sm text-[13px] font-medium text-foreground">
          Time zone
          <select disabled={!canEdit} value={draft.timezone} onChange={(e) => set({ timezone: e.target.value })} className={cn(controlClass, "mt-1.5")}>
            {[...new Set([draft.timezone, ...TIMEZONES])].map((tz) => (
              <option key={tz} value={tz}>
                {tz === "Asia/Kolkata" ? "India (IST)" : tz}
              </option>
            ))}
          </select>
        </label>
      </SectionCard>

      {canEdit ? (
        <FormActions className="sticky bottom-0 rounded-b-[18px] bg-background/95 pb-2 backdrop-blur">
          <Button type="button" variant="outline" className="h-11 rounded-xl" disabled={!dirty || saving} onClick={() => setDraft(data.settings)}>
            Discard changes
          </Button>
          <Button type="submit" className="h-11 rounded-xl px-5" disabled={!dirty || saving}>
            {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Save className="mr-2 size-4" aria-hidden />} Save rules
          </Button>
        </FormActions>
      ) : null}
    </form>
  );
}

function Activity({ institutionId }: { institutionId: string }) {
  const [rows, setRows] = useState<AuditEventDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await instituteApi.audit(institutionId));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [institutionId]);
  useEffect(() => {
    void load();
  }, [load]);
  const columns: Column<AuditEventDto>[] = [
    { key: "when", header: "When", cell: (r) => <span className="whitespace-nowrap">{new Date(r.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span> },
    { key: "action", header: "What happened", cell: (r) => <span className="font-medium">{ACTION_TEXT[r.action] ?? r.action}</span> },
    { key: "by", header: "By", cell: (r) => (r.actorRole === "super_admin" ? "InterviewTrix" : STAFF_ROLE_LABEL[r.actorRole] ?? r.actorRole) },
    { key: "note", header: "Note", cell: (r) => <span className="text-muted-foreground">{r.note || "—"}</span> },
  ];
  return (
    <SectionCard title="Activity" description="Changes to your institute, newest first. Only the placement head can see this.">
      <DataTable rows={rows} columns={columns} rowKey={(r) => r._id} loading={loading} error={error} onRetry={() => void load()} caption="Institute activity" empty={<EmptyState title="No activity yet" />} />
    </SectionCard>
  );
}
