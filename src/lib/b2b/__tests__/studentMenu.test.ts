import { describe, expect, it } from "vitest";
import { studentMenuAllows, studentMenuKeyFor } from "@/lib/b2b/studentMenu";

const off = { peer_interviews: false, become_interviewer: false, affiliate: false, become_recruiter: false };

describe("student menu in the institute workspace", () => {
  it("maps each page to its switch (interviewer pages are their own switch)", () => {
    expect(studentMenuKeyFor("/dashboard/peer-interviews")).toBe("peer_interviews");
    expect(studentMenuKeyFor("/dashboard/peer-interviews/bookings/1?x=1")).toBe("peer_interviews");
    expect(studentMenuKeyFor("/dashboard/peer-interviews/interviewer/apply")).toBe("become_interviewer");
    expect(studentMenuKeyFor("/dashboard/affiliate")).toBe("affiliate");
    expect(studentMenuKeyFor("/dashboard/ix-recruiter/apply")).toBe("become_recruiter");
    expect(studentMenuKeyFor("/dashboard/affiliates-old")).toBeNull();
    expect(studentMenuKeyFor("/dashboard/interviews")).toBeNull();
  });

  it("hides switched-off pages only in the workspace", () => {
    expect(studentMenuAllows(off, "/dashboard/affiliate")).toBe(false);
    expect(studentMenuAllows(off, "/dashboard/interviews")).toBe(true);
    expect(studentMenuAllows({ ...off, peer_interviews: true }, "/dashboard/peer-interviews")).toBe(true);
    expect(studentMenuAllows({ ...off, peer_interviews: true }, "/dashboard/peer-interviews/interviewer")).toBe(false);
    // Personal context and staff: no menu, nothing hidden.
    expect(studentMenuAllows(null, "/dashboard/affiliate")).toBe(true);
  });
});
