"use client";

import { StatusBadge } from "@/components/b2b/StatusBadge";
import { CriteriaList } from "@/components/b2b/rubrics/CriteriaList";
import type { AssignmentInput, RubricCriterion } from "@/lib/b2b/api";
import { isAiType } from "@/lib/b2b/scheduleForm";
import { LANGUAGE_LABEL } from "./display";
import { useProblemTitles } from "./useProblemTitles";

/** The content fields both the snapshot and a draft carry. */
export type GuidanceContent = Pick<
  AssignmentInput,
  "interviewType" | "durationMinutes" | "role" | "experience" | "language" | "targetCompany" | "jobDescription" | "topics" | "questions" | "passingScore" | "codingProblemIds" | "systemDesignProblemId"
>;

/** A scoring rubric as the summary shows it: the frozen version once published, criteria when known. */
export type RubricSummary = { name: string; version?: number | null; criteria?: RubricCriterion[] };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-[13.5px] text-foreground">{children}</dd>
    </div>
  );
}

/** Read-only view of what each student's interview will be built from. */
export function GuidanceSummary({ content, typeLabel, rubric }: { content: GuidanceContent; typeLabel: string; rubric?: RubricSummary | null }) {
  const ai = isAiType(content.interviewType);
  const topics = content.topics ?? [];
  const questions = content.questions ?? [];
  const coding = content.interviewType === "coding_practice" ? (content.codingProblemIds ?? []) : [];
  const titles = useProblemTitles(coding, content.interviewType === "system_design" ? content.systemDesignProblemId : null);
  return (
    <div className="space-y-5">
      <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        <Row label="Type">{typeLabel}</Row>
        <Row label="Duration">{content.durationMinutes} minutes</Row>
        {content.role ? <Row label="Role">{content.role}</Row> : null}
        <Row label="Experience">{content.experience ? `${content.experience} ${content.experience === 1 ? "year" : "years"}` : "Fresher"}</Row>
        <Row label="Language">{LANGUAGE_LABEL[content.language === "hi" ? "hi" : "en"]}</Row>
        {content.targetCompany ? <Row label="Target company">{content.targetCompany}</Row> : null}
        {content.passingScore != null ? <Row label="Passing score">{content.passingScore} / 100</Row> : null}
        {ai && rubric !== undefined ? <Row label="Scoring rubric">{rubric ? `${rubric.name}${rubric.version ? ` (version ${rubric.version})` : ""}` : "None"}</Row> : null}
        {content.interviewType === "system_design" ? (
          <Row label="System design problem">{content.systemDesignProblemId ? (titles[content.systemDesignProblemId] ?? content.systemDesignProblemId) : "Not chosen"}</Row>
        ) : null}
      </dl>

      {content.interviewType === "coding_practice" ? (
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold text-foreground">
            Coding problems <span className="font-normal text-muted-foreground">({coding.length})</span>
          </h3>
          {coding.length ? (
            <ol className="mt-2 space-y-1.5">
              {coding.map((id, i) => (
                <li key={id} className="flex items-start gap-2 rounded-lg border border-border px-3 py-2 text-[13px]">
                  <span className="w-5 shrink-0 font-mono text-[12px] text-muted-foreground">{i + 1}.</span>
                  <span className="min-w-0 flex-1 break-words text-foreground">{titles[id] ?? id}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-1 text-[13px] text-muted-foreground">Not chosen.</p>
          )}
        </div>
      ) : null}

      {content.jobDescription ? (
        <details className="rounded-xl border border-border bg-background/60 px-4 py-3">
          <summary className="cursor-pointer text-[13.5px] font-medium text-foreground">Job description</summary>
          <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-muted-foreground">{content.jobDescription}</p>
        </details>
      ) : null}

      {ai ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold text-foreground">Topics</h3>
            {topics.length ? (
              <ul className="mt-2 space-y-1.5">
                {topics.map((t) => (
                  <li key={t.name} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-[13px]">
                    <span className="min-w-0 break-words font-medium text-foreground">{t.name}</span>
                    <span className="text-[12px] text-muted-foreground">
                      Weight {t.weight} · {t.depth}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[13px] text-muted-foreground">No topics. The interviewer follows the usual plan for this type.</p>
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold text-foreground">Questions</h3>
            {questions.length ? (
              <ol className="mt-2 space-y-1.5">
                {questions.map((q, i) => (
                  <li key={i} className="flex items-start gap-2 rounded-lg border border-border px-3 py-2 text-[13px]">
                    <span className="w-5 shrink-0 font-mono text-[12px] text-muted-foreground">{i + 1}.</span>
                    <span className="min-w-0 flex-1 break-words text-foreground">{q.text}</span>
                    <StatusBadge status={q.required ? "scheduled" : "draft"} label={q.required ? "Required" : "Optional"} />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-1 text-[13px] text-muted-foreground">No set questions.</p>
            )}
          </div>
        </div>
      ) : null}

      {ai && rubric?.criteria?.length ? (
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold text-foreground">
            Rubric criteria <span className="font-normal text-muted-foreground">({rubric.criteria.length})</span>
          </h3>
          <div className="mt-2">
            <CriteriaList criteria={rubric.criteria} showDescriptions={false} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
