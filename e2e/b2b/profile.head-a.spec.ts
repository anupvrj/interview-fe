import { expect, test } from "@playwright/test";
import path from "node:path";
import { INSTITUTE_A, settle } from "./helpers";

const base = `/dashboard/institute/${INSTITUTE_A}`;
// 64x64 PNG made on the fly (purple square), so no file needs to live in the repo.
async function pngBuffer(page: import("@playwright/test").Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d")!;
    x.fillStyle = "#7367F0";
    x.fillRect(0, 0, 64, 64);
    return c.toDataURL("image/png").split(",")[1];
  });
  return Buffer.from(b64, "base64");
}

test("the head's Profile is the staff profile, not the candidate one", async ({ page }) => {
  await page.goto(base);
  await settle(page);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Profile", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/profile$`), { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Personal details" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Sign-in & security" })).toBeVisible();
  await expect(page.getByText(/Placement head/).first()).toBeVisible();
  // Candidate-only sections are gone.
  await expect(page.getByText(/Professional details|Chrome extension|Danger zone/)).toHaveCount(0);
});

test("name edits save and the photo can be uploaded, cropped and removed", async ({ page }) => {
  await page.goto(`${base}/profile`);
  await settle(page);
  const first = page.getByLabel("First name");
  await expect(first).toBeVisible({ timeout: 30_000 });
  const original = await first.inputValue();
  await first.fill(`${original} QA`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible({ timeout: 20_000 });
  await first.fill(original);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Profile saved.").first()).toBeVisible({ timeout: 20_000 });

  await page.locator('input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await pngBuffer(page) });
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /save|apply|done|crop/i }).last().click();
  await expect(page.getByText("Photo updated.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Remove" })).toBeVisible();
  if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, "b2b-head-profile.png"), fullPage: true });
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Photo removed.")).toBeVisible({ timeout: 30_000 });
});
