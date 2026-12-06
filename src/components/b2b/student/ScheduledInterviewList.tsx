"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/b2b/StatusBadge";
import { interviewScheduleApi, type CandidateInterviewSchedule } from "@/lib/api";
import { routeAfterScheduledStart } from "@/lib/institute-schedule-round";
import { useDashboardInvalidation } from "@/hooks/useDashboardInvalidation";
import { cn } from "@/lib/utils";
import { formatShortDateTime } from "./dates";
import {
  groupSchedules,
  isWindowError,
  scheduleAction,
  scheduleDurationText,
  scheduleStartErrorMessage,
  scheduleTitle,
  scheduleTypeLabel,
  scheduleWindowText,
  type ScheduleRow,
} from "./scheduleDisplay";

/** Starts (or continues) a scheduled interview and opens it; keeps one error per row. */
function useStartScheduled() {
  const router = useRouter();
  const { invalidate } = useDashboardInvalidation();
  const [startingId, setStartingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const start = async (scheduleId: string) => {
    setStartingId(scheduleId);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[scheduleId];
      return next;
    });
    try {
      const payload = await interviewScheduleApi.start(scheduleId);
      await invalidate(["interviewSchedules", "interviews", "entitlements"]);
      const path = routeAfterScheduledStart(payload);
      if (!path) throw new Error("We couldn't open this interview. Please refresh the page and try again.");
      router.push(path);
    } catch (err) {
      setErrors((prev) => ({ ...prev, [scheduleId]: scheduleStartErrorMessage(err) }));
      if (isWindowError(err)) void invalidate(["interviewSchedules"]);
    } finally {
      setStartingId(null);
    }
  };

  return { start, startingId, errors };
}

function Meta({ row }: { row: ScheduleRow }) {
  const s = row.schedule;
  const title = scheduleTitle(s);
  const duration = scheduleDurationText(s);
  const details = [scheduleTypeLabel(s), duration, title !== s.role ? s.role : null, s.targetCompany].filter(Boolean).join(" · ");
  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 break-words font-semibold text-foreground">{title}</p>
        <StatusBadge status={row.status} />
      </div>
      <p className="mt-1 text-[12.5px] text-muted-foreground">{details}</p>
    </div>
  );
}

function ActiveRow({ row, timeZone, busy, disabled, error, onStart, buttonClassName }: {
  row: ScheduleRow;
  timeZone?: string;
  busy: boolean;
  disabled: boolean;
  error?: string;
  onStart: () => void;
  buttonClassName?: string;
}) {
  const s = row.schedule;
  const action = scheduleAction(row.status);
  const label = action === "continue" ? "Continue" : "Start interview";
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-background/60 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <Meta row={row} />
        <p className="mt-1 text-[12.5px] text-muted-foreground">{scheduleWindowText(s, timeZone)}</p>
        {s.notes ? <p className="mt-1 text-xs text-muted-foreground">{s.notes}</p> : null}
        {error ? <p role="alert" className="mt-2 text-[12.5px] font-medium text-destructive">{error}</p> : null}
      </div>
      {action ? (
        <Button
          className={cn("w-full shrink-0 gap-2 rounded-xl sm:w-auto", buttonClassName)}
          onClick={onStart}
          disabled={disabled}
          aria-label={`${label}: ${scheduleTitle(s)}`}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PlayCircle className="h-4 w-4" aria-hidden />}
          {label}
        </Button>
      ) : null}
    </li>
  );
}

function RecentRow({ row, timeZone }: { row: ScheduleRow; timeZone?: string }) {
  const s = row.schedule;
  const when = row.status === "completed" && s.completedAt
    ? `Finished ${formatShortDateTime(s.completedAt, timeZone, { withZone: true })}`
    : scheduleWindowText(s, timeZone);
  return (
    <li className="rounded-xl border border-dashed border-border px-4 py-3 opacity-80">
      <Meta row={row} />
      <p className="mt-1 text-[12px] text-muted-foreground">{when}</p>
    </li>
  );
}

/**
 * Interviews the institute scheduled for the student: open and upcoming ones with a Start (or
 * Continue) button, then recent finished or missed ones in a quieter style. Times show in
 * `timeZone` (the institute's, when known; else the browser's) with the timezone name.
 */
export function ScheduledInterviewList({ schedules, timeZone, buttonClassName, className }: {
  schedules: CandidateInterviewSchedule[];
  timeZone?: string;
  buttonClassName?: string;
  className?: string;
}) {
  const { start, startingId, errors } = useStartScheduled();
  const { active, recent } = groupSchedules(schedules);

  return (
    <div className={cn("space-y-4", className)}>
      {active.length ? (
        <ul className="grid gap-3">
          {active.map((row) => {
            const id = String(row.schedule._id);
            return (
              <ActiveRow
                key={id}
                row={row}
                timeZone={timeZone}
                busy={startingId === id}
                disabled={startingId !== null}
                error={errors[id]}
                onStart={() => void start(id)}
                buttonClassName={buttonClassName}
              />
            );
          })}
        </ul>
      ) : null}
      {recent.length ? (
        <div>
          <p className="mb-2 text-[12.5px] font-medium text-muted-foreground">Recent</p>
          <ul className="grid gap-2">
            {recent.map((row) => <RecentRow key={String(row.schedule._id)} row={row} timeZone={timeZone} />)}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

