// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render } from "@/test-utils/render";
import { ImportResumeDialog } from "../ImportResumeDialog";

vi.mock("@/lib/resume-data-import", () => ({ RESUME_FAITHFUL_IMPORT_MESSAGES: ["Reading"] }));
vi.mock("@/lib/pdf-utils", () => ({ extractTextFromPDF: async () => "" }));

afterEach(() => cleanup());

it("says it replaces the resume, before anything is picked", () => {
  render(<ImportResumeDialog open onOpenChange={() => {}} resumeId="r1" templateId="classic" layout={null} onImported={() => {}} />);
  expect(document.body.textContent).toContain("This replaces what's on this resume. You can undo it.");
});
