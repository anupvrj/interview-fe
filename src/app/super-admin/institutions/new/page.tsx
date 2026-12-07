"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SegmentedSteps } from "@/components/dashboard-2026/ui";
import { B2BPage, ErrorState, FormActions, FormSection, SectionCard, SelectField, SkeletonRows, TextField, ToggleRow } from "@/components/b2b";
import { ContractEditor, SummaryList, contractSummary } from "@/components/b2b/super/ContractEditor";
import { adminApi } from "@/lib/api";
import { superAdminB2BApi, type InstitutionContract, type InterviewTypeCatalogItem, type ProfileInput } from "@/lib/b2b/api";

const STEPS = ["Institute", "Seats & products", "Interviews", "Resumes & pages", "Review"] as const;

const INSTITUTION_TYPES = [
  { value: "engineering", label: "Engineering college" },
  { value: "university", label: "University" },
  { value: "management", label: "Management / business school" },
  { value: "arts_science", label: "Arts and science college" },
  { value: "polytechnic", label: "Polytechnic" },
  { value: "other", label: "Other" },
];

const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const slugify = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/** A fresh contract mirroring the server default (live rounds on, unlimited practice). */
function startingContract(catalogue: InterviewTypeCatalogItem[]): InstitutionContract {
  const interviewTypes = Object.fromEntries(
    catalogue.map((t) => [t.key, { enabled: t.key !== "all_round", selfPractice: { window: "unlimited" as const, limit: null } }]),
  ) as InstitutionContract["interviewTypes"];
  return {
    seats: 100,
    maxActiveBatches: null,
    products: { resume_builder: true, ai_interview: true, coding_practice: true, system_design: true, job_tracker: true, analytics: true, ix_report: true, api_connector: false },
    resume: { mode: "unlimited", limit: null },
    resumeFeatures: { aiWriter: true, atsCheck: true, coverLetter: true, jobMatch: true },
    interviewTypes,
    selfPracticeAllowed: true,
    portalTabs: { overview: true, students: true, batches: true, schedules: true, analytics: true, reports: true, settings: true },
    studentMenu: { peer_interviews: false, become_interviewer: false, affiliate: false, become_recruiter: false },
    maxScheduledPerMonth: null,
    startsAt: null,
    endsAt: null,
  };
}

/** Super admin: onboard an institute in five short steps, with a review before saving. */
export default function NewInstitutionPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [catalogue, setCatalogue] = useState<InterviewTypeCatalogItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileInput & { name: string }>({ name: "", country: "India", primaryContact: {} });
  const [slugTouched, setSlugTouched] = useState(false);
  const [contract, setContract] = useState<InstitutionContract | null>(null);
  const [adminEmail, setAdminEmail] = useState("");
  const [activate, setActivate] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const loadCatalogue = async () => {
    setLoadError(null);
    try {
      const c = await superAdminB2BApi.catalogue();
      setCatalogue(c);
      setContract((cur) => cur ?? startingContract(c));
    } catch (e) {
      setLoadError((e as Error).message);
    }
  };
  useEffect(() => {
    void loadCatalogue();
  }, []);

  const slug = slugTouched ? profile.slug ?? "" : slugify(profile.name);
  const setP = (patch: Partial<typeof profile>) => setProfile((p) => ({ ...p, ...patch }));
  const setContact = (patch: Partial<NonNullable<ProfileInput["primaryContact"]>>) => setProfile((p) => ({ ...p, primaryContact: { ...(p.primaryContact ?? {}), ...patch } }));

  /** Check the current step; returns true when it's complete. */
  const validate = (s: number): boolean => {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (profile.name.trim().length < 2) e.name = "Enter the institute's name";
      if (!slug) e.slug = "Enter a short web name (letters and numbers)";
      if (profile.contactEmail && !emailOk(profile.contactEmail)) e.contactEmail = "Enter a valid email";
      if (profile.primaryContact?.email && !emailOk(profile.primaryContact.email)) e["primaryContact.email"] = "Enter a valid email";
      if (profile.domain && !/^@?[a-z0-9.-]+\.[a-z]{2,}$/i.test(profile.domain.trim())) e.domain = "Enter a domain like college.edu";
    }
    if (s === 1 && contract) {
      if (!Number.isInteger(contract.seats) || contract.seats < 1) e.seats = "Give the institute at least 1 seat";
    }
    if (s === 3 && contract) {
      if (contract.resume.mode === "limit" && !(contract.resume.limit && contract.resume.limit >= 1)) e["resume.limit"] = "Enter how many resumes each student can create";
      if (contract.startsAt && contract.endsAt && contract.endsAt < contract.startsAt) e.endsAt = "The end must be after the start";
    }
    if (s === 4 && adminEmail && !emailOk(adminEmail)) e.adminEmail = "Enter a valid email for the first admin";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const next = () => {
    if (validate(step)) setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const submit = async () => {
    if (!contract || !validate(0) || !validate(1) || !validate(3) || !validate(4)) return;
    setSaving(true);
    try {
      const inst = await superAdminB2BApi.create({ ...profile, slug, contract, activate });
      let inviteNote = "";
      if (adminEmail.trim()) {
        try {
          await adminApi.inviteInstitutionStaff(inst.id, { email: adminEmail.trim().toLowerCase(), staffRole: "institution_admin" });
          inviteNote = ` An invitation was sent to ${adminEmail.trim()}.`;
        } catch {
          inviteNote = " The admin invitation couldn't be sent; add the admin from the institute page.";
        }
      }
      toast.success(`${inst.name} is set up.${inviteNote}`);
      router.push(`/super-admin/institutions/${inst.id}`);
    } catch (e) {
      const err = e as { message: string; field?: string };
      if (err.field) {
        setErrors({ [err.field]: err.message });
        if (["name", "slug", "domain", "contactEmail", "primaryContact.email"].includes(err.field)) setStep(0);
      }
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const summary = useMemo(() => (contract && catalogue ? contractSummary(contract, catalogue) : []), [contract, catalogue]);

  return (
    <B2BPage breadcrumb={[{ label: "Institutes", href: "/super-admin/institutions" }, { label: "Onboard an institute" }]}>
      <SectionCard eyebrow="New institute" title="Onboard an institute" headingLevel={1} description="Set it up now; you can change any of this later from the institute's page.">
        <div className="mb-6">
          <SegmentedSteps labels={STEPS} current={step} />
        </div>

        {loadError ? (
          <ErrorState message={loadError} onRetry={() => void loadCatalogue()} />
        ) : !catalogue || !contract ? (
          <SkeletonRows rows={5} />
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (step < STEPS.length - 1) next();
              else void submit();
            }}
            className="space-y-6"
          >
            {step === 0 ? (
              <>
                <FormSection title="Institute details">
                  <TextField label="Institute name" required value={profile.name} onChange={(v) => setP({ name: v })} placeholder="e.g. Sunrise Engineering College" error={errors.name} span={2} />
                  <TextField
                    label="Short web name"
                    required
                    value={slug}
                    onChange={(v) => {
                      setSlugTouched(true);
                      setP({ slug: slugify(v) });
                    }}
                    hint="Used in links. Letters, numbers and dashes."
                    error={errors.slug}
                  />
                  <SelectField label="Type of institute" value={profile.institutionType ?? ""} onChange={(v) => setP({ institutionType: v })} options={INSTITUTION_TYPES} />
                  <TextField label="Email domain" value={profile.domain ?? ""} onChange={(v) => setP({ domain: v })} placeholder="college.edu" hint="Students' official email domain, if they have one." error={errors.domain} />
                  <TextField label="Website" type="url" value={profile.website ?? ""} onChange={(v) => setP({ website: v })} placeholder="https://" />
                  <TextField label="City" value={profile.city ?? ""} onChange={(v) => setP({ city: v })} />
                  <TextField label="State" value={profile.state ?? ""} onChange={(v) => setP({ state: v })} />
                </FormSection>
                <FormSection title="Placement office contact" description="Who InterviewTrix talks to about this institute.">
                  <TextField label="Name" value={profile.primaryContact?.name ?? ""} onChange={(v) => setContact({ name: v })} />
                  <TextField label="Email" type="email" value={profile.primaryContact?.email ?? ""} onChange={(v) => setContact({ email: v })} error={errors["primaryContact.email"]} />
                  <TextField label="Phone" type="tel" value={profile.primaryContact?.phone ?? ""} onChange={(v) => setContact({ phone: v })} />
                  <TextField label="General contact email" type="email" value={profile.contactEmail ?? ""} onChange={(v) => setP({ contactEmail: v })} error={errors.contactEmail} />
                </FormSection>
              </>
            ) : null}

            {step === 1 ? <ContractEditor value={contract} onChange={setContract} catalogue={catalogue} sections={["capacity", "products", "studentMenu"]} errors={errors} /> : null}
            {step === 2 ? <ContractEditor value={contract} onChange={setContract} catalogue={catalogue} sections={["interviews"]} errors={errors} /> : null}
            {step === 3 ? <ContractEditor value={contract} onChange={setContract} catalogue={catalogue} sections={["resumes", "portal", "period"]} errors={errors} /> : null}

            {step === 4 ? (
              <div className="space-y-6">
                <FormSection title="First admin" description="The placement head who will run this institute. We email them an invitation." columns={1}>
                  <div className="max-w-md">
                    <TextField label="Admin email" type="email" value={adminEmail} onChange={setAdminEmail} placeholder="placement.head@college.edu" hint="Optional now — you can add admins later." error={errors.adminEmail} />
                  </div>
                </FormSection>
                <div className="rounded-xl border border-border px-4">
                  <ToggleRow
                    label="Make it live now"
                    description="Off keeps it in setup: admins can prepare batches and settings, but students can't start yet."
                    checked={activate}
                    onChange={setActivate}
                  />
                </div>
                <div>
                  <h3 className="mb-2 text-[15px] font-semibold text-foreground">Check before saving</h3>
                  <SummaryList items={[{ label: "Institute", value: `${profile.name} (${slug})` }, ...summary]} />
                </div>
              </div>
            ) : null}

            <FormActions>
              {step > 0 ? (
                <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => setStep((s) => s - 1)} disabled={saving}>
                  <ArrowLeft className="mr-2 size-4" aria-hidden /> Back
                </Button>
              ) : (
                <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => router.push("/super-admin/institutions")}>
                  Cancel
                </Button>
              )}
              {step < STEPS.length - 1 ? (
                <Button type="submit" className="h-11 rounded-xl px-5">
                  Next <ArrowRight className="ml-2 size-4" aria-hidden />
                </Button>
              ) : (
                <Button type="submit" className="h-11 rounded-xl px-5" disabled={saving}>
                  {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Check className="mr-2 size-4" aria-hidden />}
                  {activate ? "Create and go live" : "Create institute"}
                </Button>
              )}
            </FormActions>
          </form>
        )}
      </SectionCard>
    </B2BPage>
  );
}
