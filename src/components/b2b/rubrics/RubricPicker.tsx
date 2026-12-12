"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormSection, SelectField } from "@/components/b2b/form";
import { Skeleton } from "@/components/b2b/states";
import type { InterviewTypeKey } from "@/lib/b2b/api";
import { rubricsForType, type ScheduleRubric } from "@/lib/b2b/scheduleForm";
import { CriteriaList } from "./CriteriaList";
import { rubricsHref } from "./RubricNav";
import type { RubricDetailState } from "./useRubricDetail";

type Props = {
  institutionId: string;
  interviewType: InterviewTypeKey | "";
  value: string;
  rubrics: ScheduleRubric[] | undefined;
  detail: RubricDetailState;
  error?: string;
  /** Re-reads the rubric list (after writing one in another tab). */
  onRefresh: () => Promise<void>;
  onChange: (familyId: string) => void;
};

/** "Scoring rubric (optional)" on the content step of AI interviews, with a preview of its criteria. */
export function RubricPicker({ institutionId, interviewType, value, rubrics, detail, error, onRefresh, onChange }: Props) {
  const [refreshing, setRefreshing] = useState(false);
  const usable = rubricsForType(rubrics, interviewType);
  const options = usable.map((r) => ({ value: r.familyId, label: r.name }));
  // A draft can point at a rubric that was archived since; keep it visible so the error makes sense.
  if (value && !usable.some((r) => r.familyId === value)) options.unshift({ value, label: detail.rubric?.name ?? "Rubric not available" });
  const refresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };
  const manage = (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <Link href={rubricsHref(institutionId)} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
        Manage rubrics
        <ExternalLink className="size-3.5" aria-hidden />
        <span className="sr-only">(opens in a new tab)</span>
      </Link>
      <button
        type="button"
        onClick={() => void refresh()}
        disabled={refreshing}
        className="inline-flex items-center gap-1 font-medium text-primary hover:underline disabled:opacity-60"
      >
        {refreshing ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <RefreshCw className="size-3.5" aria-hidden />}
        Refresh list
      </button>
    </span>
  );

  return (
    <FormSection
      title="Scoring rubric (optional)"
      description="Students are scored on each criterion, with quotes from their interview as evidence. The interviewer gives them room to show these, but never mentions the rubric."
      columns={1}
    >
      <SelectField
        label="Rubric"
        value={value}
        onChange={onChange}
        options={options}
        emptyLabel="No rubric"
        placeholder="No rubric"
        error={error}
        hint={usable.length ? manage : <>No rubrics fit this interview type yet. {manage}</>}
      />
      {value ? (
        <div className="min-w-0 rounded-xl border border-border bg-background/60 p-3" aria-live="polite">
          {detail.rubric ? (
            <>
              <p className="mb-2 text-[13px] font-medium text-foreground">
                {detail.rubric.criteria.length} {detail.rubric.criteria.length === 1 ? "criterion" : "criteria"} (version {detail.rubric.version})
              </p>
              <CriteriaList criteria={detail.rubric.criteria} />
            </>
          ) : detail.error ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[13px] text-muted-foreground">Couldn&apos;t load the criteria: {detail.error}</p>
              <Button type="button" variant="outline" size="sm" className="h-8 rounded-lg" onClick={detail.retry}>
                <RefreshCw className="mr-1.5 size-3.5" aria-hidden />
                Retry
              </Button>
            </div>
          ) : (
            <Skeleton className="h-24 w-full rounded-lg" />
          )}
        </div>
      ) : null}
    </FormSection>
  );
}
