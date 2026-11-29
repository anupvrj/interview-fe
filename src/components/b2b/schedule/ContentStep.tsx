"use client";

import { FormSection, SelectField, TextAreaField, TextField } from "@/components/b2b/form";
import { InstituteScheduleRoundFields } from "@/components/institute/InstituteScheduleRoundFields";
import { RubricPicker } from "@/components/b2b/rubrics/RubricPicker";
import type { RubricDetailState } from "@/components/b2b/rubrics/useRubricDetail";
import { LIMITS, isAiType, type FieldErrors, type ScheduleFormState, type ScheduleRubric } from "@/lib/b2b/scheduleForm";
import { QuestionsEditor, TopicsEditor } from "./GuidanceEditors";

type Props = {
  institutionId: string;
  state: ScheduleFormState;
  errors: FieldErrors;
  /** Active rubrics from schedule options. */
  rubrics: ScheduleRubric[] | undefined;
  rubricDetail: RubricDetailState;
  onRefreshRubrics: () => Promise<void>;
  onChange: (patch: Partial<ScheduleFormState>) => void;
};

const LANGUAGE_OPTIONS = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
];

/** Step 3: what the interview is about. AI types get topics and questions; coding and system design get a problem picker. */
export function ContentStep({ institutionId, state, errors, rubrics, rubricDetail, onRefreshRubrics, onChange }: Props) {
  const ai = isAiType(state.interviewType);
  const problemRound = state.interviewType === "coding_practice" || state.interviewType === "system_design" ? state.interviewType : null;
  return (
    <div className="space-y-6">
      <FormSection title="The role" description="The interviewer pitches questions at this role and experience.">
        <TextField
          label="Role"
          required={ai}
          value={state.role}
          onChange={(role) => onChange({ role })}
          placeholder="e.g. Java backend developer"
          error={errors.role}
        />
        <TextField
          label="Experience (years)"
          type="number"
          min={0}
          max={LIMITS.experienceMax}
          value={state.experience}
          onChange={(experience) => onChange({ experience })}
          error={errors.experience}
          hint="Use 0 for freshers."
        />
        <TextField label="Target company" value={state.targetCompany} onChange={(targetCompany) => onChange({ targetCompany })} placeholder="Optional" error={errors.targetCompany} />
        <SelectField label="Language" value={state.language} onChange={(v) => onChange({ language: v === "hi" ? "hi" : "en" })} options={LANGUAGE_OPTIONS} />
        <TextField
          label="Passing score"
          type="number"
          min={0}
          max={100}
          value={state.passingScore}
          onChange={(passingScore) => onChange({ passingScore })}
          placeholder="Optional, 0–100"
          error={errors.passingScore}
          hint="Used to mark students as passed in reports."
        />
        <TextAreaField
          label="Job description"
          value={state.jobDescription}
          onChange={(jobDescription) => onChange({ jobDescription })}
          rows={5}
          placeholder="Optional. Paste the job description so questions match it."
          error={errors.jobDescription}
          hint={`${state.jobDescription.length.toLocaleString("en-IN")} / ${LIMITS.jobDescription.toLocaleString("en-IN")}`}
        />
      </FormSection>

      {ai ? (
        <div className="grid gap-6">
          <TopicsEditor topics={state.topics} onChange={(topics) => onChange({ topics })} error={errors.topics} />
          <QuestionsEditor questions={state.questions} onChange={(questions) => onChange({ questions })} error={errors.questions} />
          <RubricPicker
            institutionId={institutionId}
            interviewType={state.interviewType}
            value={state.rubricFamilyId}
            rubrics={rubrics}
            detail={rubricDetail}
            onRefresh={onRefreshRubrics}
            error={errors.rubricFamilyId}
            onChange={(rubricFamilyId) => onChange({ rubricFamilyId })}
          />
        </div>
      ) : null}

      {problemRound ? (
        <div className="space-y-2">
          <InstituteScheduleRoundFields
            idPrefix="assignment"
            roundType={problemRound}
            onRoundTypeChange={() => undefined}
            showTypeSelector={false}
            codingProblemIds={state.codingProblemIds}
            onCodingProblemIdsChange={(codingProblemIds) => onChange({ codingProblemIds })}
            systemDesignProblemId={state.systemDesignProblemId}
            onSystemDesignProblemIdChange={(systemDesignProblemId) => onChange({ systemDesignProblemId })}
          />
          {problemRound === "coding_practice" ? <p className="text-[12px] text-muted-foreground">Choose 1 to {LIMITS.codingProblemsMax} problems.</p> : null}
          {errors.codingProblemIds || errors.systemDesignProblemId ? (
            <p role="alert" className="text-[12px] font-medium text-destructive">
              {errors.codingProblemIds ?? errors.systemDesignProblemId}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
