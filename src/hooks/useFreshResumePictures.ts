import { useEffect, useRef } from "react";
import type { Resume } from "@/lib/api";

export const PICTURE_CHECK_MS = 3000;
export const PICTURE_CHECKS = 20;

/**
 * A resume's picture is made on the server a few seconds after its last edit: look at the list
 * again until it's there (for about a minute). Only for the ones edited last, which come first.
 */
export function useFreshResumePictures(resumes: Resume[], isFetching: boolean, refetch: () => unknown) {
  const checks = useRef(0);
  const waiting = resumes.slice(0, 3).some((r) => r.thumbnailStale);
  useEffect(() => {
    if (!waiting || isFetching || checks.current >= PICTURE_CHECKS) return;
    const timer = setTimeout(() => {
      checks.current += 1;
      void refetch();
    }, PICTURE_CHECK_MS);
    return () => clearTimeout(timer);
  }, [waiting, isFetching, refetch]);
}
