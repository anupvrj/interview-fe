import { describe, expect, it } from "vitest";
import { assignmentBadge, hasActiveFilters, progressParts, readAssignmentFilters, reportHref, studentBadge, withoutAssignmentRuns } from "../display";
import { fetchAllPages } from "../paging";

describe("schedule display helpers", () => {
  it("labels an assignment by status, then by its window", () => {
    expect(assignmentBadge({ status: "draft", windowState: "open" })).toEqual({ status: "draft", label: "Draft" });
    expect(assignmentBadge({ status: "cancelled", windowState: "open" }).label).toBe("Cancelled");
    expect(assignmentBadge({ status: "published", windowState: "open" })).toEqual({ status: "available", label: "Open now" });
    expect(assignmentBadge({ status: "published", windowState: "upcoming" }).label).toBe("Upcoming");
    expect(assignmentBadge({ status: "published", windowState: "closed" }).label).toBe("Closed");
  });

  it("labels student rows in plain words", () => {
    expect(studentBadge("available")).toEqual({ status: "available", label: "Not started" });
    expect(studentBadge("upcoming").label).toBe("Not open yet");
    expect(studentBadge("missed").status).toBe("missed");
  });

  it("computes progress from the counts", () => {
    expect(progressParts({ completed: 3, inProgress: 1, missed: 2, pending: 4 })).toEqual({ done: 3, total: 10, percent: 30 });
    expect(progressParts({ completed: 0, inProgress: 0, missed: 0, pending: 0 }).percent).toBe(0);
  });

  it("reads list filters from the URL with safe defaults", () => {
    const f = readAssignmentFilters(new URLSearchParams("status=bogus&page=-3&type=coding_practice"));
    expect(f).toEqual({ status: "all", type: "coding_practice", batch: "", from: "", to: "", q: "", page: 1 });
    expect(hasActiveFilters(f)).toBe(true);
    expect(hasActiveFilters(readAssignmentFilters(new URLSearchParams("")))).toBe(false);
    expect(readAssignmentFilters(new URLSearchParams("status=draft&page=2"))).toMatchObject({ status: "draft", page: 2 });
  });

  it("links to the staff report only for interviews that have one", () => {
    const row = { clerkId: "user 1", interviewId: "int1" };
    expect(reportHref("/b", "technical_screening", row)).toBe("/b/candidates/user%201/reports/int1");
    expect(reportHref("/b", "coding_practice", row)).toBe("/b/candidates/user%201/reports/int1");
    expect(reportHref("/b", "system_design", row)).toBeNull();
    expect(reportHref("/b", "technical_screening", { clerkId: "u", interviewId: null })).toBeNull();
  });

  it("drops earlier runs that belong to a scheduled interview", () => {
    const runs = [
      { runId: "g-old", scheduleGroupId: "old" },
      { runId: "g-a1", scheduleGroupId: "a1" },
      { runId: "s-row", scheduleGroupId: null },
    ];
    expect(withoutAssignmentRuns(runs, ["a1", "a2"]).map((r) => r.runId)).toEqual(["g-old", "s-row"]);
  });
});

describe("fetchAllPages", () => {
  it("keeps reading pages until it has the total", async () => {
    const pages = [{ items: [1, 2], total: 5 }, { items: [3, 4], total: 5 }, { items: [5], total: 5 }];
    const calls: number[] = [];
    const all = await fetchAllPages(async (page, size) => {
      calls.push(page);
      expect(size).toBe(100);
      return pages[page - 1];
    });
    expect(all).toEqual([1, 2, 3, 4, 5]);
    expect(calls).toEqual([1, 2, 3]);
  });

  it("stops on an empty page even if the total says more", async () => {
    let n = 0;
    const all = await fetchAllPages(async () => (n++ === 0 ? { items: ["a"], total: 10 } : { items: [], total: 10 }));
    expect(all).toEqual(["a"]);
    expect(n).toBe(2);
  });
});
