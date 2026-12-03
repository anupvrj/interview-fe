"use client";

import { isATSReportV3 } from "@/types/atsReport";
import type { ATSCheckId, ATSReportV3 } from "@/types/atsReport";
import type { LegacyATSFeedback } from "@/lib/api";
import {
  applyPersistedJobMatchScore,
  normalizeATSReportV3,
} from "@/lib/atsReportNormalize";
import { ATSReportDashboard } from "./ATSReportDashboard";
import { ATSFeedback } from "@/components/ATSFeedback";
import { ATSIssueMagicProvider } from "./ATSIssueMagicContext";
import { useMemo } from "react";

interface ATSReportViewProps {
  feedback: ATSReportV3 | LegacyATSFeedback;
  resumeId?: string;
  onImprove?: () => void;
  /** @deprecated Suppression no longer paints checks as pass; re-score is the reward. */
  suppressedCheckIds?: ATSCheckId[];
  onRunJobMatch?: (jobDescription: string) => void | Promise<void>;
  jobMatchRunning?: boolean;
  initialJobDescription?: string;
  /** Enable per-issue AI magic buttons (resume editor only) */
  enableIssueMagic?: boolean;
  onApplyIssueFix?: (original: string, improved: string) => boolean;
  onIgnoreIssue?: (
    check: import("@/types/atsReport").ATSCheckResult,
    issue: import("@/types/atsReport").ATSIssue,
  ) => void | Promise<void>;
  /** Narrow half-panel layout (resume editor) */
  embedded?: boolean;
  /** Persisted sibling Job Match % — wins over any stale report.jobMatch */
  jobMatchScore?: number | null;
  /** Where "Add in editor" on the job keywords goes (outside the editor). */
  keywordsEditorHref?: string;
}

export function ATSReportView({
  feedback,
  resumeId,
  onImprove,
  suppressedCheckIds: _suppressedCheckIds,
  onRunJobMatch,
  jobMatchRunning,
  initialJobDescription,
  enableIssueMagic = false,
  onApplyIssueFix,
  onIgnoreIssue,
  embedded = false,
  jobMatchScore,
  keywordsEditorHref,
}: ATSReportViewProps) {
  const filteredReport = useMemo(() => {
    if (!isATSReportV3(feedback)) return null;

    let report = applyPersistedJobMatchScore(
      normalizeATSReportV3(feedback),
      jobMatchScore,
    );
    return report;
  }, [feedback, jobMatchScore]);

  if (filteredReport) {
    const dashboard = (
      <ATSReportDashboard
        report={filteredReport}
        resumeId={resumeId}
        onImprove={onImprove}
        onRunJobMatch={onRunJobMatch}
        jobMatchRunning={jobMatchRunning}
        initialJobDescription={initialJobDescription}
        embedded={embedded}
        keywordsEditorHref={keywordsEditorHref}
      />
    );

    if (enableIssueMagic && resumeId) {
      return (
        <ATSIssueMagicProvider
          resumeId={resumeId}
          onApplyFix={onApplyIssueFix}
          onIgnoreIssue={onIgnoreIssue}
        >
          {dashboard}
        </ATSIssueMagicProvider>
      );
    }

    return dashboard;
  }

  return <ATSFeedback feedback={feedback as LegacyATSFeedback} />;
}
