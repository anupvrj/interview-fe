// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const generate = vi.fn();
const fetchBlob = vi.fn();
vi.mock("@/lib/resume-pdf-export", () => ({ generateResumePdfViaServer: (...a: unknown[]) => generate(...a) }));
vi.mock("@/lib/download-pdf", () => ({ fetchPdfBlobFromUrl: (...a: unknown[]) => fetchBlob(...a) }));
vi.mock("@/lib/wait-for-resume-pagination", () => ({ waitForResumePaginationSettled: async () => undefined }));
const savedUpload = vi.fn();
vi.mock("@/lib/api", () => ({ resumeApi: { getPresignedUploadUrl: (...a: unknown[]) => savedUpload(...a) } }));

import { compileResumePdfFromPreviewContainer } from "../compile-resume-pdf-from-dom";

describe("the resume PDF", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    document.body.innerHTML = '<div id="pv"><div class="flex flex-col items-center"><div class="resume-page">Page</div></div></div>';
    generate.mockReset().mockResolvedValue({ downloadUrl: "https://s3.example/r.pdf", s3Key: "k" });
    fetchBlob.mockReset();
    savedUpload.mockReset();
  });

  it("reading it back fails twice: returns its link, never makes a screenshot PDF", async () => {
    fetchBlob.mockRejectedValue(new Error("PDF fetch failed (404)"));
    const result = await compileResumePdfFromPreviewContainer({ resumeId: "r", templateId: "classic", previewContainerId: "pv" });
    expect(result).toEqual({ blob: null, downloadUrl: "https://s3.example/r.pdf" });
    expect(fetchBlob).toHaveBeenCalledTimes(2);
    expect(savedUpload).not.toHaveBeenCalled(); // a picture made in the browser
  });

  it("a second read-back succeeds: returns the PDF", async () => {
    const blob = new Blob(["%PDF"]);
    fetchBlob.mockRejectedValueOnce(new Error("404")).mockResolvedValueOnce(blob);
    const result = await compileResumePdfFromPreviewContainer({ resumeId: "r", templateId: "classic", previewContainerId: "pv" });
    expect(result.blob).toBe(blob);
    expect(savedUpload).not.toHaveBeenCalled(); // a picture made in the browser
  });

  it("the server can't make it: throws, and never hands over a screenshot PDF", async () => {
    generate.mockRejectedValue(new Error("Puppeteer timed out"));
    await expect(
      compileResumePdfFromPreviewContainer({ resumeId: "r", templateId: "classic", previewContainerId: "pv" }),
    ).rejects.toThrow("Puppeteer timed out");
    expect(savedUpload).not.toHaveBeenCalled(); // a picture made in the browser
  });
});
