import { describe, expect, it } from "vitest";
import type { PracticeLimitsDto, PracticeTypeDto } from "@/lib/b2b/api";
import {
  aiRoundCards,
  allRoundOffered,
  allowanceText,
  interviewSetupView,
  institutePractice,
  isPracticeTypeShown,
  practiceNoticeCopy,
  practiceNoticeForType,
  practiceNoticeFromRefusal,
  practiceTypeLabel,
  selfPracticeOff,
  withPracticeAllowance,
  type RoundCard,
} from "../practiceDisplay";
import { formatShortDate, formatShortDateTime } from "../dates";
import type { InterviewCategoryCatalog } from "@/lib/interviewCategories";

function type(over: Partial<PracticeTypeDto> & Pick<PracticeTypeDto, "key">): PracticeTypeDto {
  return { label: "Technical Screening", enabled: true, allowed: true, window: "week", limit: 3, used: 1, remaining: 2, resetsAt: "2026-11-29T18:30:00.000Z", reason: null, ...over };
}

const personal: PracticeLimitsDto = { context: "personal", institute: null, timezone: "Asia/Kolkata", selfPracticeEnabled: true, types: [] };

function institute(types: PracticeTypeDto[], selfPracticeEnabled = true): PracticeLimitsDto {
  return { context: "institute", institute: { id: "i1", name: "ABC College" }, timezone: "Asia/Kolkata", selfPracticeEnabled, types };
}

const noop = () => undefined;
function card(key: string, typeKey: RoundCard["typeKey"], meta = "60 MIN"): RoundCard {
  return { key, typeKey, emblem: "voice", title: key, description: "", meta, onClick: noop };
}

describe("allowanceText", () => {
  it("says how many are left in the window", () => {
    expect(allowanceText(type({ key: "technical_screening" }))).toBe("2 of 3 left this week");
    expect(allowanceText(type({ key: "managerial", window: "day", limit: 1, used: 0, remaining: 1 }))).toBe("1 of 1 left today");
    expect(allowanceText(type({ key: "managerial", window: "month", limit: 10, used: 10, remaining: 0 }))).toBe("0 of 10 left this month");
    expect(allowanceText(type({ key: "managerial", window: "total", limit: 5, used: 2, remaining: 3 }))).toBe("3 of 5 left in total");
  });

  it("says Unlimited when there is no limit", () => {
    expect(allowanceText(type({ key: "coding_practice", limit: null, remaining: null }))).toBe("Unlimited");
    expect(allowanceText(type({ key: "coding_practice", window: "unlimited", limit: null, remaining: null }))).toBe("Unlimited");
  });

  it("works out what's left when the server omits it", () => {
    expect(allowanceText(type({ key: "managerial", limit: 3, used: 5, remaining: null }))).toBe("0 of 3 left this week");
  });
});

describe("personal workspace looks exactly as before", () => {
  const cards = [card("all-round", "all_round", "15–30 MIN"), card("/coding", "coding_practice"), card("/peer", null, "LIVE")];

  it("treats missing data and the personal context as 'no institute'", () => {
    expect(institutePractice(undefined)).toBeNull();
    expect(institutePractice(personal)).toBeNull();
    expect(selfPracticeOff(personal)).toBe(false);
  });

  it("keeps every card and its footer untouched", () => {
    expect(withPracticeAllowance(cards, personal)).toBe(cards);
    expect(withPracticeAllowance(cards, undefined)).toBe(cards);
  });

  it("never blocks or hides a type", () => {
    expect(isPracticeTypeShown(personal, "system_design")).toBe(true);
    expect(practiceNoticeForType(personal, "technical_screening")).toBeNull();
    expect(practiceNoticeForType(undefined, "all_round")).toBeNull();
  });
});

describe("institute workspace cards", () => {
  const data = institute([
    type({ key: "all_round", label: "All-round", limit: null, remaining: null }),
    type({ key: "coding_practice", label: "Coding round", limit: 3, used: 1, remaining: 2 }),
    type({ key: "system_design", label: "System design", enabled: false, allowed: false, reason: "TYPE_DISABLED" }),
  ]);

  it("drops types that are off or missing, tags the rest, keeps peer interviews", () => {
    const out = withPracticeAllowance(
      [card("all-round", "all_round", "15–30 MIN"), card("technical_screening", "technical_screening", "30 MIN"), card("/coding", "coding_practice"), card("/sd", "system_design"), card("/peer", null, "LIVE")],
      data,
    );
    expect(out.map((c) => [c.key, c.meta])).toEqual([
      ["all-round", "15–30 MIN · UNLIMITED"],
      ["/coding", "60 MIN · 2 OF 3 LEFT THIS WEEK"],
      ["/peer", "LIVE"],
    ]);
  });

  it("hides every practice type when self-practice is off", () => {
    const off = institute([type({ key: "coding_practice" })], false);
    expect(selfPracticeOff(off)).toBe(true);
    expect(isPracticeTypeShown(off, "coding_practice")).toBe(false);
    expect(withPracticeAllowance([card("/coding", "coding_practice"), card("/peer", null)], off).map((c) => c.key)).toEqual(["/peer"]);
  });

  it("builds AI round cards from the category catalogue", () => {
    const picked: string[] = [];
    const [c] = aiRoundCards(
      [{ id: "managerial", name: "Managerial", shortDescription: "Lead people", emblem: "seats", order: 1, defaultDurationMinutes: 30, allowedDurations: [30], accessible: true }],
      (id) => picked.push(id),
    );
    expect(c).toMatchObject({ key: "managerial", typeKey: "managerial", emblem: "seats", title: "Managerial", meta: "30 MIN" });
    c.onClick();
    expect(picked).toEqual(["managerial"]);
  });
});

describe("practice notices", () => {
  it("is null when the type can start", () => {
    expect(practiceNoticeForType(institute([type({ key: "technical_screening" })]), "technical_screening")).toBeNull();
  });

  it("explains a reached limit with the reset date in the institute timezone", () => {
    const data = institute([type({ key: "technical_screening", allowed: false, used: 3, remaining: 0, reason: "SELF_PRACTICE_LIMIT" })]);
    const notice = practiceNoticeForType(data, "technical_screening")!;
    expect(notice.reason).toBe("SELF_PRACTICE_LIMIT");
    // 18:30 UTC on Sun 29 Nov is midnight on Mon 30 Nov in India.
    expect(practiceNoticeCopy(notice, "Asia/Kolkata")).toEqual({
      title: "Practice limit reached",
      body: "You've used all your Technical Screening practice sessions this week.",
      usage: "3 of 3 used",
      next: "You can practise again on Mon 30 Nov.",
    });
    expect(practiceNoticeCopy(notice, "UTC").next).toBe("You can practise again on Sun 29 Nov.");
  });

  it("points to the placement office when a total limit never resets", () => {
    const data = institute([type({ key: "managerial", label: "Managerial", window: "total", limit: 5, used: 5, remaining: 0, resetsAt: null, allowed: false, reason: "SELF_PRACTICE_LIMIT" })]);
    const copy = practiceNoticeCopy(practiceNoticeForType(data, "managerial")!);
    expect(copy.body).toBe("You've used all your Managerial practice sessions in total.");
    expect(copy.next).toBe("Ask your placement office if you need more.");
  });

  it("explains a switched-off institute and a type outside the plan", () => {
    const off = practiceNoticeForType(institute([type({ key: "all_round" })], false), "all_round")!;
    expect(off.reason).toBe("SELF_PRACTICE_OFF");
    expect(practiceNoticeCopy(off).body).toMatch(/switched off self-practice/);

    const missing = practiceNoticeForType(institute([]), "system_design")!;
    expect(missing).toMatchObject({ reason: "TYPE_DISABLED", label: "System design" });
    expect(practiceNoticeCopy(missing).body).toBe("System design practice isn't part of your institute's plan. You can still practise the other rounds.");
  });

  it("builds a notice from a 403 refusal", () => {
    const notice = practiceNoticeFromRefusal(
      { code: "SELF_PRACTICE_LIMIT", details: { typeKey: "coding_practice", window: "week", limit: 2, used: 2, resetsAt: "2026-12-01T00:00:00.000Z" } },
      "coding_practice",
      undefined,
    );
    expect(notice).toEqual({ reason: "SELF_PRACTICE_LIMIT", label: "Coding round", window: "week", limit: 2, used: 2, resetsAt: "2026-12-01T00:00:00.000Z" });
    expect(practiceNoticeFromRefusal({ code: "SELF_PRACTICE_OFF", details: null }, "general_screening", undefined)).toMatchObject({ reason: "SELF_PRACTICE_OFF", label: "General Screening" });
  });

  it("labels every type", () => {
    expect(practiceTypeLabel("culture_fit_hr")).toBe("Culture Fit / HR");
    expect(practiceTypeLabel("all_round")).toBe("All-in-one round");
  });
});

describe("dates", () => {
  it("formats short dates and times in a timezone", () => {
    expect(formatShortDate("2026-12-01T04:30:00.000Z", "Asia/Kolkata")).toBe("Tue 1 Dec");
    expect(formatShortDateTime("2026-12-01T04:30:00.000Z", "Asia/Kolkata")).toBe("Tue 1 Dec, 10:00");
    expect(formatShortDateTime("2026-12-01T00:05:00.000Z", "UTC")).toBe("Tue 1 Dec, 00:05");
    expect(formatShortDateTime("2026-12-01T04:30:00.000Z", "Asia/Kolkata", { withZone: true })).toBe("Tue 1 Dec, 10:00 GMT+5:30");
  });

  it("falls back for a bad date or timezone", () => {
    expect(formatShortDate("not a date")).toBe("");
    expect(formatShortDate("2026-12-01T12:00:00.000Z", "Not/AZone")).toMatch(/Dec$/);
  });
});

describe("all-in-one round and the setup page", () => {
  const catalog = (allRound: boolean): InterviewCategoryCatalog => ({ enabled: true, allRound, categories: [] });

  it("offers the all-in-one round only when the platform has it on and the institute's plan includes it", () => {
    expect(allRoundOffered(catalog(true), personal)).toBe(true);
    expect(allRoundOffered(undefined, undefined)).toBe(true);
    expect(allRoundOffered(catalog(false), personal)).toBe(false);
    expect(allRoundOffered(catalog(true), institute([type({ key: "all_round", enabled: false })]))).toBe(false);
    expect(allRoundOffered(catalog(true), institute([type({ key: "all_round" })]))).toBe(true);
    expect(allRoundOffered(catalog(true), institute([type({ key: "all_round" })], false))).toBe(false);
  });

  it("asks for a round first when the all-in-one round can't be offered and none is chosen", () => {
    expect(interviewSetupView({ ready: false, roundChosen: false, allRound: false })).toBe("loading");
    expect(interviewSetupView({ ready: true, roundChosen: false, allRound: false })).toBe("pick-round");
    expect(interviewSetupView({ ready: true, roundChosen: true, allRound: false })).toBe("form");
    expect(interviewSetupView({ ready: true, roundChosen: false, allRound: true })).toBe("form");
  });
});
