import { expect, test } from "@playwright/test";
import { INSTITUTE_A, api, settle } from "./helpers";

test("coordinator gets batches, schedules and academic structure but not team, configuration, activity or plan", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_A}`);
  await settle(page);
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Batches" }).first()).toBeVisible({ timeout: 30_000 });
  await expect(nav.getByRole("link", { name: "Schedules" }).first()).toBeVisible();
  await expect(nav.getByRole("link", { name: "Academic structure" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Profile", exact: true })).toBeVisible();
  for (const t of ["Team", "Configuration", "Activity log", "Plan & seats"]) await expect(nav.getByRole("link", { name: t, exact: true })).toHaveCount(0);
  // Read the policy, but not change settings.
  expect((await api(page, "get", `/institute/${INSTITUTE_A}/policy`)).status).toBe(200);
  expect((await api(page, "put", `/institute/${INSTITUTE_A}/settings`, { selfPracticeEnabled: false })).status).toBe(404);
});

test("coordinator opening the team page gets a clear 'not allowed' note", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_A}/team`);
  await settle(page);
  await expect(page.getByText("Only the placement head manages the team")).toBeVisible({ timeout: 30_000 });
});
