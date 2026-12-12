// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { builderFlowSkipsOnboarding, claimBuildJob, clearNewResumeDraft, inResumeBuilderFlow, markResumeBuilderFlowBuilt, readNewResumeDraft, saveNewResumeDraft, startResumeBuilderFlow } from "../resumeBuilderFlow";

afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

describe("resume builder flow", () => {
  it("skips onboarding while building, then only on the resume pages", () => {
    expect(builderFlowSkipsOnboarding("/dashboard/resumes/new")).toBe(false);
    startResumeBuilderFlow();
    expect(inResumeBuilderFlow()).toBe(true);
    expect(builderFlowSkipsOnboarding("/dashboard/resumes/new")).toBe(true);
    expect(builderFlowSkipsOnboarding("/dashboard/interviews")).toBe(false);

    markResumeBuilderFlowBuilt();
    // built: onboarding no longer sends them back to the builder, but the editor stays theirs
    expect(inResumeBuilderFlow()).toBe(false);
    expect(builderFlowSkipsOnboarding("/dashboard/resumes/abc/edit")).toBe(true);
  });

  it("expires after a day", () => {
    vi.useFakeTimers();
    startResumeBuilderFlow();
    vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1000);
    expect(inResumeBuilderFlow()).toBe(false);
    expect(builderFlowSkipsOnboarding("/dashboard/resumes/new")).toBe(false);
  });

  it("ignores a broken entry", () => {
    localStorage.setItem("ix-resume-builder-flow", "{nope");
    expect(inResumeBuilderFlow()).toBe(false);
  });
});

describe("what they've put in so far", () => {
  it("is there after a refresh, for the same person and link only, until the resume is made", () => {
    saveNewResumeDraft("u1 /new", { resumeText: "Asha", step: "template" });
    expect(readNewResumeDraft("u1 /new")).toEqual({ resumeText: "Asha", step: "template" });
    expect(readNewResumeDraft("u2 /new")).toBeNull();
    expect(readNewResumeDraft("u1 /new?hk=1")).toBeNull();
    clearNewResumeDraft();
    expect(readNewResumeDraft("u1 /new")).toBeNull();
  });
});

describe("claimBuildJob", () => {
  it("a second page waits for the first to finish", async () => {
    // The browser's lock, as little of it as this needs.
    const tail = new Map<string, Promise<unknown>>();
    const request = (name: string, run: () => Promise<void>) => {
      const turn = (tail.get(name) ?? Promise.resolve()).then(run);
      tail.set(name, turn);
      return turn;
    };
    vi.stubGlobal("navigator", { locks: { request } });

    const done: string[] = [];
    const first = await claimBuildJob("job1");
    const second = claimBuildJob("job1").then((release) => {
      done.push("second");
      release();
    });
    await claimBuildJob("another").then((release) => release());
    expect(done).toEqual([]);
    first();
    await second;
    expect(done).toEqual(["second"]);
    vi.unstubAllGlobals();
  });
});
