import { describe, expect, it } from "vitest";
import {
  getResumeProcessingMessages,
  liveBuildStepIndex,
  RESUME_CHAT_PROCESSING_MESSAGES,
  RESUME_IMPORT_PROCESSING_MESSAGES,
  RESUME_JD_TAILORING_SUFFIX,
} from "../resume-data-import";

describe("getResumeProcessingMessages", () => {
  it("returns chat-specific messages for chat imports", () => {
    const messages = getResumeProcessingMessages(
      { source: "chat", templateId: "classic" },
      false,
    );
    expect(messages[0]).toBe(RESUME_CHAT_PROCESSING_MESSAGES[0]);
  });

  it("returns pdf messages for pdf imports", () => {
    const messages = getResumeProcessingMessages(
      { source: "pdf", templateId: "classic", resumeText: "text" },
      false,
    );
    expect(messages[0]).toBe(RESUME_IMPORT_PROCESSING_MESSAGES[0]);
  });

  it("appends JD tailoring suffix when a job description is present", () => {
    const messages = getResumeProcessingMessages(
      { source: "linkedin", templateId: "classic", linkedinHandle: "jane" },
      true,
    );
    expect(messages.at(-1)).toBe(
      RESUME_JD_TAILORING_SUFFIX[RESUME_JD_TAILORING_SUFFIX.length - 1],
    );
  });

  it("returns default messages for dummy imports", () => {
    const messages = getResumeProcessingMessages(
      { source: "dummy", templateId: "classic" },
      false,
    );
    expect(messages[0]).toContain("default content");
  });
});

describe("mapExtractedSectionsToContent: education", () => {
  it("keeps the field of study in its own field (not merged into the degree)", async () => {
    const { mapExtractedSectionsToContent } = await import("../resume-data-import");
    const content = mapExtractedSectionsToContent({
      education: {
        sectionType: "education",
        format: "structured",
        content: [{ degree: "B.E.", field: "Computer Science Engineering", institution: "BITS Pilani" }],
      },
    }) as unknown as { education: Array<{ degree?: string; field?: string }> };
    expect(content.education[0]).toMatchObject({ degree: "B.E.", field: "Computer Science Engineering" });
  });
});

describe("liveBuildStepIndex", () => {
  it("never goes back while a resume is built", () => {
    const steps = ["reading", "understanding", "writing", "checking", "fitting", "placing skills", "done"].map(liveBuildStepIndex);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });
});
