// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const generate = vi.fn();
const fetchBlob = vi.fn();
const templateCss = vi.fn(async (_id: string) => "css");
vi.mock("@/lib/resume-pdf-export", () => ({
  generateResumePdfViaServer: (...a: unknown[]) => generate(...a),
  fetchTemplateCssForPdf: (id: string) => templateCss(id),
}));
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

  it("gives the page back (and its zoom) once copied, not when the server is done", async () => {
    const page = document.getElementById("pv")!;
    page.style.transform = "scale(0.8)";
    let zoomWhileCopying = "";
    const released = vi.fn();
    let finish: (v: unknown) => void = () => undefined;
    generate.mockImplementation((params: { onCaptured: () => void }) => {
      zoomWhileCopying = page.style.transform;
      params.onCaptured();
      return new Promise((resolve) => (finish = resolve));
    });
    fetchBlob.mockResolvedValue(new Blob(["%PDF"]));
    const made = compileResumePdfFromPreviewContainer({ resumeId: "r", templateId: "classic", previewContainerId: "pv", onCaptured: released });
    await vi.waitFor(() => expect(released).toHaveBeenCalledTimes(1));
    expect(zoomWhileCopying).toBe("scale(1)");
    expect(page.style.transform).toBe("scale(0.8)");
    finish({ downloadUrl: "https://s3.example/r.pdf", s3Key: "k" });
    expect((await made).blob).not.toBeNull();
  });

  it("the template's styles can't be fetched: the download fails with that reason", async () => {
    templateCss.mockRejectedValueOnce(new Error("Template CSS not found (404)"));
    generate.mockImplementation(async (params: { templateCSS: Promise<string> }) => ({ downloadUrl: await params.templateCSS, s3Key: "k" }));
    await expect(
      compileResumePdfFromPreviewContainer({ resumeId: "r", templateId: "classic", previewContainerId: "pv" }),
    ).rejects.toThrow("Template CSS not found (404)");
  });
});
