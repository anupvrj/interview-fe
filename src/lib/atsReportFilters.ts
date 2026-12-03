import type { ATSCheckId, ATSReportV3 } from "@/types/atsReport";

/**
 * Previously painted unresolved checks as pass after Fix all.
 * Re-score is the only reward — suppression is a no-op (kept for call-site compatibility).
 */
export function filterSuppressedChecks(
  report: ATSReportV3,
  _suppressedCheckIds: ATSCheckId[],
): ATSReportV3 {
  return report;
}
