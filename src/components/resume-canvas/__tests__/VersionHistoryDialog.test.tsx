// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import type { Resume, ResumeTemplate } from "@/lib/api";
import { button, cleanup, click, flush, render, text } from "@/test-utils/render";

const api = vi.hoisted(() => ({
  listVersions: vi.fn(),
  getVersion: vi.fn(),
  restoreVersion: vi.fn(),
  getTemplates: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ resumeApi: api }));
vi.mock("@/lib/templateLoader", () => ({ cssRegistry: { loadTemplateCSS: vi.fn().mockResolvedValue(true) } }));
vi.mock("@/components/PaginatedPreview", () => ({
  PaginatedPreview: ({ resume }: { resume: Resume }) => <p>Preview of {String(resume.profileSummary)}</p>,
}));

import { VersionHistoryDialog } from "../VersionHistoryDialog";

const row = (versionId: string, minute: number) => ({ versionId, title: "CV", templateId: "classic", createdAt: `2026-12-01T10:0${minute}:00Z` });
const version = (id: string, content: Record<string, unknown> = { skills: ["Go"] }) => ({ versionId: id, templateId: "classic", content, profileSummary: id });
const dialog = (open = true) => (
  <VersionHistoryDialog
    open={open}
    onOpenChange={() => undefined}
    resume={{ resumeId: "r1", templateId: "classic", content: {} } as unknown as Resume}
    template={{ id: "classic" } as ResumeTemplate}
    onRestored={() => undefined}
  />
);
const spinning = () => document.querySelector(".animate-spin") !== null;
const rows = () => Array.from(document.querySelectorAll("button")).filter((b) => b.textContent?.startsWith("Saved at"));

beforeEach(() => {
  api.listVersions.mockResolvedValue([row("new", 2), row("old", 1)]);
  api.getVersion.mockImplementation(async (_resume: string, id: string) => version(id));
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("Version history", () => {
  it("shows the version picked last, whatever order the answers come in", async () => {
    let answerNew: (v: unknown) => void = () => undefined;
    render(dialog());
    await flush();
    api.getVersion.mockImplementation((_resume: string, id: string) =>
      id === "new" ? new Promise((resolve) => (answerNew = resolve)) : Promise.resolve(version(id)),
    );
    click(rows()[1]);
    await flush();
    click(rows()[0]);
    click(rows()[1]);
    await flush();
    answerNew(version("new"));
    await flush();
    expect(text()).toContain("Preview of old");
  });

  it("a version that fails to load says so, without spinning, and can be tried again", async () => {
    api.getVersion.mockImplementation(async (_resume: string, id: string) => {
      if (id === "new") throw new Error("down");
      return version(id);
    });
    render(dialog());
    await flush();
    expect(text()).toContain("Couldn't load that version.");
    expect(spinning()).toBe(false);
    click(rows()[1]);
    await flush();
    expect(text()).not.toContain("Couldn't load that version.");
    expect(text()).toContain("Preview of old");
    click(rows()[0]);
    await flush();
    api.getVersion.mockImplementation(async (_resume: string, id: string) => version(id));
    click(button("Try again"));
    await flush();
    expect(text()).not.toContain("Couldn't load that version.");
    expect(text()).toContain("Preview of new");
  });

  it("a list that fails to load can be tried again, and reopening starts clean", async () => {
    api.listVersions.mockRejectedValueOnce(new Error("down"));
    const ui = render(dialog());
    await flush();
    expect(text()).toContain("Couldn't load the history.");
    expect(spinning()).toBe(false);
    ui.rerender(dialog(false));
    ui.rerender(dialog());
    await flush();
    expect(text()).not.toContain("Couldn't load the history.");
    expect(rows()).toHaveLength(2);
  });

  it("leaves out the empty versions a new resume starts with", async () => {
    api.listVersions.mockResolvedValue([row("new", 3), row("blank2", 2), row("blank1", 1)]);
    api.getVersion.mockImplementation(async (_resume: string, id: string) =>
      id === "new" ? version(id) : { ...version(id, { personalInfo: { fullName: "A" }, skills: [] }), profileSummary: "" },
    );
    render(dialog());
    await flush();
    expect(rows()).toHaveLength(1);
  });
});
