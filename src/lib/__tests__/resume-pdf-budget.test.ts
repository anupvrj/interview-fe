import { describe, expect, it } from "vitest";
import {
  ATS_RESUME_PDF_MAX_BYTES,
  isPdfOverAtsLimit,
} from "@/lib/resume-pdf-budget";
import { PDF_RESUME_MAX_BYTES, pdfRejectionMessage } from "@/lib/pdf-dropzone";

describe("resume-pdf-budget", () => {
  it("uses the 2MB Easy Apply / ATS cap", () => {
    expect(ATS_RESUME_PDF_MAX_BYTES).toBe(2 * 1024 * 1024);
    expect(isPdfOverAtsLimit(ATS_RESUME_PDF_MAX_BYTES)).toBe(false);
    expect(isPdfOverAtsLimit(ATS_RESUME_PDF_MAX_BYTES + 1)).toBe(true);
  });

  it("accepts uploads up to 5 MB, and says so when a file is bigger", () => {
    expect(PDF_RESUME_MAX_BYTES).toBe(5 * 1024 * 1024);
    expect(pdfRejectionMessage("file-too-large")).toContain("5 MB");
  });
});
