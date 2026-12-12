/**
 * Shared react-dropzone settings for PDF resume uploads.
 * Mobile Safari / Android often send empty MIME or application/octet-stream for PDFs.
 *
 * @see https://github.com/react-dropzone/react-dropzone/issues/1199
 */

/** Same as the server's limit for a resume file (UserController in interview-core). */
export const PDF_RESUME_MAX_BYTES = 5 * 1024 * 1024;
export const PDF_RESUME_MAX_LABEL = `${PDF_RESUME_MAX_BYTES / 1024 / 1024} MB`;

/** What to say about a file the upload box turned away. */
export function pdfRejectionMessage(code: string): string {
  if (code === "file-too-large") return `That file is over ${PDF_RESUME_MAX_LABEL}. Try a smaller PDF.`;
  if (code === "too-many-files") return "Please add one PDF at a time.";
  return "That isn't a PDF. Please choose a PDF file.";
}

export const pdfResumeDropzoneAccept = {
  "application/pdf": [".pdf"],
  "application/octet-stream": [".pdf"],
  "application/x-pdf": [".pdf"],
} as const;

/** Reject non-.pdf by extension; MIME alone is unreliable on mobile. */
export function pdfResumeFileValidator(file: File) {
  // While it's still being dragged the browser doesn't tell its name: judged when it's dropped.
  if (file.name && !file.name.toLowerCase().endsWith(".pdf")) {
    return {
      code: "file-invalid-type" as const,
      message: "Only PDF files are allowed",
    };
  }
  return null;
}
