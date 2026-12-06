"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { AnalyticsFiltersInput } from "@/lib/b2b/api";
import { DEFAULT_RANGE, DEFAULT_TZ, parseFilters, toApiFilters, toSearchParams, todayIn, type AnalyticsUrlState } from "./filters";

/**
 * Analytics filters kept in the URL. Changes push a history entry, so back/forward steps through
 * filter changes and any view can be shared. `lockedBatchId` (batch dashboard) always wins over the URL.
 * `timeZone` is the institute's (null while it loads: `ready` stays false so nothing is requested with the wrong days).
 */
export function useAnalyticsFilters({ lockedBatchId, timeZone }: { lockedBatchId?: string; timeZone: string | null }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const paramsKey = params.toString();

  const { state, invalid } = useMemo(() => {
    const parsed = parseFilters(new URLSearchParams(paramsKey));
    return lockedBatchId ? { ...parsed, state: { ...parsed.state, batchId: lockedBatchId } } : parsed;
  }, [paramsKey, lockedBatchId]);

  const today = todayIn(timeZone ?? DEFAULT_TZ);
  const apiKey = JSON.stringify(toApiFilters(state, today));
  const api = useMemo(() => JSON.parse(apiKey) as AnalyticsFiltersInput, [apiKey]);

  /** Query string for links from this page (records, batch dashboard); includes a locked batch. */
  const search = toSearchParams(state).toString();
  /** This page's own URL, used as the way back from the records page. */
  const here = paramsKey ? `${pathname}?${paramsKey}` : pathname;

  const go = useCallback(
    (next: AnalyticsUrlState) => {
      const q = toSearchParams(lockedBatchId ? { ...next, batchId: undefined } : next);
      // Page params survive a filter change; `page` resets because the rows change.
      for (const [k, v] of new URLSearchParams(paramsKey)) if (KEEP.includes(k)) q.set(k, v);
      const qs = q.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [lockedBatchId, paramsKey, pathname, router],
  );

  const set = useCallback(
    (patch: Partial<AnalyticsUrlState>) => {
      const next = { ...state, ...patch };
      if (patch.range && patch.range !== "custom") {
        next.from = undefined;
        next.to = undefined;
      }
      go(next);
    },
    [go, state],
  );

  // Clearing filters keeps the comparison choice (it isn't a filter).
  const clear = useCallback(() => go({ range: DEFAULT_RANGE, compare: state.compare }), [go, state.compare]);

  return { state, invalid, api, search, here, set, clear, today, ready: timeZone != null };
}

/** Params that belong to the page, not the filters: the records page's metric, bucket and way back, and the toppers period. */
const KEEP = ["metric", "bucket", "return", "toppers", "toppersAt"];
