// @vitest-environment jsdom
/**
 * The redesigned candidate onboarding form: it still collects a profile type, lets the student
 * skip the resume, and finishes by calling completeOnboarding + the onComplete override. Also a
 * basic accessibility check (a single h1, labelled step indicator).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, click, flush, render, text } from "@/test-utils/render";

vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({
    user: {
      id: "u1",
      primaryEmailAddress: { emailAddress: "student@inst.test" },
      fullName: "Riya Student",
      firstName: "Riya",
    },
  }),
}));
vi.mock("react-dropzone", () => ({
  useDropzone: () => ({ getRootProps: () => ({}), getInputProps: () => ({}), isDragActive: false }),
}));
// Heavy step-3 children aren't under test here.
vi.mock("@/components/profile/ProfileSkillsEditor", () => ({ ProfileSkillsEditor: () => null }));
vi.mock("@/components/career/IndustryRoleFields", () => ({ IndustryRoleFields: () => null }));
vi.mock("@/components/career/JobRoleSelect", () => ({ JobRoleSelect: () => null }));
vi.mock("@/components/ui/app-select", () => ({ AppSelect: () => null }));
vi.mock("@/components/onboarding/OnboardingAnimatedGraphics", () => ({
  OnboardingCardGraphics: () => null,
  OnboardingPageGraphics: () => null,
  OnboardingPathHeroGraphic: () => null,
}));

const api = vi.hoisted(() => ({
  getMyProfile: vi.fn(),
  createOrGetUser: vi.fn(),
  completeOnboarding: vi.fn(),
  extractResumeData: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api")>();
  return { ...real, userApi: { ...real.userApi, ...api } };
});

import { CandidateOnboardingForm } from "../CandidateOnboardingForm";

describe("CandidateOnboardingForm (redesigned)", () => {
  beforeEach(() => {
    api.getMyProfile.mockRejectedValue(new Error("no profile yet"));
    api.createOrGetUser.mockResolvedValue({ onboardingCompleted: false });
    api.completeOnboarding.mockResolvedValue({});
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("has exactly one h1 and a labelled step indicator (accessibility)", async () => {
    render(<CandidateOnboardingForm />);
    await flush();
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(text()).toContain("Step 1 of");
  });

  it("collects a profile type, skips the resume and finishes via onComplete", async () => {
    const onComplete = vi.fn();
    render(<CandidateOnboardingForm onComplete={onComplete} />);
    await flush();

    click(button("Student"));
    await flush();
    click(button("Continue"));
    await flush();

    // Step 2: skip the resume upload.
    click(button("Skip for now"));
    await flush();

    // Step 3 -> Step 4.
    click(button("Continue"));
    await flush();

    click(button("Finish setup"));
    await flush();

    expect(api.completeOnboarding).toHaveBeenCalledTimes(1);
    expect(api.completeOnboarding.mock.calls[0][0]).toMatchObject({ userType: "student" });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
