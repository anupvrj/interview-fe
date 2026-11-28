"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ExternalLink, Loader2, Pause, Play, RotateCcw, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminApi } from "@/lib/api";
import {
  B2BPage,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  FormActions,
  FormSection,
  PageHero,
  SectionCard,
  SelectField,
  SkeletonRows,
  StatusBadge,
  TextAreaField,
  TextField,
  ToggleRow,
  controlClass,
  type Column,
} from "@/components/b2b";
import { ContractEditor, SummaryList, contractSummary } from "@/components/b2b/super/ContractEditor";
import { STAFF_ROLE_LABEL as ROLE_LABEL, StaffManager } from "@/components/b2b/StaffManager";
import { InstitutionIntegrityFields, integrityFromInstitution } from "@/components/super-admin/InstitutionIntegrityFields";
import type { IntegritySettings } from "@/lib/integrity/settings";
import { superAdminB2BApi, type AuditEventDto, type InstitutionContract, type InstitutionDto, type LifecycleAction, type ProfileInput } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "contract", label: "Contract" },
  { key: "profile", label: "Profile" },
  { key: "admins", label: "Admins" },
  { key: "integrity", label: "Integrity" },
  { key: "activity", label: "Activity" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const ACTION_TEXT: Record<string, string> = {
  "institution.created": "Institute created",
  "institution.profile_updated": "Profile updated",
  "institution.contract_updated": "Contract changed",
  "institution.settings_updated": "Institute settings changed",
  "institution.go_live": "Went live",
  "institution.mark_demo": "Moved back to setup",
  "institution.suspend": "Suspended",
  "institution.reactivate": "Reactivated",
  "institution.archive": "Archived",
};

export default function SuperAdminInstitutionPage() {
  const { institutionId } = useParams() as { institutionId: string };
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = (TABS.find((t) => t.key === search.get("tab"))?.key ?? "overview") as TabKey;
  const setTab = (t: TabKey) => router.replace(t === "overview" ? pathname : `${pathname}?tab=${t}`, { scroll: false });

  const [inst, setInst] = useState<InstitutionDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [catalogue, setCatalogue] = useState<Awaited<ReturnType<typeof superAdminB2BApi.catalogue>>>([]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [i, c] = await Promise.all([superAdminB2BApi.get(institutionId), superAdminB2BApi.catalogue()]);
      setInst(i);
      setCatalogue(c);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [institutionId]);
  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <B2BPage breadcrumb={[{ label: "Institutes", href: "/super-admin/institutions" }, { label: "Institute" }]}>
        <SectionCard>
          <ErrorState message={error} onRetry={() => void load()} />
        </SectionCard>
      </B2BPage>
    );
  }
  if (!inst) {
    return (
      <B2BPage>
        <SkeletonRows rows={6} />
      </B2BPage>
    );
  }

  const usage = inst.usage;
  const statusBadge =
    inst.accountStatus !== "active" ? <StatusBadge status={inst.accountStatus} /> : <StatusBadge status={inst.mode === "live" ? "live" : "demo"} label={inst.mode === "live" ? "Live" : "In setup"} />;

  return (
    <B2BPage breadcrumb={[{ label: "Institutes", href: "/super-admin/institutions" }, { label: inst.name }]}>
      <PageHero
        eyebrow="Institute"
        title={inst.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {statusBadge}
            <span>{[inst.profile.city, inst.profile.state].filter(Boolean).join(", ") || inst.domain || inst.slug}</span>
          </span>
        }
        actions={
          <Button asChild variant="outline" className="h-11 rounded-xl">
            <Link href={`/dashboard/institute/${inst.id}`}>
              <ExternalLink className="mr-2 size-4" aria-hidden /> Open institute portal
            </Link>
          </Button>
        }
        kpis={[
          { label: "Students", value: `${usage?.students ?? 0}`, hint: `of ${inst.contract.seats} seats` },
          { label: "Pending invites", value: `${usage?.invitedStudents ?? 0}`, hint: "Hold a seat" },
          { label: "Active batches", value: `${usage?.activeBatches ?? 0}`, hint: inst.contract.maxActiveBatches == null ? "No limit" : `of ${inst.contract.maxActiveBatches}` },
          { label: "Staff", value: `${usage?.staff ?? 0}`, hint: "Admins and coordinators" },
        ]}
      />

      {inst.accountStatus === "suspended" && inst.suspension?.reason ? (
        <div role="status" className="flex gap-3 rounded-[18px] border border-red-300/60 bg-red-50/60 p-4 text-[13.5px] dark:border-red-500/30 dark:bg-red-500/5">
          <Pause className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden />
          <p>
            <span className="font-semibold text-foreground">Suspended.</span> <span className="text-muted-foreground">{inst.suspension.reason}</span>
          </p>
        </div>
      ) : null}
      {inst.warnings?.length ? (
        <div role="status" className="space-y-1 rounded-[18px] border border-amber-300/60 bg-amber-50/60 p-4 text-[13.5px] dark:border-amber-500/30 dark:bg-amber-500/5">
          {inst.warnings.map((w) => (
            <p key={w} className="flex gap-2 text-foreground">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden /> {w}
            </p>
          ))}
        </div>
      ) : null}

      <div role="tablist" aria-label="Institute sections" className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-background p-1">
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
        {tab === "overview" ? <OverviewTab inst={inst} catalogue={catalogue} onChanged={setInst} /> : null}
        {tab === "contract" ? <ContractTab inst={inst} catalogue={catalogue} onChanged={setInst} /> : null}
        {tab === "profile" ? <ProfileTab inst={inst} onChanged={setInst} /> : null}
        {tab === "admins" ? <StaffManager institutionId={inst.id} /> : null}
        {tab === "integrity" ? <IntegrityTab inst={inst} onSaved={() => void load()} /> : null}
        {tab === "activity" ? <ActivityTab institutionId={inst.id} /> : null}
      </div>
    </B2BPage>
  );
}

function OverviewTab({ inst, catalogue, onChanged }: { inst: InstitutionDto; catalogue: Awaited<ReturnType<typeof superAdminB2BApi.catalogue>>; onChanged: (i: InstitutionDto) => void }) {
  const [dialog, setDialog] = useState<LifecycleAction | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<LifecycleAction | null>(null);

  const run = async (action: LifecycleAction, why?: string) => {
    setBusy(action);
    try {
      onChanged(await superAdminB2BApi.lifecycle(inst.id, action, why));
      toast.success(
        { go_live: "The institute is live.", mark_demo: "Moved back to setup.", suspend: "Access suspended.", reactivate: "Access restored.", archive: "Institute archived." }[action],
      );
    } catch (e) {
      toast.error((e as Error).message);
      throw e;
    } finally {
      setBusy(null);
    }
  };

  const active = inst.accountStatus === "active";
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <SectionCard eyebrow="What they bought" title="Contract summary">
        <SummaryList items={contractSummary(inst.contract, catalogue)} />
      </SectionCard>
      <SectionCard eyebrow="Status" title="Access">
        <div className="space-y-3 text-[13.5px]">
          <p className="text-muted-foreground">
            {!active
              ? inst.accountStatus === "suspended"
                ? "Staff and students can't use the institute workspace. Their data is kept."
                : "Archived: no access. Data is kept for records."
              : inst.mode === "live"
                ? `Live since ${inst.liveAt ? new Date(inst.liveAt).toLocaleDateString("en-IN") : "—"}.`
                : "In setup: admins can prepare batches and settings; students can't start yet."}
          </p>
          <div className="grid gap-2">
            {active && inst.mode !== "live" ? (
              <Button className="h-11 rounded-xl" disabled={!!busy} onClick={() => void run("go_live").catch(() => {})}>
                {busy === "go_live" ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Play className="mr-2 size-4" aria-hidden />} Go live
              </Button>
            ) : null}
            {active && inst.mode === "live" ? (
              <Button variant="outline" className="h-11 rounded-xl" disabled={!!busy} onClick={() => void run("mark_demo").catch(() => {})}>
                <RotateCcw className="mr-2 size-4" aria-hidden /> Move back to setup
              </Button>
            ) : null}
            {active ? (
              <Button variant="outline" className="h-11 rounded-xl text-red-600 hover:text-red-700" onClick={() => setDialog("suspend")}>
                <Pause className="mr-2 size-4" aria-hidden /> Suspend access
              </Button>
            ) : (
              <Button className="h-11 rounded-xl" disabled={!!busy} onClick={() => void run("reactivate").catch(() => {})}>
                <Play className="mr-2 size-4" aria-hidden /> Reactivate
              </Button>
            )}
            {inst.accountStatus !== "archived" ? (
              <Button variant="ghost" className="h-11 rounded-xl text-muted-foreground" onClick={() => setDialog("archive")}>
                <Trash2 className="mr-2 size-4" aria-hidden /> Archive institute
              </Button>
            ) : null}
          </div>
        </div>
      </SectionCard>

      <ConfirmDialog
        open={dialog === "suspend" || dialog === "archive"}
        onOpenChange={(o) => {
          if (!o) {
            setDialog(null);
            setReason("");
          }
        }}
        title={dialog === "archive" ? `Archive ${inst.name}?` : `Suspend ${inst.name}?`}
        destructive
        confirmText={dialog === "archive" ? inst.slug : undefined}
        confirmLabel={dialog === "archive" ? "Archive" : "Suspend"}
        description={
          <div className="space-y-3">
            <p>
              {dialog === "archive"
                ? "Nobody at this institute will be able to sign in to its workspace. All data is kept for records."
                : "Staff and students lose access to the institute workspace until you reactivate it. Nothing is deleted."}
            </p>
            <label className="block text-[13px] text-foreground">
              Reason (shown to the institute)
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={cn(controlClass, "mt-1.5 h-auto py-2")} />
            </label>
          </div>
        }
        onConfirm={async () => {
          if (!reason.trim()) {
            toast.error("Give a reason first.");
            throw new Error("reason required");
          }
          await run(dialog as LifecycleAction, reason.trim());
          setReason("");
        }}
      />
    </div>
  );
}

function ContractTab({ inst, catalogue, onChanged }: { inst: InstitutionDto; catalogue: Awaited<ReturnType<typeof superAdminB2BApi.catalogue>>; onChanged: (i: InstitutionDto) => void }) {
  const [draft, setDraft] = useState<InstitutionContract>(inst.contract);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(inst.contract), [draft, inst.contract]);
  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      const next = await superAdminB2BApi.updateContract(inst.id, draft);
      onChanged(next);
      setDraft(next.contract);
      toast.success(next.warnings?.length ? "Saved. Some limits are below current use — see the notes at the top." : "Contract saved.");
    } catch (e) {
      const err = e as { message: string; field?: string };
      if (err.field) setErrors({ [err.field]: err.message });
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <SectionCard title="Contract" description="Changes apply straight away. Lowering a limit never removes students, batches or results.">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="space-y-6"
      >
        <ContractEditor value={draft} onChange={setDraft} catalogue={catalogue} errors={errors} />
        <FormActions className="sticky bottom-0 -mx-5 bg-card/95 px-5 pb-1 backdrop-blur md:-mx-6 md:px-6">
          <Button type="button" variant="outline" className="h-11 rounded-xl" disabled={!dirty || saving} onClick={() => setDraft(inst.contract)}>
            Discard changes
          </Button>
          <Button type="submit" className="h-11 rounded-xl px-5" disabled={!dirty || saving}>
            {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Save className="mr-2 size-4" aria-hidden />} Save contract
          </Button>
        </FormActions>
      </form>
    </SectionCard>
  );
}

function ProfileTab({ inst, onChanged }: { inst: InstitutionDto; onChanged: (i: InstitutionDto) => void }) {
  const initial: ProfileInput = useMemo(
    () => ({ name: inst.name, slug: inst.slug, domain: inst.domain ?? "", contactEmail: inst.contactEmail ?? "", ...inst.profile, primaryContact: { ...(inst.profile.primaryContact ?? {}) } }),
    [inst],
  );
  const [p, setP] = useState<ProfileInput>(initial);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<ProfileInput>) => setP((cur) => ({ ...cur, ...patch }));
  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      onChanged(await superAdminB2BApi.updateProfile(inst.id, { ...p, domain: p.domain || null, contactEmail: p.contactEmail || null }));
      toast.success("Profile saved.");
    } catch (e) {
      const err = e as { message: string; field?: string };
      if (err.field) setErrors({ [err.field]: err.message });
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <SectionCard title="Institute profile">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="space-y-6"
      >
        <FormSection title="Details">
          <TextField label="Institute name" required value={p.name ?? ""} onChange={(v) => set({ name: v })} error={errors.name} span={2} />
          <TextField label="Short web name" required value={p.slug ?? ""} onChange={(v) => set({ slug: v })} error={errors.slug} />
          <TextField label="Email domain" value={p.domain ?? ""} onChange={(v) => set({ domain: v })} error={errors.domain} />
          <TextField label="Website" type="url" value={p.website ?? ""} onChange={(v) => set({ website: v })} />
          <TextField label="City" value={p.city ?? ""} onChange={(v) => set({ city: v })} />
          <TextField label="State" value={p.state ?? ""} onChange={(v) => set({ state: v })} />
        </FormSection>
        <FormSection title="Placement office contact">
          <TextField label="Name" value={p.primaryContact?.name ?? ""} onChange={(v) => set({ primaryContact: { ...p.primaryContact, name: v } })} />
          <TextField label="Email" type="email" value={p.primaryContact?.email ?? ""} onChange={(v) => set({ primaryContact: { ...p.primaryContact, email: v } })} error={errors["primaryContact.email"]} />
          <TextField label="Phone" type="tel" value={p.primaryContact?.phone ?? ""} onChange={(v) => set({ primaryContact: { ...p.primaryContact, phone: v } })} />
          <TextField label="General contact email" type="email" value={p.contactEmail ?? ""} onChange={(v) => set({ contactEmail: v })} error={errors.contactEmail} />
          <TextAreaField label="Internal notes" value={p.notes ?? ""} onChange={(v) => set({ notes: v })} hint="Only InterviewTrix staff see these." />
        </FormSection>
        <FormActions>
          <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => setP(initial)} disabled={saving}>
            Discard changes
          </Button>
          <Button type="submit" className="h-11 rounded-xl px-5" disabled={saving}>
            {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Save className="mr-2 size-4" aria-hidden />} Save profile
          </Button>
        </FormActions>
      </form>
    </SectionCard>
  );
}

/** Interview integrity and identity checks for this institute (existing settings, kept from the old page). */
function IntegrityTab({ inst, onSaved }: { inst: InstitutionDto; onSaved: () => void }) {
  const [biometric, setBiometric] = useState(Boolean(inst.platformFlags?.biometricVerification));
  const [integrity, setIntegrity] = useState<IntegritySettings>(integrityFromInstitution(inst.platformFlags?.integrity as never));
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      // Only integrity fields: products come from the contract and must not be sent here.
      await adminApi.updateInstitution(inst.id, { platformFlags: { biometricVerification: biometric, integrity } });
      toast.success("Integrity settings saved.");
      onSaved();
    } catch {
      toast.error("Couldn't save the integrity settings.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <SectionCard title="Integrity and identity" description="Proctoring checks during interviews and identity verification for students.">
      <div className="space-y-5">
        <div className="rounded-xl border border-border px-4">
          <ToggleRow label="Identity verification" description="Students verify their identity before interviews." checked={biometric} onChange={setBiometric} />
        </div>
        <InstitutionIntegrityFields settings={integrity} onChange={setIntegrity} />
        <FormActions>
          <Button type="button" className="h-11 rounded-xl px-5" disabled={saving} onClick={() => void save()}>
            {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Save className="mr-2 size-4" aria-hidden />} Save integrity settings
          </Button>
        </FormActions>
      </div>
    </SectionCard>
  );
}

function ActivityTab({ institutionId }: { institutionId: string }) {
  const [rows, setRows] = useState<AuditEventDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await superAdminB2BApi.audit(institutionId));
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
    { key: "by", header: "By", cell: (r) => (r.actorRole === "super_admin" ? "InterviewTrix" : ROLE_LABEL[r.actorRole] ?? r.actorRole) },
    { key: "note", header: "Note", cell: (r) => <span className="text-muted-foreground">{r.note || "—"}</span> },
  ];
  return (
    <SectionCard title="Activity" description="Changes to this institute, newest first.">
      <DataTable rows={rows} columns={columns} rowKey={(r) => r._id} loading={loading} error={error} onRetry={() => void load()} caption="Institute activity" empty={<EmptyState title="No activity yet" />} />
    </SectionCard>
  );
}
