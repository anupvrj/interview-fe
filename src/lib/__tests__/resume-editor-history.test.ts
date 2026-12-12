import { describe, expect, it } from "vitest";
import type { Resume } from "@/lib/api";
import {
  applyResumeEditorSnapshot,
  cloneResumeEditorSnapshot,
  resumeEditorSnapshotSignature,
  type ResumeEditorSnapshot,
} from "../resume-editor-history";

const resume = (over: Record<string, unknown> = {}) =>
  ({
    resumeId: "r1",
    title: "CV",
    templateId: "classic",
    content: { skills: ["Go"] },
    profileSummary: "Old",
    revision: 3,
    atsScore: 60,
    atsFeedback: { version: "old" },
    jobMatchScore: 40,
    atsIgnoredIssues: [],
    ...over,
  }) as unknown as Resume;
const snapshotOf = (r: Resume): ResumeEditorSnapshot =>
  cloneResumeEditorSnapshot({
    resume: r,
    sections: [{ id: "skills", type: "skills", title: "Skills", visible: true, expanded: false }],
    layout: { type: "single", columnWidths: { left: 60, right: 40 } },
  });

describe("undo and redo snapshots", () => {
  it("bring back the words, the design and the arrangement together", () => {
    const now = resume({ templateId: "mercury", content: { skills: ["Rust"] }, profileSummary: "New", title: "CV 2" });
    const restored = applyResumeEditorSnapshot(now, snapshotOf(resume()));
    expect(restored).toMatchObject({
      title: "CV",
      templateId: "classic",
      content: { skills: ["Go"] },
      profileSummary: "Old",
      layout: { type: "single" },
      sectionOrder: [{ id: "skills", title: "Skills" }],
    });
  });

  it("clear a summary that wasn't there yet", () => {
    const restored = applyResumeEditorSnapshot(resume(), snapshotOf(resume({ profileSummary: undefined })));
    expect(restored.profileSummary).toBe("");
  });

  it("after an import: what only the new file had is emptied (the server merges), the rest is as it was", () => {
    const before = resume({ content: { personalInfo: { fullName: "Meera" }, skills: ["Go"] }, profileSummary: undefined });
    const imported = resume({
      content: { personalInfo: { fullName: "Asha", nationality: "Indian" }, skills: [], awards: [{ id: "a", title: "Best" }], declaration: "I declare" },
      profileSummary: "Asha's summary",
    });
    const undone = applyResumeEditorSnapshot(imported, snapshotOf(before));
    expect(undone.content).toEqual({ personalInfo: { fullName: "Meera", nationality: "" }, skills: ["Go"], awards: [], declaration: "" });
    expect(undone.profileSummary).toBe("");
    // …and redo puts the import back.
    expect(applyResumeEditorSnapshot(undone, snapshotOf(imported))).toMatchObject({ content: imported.content, profileSummary: "Asha's summary" });
  });

  it("never bring back an old score, report, job match or set-aside list", () => {
    const now = resume({
      atsScore: 82,
      atsFeedback: { version: "new" },
      jobMatchScore: 75,
      atsIgnoredIssues: [{ checkId: "repetition" }],
      revision: 9,
      content: { skills: ["Rust"] },
    });
    expect(applyResumeEditorSnapshot(now, snapshotOf(resume()))).toMatchObject({
      atsScore: 82,
      atsFeedback: { version: "new" },
      jobMatchScore: 75,
      atsIgnoredIssues: [{ checkId: "repetition" }],
      revision: 9,
    });
  });

  it("a new report alone isn't an undo step", () => {
    const a = resumeEditorSnapshotSignature(snapshotOf(resume()));
    expect(resumeEditorSnapshotSignature(snapshotOf(resume({ atsScore: 90, atsFeedback: { version: "new" } })))).toBe(a);
  });
});
