/**
 * Upload PDF Blob to S3 using presigned URL
 * @param blob - The PDF Blob to upload
 * @param presignedUrl - The presigned URL from the backend
 * @returns Promise<void>
 */
export async function uploadPDFToS3(
  blob: Blob,
  presignedUrl: string,
): Promise<void> {
  try {
    const response = await fetch(presignedUrl, {
      method: "PUT",
      body: blob,
      headers: {
        "Content-Type": "application/pdf",
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Upload failed with status: ${response.status}${errorText ? ` — ${errorText.slice(0, 300)}` : ""}`,
      );
    }
  } catch (error) {
    console.error("Error uploading PDF to S3:", error);
    throw new Error("Failed to upload PDF");
  }
}
