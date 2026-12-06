"use client";

import { Loader2, Send, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AssignmentInput, AssignmentPreviewDto, BatchDto } from "@/lib/b2b/api";
import { formatInZone, type ScheduleStudentChip } from "@/lib/b2b/scheduleForm";
import { SKIP_REASON_LABEL } from "./display";
import { GuidanceSummary, type RubricSummary } from "./GuidanceSummary";

const SHOW_RECIPIENTS = 50;

type Props = {
  input: AssignmentInput;
  /** The picked scoring rubric (AI types), or null. */
  rubric: RubricSummary | null;
  typeLabel: string;
  timeZone: string;
  zone: string;
  batches: BatchDto[] | null;
  students: ScheduleStudentChip[];
  preview: AssignmentPreviewDto | null;
  previewing: boolean;
  /** True when the form changed after the last recipient check. */
  previewStale: boolean;
  /** Set when the checked recipients don't fit in this month's scheduling limit. */
  shortfall: { left: number; over: number } | null;
  onPreview: () => void;
  onPublish: () => void;
};

/** Step 4: everything at a glance, the exact recipient list, then publish. */
export function ReviewStep({ input, rubric, typeLabel, timeZone, zone, batches, students, preview, previewing, previewStale, shortfall, onPreview, onPublish }: Props) {
  const batchNames = (input.audience.batchIds ?? []).map((id) => batches?.find((b) => b.id === id)?.name ?? "A batch");
  const canPublish = !!preview && !previewStale && preview.count > 0;
  return (
    <div className="space-y-6">
      <section aria-labelledby="review-basics" className="space-y-3">
        <h3 id="review-basics" className="text-[15px] font-semibold text-foreground">
          {input.title || "Untitled interview"}
        </h3>
        <dl className="grid gap-x-8 gap-y-4 text-[13.5px] sm:grid-cols-2">
          <div>
            <dt className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">Window ({zone})</dt>
            <dd className="mt-0.5 text-foreground">
              {formatInZone(input.opensAt, timeZone, true)} – {formatInZone(input.closesAt, timeZone, true)}
            </dd>
          </div>
          <div>
            <dt className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">Who</dt>
            <dd className="mt-0.5 break-words text-foreground">
              {[batchNames.join(", "), students.length ? `${students.length} ${students.length === 1 ? "student" : "students"} picked one by one` : ""].filter(Boolean).join(" + ") || "No one yet"}
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="review-content" className="space-y-3 border-t border-border pt-5">
        <h3 id="review-content" className="text-[15px] font-semibold text-foreground">
          What students get
        </h3>
        <GuidanceSummary content={input} typeLabel={typeLabel} rubric={rubric} />
      </section>

      <section aria-labelledby="review-recipients" className="space-y-3 border-t border-border pt-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 id="review-recipients" className="text-[15px] font-semibold text-foreground">
              Recipients
            </h3>
            <p className="text-[13px] text-muted-foreground">Saves the draft and shows exactly who will get this interview.</p>
          </div>
          <Button type="button" variant="outline" onClick={onPreview} disabled={previewing} className="max-sm:w-full">
            {previewing ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Users className="mr-2 size-4" aria-hidden />}
            {preview ? "Check again" : "Check recipients"}
          </Button>
        </div>
        {preview ? <RecipientPreview preview={preview} stale={previewStale} /> : null}
        {preview && !previewStale && shortfall ? (
          <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-[13px] text-foreground">
            Only {shortfall.left.toLocaleString("en-IN")} more {shortfall.left === 1 ? "student" : "students"} can be scheduled this month, so publishing to{" "}
            {preview.count.toLocaleString("en-IN")} will be refused. Remove {shortfall.over.toLocaleString("en-IN")} or open the window next month.
          </p>
        ) : null}
        <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-end">
          {!canPublish ? (
            <p className="text-[12.5px] text-muted-foreground sm:mr-auto">
              {!preview || previewStale ? "Check recipients before publishing." : "No one would get this interview. Change who it's for."}
            </p>
          ) : null}
          <Button type="button" onClick={onPublish} disabled={!canPublish} className="max-sm:h-11 max-sm:w-full">
            <Send className="mr-2 size-4" aria-hidden />
            Publish to {preview && !previewStale ? preview.count.toLocaleString("en-IN") : "…"} {preview?.count === 1 ? "student" : "students"}
          </Button>
        </div>
      </section>
    </div>
  );
}

function RecipientPreview({ preview, stale }: { preview: AssignmentPreviewDto; stale: boolean }) {
  const shown = preview.recipients.slice(0, SHOW_RECIPIENTS);
  return (
    <div className="space-y-3" aria-live="polite">
      {stale ? (
        <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-[13px] text-foreground">
          You changed the interview after this check. Check again before publishing.
        </p>
      ) : null}
      <p className="text-[14px] text-foreground">
        <span className="font-semibold tabular-nums">{preview.count.toLocaleString("en-IN")}</span> {preview.count === 1 ? "student" : "students"} will get this interview.
      </p>
      {shown.length ? (
        <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border" aria-label="Recipients">
          {shown.map((r) => (
            <li key={r.clerkId} className="flex flex-col gap-0.5 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <span className="min-w-0">
                <span className="block truncate text-[13.5px] font-medium text-foreground">{r.name || r.email}</span>
                {r.name && r.email ? <span className="block truncate text-[12px] text-muted-foreground">{r.email}</span> : null}
              </span>
              <span className="truncate text-[12px] text-muted-foreground">{r.batchNames.join(", ") || "Picked one by one"}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {preview.recipients.length > SHOW_RECIPIENTS ? (
        <p className="text-[12.5px] text-muted-foreground">and {(preview.recipients.length - SHOW_RECIPIENTS).toLocaleString("en-IN")} more.</p>
      ) : null}
      {preview.skipped.length ? (
        <div className="rounded-xl border border-border bg-muted/30 p-3">
          <p className="text-[13px] font-medium text-foreground">
            {preview.skipped.length} left out
          </p>
          <ul className="mt-1.5 space-y-1 text-[12.5px] text-muted-foreground">
            {preview.skipped.map((s, i) => (
              <li key={`${s.clerkId ?? s.email ?? "row"}-${i}`} className="break-words">
                {s.email || s.clerkId || "A student"}: {SKIP_REASON_LABEL[s.reason]}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
