"use client";

import { useMemo } from "react";
import type { RubricInterviewType } from "@/lib/b2b/api";
import { useScheduleOptions } from "@/components/b2b/schedule/useScheduleOptions";
import { rubricTypeLabels } from "./rubricModel";

/** Interview type labels from the institute's catalogue; plain fallbacks while it loads or if it fails. */
export function useRubricTypeLabels(institutionId: string): Record<RubricInterviewType, string> {
  const { options } = useScheduleOptions(institutionId);
  return useMemo(() => rubricTypeLabels(options?.types), [options]);
}
