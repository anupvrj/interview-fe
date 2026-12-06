import { describe, expect, it } from "vitest";
import type { AuditEventDto } from "@/lib/b2b/api";
import { areaOf, changesOf, dayLabel, describe as describeEvent, toCsv } from "../activity";

const ev = (p: Partial<AuditEventDto>): AuditEventDto => ({ _id: "1", actorClerkId: null, actorRole: "institution_admin", actorName: "Sana Sheikh", action: "institution.settings_updated", createdAt: "2026-12-02T10:42:00.000Z", ...p });

describe("activity log helpers", () => {
  it("groups actions into areas", () => {
    expect(areaOf("institution.settings_updated")).toBe("configuration");
    expect(areaOf("academic_item.archive")).toBe("academic");
    expect(areaOf("invitation.created")).toBe("team");
    expect(areaOf("export.students")).toBe("exports");
  });
  it("lists readable before → after changes", () => {
    const c = changesOf(ev({ before: { interviewLimits: { technical: 6 }, selfPracticeEnabled: true, updatedAt: "x" }, after: { interviewLimits: { technical: 4 }, selfPracticeEnabled: true, updatedAt: "y" } }));
    expect(c).toEqual([{ field: "technical limit", from: "6", to: "4" }]);
    expect(changesOf(ev({}))).toEqual([]);
  });
  it("describes the event with its target", () => {
    expect(describeEvent(ev({ action: "batch.archive", target: { type: "batch", label: "CSE 2026 A" } }))).toBe("archived a batch · CSE 2026 A");
  });
  it("labels days", () => {
    const now = new Date("2026-12-03T09:00:00");
    expect(dayLabel(new Date("2026-12-03T01:00:00").toISOString(), now)).toBe("Today");
    expect(dayLabel(new Date("2026-12-02T23:00:00").toISOString(), now)).toBe("Yesterday");
  });
  it("exports Excel-safe CSV", () => {
    const csv = toCsv([ev({ note: "=SUM(A1)" })]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("'=SUM(A1)");
  });
});
