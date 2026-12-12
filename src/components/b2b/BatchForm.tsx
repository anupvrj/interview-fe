"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { adminApi } from "@/lib/api";
import { B2BApiError, academicApi, rosterApi, type AcademicConfig, type AcademicItem, type AcademicLevel, type BatchDto, type BatchInput } from "@/lib/b2b/api";
import { instituteCaps } from "@/lib/b2b/caps";
import { FormSection, SelectField, TextAreaField, TextField } from "./form";
import { batchAcademicOptions, pruneAcademicSelection, type BatchAcademicSelection } from "./academic/model";

type Draft = Record<
  "name" | "code" | "department" | "degree" | "specialisation" | "academicYear" | "graduationYear" | "studyYear" | "semester" | "section" | "maxStudents" | "startDate" | "endDate" | "notes",
  string
>;

const EMPTY: Draft = { name: "", code: "", department: "", degree: "", specialisation: "", academicYear: "", graduationYear: "", studyYear: "", semester: "", section: "", maxStudents: "", startDate: "", endDate: "", notes: "" };

function toDraft(b: BatchDto | null): Draft {
  if (!b) return EMPTY;
  const s = (v: string | number | null) => (v === null || v === undefined ? "" : String(v));
  return {
    name: b.name,
    code: s(b.code),
    department: s(b.department),
    degree: s(b.degree),
    specialisation: s(b.specialisation),
    academicYear: s(b.academicYear),
    graduationYear: s(b.graduationYear),
    studyYear: s(b.studyYear),
    semester: s(b.semester),
    section: s(b.section),
    maxStudents: s(b.maxStudents),
    startDate: b.startDate ? b.startDate.slice(0, 10) : "",
    endDate: b.endDate ? b.endDate.slice(0, 10) : "",
    notes: s(b.notes),
  };
}

function toInput(d: Draft): BatchInput {
  const t = (v: string) => (v.trim() ? v.trim() : null);
  const n = (v: string) => (v.trim() ? Number(v) : null);
  return {
    name: d.name.trim(),
    code: t(d.code),
    department: t(d.department),
    degree: t(d.degree),
    specialisation: t(d.specialisation),
    academicYear: t(d.academicYear),
    graduationYear: n(d.graduationYear),
    studyYear: n(d.studyYear),
    semester: n(d.semester),
    section: t(d.section),
    maxStudents: n(d.maxStudents),
    startDate: t(d.startDate),
    endDate: t(d.endDate),
    notes: t(d.notes),
  };
}

/** A suggested academic year for the current date (June–May): "2026-27". */
export function currentAcademicYear(now = new Date()) {
  const y = now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

/** Staff who can be assigned to a batch: coordinators manage it, faculty view it (B2B Phase 11). */
const ASSIGNABLE_ROLES: Record<string, string> = { institution_interview_manager: "Coordinator", institution_moderator: "Faculty" };
type StaffOption = { clerkId: string; name: string; email: string; role: string };

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

/** Create or edit a batch (side panel on desktop, bottom sheet on phones). */
export function BatchForm({
  institutionId,
  open,
  onOpenChange,
  batch,
  academic,
  onSaved,
}: {
  institutionId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  batch: BatchDto | null;
  academic: AcademicConfig | null;
  onSaved: (b: BatchDto) => void;
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>({});
  const [saving, setSaving] = useState(false);
  // Only the placement head chooses who can see a batch; the list loads when the form opens.
  const caps = instituteCaps(useActiveRole()?.profile);
  const canAssignStaff = caps.manageSettings;
  // Linked academic lists (degree → department → specialisation/section). null = not loaded or failed: free text.
  const [academicItems, setAcademicItems] = useState<AcademicItem[] | null>(null);
  const [staff, setStaff] = useState<StaffOption[] | null>(null);
  const [staffIds, setStaffIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setDraft(batch ? toDraft(batch) : { ...EMPTY, academicYear: currentAcademicYear() });
    setErrors({});
    setStaffIds(batch?.coordinators.map((c) => c.clerkId) ?? []);
  }, [open, batch]);

  useEffect(() => {
    if (!open || !canAssignStaff) return;
    let live = true;
    adminApi
      .listInstitutionStaff(institutionId)
      .then((rows) => {
        if (live) setStaff(rows.filter((r) => r.accessRole in ASSIGNABLE_ROLES).map((r) => ({ clerkId: r.clerkId, name: r.name, email: r.email, role: r.accessRole })));
      })
      .catch(() => live && setStaff(null));
    return () => {
      live = false;
    };
  }, [open, canAssignStaff, institutionId]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    Promise.resolve()
      .then(() => academicApi.list(institutionId))
      .then((res) => {
        if (!live) return;
        setAcademicItems(res.items);
        // New batch: only pre-fill this year when it's one of the institute's academic years.
        const years = res.items.filter((i) => i.level === "academicYears" && i.status === "active").map((i) => i.name);
        if (!batch && years.length) setDraft((d) => (d.academicYear && !years.includes(d.academicYear) ? { ...d, academicYear: "" } : d));
      })
      .catch(() => live && setAcademicItems(null));
    return () => {
      live = false;
    };
  }, [open, institutionId, batch]);

  const selection: BatchAcademicSelection = { degree: draft.degree, department: draft.department, specialisation: draft.specialisation, section: draft.section, academicYear: draft.academicYear };
  const linked = useMemo(
    () => (academicItems ? batchAcademicOptions(academicItems, selection) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [academicItems, draft.degree, draft.department, draft.specialisation, draft.section, draft.academicYear],
  );
  /** A level uses a select when the institute has active items for it; otherwise it stays free text. */
  const hasList = (level: AcademicLevel) => !!academicItems?.some((i) => i.level === level && i.status === "active");
  const pick = (k: keyof BatchAcademicSelection) => (v: string) =>
    setDraft((d) => {
      const next = { ...d, [k]: v };
      if (!academicItems) return next;
      const pruned = pruneAcademicSelection(academicItems, { degree: next.degree, department: next.department, specialisation: next.specialisation, section: next.section, academicYear: next.academicYear });
      return { ...next, ...pruned };
    });

  const toggleStaff = (clerkId: string) => setStaffIds((ids) => (ids.includes(clerkId) ? ids.filter((id) => id !== clerkId) : [...ids, clerkId]));

  const set = (k: keyof Draft) => (v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const err = (k: keyof Draft) => errors[k] ?? null;

  const save = async () => {
    const e: Partial<Record<keyof Draft, string>> = {};
    if (!draft.name.trim()) e.name = "Give the batch a name";
    if (!hasList("academicYears") && draft.academicYear && !/^\d{4}(-\d{2}|-\d{4})?$/.test(draft.academicYear.trim())) e.academicYear = "Use a year like 2026 or 2026-27";
    if (draft.graduationYear && !/^\d{4}$/.test(draft.graduationYear)) e.graduationYear = "Use a 4-digit year";
    if (draft.maxStudents && !(Number(draft.maxStudents) >= 1)) e.maxStudents = "Use 1 or more, or leave empty for no limit";
    if (draft.startDate && draft.endDate && draft.endDate < draft.startDate) e.endDate = "The end date is before the start date";
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const input: BatchInput = { ...toInput(draft), ...(canAssignStaff && staff ? { coordinatorClerkIds: staffIds.filter((id) => staff.some((p) => p.clerkId === id)) } : {}) };
      const saved = batch ? await rosterApi.updateBatch(institutionId, batch.id, input) : await rosterApi.createBatch(institutionId, input);
      toast.success(batch ? "Batch saved" : `Batch “${saved.name}” created`);
      onSaved(saved);
      onOpenChange(false);
    } catch (x) {
      const b2b = x instanceof B2BApiError ? x : null;
      if (b2b?.field && b2b.field in EMPTY) setErrors({ [b2b.field]: b2b.message });
      else toast.error(b2b?.message ?? "Couldn't save the batch");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="lg:w-[min(640px,92vw)]">
        <SheetHeader className="border-b border-border px-5 py-4 pr-12">
          <SheetTitle>{batch ? "Edit batch" : "New batch"}</SheetTitle>
          <SheetDescription>Academic details group your reports by department, year and semester.</SheetDescription>
        </SheetHeader>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
            <FormSection title="Batch" columns={2}>
              <TextField label="Name" required value={draft.name} onChange={set("name")} error={err("name")} placeholder="CSE 2026 – Section A" span={2} />
              <TextField label="Code" value={draft.code} onChange={set("code")} error={err("code")} placeholder="CSE26A" hint="Short code used in CSV imports." />
              <TextField label="Capacity" type="number" min={1} value={draft.maxStudents} onChange={set("maxStudents")} error={err("maxStudents")} hint="Leave empty for no limit." />
            </FormSection>
            <FormSection
              title="Academic details"
              description={
                <>
                  {linked ? "Pick from your institute's lists." : "Pick from your institute's lists, or type a new value."}
                  {caps.manageBatches ? (
                    <>
                      {" "}
                      <Link href={`/dashboard/institute/${institutionId}/academic`} className="font-medium text-primary underline-offset-4 hover:underline">
                        Manage lists
                      </Link>
                    </>
                  ) : null}
                </>
              }
              columns={2}
            >
              {linked && hasList("degrees") ? (
                <SelectField label="Degree / programme" value={draft.degree} onChange={pick("degree")} error={err("degree")} emptyLabel="Not set" options={linked.degree} />
              ) : (
                <TextField label="Degree / programme" value={draft.degree} onChange={set("degree")} error={err("degree")} suggestions={academic?.degrees} placeholder="B.Tech" />
              )}
              {linked && hasList("departments") ? (
                <SelectField
                  label="Department / branch"
                  value={draft.department}
                  onChange={pick("department")}
                  error={err("department")}
                  emptyLabel="Not set"
                  options={linked.department}
                  hint={draft.degree && !linked.department.length ? "No departments under this degree yet." : undefined}
                />
              ) : (
                <TextField label="Department / branch" value={draft.department} onChange={set("department")} error={err("department")} suggestions={academic?.departments} placeholder="Computer Science" />
              )}
              {linked && hasList("specialisations") ? (
                <SelectField label="Specialisation" value={draft.specialisation} onChange={pick("specialisation")} error={err("specialisation")} emptyLabel="Not set" options={linked.specialisation} />
              ) : (
                <TextField label="Specialisation" value={draft.specialisation} onChange={set("specialisation")} error={err("specialisation")} suggestions={academic?.specialisations} />
              )}
              {linked && hasList("sections") ? (
                <SelectField label="Section" value={draft.section} onChange={pick("section")} error={err("section")} emptyLabel="Not set" options={linked.section} />
              ) : (
                <TextField label="Section" value={draft.section} onChange={set("section")} error={err("section")} suggestions={academic?.sections} placeholder="A" />
              )}
              {linked && hasList("academicYears") ? (
                <SelectField label="Academic year" value={draft.academicYear} onChange={pick("academicYear")} error={err("academicYear")} emptyLabel="Not set" options={linked.academicYear} />
              ) : (
                <TextField label="Academic year" value={draft.academicYear} onChange={set("academicYear")} error={err("academicYear")} placeholder="2026-27" />
              )}
              <TextField label="Graduation year" type="number" value={draft.graduationYear} onChange={set("graduationYear")} error={err("graduationYear")} placeholder="2028" />
              <SelectField label="Year of study" value={draft.studyYear} onChange={set("studyYear")} error={err("studyYear")} emptyLabel="Not set" options={range(1, 6).map((v) => ({ value: v, label: `Year ${v}` }))} />
              <SelectField label="Semester" value={draft.semester} onChange={set("semester")} error={err("semester")} emptyLabel="Not set" options={range(1, 12).map((v) => ({ value: v, label: `Semester ${v}` }))} />
            </FormSection>
            <FormSection title="Dates and notes" columns={2}>
              <TextField label="Start date" type="date" value={draft.startDate} onChange={set("startDate")} error={err("startDate")} />
              <TextField label="End date" type="date" value={draft.endDate} onChange={set("endDate")} error={err("endDate")} />
              <TextAreaField label="Notes" value={draft.notes} onChange={set("notes")} error={err("notes")} rows={3} span={2} placeholder="Only staff see this." />
            </FormSection>
            {canAssignStaff && staff ? (
              <FormSection
                title="Staff who can see this batch"
                description="Coordinators manage, and faculty view, only the batches they're listed on. You see every batch."
                columns={1}
              >
                {staff.length ? (
                  <ul className="space-y-2">
                    {staff.map((p) => (
                      <li key={p.clerkId}>
                        <label className="flex items-center gap-3 text-[14px] text-foreground">
                          <input type="checkbox" className="size-4 accent-primary" checked={staffIds.includes(p.clerkId)} onChange={() => toggleStaff(p.clerkId)} />
                          <span className="min-w-0 truncate">
                            {p.name || p.email} <span className="text-muted-foreground">· {ASSIGNABLE_ROLES[p.role]}</span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-muted-foreground">No coordinators or faculty yet. Invite them from Settings.</p>
                )}
              </FormSection>
            ) : null}
          </div>
          <div className="flex flex-col-reverse gap-2 border-t border-border px-5 py-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null}
              {batch ? "Save batch" : "Create batch"}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
