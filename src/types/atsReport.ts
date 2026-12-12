export type ATSCheckStatus = "pass" | "warn" | "fail" | "skipped";

export type ATSCategoryId =
  | "content"
  | "sections"
  | "atsEssentials"
  | "hrRedFlags"
  | "discrimination"
  | "seniority"
  | "tailoring"
  | "jobMatch";

export type ATSCheckId =
  | "atsParseRate"
  | "quantifyingImpact"
  | "repetition"
  | "spellingGrammar"
  | "bulletsConsistency"
  | "placeholderValues"
  | "essentialSections"
  | "contactInformation"
  | "sectionOrder"
  | "fileFormatSize"
  | "design"
  | "emailAddress"
  | "headerLinks"
  | "fileNameCheck"
  | "datesLinksConsistency"
  | "credibility"
  | "interviewRisks"
  | "peerBenchmarking"
  | "linkedinMatch"
  | "ageismDateBias"
  | "employmentGaps"
  | "careerProgression"
  | "skillEvidence"
  | "leadershipSignals"
  | "hardSkillsMatch"
  | "softSkillsMatch"
  | "actionVerbs"
  | "titleMatch"
  | "experienceMatch"
  | "mustHaveSkillsMatch"
  | "preferredSkillsMatch"
  | "educationMatch"
  | "certificationMatch"
  | "responsibilitiesMatch";

export type ATSIssueKind =
  | "negative"
  | "positive"
  | "rewrite"
  | "synonym"
  | "spelling"
  | "interview_risk"
  | "credibility_risk"
  | "credibility_positive"
  | "skill_gap"
  | "skill_present";

export type ATSIssueSeverity = "fail" | "warn" | "info";

export interface ATSIssue {
  title: string;
  description: string;
  excerpt?: string;
  suggestion?: string;
  rewriteSuggestion?: string;
  kind?: ATSIssueKind;
  severity?: ATSIssueSeverity;
  alternatives?: string[];
  interviewQuestion?: string;
  fixTitle?: string;
  fixBody?: string;
  wordCount?: number;
  skillPresent?: boolean;
}

export interface ATSIgnoredIssue {
  checkId: ATSCheckId;
  issueKey: string;
  ignoredAt: string;
  title?: string;
  /** The line the finding was about ("fixed": the line that replaced it). */
  line?: string;
  reason?: "fixed";
}

export interface ATSCheckSummary {
  headline: string;
  badge?: string;
  stats?: Record<string, number>;
  strongTrustSignal?: string;
  mainCredibilityRisk?: string;
  intro?: string;
}

export interface ATSCheckFAQ {
  question: string;
  answer: string;
}

export interface ATSMatchMeta {
  matchPercent?: number;
  matched?: string[];
  missing?: string[];
  partial?: string[];
  requiredLabel?: string;
  foundLabel?: string;
  verdict?: "strong" | "partial" | "weak";
  benchmarkSkills?: Array<{ name: string; present: boolean; type?: "technical" | "soft" }>;
  /** Where the role's skills came from: the AI check, or it failed (re-run to get them). */
  benchmarkSource?: "ai" | "pending" | "failed";
  targetRole?: string;
  experienceYears?: number;
  experienceHeadline?: string;
  experienceDetail?: string;
  uniquenessPercent?: number;
  detectedSections?: string[];
}

export interface ATSCheckResult {
  id: ATSCheckId;
  label: string;
  description: string;
  status: ATSCheckStatus;
  score: number;
  issueCount: number;
  issues: ATSIssue[];
  /** Set on the page (not by the server): Super Admin marked this check Beta. */
  beta?: boolean;
  parseRate?: number;
  meta?: ATSMatchMeta;
  summary?: ATSCheckSummary;
  faq?: ATSCheckFAQ[];
  scoreMeta?: {
    totalBullets?: number;
    quantifiedBullets?: number;
    outOfRangeBullets?: number;
    metricRolesTotal?: number;
    metricRolesSatisfied?: number;
  };
  /** Optional tip — never lowers the ATS score or issue counts. */
  advisory?: boolean;
  /** Signed-out report: the findings are kept back until sign-up (only the count shows). */
  locked?: boolean;
  /** What the last full check found, including findings set aside since. */
  baseline?: Pick<ATSCheckResult, "status" | "score" | "issueCount" | "issues">;
}

/**
 * Findings the user set aside (Ignore, or Mark as fixed with the resume unchanged): the
 * check's baseline still holds them, its visible list doesn't. The same is true of lines
 * fixed since the check; with `ignored` (what the user set aside) those aren't counted.
 */
export function countSetAsideIssues(
  report: Pick<ATSReportV3, "categories"> | null | undefined,
  ignored?: ATSIgnoredIssue[],
): number {
  if (!report?.categories) return 0;
  let count = 0;
  for (const category of Object.values(report.categories)) {
    for (const check of category?.checks ?? []) {
      if (!check.baseline) continue;
      const gone = Math.max(0, check.baseline.issues.length - check.issues.length);
      const setAside = ignored?.filter((i) => i.checkId === check.id && !(i.reason === "fixed" && i.line)).length;
      count += Math.min(gone, setAside ?? gone);
    }
  }
  return count;
}

/** Optional tips. (Numbers in bullets were one on older reports; they count in the score now.) */
export function isAdvisoryCheck(check: Pick<ATSCheckResult, "advisory">): boolean {
  return check.advisory === true;
}

/** Counts in the score (same rule as the server's isScoredCheck). */
export function isScoredCheck(check: Pick<ATSCheckResult, "status" | "advisory">): boolean {
  return check.status !== "skipped" && !check.advisory;
}

export interface ATSCategoryResult {
  id: ATSCategoryId;
  label: string;
  score: number;
  issueCount: number;
  checks: ATSCheckResult[];
}

export interface ATSInferredProfile {
  seniority: string;
  targetRole: string;
  isIntern: boolean;
}

export interface JobMatchSummary {
  overallMatch: number;
  verdict: "strong" | "partial" | "weak";
  jobTitle?: string;
  companyName?: string;
  requiredYears?: number | null;
  candidateYears?: number;
  mustHaveCoverage?: number;
  missingMustHaveCount?: number;
}

export interface ATSReportV3 {
  version: 3;
  score: number;
  issueCount: number;
  mode: "standalone" | "tailored";
  inferredProfile?: ATSInferredProfile;
  categories: Record<ATSCategoryId, ATSCategoryResult>;
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
  jobMatch?: JobMatchSummary;
  /** Most this resume can score until the reasons below are fixed. */
  scoreCap?: number;
  /** e.g. "No email or phone number", "Experience has no dates". */
  scoreCapReasons?: string[];
  /** How much each category counted toward the score, in percent (newer reports only). */
  scoreWeights?: Partial<Record<ATSCategoryId, number>>;
  /** The resume text the AI read (normalised); the re-score after an edit keeps it. */
  analyzedText?: string;
  /** Set by the re-score after an edit (no AI); absent on a fresh full check. */
  rescoredAt?: string;
  /** The AI didn't finish every check: the score isn't a fresh one. */
  analysisIncomplete?: boolean;
}

/** Shown after a full check that came back unfinished. */
export const UNFINISHED_CHECK_MESSAGE =
  "Some checks couldn't finish, so this isn't a fresh score. Run the check again in a moment.";

export function isATSReportV3(
  feedback: unknown,
): feedback is ATSReportV3 {
  return (
    typeof feedback === "object" &&
    feedback !== null &&
    "version" in feedback &&
    (feedback as ATSReportV3).version === 3
  );
}

export const CATEGORY_LABELS: Record<ATSCategoryId, string> = {
  content: "Content",
  sections: "Sections",
  atsEssentials: "ATS Essentials",
  hrRedFlags: "HR Red Flags",
  discrimination: "Discrimination",
  seniority: "Seniority",
  tailoring: "Tailoring",
  jobMatch: "Job Match",
};

export const CHECK_LABELS: Record<ATSCheckId, string> = {
  atsParseRate: "ATS Parse Rate",
  quantifyingImpact: "Quantifying Impact",
  repetition: "Repetition",
  spellingGrammar: "Spelling & Grammar",
  bulletsConsistency: "Bullets Consistency",
  placeholderValues: "Sample Text & Blanks",
  essentialSections: "Essential Sections",
  contactInformation: "Contact Information",
  sectionOrder: "Section Order",
  fileFormatSize: "File Format & Size",
  design: "Design",
  emailAddress: "Email Address",
  headerLinks: "Header Links",
  fileNameCheck: "File Name Check",
  datesLinksConsistency: "Dates & Links Consistency",
  credibility: "Credibility",
  interviewRisks: "Interview Risks",
  peerBenchmarking: "Peer Benchmarking",
  linkedinMatch: "LinkedIn Match",
  ageismDateBias: "Ageism & Date Bias",
  employmentGaps: "Employment Gaps",
  careerProgression: "Career Progression",
  skillEvidence: "Skill Evidence",
  leadershipSignals: "Leadership Signals",
  hardSkillsMatch: "Hard Skills Match",
  softSkillsMatch: "Soft Skills Match",
  actionVerbs: "Action Verbs",
  titleMatch: "Title Match",
  experienceMatch: "Experience Match",
  mustHaveSkillsMatch: "Must-Have Skills",
  preferredSkillsMatch: "Preferred Skills",
  educationMatch: "Education Match",
  certificationMatch: "Certifications",
  responsibilitiesMatch: "Responsibilities & Requirements",
};

export const CHECKS_BY_CATEGORY: Record<ATSCategoryId, ATSCheckId[]> = {
  content: [
    "atsParseRate",
    "quantifyingImpact",
    "repetition",
    "spellingGrammar",
    "bulletsConsistency",
    "placeholderValues",
  ],
  sections: ["essentialSections", "contactInformation", "sectionOrder"],
  atsEssentials: [
    "fileFormatSize",
    "design",
    "emailAddress",
    "headerLinks",
    "fileNameCheck",
    "datesLinksConsistency",
  ],
  hrRedFlags: [
    "credibility",
    "interviewRisks",
    "peerBenchmarking",
  ],
  discrimination: ["ageismDateBias", "employmentGaps"],
  seniority: ["careerProgression", "skillEvidence", "leadershipSignals"],
  tailoring: ["hardSkillsMatch", "softSkillsMatch", "actionVerbs", "titleMatch"],
  jobMatch: [
    "experienceMatch",
    "mustHaveSkillsMatch",
    "preferredSkillsMatch",
    "educationMatch",
    "certificationMatch",
    "responsibilitiesMatch",
  ],
};

export const CATEGORY_ORDER: ATSCategoryId[] = [
  "jobMatch",
  "content",
  "sections",
  "atsEssentials",
  "hrRedFlags",
  "discrimination",
  "seniority",
  "tailoring",
];

export function getScoreColor(score: number): string {
  if (score >= 80) return "text-green-600";
  if (score >= 60) return "text-amber-600";
  return "text-red-600 dark:text-[#fd7070]";
}

export function getScoreBgColor(score: number): string {
  if (score >= 80) return "bg-green-500";
  if (score >= 60) return "bg-amber-500";
  return "bg-red-500";
}

export function getScoreRingColor(score: number): string {
  if (score >= 80) return "stroke-green-500";
  if (score >= 60) return "stroke-amber-500";
  return "stroke-red-500";
}
