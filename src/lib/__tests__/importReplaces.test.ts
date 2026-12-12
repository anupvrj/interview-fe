import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getTemplate: vi.fn(async () => ({ templateId: "classic" })),
  update: vi.fn(async (_id: string, data: unknown) => data),
  extractResumeData: vi.fn(),
  importLinkedInProfile: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  resumeApi: { getTemplate: api.getTemplate, update: api.update },
  resumeDataExtractionApi: { extractResumeData: api.extractResumeData, importLinkedInProfile: api.importLinkedInProfile },
}));
vi.mock("@/lib/templateConfigs", () => ({ getExtendedTemplate: (t: unknown) => t }));

import { importResumeFromExtractedText, importResumeFromLinkedIn } from "../resume-data-import";

const FILE = {
  sections: {
    personalInfo: { sectionType: "personalInfo", format: "structured", content: { fullName: "Meena Rao" } },
    skills: { sectionType: "skills", format: "list", content: ["Tally", "GST"] },
  },
};
const sent = () => api.update.mock.calls[0][1] as { content: Record<string, unknown>; profileSummary?: string };

describe("importing a file into a resume", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.extractResumeData.mockResolvedValue(FILE);
    api.importLinkedInProfile.mockResolvedValue(FILE);
  });

  it("empties the sections the file doesn't have, so nothing from before stays", async () => {
    await importResumeFromExtractedText("r1", "classic", "Meena Rao");
    expect(sent().content).toMatchObject({
      skills: ["Tally", "GST"],
      certificates: [],
      awards: [],
      achievements: [],
      languages: "",
      customSections: [],
    });
    expect(sent().profileSummary).toBe("");
  });

  it("keeps the person's own wording", async () => {
    await importResumeFromExtractedText("r1", "classic", "Meena Rao");
    expect(api.extractResumeData).toHaveBeenCalledWith("classic", expect.objectContaining({ enhance: false }));
    await importResumeFromLinkedIn("r1", "classic", "meena");
    expect(api.importLinkedInProfile).toHaveBeenCalledWith("meena", "classic", expect.objectContaining({ enhance: false }));
  });

  it("changes nothing when no section could be read", async () => {
    api.extractResumeData.mockResolvedValue({ sections: {} });
    await expect(importResumeFromExtractedText("r1", "classic", "?")).rejects.toThrow(/couldn't read/i);
    expect(api.update).not.toHaveBeenCalled();
  });
});
