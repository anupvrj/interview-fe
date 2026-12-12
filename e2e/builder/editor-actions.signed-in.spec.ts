import { expect, test } from "@playwright/test";
import { dismissPopups, resumes, session, type TestResume } from "../fixtures/api";

test.describe("editor actions", () => {
  let created: TestResume | undefined;
  let api: ReturnType<typeof resumes>;

  test.beforeEach(async ({ page, request }) => {
    api = resumes(request, await session(page));
    created = await api.create(`E2E actions ${Date.now()}`);
    await page.goto(`/dashboard/resumes/${created.resumeId}/edit`);
    await expect(page.getByText("Riya Test").filter({ visible: true }).first()).toBeVisible({ timeout: 45_000 });
    await dismissPopups(page);
  });
  test.afterEach(async () => {
    if (created) await api.remove(created.resumeId);
  });

  test("switching the design saves it and keeps the content", async ({ page }) => {
    await page.getByRole("button", { name: /^templates$/i }).click();
    // The tile's buttons show on hover.
    await page.getByRole("button", { name: "Preview your resume in Classic" }).hover();
    await page.getByRole("button", { name: "Use the Classic design" }).click();
    await expect.poll(async () => (await api.get(created!.resumeId)).templateId, { timeout: 30_000 }).not.toBe("condensed-rule");
    await page.reload();
    await expect(page.getByText("Riya Test").filter({ visible: true }).first()).toBeVisible({ timeout: 45_000 });
    await expect(page.getByText("Northwind Labs").filter({ visible: true }).first()).toBeVisible();
  });

  test("Download PDF gives a real PDF (free plan)", async ({ page }) => {
    test.setTimeout(180_000);
    await page.getByRole("button", { name: /^download$/i }).first().click();
    let downloaded: import("@playwright/test").Download | null = null;
    page.once("download", (d) => {
      downloaded = d;
    });
    await page.getByRole("dialog", { name: /download your resume/i }).getByRole("button", { name: /^download pdf$/i }).click();
    // The trial offer can appear on a timer: answer it until the file downloads.
    const deadline = Date.now() + 150_000;
    while (!downloaded && Date.now() < deadline) {
      const later = page.getByRole("button", { name: /^maybe later$/i });
      if (await later.isVisible().catch(() => false)) await later.click().catch(() => {});
      await page.waitForTimeout(500);
    }
    expect(downloaded, "the PDF should download").not.toBeNull();
    const download = Promise.resolve(downloaded!);
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.pdf$/);
    const chunks: Buffer[] = [];
    for await (const c of await file.createReadStream()) chunks.push(c as Buffer);
    const bytes = Buffer.concat(chunks);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(5000);
  });
});
