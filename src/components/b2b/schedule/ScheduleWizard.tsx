"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/b2b/ConfirmDialog";
import { SectionCard } from "@/components/b2b/layout";
import { ErrorState, Skeleton } from "@/components/b2b/states";
import {
  B2BApiError,
  rosterApi,
  scheduleApi,
  type AssignmentDto,
  type AssignmentPreviewDto,
  type BatchDto,
  type InterviewTypeKey,
  type ScheduleOptionsDto,
} from "@/lib/b2b/api";
import {
  WIZARD_STEPS,
  baseField,
  emptyForm,
  firstErrorStep,
  formFromAssignment,
  withPreselectedBatch,
  formatInZone,
  quotaMonthLabel,
  quotaShortfall,
  stepOfField,
  toAssignmentInput,
  validateForm,
  validateStep,
  withInterviewType,
  zoneLabel,
  type FieldErrors,
  type ScheduleFormState,
  type WizardStep,
} from "@/lib/b2b/scheduleForm";
import { cn } from "@/lib/utils";
import { focusFirstInvalid } from "@/lib/a11y/focusFirstInvalid";
import { useRubricDetail } from "@/components/b2b/rubrics/useRubricDetail";
import { AudienceStep } from "./AudienceStep";
import { ContentStep } from "./ContentStep";
import { useLeaveGuard } from "./leaveGuard";
import { fetchAllPages } from "./paging";
import { ReviewStep } from "./ReviewStep";
import { TypeTimingStep } from "./TypeTimingStep";
import { useScheduleOptions } from "./useScheduleOptions";

const parseStep = (raw: string | null): WizardStep => {
  const n = Number(raw);
  return n === 2 || n === 3 || n === 4 ? n : 1;
};

/**
 * The 4-step scheduling wizard used by "new" and "edit". Loads the plan's options and the
 * institute's batches, then hands a ready form to the inner component.
 */
export function ScheduleWizard({ institutionId, assignment }: { institutionId: string; assignment?: AssignmentDto }) {
  const { options, error: optionsError, retry, refresh } = useScheduleOptions(institutionId);
  const search = useSearchParams();
  const [batches, setBatches] = useState<BatchDto[] | null>(null);
  const [batchesError, setBatchesError] = useState<string | null>(null);

  useEffect(() => {
    fetchAllPages((page, pageSize) => rosterApi.batches(institutionId, { status: "active", page, pageSize }))
      .then(setBatches)
      .catch((e) => setBatchesError(e instanceof B2BApiError ? e.message : "Couldn't load batches"));
  }, [institutionId]);

  // Rubrics are often written in another tab ("Manage rubrics"); pick them up when staff come back.
  useEffect(() => {
    const onBack = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", onBack);
    document.addEventListener("visibilitychange", onBack);
    return () => {
      window.removeEventListener("focus", onBack);
      document.removeEventListener("visibilitychange", onBack);
    };
  }, [refresh]);

  if (optionsError) {
    return (
      <SectionCard>
        <ErrorState message={optionsError} onRetry={retry} />
      </SectionCard>
    );
  }
  // A new interview opened from a batch (`?batch=`) waits for the batch list, so that batch starts ticked.
  const waitForBatches = !assignment && !!search.get("batch") && !batches && !batchesError;
  if (!options || waitForBatches) return <Skeleton className="h-[480px] w-full rounded-[18px]" />;
  return <WizardForm institutionId={institutionId} assignment={assignment} options={options} batches={batches} batchesError={batchesError} onRefreshOptions={refresh} />;
}

type FormProps = {
  institutionId: string;
  assignment?: AssignmentDto;
  options: ScheduleOptionsDto;
  batches: BatchDto[] | null;
  batchesError: string | null;
  /** Re-reads schedule options (e.g. the rubric list) without losing the form. */
  onRefreshOptions: () => Promise<void>;
};

function WizardForm({ institutionId, assignment, options, batches, batchesError, onRefreshOptions }: FormProps) {
  const router = useRouter();
  const search = useSearchParams();
  const tz = options.timezone;
  const zone = useMemo(() => zoneLabel(tz), [tz]);
  const base = `/dashboard/institute/${institutionId}/schedules`;

  const [initial] = useState<ScheduleFormState>(() => (assignment ? formFromAssignment(assignment, tz) : withPreselectedBatch(emptyForm(new Date(), tz), search.get("batch"), batches ?? [])));
  const [state, setState] = useState(initial);
  const [step, setStep] = useState<WizardStep>(() => parseStep(search.get("step")));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(assignment?.id ?? null);
  // What was last saved (or, for a new form, what it started as), to tell when there are unsaved changes.
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(toAssignmentInput(initial, tz)));
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<{ data: AssignmentPreviewDto; json: string } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Keyboard/screen-reader support: a polite summary of blocking errors, focus moves on step change / failed Next.
  const [errorSummary, setErrorSummary] = useState("");
  const [focusRequest, setFocusRequest] = useState<{ kind: "heading" | "error"; n: number } | null>(null);
  const stepRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.kind === "error" && focusFirstInvalid(stepRef.current)) return;
    headingRef.current?.focus();
  }, [focusRequest]);

  const input = useMemo(() => toAssignmentInput(state, tz), [state, tz]);
  const json = useMemo(() => JSON.stringify(input), [input]);
  const dirty = json !== savedJson;
  const typeLabel = options.types.find((t) => t.key === state.interviewType)?.label ?? "Interview";
  const ctx = (mode: "save" | "publish") => ({ types: options.types, timeZone: tz, now: new Date(), mode, rubrics: options.rubrics });
  const rubricDetail = useRubricDetail(institutionId, input.rubricFamilyId ?? "");

  const guard = useLeaveGuard(dirty);
  const shortfall = preview ? quotaShortfall(options, input.opensAt, preview.data.count, tz, new Date()) : null;

  const patch = (p: Partial<ScheduleFormState>) => {
    setState((s) => ({ ...s, ...p }));
    // Clear the errors of the fields that just changed.
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(p)) delete next[(k === "batchIds" || k === "students" ? "audience" : k) as keyof FieldErrors];
      return next;
    });
  };
  const changeType = (key: InterviewTypeKey) => {
    setState((s) => withInterviewType(s, key, options.types, options.rubrics));
    setErrors((e) => ({ ...e, interviewType: undefined, durationMinutes: undefined, rubricFamilyId: undefined }));
  };

  const goTo = (s: WizardStep, focus: "heading" | "error" = "heading") => {
    setStep(s);
    if (focus === "heading") setErrorSummary("");
    setFocusRequest((f) => ({ kind: focus, n: (f?.n ?? 0) + 1 }));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const announceErrors = (found: FieldErrors) => {
    const messages = Object.values(found).filter(Boolean) as string[];
    const n = messages.length;
    setErrorSummary(n ? `${n} ${n === 1 ? "field needs" : "fields need"} attention. ${messages[0]}` : "");
  };

  /** Shows a server error on its field (and opens that step), or as a banner. */
  const showServerError = (e: unknown, fallback: string) => {
    const err = e instanceof B2BApiError ? e : null;
    const field = err?.code === "NO_RECIPIENTS" ? "audience" : err?.code?.startsWith("RUBRIC_") ? "rubricFamilyId" : baseField(err?.field);
    if (err && field) {
      setErrors((prev) => ({ ...prev, [field]: err.message }));
      announceErrors({ [field]: err.message });
      goTo(stepOfField(field), "error");
      return;
    }
    setBanner(err?.message ?? fallback);
  };

  const checkOrJump = (mode: "save" | "publish"): boolean => {
    const found = validateForm(state, ctx(mode));
    setErrors(found);
    const first = firstErrorStep(found);
    if (first) {
      announceErrors(found);
      goTo(first, "error");
      toast.error("Please fix the highlighted fields.");
      return false;
    }
    return true;
  };

  /** Saves the draft (create or update). Returns the id, or null when it didn't save. */
  const save = async (): Promise<string | null> => {
    setBanner(null);
    if (!checkOrJump("save")) return null;
    if (savedId && !dirty) return savedId;
    setSaving(true);
    try {
      const dto = savedId ? await scheduleApi.update(institutionId, savedId, input) : await scheduleApi.create(institutionId, input);
      if (!savedId) {
        setSavedId(dto.id);
        // Stay on this screen but make a reload open the saved draft.
        window.history.replaceState(null, "", `${base}/${dto.id}/edit?step=${step}`);
      }
      setSavedJson(json);
      toast.success("Draft saved");
      return dto.id;
    } catch (e) {
      showServerError(e, "Couldn't save the draft");
      return null;
    } finally {
      setSaving(false);
    }
  };

  const next = () => {
    const found = validateStep(state, step, ctx("publish"));
    setErrors((e) => ({ ...e, ...found }));
    if (Object.keys(found).length) {
      announceErrors(found);
      setFocusRequest((f) => ({ kind: "error", n: (f?.n ?? 0) + 1 }));
      return;
    }
    goTo((step + 1) as WizardStep);
  };

  const runPreview = async () => {
    if (!checkOrJump("publish")) return;
    const id = await save();
    if (!id) return;
    setPreviewing(true);
    try {
      setPreview({ data: await scheduleApi.preview(institutionId, id), json });
    } catch (e) {
      showServerError(e, "Couldn't check the recipients");
    } finally {
      setPreviewing(false);
    }
  };

  const publish = async () => {
    if (!savedId) return;
    try {
      await scheduleApi.publish(institutionId, savedId);
      setSavedJson(json);
      toast.success("Interview published. Students can see it now.");
      router.push(`${base}/${savedId}`);
    } catch (e) {
      setConfirmOpen(false);
      setPreview(null);
      showServerError(e, "Couldn't publish the interview");
    }
  };

  const reached = (s: WizardStep) => s <= step || !!savedId;

  return (
    <SectionCard bodyClassName="space-y-6">
      <nav aria-label="Steps">
        <ol className="grid grid-cols-4 gap-1.5 sm:gap-2">
          {WIZARD_STEPS.map(({ step: s, label }) => {
            const current = s === step;
            const done = s < step;
            return (
              <li key={s} className="min-w-0">
                <button
                  type="button"
                  onClick={() => goTo(s)}
                  disabled={!reached(s)}
                  aria-current={current ? "step" : undefined}
                  className={cn(
                    "flex w-full min-w-0 flex-col items-start gap-1 rounded-xl border px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 sm:flex-row sm:items-center sm:gap-2 sm:px-3",
                    current ? "border-primary bg-primary/5" : "border-border hover:border-primary/40",
                  )}
                >
                  <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold", current || done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                    {done ? <Check className="size-3.5" aria-hidden /> : s}
                  </span>
                  <span className={cn("w-full truncate text-[12px] font-medium sm:text-[13px]", current ? "text-foreground" : "text-muted-foreground")}>{label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {banner ? (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-[13.5px] text-destructive">
          {banner}
        </p>
      ) : null}

      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {errorSummary}
      </p>

      <div ref={stepRef}>
        <h2 ref={headingRef} tabIndex={-1} className="sr-only">
          Step {step} of {WIZARD_STEPS.length}: {WIZARD_STEPS.find((w) => w.step === step)?.label}
        </h2>
        {step === 1 ? <TypeTimingStep state={state} options={options} errors={errors} zone={zone} onChange={patch} onTypeChange={changeType} /> : null}
        {step === 2 ? <AudienceStep institutionId={institutionId} state={state} batches={batches} batchesError={batchesError} errors={errors} onChange={patch} /> : null}
        {step === 3 ? <ContentStep institutionId={institutionId} state={state} errors={errors} rubrics={options.rubrics} rubricDetail={rubricDetail} onRefreshRubrics={onRefreshOptions} onChange={patch} /> : null}
        {step === 4 ? (
          <ReviewStep
            input={input}
            rubric={input.rubricFamilyId ? { name: rubricDetail.rubric?.name ?? options.rubrics?.find((r) => r.familyId === input.rubricFamilyId)?.name ?? "Rubric", criteria: rubricDetail.rubric?.criteria } : null}
            typeLabel={typeLabel}
            timeZone={tz}
            zone={zone}
            batches={batches}
            students={state.students}
            preview={preview?.data ?? null}
            previewing={previewing || saving}
            previewStale={!!preview && preview.json !== json}
            shortfall={shortfall}
            onPreview={() => void runPreview()}
            onPublish={() => setConfirmOpen(true)}
          />
        ) : null}
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="ghost" onClick={() => (step === 1 ? guard.leave(savedId ? `${base}/${savedId}` : base) : goTo((step - 1) as WizardStep))} className="max-sm:h-11 max-sm:w-full">
          <ArrowLeft className="mr-2 size-4" aria-hidden />
          {step === 1 ? "Back to schedules" : "Back"}
        </Button>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          <span className="text-center text-[12px] text-muted-foreground sm:mr-2" aria-live="polite">
            {savedId ? (dirty ? "Unsaved changes" : "All changes saved") : "Not saved yet"}
          </span>
          <Button type="button" variant="outline" onClick={() => void save()} disabled={saving || (!!savedId && !dirty)} className="max-sm:h-11 max-sm:w-full">
            {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Save className="mr-2 size-4" aria-hidden />}
            Save draft
          </Button>
          {step < 4 ? (
            <Button type="button" onClick={next} className="max-sm:h-11 max-sm:w-full">
              Next
              <ArrowRight className="ml-2 size-4" aria-hidden />
            </Button>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Publish to ${preview?.data.count.toLocaleString("en-IN") ?? 0} ${preview?.data.count === 1 ? "student" : "students"}?`}
        description={
          <>
            <p>
              They can start any time from {formatInZone(input.opensAt, tz)} until {formatInZone(input.closesAt, tz)} ({zone}).
              {options.maxScheduledPerMonth != null ? ` Each student counts towards the scheduling limit for ${quotaMonthLabel(input.opensAt, tz)}.` : null}
            </p>
            <p className="mt-2">After publishing you can only extend the closing time or cancel it. The topics and questions are fixed.</p>
          </>
        }
        confirmLabel="Publish"
        onConfirm={publish}
      />
      <ConfirmDialog
        open={!!guard.pending}
        onOpenChange={(open) => (open ? undefined : guard.stay())}
        title="Leave without saving?"
        description="Your changes since the last save will be lost."
        confirmLabel="Leave"
        destructive
        onConfirm={guard.confirmLeave}
      />
    </SectionCard>
  );
}
