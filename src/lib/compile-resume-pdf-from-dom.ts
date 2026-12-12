import { fetchTemplateCssForPdf, generateResumePdfViaServer } from "@/lib/resume-pdf-export";
import { debugResumePagination } from "@/lib/debug-resume-pagination";
import { fetchPdfBlobFromUrl } from "@/lib/download-pdf";
import { isPdfOverAtsLimit } from "@/lib/resume-pdf-budget";
import { waitForResumePaginationSettled } from "@/lib/wait-for-resume-pagination";

/**
 * The resume on screen as a PDF made by the server: real text an ATS can read. If that fails it
 * throws, so the person can be told and try again (never a picture of the page instead).
 */
export async function compileResumePdfFromPreviewContainer(options: {
  resumeId: string;
  templateId: string;
  previewContainerId: string;
  padding?: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
  /** The page has been copied: it may change, or be left, while the server makes the PDF. */
  onCaptured?: () => void;
}): Promise<{ blob: Blob | null; downloadUrl: string | null }> {
  const { resumeId, templateId, previewContainerId, padding, onCaptured } = options;
  // Fetched while the page settles; a failure is reported where it is used.
  const templateCSS = fetchTemplateCssForPdf(templateId);
  templateCSS.catch(() => undefined);
  await waitForResumePaginationSettled(previewContainerId);

  const page1Element = document.getElementById(previewContainerId);
  let originalTransform = "";
  if (page1Element) {
    originalTransform = page1Element.style.transform;
    page1Element.style.transform = "scale(1)";
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const restoreZoom = () => {
    if (page1Element && originalTransform) page1Element.style.transform = originalTransform;
  };

  try {
    const allPageElements: HTMLElement[] = [];
    if (page1Element) {
      const paginatedContainer = page1Element.querySelector(
        ".flex.flex-col.items-center",
      );
      if (paginatedContainer) {
        const pages = paginatedContainer.querySelectorAll(".resume-page");
        pages.forEach((page) => allPageElements.push(page as HTMLElement));
      }
      if (allPageElements.length === 0) {
        allPageElements.push(page1Element);
      }
    }
    if (allPageElements.length === 0) {
      throw new Error("Preview element not found");
    }

    const allImages: HTMLImageElement[] = [];
    allPageElements.forEach((pageElement) => {
      allImages.push(...Array.from(pageElement.querySelectorAll("img")));
    });
    await Promise.all(
      allImages.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete && img.naturalHeight !== 0) {
              resolve();
              return;
            }
            img.onload = () => resolve();
            img.onerror = () => resolve();
            setTimeout(() => resolve(), 5000);
          }),
      ),
    );

    if (typeof document !== "undefined" && "fonts" in document) {
      await (document as Document & { fonts: FontFaceSet }).fonts.ready;
    }

    debugResumePagination("compile:pdfStart", {
      path: "server",
      pageCount: allPageElements.length,
    });
    const result = await generateResumePdfViaServer({
      resumeId,
      pageElements: allPageElements,
      padding,
      templateCSS,
      onCaptured: () => {
        restoreZoom();
        onCaptured?.();
      },
    });
    // The server made and saved a text PDF. Reading it back can still fail (S3 not
    // answering yet, CORS — the "404" pair seen on Save and return). Retry once, else
    // return just the link.
    let serverBlob: Blob;
    try {
      serverBlob = await fetchPdfBlobFromUrl(result.downloadUrl);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      try {
        serverBlob = await fetchPdfBlobFromUrl(result.downloadUrl);
      } catch (readBackErr) {
        console.warn("Server PDF saved; reading it back failed, continuing with its link:", readBackErr);
        return { blob: null, downloadUrl: result.downloadUrl };
      }
    }
    // The server already shrinks oversized images, so it is rarely over 2 MB.
    if (isPdfOverAtsLimit(serverBlob.size)) {
      console.warn(`Server PDF is ${serverBlob.size} bytes (over 2MB).`);
    }
    debugResumePagination("compile:pdfDone", { path: "server" });
    return { blob: serverBlob, downloadUrl: result.downloadUrl };
  } finally {
    restoreZoom();
  }
}
