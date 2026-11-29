"use client";

import { useCallback, useEffect, useState } from "react";
import { B2BApiError, scheduleApi, type ScheduleOptionsDto } from "@/lib/b2b/api";

/**
 * The institute's schedule options (types, timezone, monthly limit). Pages wait for these before
 * showing any time, so times are never shown in a guessed timezone.
 */
export function useScheduleOptions(institutionId: string): { options: ScheduleOptionsDto | null; error: string | null; retry: () => void; refresh: () => Promise<void> } {
  const [options, setOptions] = useState<ScheduleOptionsDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setOptions(await scheduleApi.options(institutionId));
    } catch (e) {
      setError(e instanceof B2BApiError ? e.message : "Couldn't load your institute's schedule settings");
    }
  }, [institutionId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Re-reads the options quietly: keeps the current ones (and shows no error) if it fails. */
  const refresh = useCallback(async () => {
    try {
      setOptions(await scheduleApi.options(institutionId));
    } catch {
      // Keep what we have; the next refresh or a reload tries again.
    }
  }, [institutionId]);

  return { options, error, retry: () => void load(), refresh };
}
