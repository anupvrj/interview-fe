import type { ResumeAnalysisConfig } from "@/lib/api";
import type { ATSCategoryResult, ATSReportV3 } from "@/types/atsReport";

export const EMPTY_RESUME_ANALYSIS_CONFIG: ResumeAnalysisConfig = {
  off: { atsChecks: [], jobMatchChecks: [], features: [] },
  beta: { atsChecks: [], jobMatchChecks: [], features: [] },
};

/**
 * The report as this person should see it: checks they can't use are dropped (with their
 * issues taken off the counts) and Beta checks are tagged.
 *
 * A new check already leaves held-back checks out; this also covers reports saved before a
 * status changed. Returns the same object when nothing changes (keeps memoised children stable).
 */
export function applyAnalysisConfig(report: ATSReportV3, config: ResumeAnalysisConfig): ATSReportV3 {
  const off = new Set<string>([...config.off.atsChecks, ...config.off.jobMatchChecks]);
  const beta = new Set<string>([...config.beta.atsChecks, ...config.beta.jobMatchChecks]);
  if (!off.size && !beta.size) return report;

  let droppedIssues = 0;
  let changed = false;
  const categories = {} as ATSReportV3["categories"];

  for (const [id, category] of Object.entries(report.categories) as Array<[keyof ATSReportV3["categories"], ATSCategoryResult]>) {
    const touches = category.checks.some((check) => off.has(check.id) || (beta.has(check.id) && !check.beta));
    if (!touches) {
      categories[id] = category;
      continue;
    }
    const kept = category.checks
      .filter((check) => !off.has(check.id))
      .map((check) => (beta.has(check.id) ? { ...check, beta: true } : check));
    const dropped = Math.max(0, category.issueCount - kept.reduce((sum, check) => sum + check.issueCount, 0));
    droppedIssues += dropped;
    categories[id] = { ...category, checks: kept, issueCount: category.issueCount - dropped };
    changed = true;
  }

  if (!changed) return report;
  return { ...report, categories, issueCount: Math.max(0, report.issueCount - droppedIssues) };
}
