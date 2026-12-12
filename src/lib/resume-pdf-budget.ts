/** For PDFs we make: LinkedIn Easy Apply and typical ATS upload caps. Uploads to us may be larger. */
export const ATS_RESUME_PDF_MAX_BYTES = 2 * 1024 * 1024;

export function isPdfOverAtsLimit(byteLength: number): boolean {
  return byteLength > ATS_RESUME_PDF_MAX_BYTES;
}
