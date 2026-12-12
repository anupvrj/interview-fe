import { describe, expect, it } from "vitest";
import { RUBRIC_LIMITS, type AssignmentDto } from "@/lib/b2b/api";
import { emptyForm, formFromAssignment, rubricAllowsType, rubricsForType, toAssignmentInput, validateForm, withInterviewType, type ScheduleFormState } from "@/lib/b2b/scheduleForm";
import { emptyRubricForm, formFromRubric, newCriterion, rubricErrorKey, rubricTypeLabels, sampleCriteria, toRubricInput, typesSummary, validateRubric, weightShares } from "../rubricModel";

describe("validateRubric", () => {
  it("needs a name and a label on every criterion", () => {
    const errors = validateRubric(emptyRubricForm());
    expect(errors.name).toBe("Give this rubric a name.");
    expect(errors["criteria.0.label"]).toMatch(/Name this criterion/);
  });

  it("mirrors RUBRIC_LIMITS and keys errors like the server", () => {
    const long = (n: number) => "x".repeat(n + 1);
    const errors = validateRubric({
      name: long(RUBRIC_LIMITS.nameMax),
      description: long(RUBRIC_LIMITS.descriptionMax),
      interviewTypes: [],
      criteria: [newCriterion({ label: "A", description: long(RUBRIC_LIMITS.criterionDescriptionMax) }), newCriterion({ label: long(RUBRIC_LIMITS.criterionLabelMax) }), newCriterion({ label: " a " })],
    });
    expect(Object.keys(errors).sort()).toEqual(["criteria.0.description", "criteria.1.label", "criteria.2.label", "description", "name"]);
    expect(errors["criteria.2.label"]).toBe("Another criterion already has this name.");
  });

  it("limits the number of criteria", () => {
    expect(validateRubric({ ...emptyRubricForm(), name: "R", criteria: [] }).criteria).toBe("Add at least one criterion.");
    const many = Array.from({ length: RUBRIC_LIMITS.criteriaMax + 1 }, (_, i) => newCriterion({ label: `C${i}` }));
    expect(validateRubric({ ...emptyRubricForm(), name: "R", criteria: many }).criteria).toBe(`Use at most ${RUBRIC_LIMITS.criteriaMax} criteria.`);
  });

  it("accepts the sample", () => {
    expect(validateRubric({ ...emptyRubricForm(), name: "Sample", criteria: sampleCriteria() })).toEqual({});
    expect(sampleCriteria().map((c) => c.label)).toEqual(["Communication", "Problem solving", "Technical depth", "Structure"]);
  });
});

describe("weightShares", () => {
  it("gives whole percents that add up to 100", () => {
    expect(weightShares([{ weight: 1 }, { weight: 1 }, { weight: 1 }])).toEqual([34, 33, 33]);
    expect(weightShares([{ weight: 3 }, { weight: 4 }, { weight: 4 }, { weight: 2 }]).reduce((a, b) => a + b, 0)).toBe(100);
    expect(weightShares([{ weight: 5 }])).toEqual([100]);
    expect(weightShares([])).toEqual([]);
  });
});

describe("rubricErrorKey", () => {
  it("maps server fields to editor keys", () => {
    expect(rubricErrorKey("criteria.2.label")).toBe("criteria.2.label");
    expect(rubricErrorKey("criteria[1].description")).toBe("criteria.1.description");
    expect(rubricErrorKey("criteria.3")).toBe("criteria.3.label");
    expect(rubricErrorKey("name")).toBe("name");
    expect(rubricErrorKey("criteria")).toBe("criteria");
    expect(rubricErrorKey("expectedVersion")).toBeNull();
    expect(rubricErrorKey(undefined)).toBeNull();
  });
});

describe("toRubricInput / formFromRubric", () => {
  it("trims, keeps criterion keys, orders types like the catalogue", () => {
    const state = formFromRubric({
      name: "  Tech   round ",
      description: " d ",
      interviewTypes: ["managerial", "general_screening"],
      criteria: [{ key: "communication", label: " Communication ", description: " clear ", weight: 4 }],
    });
    state.criteria.push(newCriterion({ label: "New one", weight: 2 }));
    expect(toRubricInput(state)).toEqual({
      name: "Tech round",
      description: "d",
      interviewTypes: ["general_screening", "managerial"],
      criteria: [
        { key: "communication", label: "Communication", description: "clear", weight: 4 },
        { label: "New one", description: "", weight: 2 },
      ],
    });
  });

  it("labels types from the catalogue with fallbacks", () => {
    const labels = rubricTypeLabels([{ key: "managerial", label: "Manager round", description: "", kind: "round", durations: [20], enabled: true }]);
    expect(labels.managerial).toBe("Manager round");
    expect(labels.all_round).toBe("All-in-one interview");
    expect(typesSummary([], labels)).toBe("Any AI interview");
    expect(typesSummary(["managerial"], labels)).toBe("Manager round");
  });
});

describe("schedule form: rubric rules", () => {
  const IST = "Asia/Kolkata";
  const types = [
    { key: "technical_screening" as const, label: "Technical", description: "", kind: "round" as const, durations: [30], enabled: true },
    { key: "managerial" as const, label: "Managerial", description: "", kind: "round" as const, durations: [20], enabled: true },
    { key: "coding_practice" as const, label: "Coding", description: "", kind: "coding" as const, durations: [45], enabled: true },
  ];
  const rubrics = [
    { familyId: "any", name: "Any", interviewTypes: [] },
    { familyId: "tech", name: "Tech only", interviewTypes: ["technical_screening" as const] },
  ];
  const state = (p: Partial<ScheduleFormState>): ScheduleFormState => ({ ...emptyForm(new Date("2026-11-29T06:00:00Z"), IST), title: "T", interviewType: "technical_screening", durationMinutes: 30, ...p });

  it("allows a rubric only for AI types it lists (empty = any AI type)", () => {
    expect(rubricAllowsType(rubrics[0], "managerial")).toBe(true);
    expect(rubricAllowsType(rubrics[0], "coding_practice")).toBe(false);
    expect(rubricAllowsType(rubrics[0], "system_design")).toBe(false);
    expect(rubricAllowsType(rubrics[1], "managerial")).toBe(false);
    expect(rubricsForType(rubrics, "technical_screening").map((r) => r.familyId)).toEqual(["any", "tech"]);
    expect(rubricsForType(rubrics, "managerial").map((r) => r.familyId)).toEqual(["any"]);
    expect(rubricsForType(undefined, "managerial")).toEqual([]);
  });

  it("clears the rubric when the type changes to one that can't use it", () => {
    expect(withInterviewType(state({ rubricFamilyId: "tech" }), "managerial", types, rubrics).rubricFamilyId).toBe("");
    expect(withInterviewType(state({ rubricFamilyId: "any" }), "managerial", types, rubrics).rubricFamilyId).toBe("any");
    expect(withInterviewType(state({ rubricFamilyId: "any" }), "coding_practice", types, rubrics).rubricFamilyId).toBe("");
  });

  it("sends the rubric for AI types only, and null when none", () => {
    expect(toAssignmentInput(state({ rubricFamilyId: "tech" }), IST).rubricFamilyId).toBe("tech");
    expect(toAssignmentInput(state({ rubricFamilyId: "" }), IST).rubricFamilyId).toBeNull();
    expect(toAssignmentInput(state({ interviewType: "coding_practice", rubricFamilyId: "any" }), IST).rubricFamilyId).toBeNull();
  });

  it("flags an archived or mismatched rubric when the active list is known", () => {
    const ctx = { types, timeZone: IST, now: new Date("2026-11-29T06:00:00Z"), mode: "save" as const, rubrics };
    expect(validateForm(state({ rubricFamilyId: "gone" }), ctx).rubricFamilyId).toMatch(/archived or removed/);
    expect(validateForm(state({ interviewType: "managerial", durationMinutes: 20, rubricFamilyId: "tech" }), ctx).rubricFamilyId).toMatch(/isn't set up for this interview type/);
    expect(validateForm(state({ rubricFamilyId: "tech" }), ctx).rubricFamilyId).toBeUndefined();
  });

  it("reads the rubric back from a draft", () => {
    const dto = { rubricFamilyId: null, rubric: { familyId: "tech", version: null, name: "Tech only" } } as unknown as AssignmentDto;
    const base = { title: "T", interviewType: "technical_screening", audience: { batchIds: [], clerkIds: [], batches: [], students: [] }, opensAt: "2027-01-10T04:30:00.000Z", closesAt: "2027-01-17T04:30:00.000Z" };
    expect(formFromAssignment({ ...base, ...dto } as AssignmentDto, IST).rubricFamilyId).toBe("tech");
    expect(formFromAssignment({ ...base, rubricFamilyId: "any", rubric: null } as unknown as AssignmentDto, IST).rubricFamilyId).toBe("any");
    expect(formFromAssignment({ ...base, rubric: null } as unknown as AssignmentDto, IST).rubricFamilyId).toBe("");
  });
});
