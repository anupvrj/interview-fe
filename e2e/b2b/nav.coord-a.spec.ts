import { expect, test } from "@playwright/test";
import { INSTITUTE_A, api, settle } from "./helpers";

test("coordinator gets batches and schedules but not settings or billing", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_A}`);
  await settle(page);
  await expect(page.getByRole("link", { name: "Batches" }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Schedules" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Plan & usage" })).toHaveCount(0);
  // Read the policy, but not change settings.
  expect((await api(page, "get", `/institute/${INSTITUTE_A}/policy`)).status).toBe(200);
  expect((await api(page, "put", `/institute/${INSTITUTE_A}/settings`, { selfPracticeEnabled: false })).status).toBe(404);
});
