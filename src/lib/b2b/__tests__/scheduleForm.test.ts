import { describe, expect, it } from "vitest";
import type { AssignmentDto, ScheduleOptionsDto } from "../api";
import {
  baseField,
  dayBoundsIso,
  defaultWindow,
  emptyForm,
  firstErrorStep,
  formFromAssignment,
  isAiType,
  isoToZonedLocal,
  monthlyQuota,
  moveItem,
  normaliseQuestions,
  normaliseTopics,
  quotaMonthLabel,
  quotaShortfall,
  stepOfField,
  toAssignmentInput,
  validateExtendedClose,
  validateForm,
  validateStep,
  withInterviewType,
  withPreselectedBatch,
  zonedLocalToIso,
  type ScheduleFormState,
  type ValidationContext,
} from "../scheduleForm";

const IST = "Asia/Kolkata";
const NOW = new Date("2026-11-29T06:00:00.000Z"); // 11:30 IST

const types: ScheduleOptionsDto["types"] = [
  { key: "technical_screening", label: "Technical screening", description: "", kind: "round", durations: [15, 30], enabled: true },
  { key: "managerial", label: "Managerial", description: "", kind: "round", durations: [20], enabled: false },
  { key: "coding_practice", label: "Coding", description: "", kind: "coding", durations: [45, 60], enabled: true },
  { key: "system_design", label: "System design", description: "", kind: "system_design", durations: [45], enabled: true },
];

const ctx = (mode: ValidationContext["mode"] = "publish"): ValidationContext => ({ types, timeZone: IST, now: NOW, mode });

function filled(patch: Partial<ScheduleFormState> = {}): ScheduleFormState {
  return {
    ...emptyForm(NOW, IST),
    title: "Week 1 screening",
    interviewType: "technical_screening",
    durationMinutes: 30,
    role: "Backend developer",
    batchIds: ["b1"],
    ...patch,
  };
}

describe("timezone conversion", () => {
  it("reads a datetime-local value as a wall clock in the institute timezone", () => {
    expect(zonedLocalToIso("2026-12-01T10:00", IST)).toBe("2026-12-01T04:30:00.000Z");
    expect(zonedLocalToIso("2026-12-01T10:00", "UTC")).toBe("2026-12-01T10:00:00.000Z");
  });

  it("handles zones with daylight saving on both sides of the change", () => {
    expect(zonedLocalToIso("2026-07-01T09:00", "America/New_York")).toBe("2026-07-01T13:00:00.000Z");
    expect(zonedLocalToIso("2026-12-01T09:00", "America/New_York")).toBe("2026-12-01T14:00:00.000Z");
  });

  it("round-trips ISO back to the same wall clock", () => {
    expect(isoToZonedLocal("2026-12-01T04:30:00.000Z", IST)).toBe("2026-12-01T10:00");
    expect(isoToZonedLocal("2026-11-30T18:45:00.000Z", IST)).toBe("2026-12-01T00:15");
  });

  it("rejects values that aren't a real date-time", () => {
    expect(zonedLocalToIso("", IST)).toBeNull();
    expect(zonedLocalToIso("2026-02-31T10:00", IST)).toBeNull();
    expect(zonedLocalToIso("2026-12-01 10:00", IST)).toBeNull();
    expect(zonedLocalToIso("2026-12-01T25:00", IST)).toBeNull();
    expect(isoToZonedLocal("not a date", IST)).toBe("");
  });

  it("defaults to tomorrow 10:00 for 7 days, using the institute's date (not the browser's)", () => {
    expect(defaultWindow(NOW, IST)).toEqual({ opensAt: "2026-11-30T10:00", closesAt: "2026-12-07T10:00" });
    // 20:00 UTC on the 29th is already the 30th in India.
    expect(defaultWindow(new Date("2026-11-29T20:00:00Z"), IST).opensAt).toBe("2026-12-01T10:00");
    // Month rollover.
    expect(defaultWindow(new Date("2026-12-30T06:00:00Z"), IST)).toEqual({ opensAt: "2026-12-31T10:00", closesAt: "2027-01-07T10:00" });
  });

  it("turns an inclusive day range into ISO bounds", () => {
    expect(dayBoundsIso("2026-12-01", "2026-12-31", IST)).toEqual({ from: "2026-11-30T18:30:00.000Z", to: "2026-12-31T18:29:59.999Z" });
    expect(dayBoundsIso("", "bad", IST)).toEqual({});
  });
});

describe("form <-> API input", () => {
  it("builds the request body in ISO and drops content that doesn't apply to the type", () => {
    const state = filled({
      topics: [{ name: "  Data   structures ", weight: 4, depth: "advanced" }, { name: " ", weight: 2, depth: "basic" }],
      questions: [{ text: " Tell me about a project ", required: true }, { text: "", required: false }],
      students: [{ clerkId: "u1", name: "Asha", email: "a@x.in" }],
      targetCompany: "  ",
      passingScore: "60",
    });
    const input = toAssignmentInput(state, IST);
    expect(input.opensAt).toBe("2026-11-30T04:30:00.000Z");
    expect(input.closesAt).toBe("2026-12-07T04:30:00.000Z");
    expect(input.topics).toEqual([{ name: "Data structures", weight: 4, depth: "advanced" }]);
    expect(input.questions).toEqual([{ text: "Tell me about a project", required: true }]);
    expect(input.audience).toEqual({ batchIds: ["b1"], clerkIds: ["u1"] });
    expect(input.targetCompany).toBeNull();
    expect(input.passingScore).toBe(60);
    expect(input.codingProblemIds).toEqual([]);
    expect(input.systemDesignProblemId).toBeNull();

    const coding = toAssignmentInput(filled({ interviewType: "coding_practice", durationMinutes: 45, codingProblemIds: ["p1"], topics: [{ name: "x", weight: 1, depth: "basic" }] }), IST);
    expect(coding.topics).toEqual([]);
    expect(coding.codingProblemIds).toEqual(["p1"]);
  });

  it("loads a saved draft back into the form in the institute timezone", () => {
    const dto = {
      title: "T",
      interviewType: "coding_practice",
      durationMinutes: 45,
      role: undefined,
      experience: 2,
      language: "hi",
      targetCompany: null,
      jobDescription: null,
      topics: [],
      questions: [],
      passingScore: null,
      codingProblemIds: ["p1", "p2"],
      systemDesignProblemId: null,
      audience: { batchIds: ["b1"], clerkIds: ["u1"], batches: [{ id: "b1", name: "CSE A" }], students: [{ clerkId: "u1", name: "Asha", email: null }] },
      opensAt: "2026-12-01T04:30:00.000Z",
      closesAt: "2026-12-08T04:30:00.000Z",
      notes: null,
    } as unknown as AssignmentDto;
    const form = formFromAssignment(dto, IST);
    expect(form).toMatchObject({ role: "", experience: "2", language: "hi", passingScore: "", opensAt: "2026-12-01T10:00", closesAt: "2026-12-08T10:00", codingProblemIds: ["p1", "p2"] });
    expect(form.students).toEqual([{ clerkId: "u1", name: "Asha", email: null }]);
    expect(toAssignmentInput(form, IST).opensAt).toBe(dto.opensAt);
  });

  it("keeps the duration when the new type allows it, otherwise picks the first allowed one", () => {
    const base = filled({ durationMinutes: 30 });
    expect(withInterviewType(base, "coding_practice", types).durationMinutes).toBe(45);
    expect(withInterviewType({ ...base, durationMinutes: 15 }, "technical_screening", types).durationMinutes).toBe(15);
  });
});

describe("topics and questions", () => {
  it("normalises weight and depth and drops blank rows", () => {
    expect(normaliseTopics([{ name: "SQL", weight: 9 as never, depth: "expert" as never }, { name: "", weight: 1, depth: "basic" }])).toEqual([
      { name: "SQL", weight: 5, depth: "intermediate" },
    ]);
    expect(normaliseQuestions([{ text: "  Why us? ", required: 1 as never }])).toEqual([{ text: "Why us?", required: true }]);
  });

  it("moves an item up or down and ignores moves past the ends", () => {
    expect(moveItem(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    const same = ["a", "b"];
    expect(moveItem(same, 0, -1)).toBe(same);
    expect(moveItem(same, 1, 1)).toBe(same);
  });

  it("knows which types are AI interviews", () => {
    expect(isAiType("all_round")).toBe(true);
    expect(isAiType("coding_practice")).toBe(false);
    expect(isAiType("system_design")).toBe(false);
    expect(isAiType("")).toBe(false);
  });
});

describe("validation", () => {
  it("accepts a complete form", () => {
    expect(validateForm(filled(), ctx())).toEqual({});
  });

  it("checks type, plan, duration and window", () => {
    const e = validateForm(filled({ title: "", interviewType: "managerial", closesAt: "2026-11-30T09:00" }), ctx());
    expect(e.title).toBeTruthy();
    expect(e.interviewType).toContain("not in your plan");
    expect(e.closesAt).toContain("after the opening");
    expect(validateForm(filled({ durationMinutes: 20 }), ctx()).durationMinutes).toBeTruthy();
    expect(validateForm(filled({ closesAt: "2027-02-01T10:00" }), ctx()).closesAt).toContain("60 days");
    expect(validateForm(filled({ opensAt: "2026-11-01T10:00", closesAt: "2026-11-02T10:00" }), ctx()).closesAt).toContain("already passed");
    // A draft with an old window can still be saved; it just can't be published.
    expect(validateForm(filled({ opensAt: "2026-11-01T10:00", closesAt: "2026-11-02T10:00" }), ctx("save")).closesAt).toBeUndefined();
    expect(validateForm(filled({ title: "x".repeat(121) }), ctx()).title).toBeTruthy();
  });

  it("needs recipients, a role and problems only when publishing", () => {
    const bare = filled({ batchIds: [], role: "" });
    expect(validateForm(bare, ctx("save"))).toEqual({});
    const e = validateForm(bare, ctx("publish"));
    expect(e.audience).toBeTruthy();
    expect(e.role).toBeTruthy();
    expect(validateForm(filled({ interviewType: "coding_practice", durationMinutes: 45 }), ctx()).codingProblemIds).toBeTruthy();
    expect(validateForm(filled({ interviewType: "coding_practice", durationMinutes: 45, codingProblemIds: Array.from({ length: 11 }, (_, i) => `p${i}`) }), ctx("save")).codingProblemIds).toContain("at most 10");
    expect(validateForm(filled({ interviewType: "system_design", durationMinutes: 45 }), ctx()).systemDesignProblemId).toBeTruthy();
  });

  it("enforces the topic and question limits from the contract", () => {
    const topics = Array.from({ length: 16 }, (_, i) => ({ name: `T${i}`, weight: 3 as const, depth: "basic" as const }));
    expect(validateForm(filled({ topics }), ctx()).topics).toContain("15");
    expect(validateForm(filled({ topics: [{ name: "SQL", weight: 3, depth: "basic" }, { name: "sql", weight: 2, depth: "basic" }] }), ctx()).topics).toContain("once");
    expect(validateForm(filled({ topics: [{ name: " ", weight: 3, depth: "basic" }] }), ctx()).topics).toContain("name");
    const questions = Array.from({ length: 21 }, () => ({ text: "Q", required: false }));
    expect(validateForm(filled({ questions }), ctx()).questions).toContain("20");
    expect(validateForm(filled({ questions: [{ text: "x".repeat(501), required: true }] }), ctx()).questions).toContain("500");
  });

  it("checks experience and passing score as whole numbers in range", () => {
    expect(validateForm(filled({ experience: "41" }), ctx()).experience).toBeTruthy();
    expect(validateForm(filled({ experience: "2.5" }), ctx()).experience).toBeTruthy();
    expect(validateForm(filled({ passingScore: "101" }), ctx()).passingScore).toBeTruthy();
    expect(validateForm(filled({ passingScore: "" }), ctx()).passingScore).toBeUndefined();
  });

  it("returns only one step's errors for Next, and finds the first step with an error", () => {
    const state = filled({ title: "", batchIds: [], role: "" });
    expect(Object.keys(validateStep(state, 1, ctx()))).toEqual(["title"]);
    expect(Object.keys(validateStep(state, 2, ctx()))).toEqual(["audience"]);
    expect(firstErrorStep(validateForm(state, ctx()))).toBe(1);
    expect(firstErrorStep({ role: "x" })).toBe(3);
    expect(firstErrorStep({})).toBeNull();
  });

  it("maps server field paths to the step that shows them", () => {
    expect(baseField("topics[2].name")).toBe("topics");
    expect(baseField("audience.batchIds")).toBe("audience");
    expect(baseField("something")).toBeNull();
    expect(stepOfField("closesAt")).toBe(1);
    expect(stepOfField("audience.clerkIds")).toBe(2);
    expect(stepOfField("questions.0.text")).toBe(3);
    expect(stepOfField(undefined)).toBe(4);
  });

  it("checks an extended closing time", () => {
    const current = { opensAt: "2026-11-30T04:30:00.000Z", closesAt: "2026-12-07T04:30:00.000Z" };
    expect(validateExtendedClose("2026-12-10T10:00", current, IST, NOW)).toBeNull();
    expect(validateExtendedClose("2026-12-05T10:00", current, IST, NOW)).toContain("after the current");
    expect(validateExtendedClose("2027-03-01T10:00", current, IST, NOW)).toContain("60 days");
    expect(validateExtendedClose("", current, IST, NOW)).toBeTruthy();
  });
});

describe("monthly quota", () => {
  it("reports what's left, or no limit", () => {
    expect(monthlyQuota({ maxScheduledPerMonth: 100, usedThisMonth: 30 })).toEqual({ used: 30, limit: 100, left: 70 });
    expect(monthlyQuota({ maxScheduledPerMonth: 10, usedThisMonth: 12 }).left).toBe(0);
    expect(monthlyQuota({ maxScheduledPerMonth: null, usedThisMonth: 5 })).toEqual({ used: 5, limit: null, left: null });
  });
});

describe("monthly limit", () => {
  const opts = { maxScheduledPerMonth: 100, usedThisMonth: 90 };

  it("names the month the window opens in, in the institute timezone", () => {
    // 30 Nov 20:00 UTC is already 1 Dec in IST.
    expect(quotaMonthLabel("2026-11-30T20:00:00.000Z", IST)).toBe("December 2026");
    expect(quotaMonthLabel("2026-11-30T20:00:00.000Z", "UTC")).toBe("November 2026");
  });

  it("warns when the students don't fit in what is left this month", () => {
    expect(quotaShortfall(opts, "2026-11-30T04:30:00.000Z", 15, IST, NOW)).toEqual({ left: 10, over: 5 });
    expect(quotaShortfall(opts, "2026-11-30T04:30:00.000Z", 10, IST, NOW)).toBeNull();
  });

  it("says nothing for another month, no limit, or a bad date", () => {
    expect(quotaShortfall(opts, "2026-12-02T04:30:00.000Z", 50, IST, NOW)).toBeNull();
    expect(quotaShortfall({ maxScheduledPerMonth: null, usedThisMonth: 90 }, "2026-11-30T04:30:00.000Z", 500, IST, NOW)).toBeNull();
    expect(quotaShortfall(opts, "not a date", 50, IST, NOW)).toBeNull();
  });
});

describe("withPreselectedBatch", () => {
  const batches = [{ id: "b1" }, { id: "b2" }];
  it("ticks an active batch on a new form", () => {
    expect(withPreselectedBatch(emptyForm(NOW, IST), "b2", batches).batchIds).toEqual(["b2"]);
  });
  it("leaves the form alone for a missing, unknown or already-chosen batch", () => {
    const empty = emptyForm(NOW, IST);
    expect(withPreselectedBatch(empty, null, batches)).toBe(empty);
    expect(withPreselectedBatch(empty, "archived", batches)).toBe(empty);
    const chosen = { ...empty, batchIds: ["b1"] };
    expect(withPreselectedBatch(chosen, "b2", batches)).toBe(chosen);
  });
});
