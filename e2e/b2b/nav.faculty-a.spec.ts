import { expect, test } from "@playwright/test";
import { INSTITUTE_A, settle } from "./helpers";

test("faculty sees read-only pages", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_A}`);
  await settle(page);
  await expect(page.getByRole("link", { name: "Students" }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Analytics" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Batches" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Schedules" })).toHaveCount(0);
});
