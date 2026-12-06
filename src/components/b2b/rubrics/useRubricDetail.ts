"use client";

import { useCallback, useEffect, useState } from "react";
import { B2BApiError, rubricApi, type RubricDetailDto } from "@/lib/b2b/api";

export type RubricDetailState = { rubric: RubricDetailDto | null; loading: boolean; error: string | null; retry: () => void };

type Loaded = { key: string; rubric: RubricDetailDto | null; error: string | null };

/** The latest version of one rubric (for the criteria preview); nothing when `familyId` is empty. */
export function useRubricDetail(institutionId: string, familyId: string): RubricDetailState {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>({ key: "", rubric: null, error: null });
  const key = `${familyId}#${attempt}`;

  useEffect(() => {
    if (!familyId) return;
    let live = true;
    rubricApi
      .get(institutionId, familyId)
      .then((rubric) => live && setLoaded({ key, rubric, error: null }))
      .catch((e) => live && setLoaded({ key, rubric: null, error: e instanceof B2BApiError ? e.message : "Couldn't load the rubric" }));
    return () => {
      live = false;
    };
  }, [institutionId, familyId, key]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  // Never hand back a result for an id (or an attempt) that is no longer current.
  if (familyId && loaded.key === key) return { rubric: loaded.rubric, loading: false, error: loaded.error, retry };
  return { rubric: null, loading: !!familyId, error: null, retry };
}
