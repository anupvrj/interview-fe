// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { TailorPanel } from "../TailorPanel";

vi.mock("@/lib/api", () => ({ resumeApi: {} }));
vi.mock("@/components/b2b/student/ResumePolicyGuard", () => ({ resumeRefusalFrom: () => null }));

afterEach(cleanup);

it('"REST or gRPC": you say which one you have', () => {
  const onAddSkill = vi.fn();
  render(
    <TailorPanel
      jobDescription="Engineer with REST or gRPC"
      match={{ matchScore: 50, matchedSkills: [], missingSkills: ["REST or gRPC", "CI/CD"], suggestions: [], strengths: [], gaps: [] } as never}
      score={50}
      running={false}
      tailoring={false}
      excluded={new Set()}
      onToggleExclude={() => {}}
      onCheck={() => {}}
      onAddSkill={onAddSkill}
      resumeText=""
    />,
  );
  click(button("I have gRPC"));
  click(button("I have CI/CD"));
  expect(onAddSkill.mock.calls).toEqual([["gRPC"], ["CI/CD"]]);
});

it("after an edit it offers to compare with the same job again, and only does it when pressed", async () => {
  const onCheck = vi.fn();
  const panel = (stale: boolean) => (
    <TailorPanel
      jobDescription="Store manager, SAP"
      match={{ matchScore: 31, matchedSkills: [], missingSkills: ["SAP"], suggestions: [], strengths: [], gaps: [] } as never}
      score={31}
      stale={stale}
      running={false}
      tailoring={false}
      excluded={new Set()}
      onToggleExclude={() => {}}
      onCheck={onCheck}
      onAddSkill={() => {}}
      resumeText="sap"
    />
  );
  const { rerender } = render(panel(false));
  expect(text()).not.toContain("Your resume changed");
  rerender(panel(true));
  expect(text()).toContain("Your resume changed");
  expect(onCheck).not.toHaveBeenCalled();
  click(button("Compare again"));
  await flush();
  expect(onCheck).toHaveBeenCalledWith("Store manager, SAP");

  onCheck.mockRejectedValueOnce(new Error("down"));
  click(button("Compare again"));
  await flush();
  expect(text()).toContain("We couldn't compare right now");
});

it("a skill the check found counts as found, whatever the resume calls it", () => {
  render(
    <TailorPanel
      jobDescription="Engineer with Node.js and Kafka"
      match={{ matchScore: 50, matchedSkills: ["Node.js"], missingSkills: ["Kafka"], suggestions: [], strengths: [], gaps: [] } as never}
      score={50}
      running={false}
      tailoring={false}
      excluded={new Set()}
      onToggleExclude={() => {}}
      onCheck={() => {}}
      onAddSkill={() => {}}
      resumeText="built apis in nodejs"
    />,
  );
  expect(text()).toContain("1 of 2 found");
});
