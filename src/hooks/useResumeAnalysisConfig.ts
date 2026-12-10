import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { configApi, type ResumeEditorFeatureId } from "@/lib/api";
import { EMPTY_RESUME_ANALYSIS_CONFIG, applyAnalysisConfig } from "@/lib/resumeAnalysisConfig";
import type { ATSReportV3 } from "@/types/atsReport";

export const RESUME_ANALYSIS_CONFIG_QUERY_KEY = ["resume-analysis-config"] as const;

/**
 * Which ATS checks and editor tools this person gets (Super Admin statuses), and which are Beta.
 * Everything counts as on until it loads, or if it fails (same as the platform feature flags).
 */
export function useResumeAnalysisConfig() {
  const { data } = useQuery({
    queryKey: RESUME_ANALYSIS_CONFIG_QUERY_KEY,
    queryFn: configApi.getResumeAnalysisConfig,
    staleTime: 30_000,
  });
  const config = data ?? EMPTY_RESUME_ANALYSIS_CONFIG;

  const offTools = useMemo(() => new Set(config.off.features), [config.off.features]);
  const betaTools = useMemo(() => new Set(config.beta.features), [config.beta.features]);
  const isFeatureOn = useCallback((id: ResumeEditorFeatureId) => !offTools.has(id), [offTools]);
  const applyToReport = useCallback((report: ATSReportV3) => applyAnalysisConfig(report, config), [config]);

  return { config, isFeatureOn, betaTools, applyToReport };
}
