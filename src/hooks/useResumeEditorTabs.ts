import { useMemo } from "react";
import type { CanvasPanel } from "@/components/resume-canvas/CanvasChrome";
import { usePlatformFeatures } from "@/hooks/usePlatformFeatures";

/** Super-admin switches for smart editor tools (Outline, Designs, Style, Reorder are always on). AI Coach is on-page, not a rail tab. */
export const RESUME_TAB_FEATURES = {
  fix: "resume_ats_panel",
  tailor: "resume_job_match",
  ai: "resume_ai_coach",
} as const satisfies Partial<Record<CanvasPanel, string>>;

export type ResumeEditorTabs = {
  ats: boolean;
  jobMatch: boolean;
  aiCoach: boolean;
  /** Rail / tab-bar panels to leave out. */
  hiddenPanels: CanvasPanel[];
  isPanelOn: (panel: CanvasPanel) => boolean;
};

/**
 * Everything stays on until the flags load (same as the rest of the app). `instituteJobMatchOff`:
 * the institute's contract leaves out Job match (its ATS check / AI writer show a notice instead).
 */
export function useResumeEditorTabs(instituteJobMatchOff = false): ResumeEditorTabs {
  const { isAccessible } = usePlatformFeatures();
  const ats = isAccessible(RESUME_TAB_FEATURES.fix);
  const jobMatch = isAccessible(RESUME_TAB_FEATURES.tailor) && !instituteJobMatchOff;
  const aiCoach = isAccessible(RESUME_TAB_FEATURES.ai);
  return useMemo(() => {
    const off = new Set<CanvasPanel>();
    if (!ats) off.add("fix");
    if (!jobMatch) off.add("tailor");
    if (!aiCoach) off.add("ai");
    return { ats, jobMatch, aiCoach, hiddenPanels: [...off], isPanelOn: (panel) => !off.has(panel) };
  }, [ats, jobMatch, aiCoach]);
}
