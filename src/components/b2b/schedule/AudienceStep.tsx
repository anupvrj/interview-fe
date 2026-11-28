"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { controlClass } from "@/components/b2b/form";
import { rosterApi, type BatchDto, type StudentRow } from "@/lib/b2b/api";
import type { FieldErrors, ScheduleFormState, ScheduleStudentChip } from "@/lib/b2b/scheduleForm";
import { cn } from "@/lib/utils";

type Props = {
  institutionId: string;
  state: ScheduleFormState;
  batches: BatchDto[] | null;
  batchesError: string | null;
  errors: FieldErrors;
  onChange: (patch: Partial<ScheduleFormState>) => void;
};

const chipName = (s: ScheduleStudentChip) => s.name || s.email || "Student";

/** Step 2: whole batches and/or individual students. Duplicates are removed when you publish. */
export function AudienceStep({ institutionId, state, batches, batchesError, errors, onChange }: Props) {
  const toggleBatch = (id: string) => onChange({ batchIds: state.batchIds.includes(id) ? state.batchIds.filter((b) => b !== id) : [...state.batchIds, id] });
  const addStudent = (s: StudentRow) => {
    if (state.students.some((c) => c.clerkId === s.clerkId)) return;
    onChange({ students: [...state.students, { clerkId: s.clerkId, name: s.name, email: s.email }] });
  };
  const removeStudent = (clerkId: string) => onChange({ students: state.students.filter((c) => c.clerkId !== clerkId) });
  const fromBatches = (batches ?? []).filter((b) => state.batchIds.includes(b.id)).reduce((n, b) => n + b.memberCount, 0);

  return (
    <div className="space-y-6">
      <fieldset className="min-w-0 space-y-3">
        <legend className="mb-1">
          <span className="block text-[15px] font-semibold text-foreground">Batches</span>
          <span className="mt-0.5 block text-[13px] text-muted-foreground">Everyone active in the batch when you publish gets the interview.</span>
        </legend>
        {batchesError ? (
          <p role="alert" className="text-[13px] text-destructive">
            {batchesError}
          </p>
        ) : !batches ? (
          <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Loading batches…
          </p>
        ) : batches.length ? (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {batches.map((b) => {
              const on = state.batchIds.includes(b.id);
              return (
                <li key={b.id}>
                  <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5", on ? "border-primary bg-primary/5" : "border-border hover:border-primary/50")}>
                    <input type="checkbox" checked={on} onChange={() => toggleBatch(b.id)} className="size-4 shrink-0 accent-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium text-foreground">{b.name}</span>
                      <span className="block text-[12px] text-muted-foreground">
                        {b.memberCount} {b.memberCount === 1 ? "student" : "students"}
                        {b.department ? ` · ${b.department}` : ""}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[13px] text-muted-foreground">
            No active batches yet.{" "}
            <Link href={`/dashboard/institute/${institutionId}/batches`} className="font-medium text-primary hover:underline">
              Create a batch
            </Link>{" "}
            or pick students below.
          </p>
        )}
      </fieldset>

      <StudentPicker institutionId={institutionId} picked={state.students} onAdd={addStudent} onRemove={removeStudent} />

      <div role="status" className={cn("rounded-xl border px-4 py-3 text-[13px]", errors.audience ? "border-destructive/50 bg-destructive/5 text-destructive" : "border-border bg-muted/30 text-muted-foreground")}>
        {errors.audience ??
          (state.batchIds.length || state.students.length
            ? `About ${(fromBatches + state.students.length).toLocaleString("en-IN")} students (${state.batchIds.length} ${state.batchIds.length === 1 ? "batch" : "batches"}, ${state.students.length} picked one by one). You'll see the exact list before publishing.`
            : "Pick at least one batch or student.")}
      </div>
    </div>
  );
}

function StudentPicker({ institutionId, picked, onAdd, onRemove }: { institutionId: string; picked: ScheduleStudentChip[]; onAdd: (s: StudentRow) => void; onRemove: (clerkId: string) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<StudentRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const term = q.trim();

  useEffect(() => {
    if (!term) {
      setResults(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      rosterApi
        .students(institutionId, { q: term, status: "active", pageSize: 20 })
        .then((r) => {
          if (!live) return;
          setResults(r.items);
          setFailed(false);
        })
        .catch(() => {
          if (!live) return;
          setResults([]);
          setFailed(true);
        });
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [institutionId, term]);

  const pickedIds = new Set(picked.map((p) => p.clerkId));
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="mb-1">
        <span className="block text-[15px] font-semibold text-foreground">Individual students</span>
        <span className="mt-0.5 block text-[13px] text-muted-foreground">Add students one by one, for example someone outside the chosen batches.</span>
      </legend>
      {picked.length ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Picked students">
          {picked.map((s) => (
            <li key={s.clerkId}>
              <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-primary/40 bg-primary/5 py-1 pl-3 pr-1 text-[12.5px] text-primary">
                <span className="truncate">{chipName(s)}</span>
                <button type="button" onClick={() => onRemove(s.clerkId)} aria-label={`Remove ${chipName(s)}`} className="grid size-5 place-items-center rounded-full hover:bg-primary/15">
                  <X className="size-3" aria-hidden />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <span className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students by name or email" aria-label="Search students" className={cn(controlClass, "pl-9")} />
      </span>
      {term ? (
        <ul className="max-h-64 space-y-1 overflow-y-auto" aria-label="Matching students" aria-live="polite">
          {!results ? (
            <li className="py-4 text-center text-[13px] text-muted-foreground">Searching…</li>
          ) : failed ? (
            <li className="py-4 text-center text-[13px] text-destructive">Couldn&apos;t search students. Try again.</li>
          ) : results.length ? (
            results.map((s) => {
              const already = pickedIds.has(s.clerkId);
              return (
                <li key={s.clerkId} className="flex items-center gap-3 rounded-xl border border-border px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-foreground">{s.name || s.email}</span>
                    <span className="block truncate text-[12px] text-muted-foreground">
                      {s.email}
                      {s.batches.length ? ` · ${s.batches.map((b) => b.name).join(", ")}` : ""}
                    </span>
                  </span>
                  <Button type="button" variant="outline" size="sm" className="h-9 shrink-0 rounded-lg" disabled={already} onClick={() => onAdd(s)} aria-label={already ? `${s.name || s.email} added` : `Add ${s.name || s.email}`}>
                    {already ? "Added" : (
                      <>
                        <Plus className="mr-1 size-3.5" aria-hidden /> Add
                      </>
                    )}
                  </Button>
                </li>
              );
            })
          ) : (
            <li className="py-4 text-center text-[13px] text-muted-foreground">No active students match.</li>
          )}
        </ul>
      ) : null}
    </fieldset>
  );
}
