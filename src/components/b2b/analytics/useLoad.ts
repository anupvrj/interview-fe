"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { B2BApiError, analyticsApi, instituteApi, toB2BError } from "@/lib/b2b/api";
import { DEFAULT_TZ } from "./filters";

/**
 * Loads `load()` whenever `key` changes. Keeps the last answer while a new one loads (so filters
 * don't flash the page empty) and exposes `retry` for the error state. Nothing loads until `enabled`.
 */
export function useLoad<T>(load: () => Promise<T>, key: string, enabled = true) {
  const loadRef = useRef(load);
  loadRef.current = load;
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<{ data: T | null; error: B2BApiError | null; loading: boolean }>({ data: null, error: null, loading: true });

  useEffect(() => {
    if (!enabled) return;
    let off = false;
    setState((s) => ({ ...s, error: null, loading: true }));
    loadRef.current().then(
      (data) => !off && setState({ data, error: null, loading: false }),
      (e: unknown) => !off && setState({ data: null, error: e instanceof B2BApiError ? e : toB2BError(e), loading: false }),
    );
    return () => {
      off = true;
    };
  }, [key, nonce, enabled]);

  const retry = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, retry };
}

/** Batches, departments, years and types the filter bar offers (and the records page names). */
export function useFilterOptions(institutionId: string) {
  return useLoad(() => analyticsApi.filterOptions(institutionId), institutionId);
}

const timezones = new Map<string, Promise<string>>();

/**
 * The institute's timezone, needed before the first analytics request so date presets ("last 7
 * days", toppers "this week") mean the same days as on the server. Cached per institute; falls back
 * to the dictionary default if the policy can't be read. `null` while loading.
 */
export function useInstituteTimezone(institutionId: string): string | null {
  const [tz, setTz] = useState<{ id: string; value: string } | null>(null);
  useEffect(() => {
    let off = false;
    if (!timezones.has(institutionId)) {
      timezones.set(
        institutionId,
        instituteApi.policy(institutionId).then(
          (p) => p.settings?.timezone || p.effective?.timezone || DEFAULT_TZ,
          () => DEFAULT_TZ,
        ),
      );
    }
    void timezones.get(institutionId)!.then((value) => !off && setTz({ id: institutionId, value }));
    return () => {
      off = true;
    };
  }, [institutionId]);
  return tz?.id === institutionId ? tz.value : null;
}
