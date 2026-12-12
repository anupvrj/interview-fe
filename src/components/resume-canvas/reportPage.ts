/**
 * What the page said when the current ATS findings were worked out (see buildFixItems'
 * reportText): a quote that was there and isn't any more has been edited away; one that never
 * was is the AI's own reading.
 */
export interface ReportPage {
  report: unknown;
  /** The resume text of the last full check: the same until the next one. */
  analyzedText?: string;
  /** The page when that check's findings were first shown here. */
  first: string;
  /** The page when the findings were last refreshed. */
  latest: string;
}

export function reportPage(
  previous: ReportPage | null,
  report: { analyzedText?: string } | null,
  pageText: string,
): ReportPage {
  if (previous && previous.report === report) return previous;
  const sameCheck = previous?.report && report && previous.analyzedText === report.analyzedText;
  return { report, analyzedText: report?.analyzedText, first: sameCheck ? previous.first : pageText, latest: pageText };
}

/**
 * @param fresh The findings match the resume as it is. If not (opened after edits that were
 *   never looked at again), what the check read counts as having been on the page: lines fixed
 *   since mustn't come back as "the AI's own reading".
 */
export function reportPageText(page: ReportPage, fresh: boolean): string {
  return [page.first, page.latest === page.first ? "" : page.latest, fresh ? "" : page.analyzedText ?? ""].filter(Boolean).join("\n");
}
