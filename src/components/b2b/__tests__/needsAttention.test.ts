import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
import type { AnalyticsOverviewDto, InvitationDto } from "@/lib/b2b/api";
import { attentionItems } from "../NeedsAttention";

const data = (o: { available?: number; missed?: number; count?: number; limit?: number | null } = {}) =>
  ({
    adoption: { seats: { total: 500, used: 0, reserved: 0, available: o.available ?? 300 }, activeBatches: { count: o.count ?? 2, limit: o.limit ?? null } },
    interviews: { missed: { value: o.missed ?? 0 } },
  }) as unknown as AnalyticsOverviewDto;
const old = new Date(Date.now() - 5 * 86_400_000).toISOString();
const inv = (role: string): InvitationDto => ({ id: role, email: `${role}@x.edu`, name: null, role: role as never, batchIds: [], status: "pending", expiresAt: old, sentCount: 1, lastSentAt: old, createdAt: old });

describe("attentionItems", () => {
  it("is empty when nothing needs attention", () => {
    expect(attentionItems("/b", data(), [], { isHead: true, canSchedules: true })).toEqual([]);
  });
  it("flags low seats, missed interviews, batch limit and stale invites with deep links", () => {
    const items = attentionItems("/b", data({ available: 18, missed: 37, count: 20, limit: 20 }), [inv("institution_interview_manager"), inv("student")], { isHead: true, canSchedules: true });
    expect(items.map((i) => [i.key, i.href])).toEqual([
      ["seats", "/b/billing"],
      ["missed", "/b/schedules"],
      ["batches", "/b/batches"],
      ["staff-invites", "/b/team"],
      ["student-invites", "/b/candidates?tab=invitations"],
    ]);
  });
  it("hides head-only items from coordinators", () => {
    const items = attentionItems("/b", data({ missed: 3 }), [inv("institution_moderator")], { isHead: false, canSchedules: false });
    expect(items).toEqual([]);
  });
});
