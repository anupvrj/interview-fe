// @vitest-environment jsdom
/**
 * The onboarding page routes institute students straight to the candidate form (no path chooser)
 * and finishes them back in the institute workspace, while public sign-ups still see the chooser.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, flush, render, text } from "@/test-utils/render";
import type { User } from "@/lib/api";

const clerk = vi.hoisted(() => ({ user: { id: "u1", firstName: "Riya", fullName: "Riya Student" } as unknown }));
vi.mock("@clerk/nextjs", () => ({ useUser: () => ({ user: clerk.user, isLoaded: true }) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

// Stub the two step components so the test asserts which one the page renders.
vi.mock("@/components/onboarding/CandidateOnboardingForm", () => ({
  CandidateOnboardingForm: (props: { onComplete?: () => void }) => (
    <div data-testid="candidate-form">
      candidate-form
      <button type="button" onClick={() => props.onComplete?.()}>stub-finish</button>
    </div>
  ),
}));
vi.mock("@/components/onboarding/OnboardingPathChooser", () => ({
  OnboardingPathChooser: () => <div data-testid="path-chooser">path-chooser</div>,
}));
vi.mock("@/components/onboarding/OnboardingAnimatedGraphics", () => ({
  OnboardingPageGraphics: () => null,
}));

const api = vi.hoisted(() => ({ createOrGetUser: vi.fn(), getMyProfile: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api")>();
  return { ...real, userApi: { ...real.userApi, ...api } };
});

const redirect = vi.hoisted(() => ({ leaveOnboarding: vi.fn(), leaveOnboardingToInstitute: vi.fn() }));
vi.mock("@/lib/post-onboarding-redirect", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/post-onboarding-redirect")>();
  return { ...real, leaveOnboarding: redirect.leaveOnboarding, leaveOnboardingToInstitute: redirect.leaveOnboardingToInstitute };
});

import OnboardingPage from "../page";

const instituteProfile = {
  institutionId: "inst1",
  membership: { role: "student", status: "active", linkedExistingAccount: false },
} as unknown as User;
const publicProfile = { institutionId: undefined, membership: null } as unknown as User;

describe("OnboardingPage institute-student routing", () => {
  beforeEach(() => {
    api.createOrGetUser.mockResolvedValue({ onboardingCompleted: false });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("skips the path chooser for an institute student (candidate preset)", async () => {
    api.getMyProfile.mockResolvedValue(instituteProfile);
    render(<OnboardingPage />);
    await flush();
    expect(text()).toContain("candidate-form");
    expect(text()).not.toContain("path-chooser");
    expect(text()).not.toContain("Choose a different path");
  });

  it("finishes an institute student back in the institute workspace", async () => {
    api.getMyProfile.mockResolvedValue(instituteProfile);
    render(<OnboardingPage />);
    await flush();
    button("stub-finish").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await flush();
    expect(redirect.leaveOnboardingToInstitute).toHaveBeenCalledTimes(1);
  });

  it("shows the path chooser for a public sign-up", async () => {
    api.getMyProfile.mockResolvedValue(publicProfile);
    render(<OnboardingPage />);
    await flush();
    expect(text()).toContain("path-chooser");
    expect(text()).not.toContain("candidate-form");
  });
});
