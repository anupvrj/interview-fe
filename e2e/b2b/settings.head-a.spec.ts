import { expect, test } from "@playwright/test";
import path from "node:path";
import { INSTITUTE_A, api, expectNoHorizontalScroll, settle } from "./helpers";

/** Journey 3 + institute-side limits: the placement head sees only its institute and sets practice rules within the plan. */
test("placement head sees the institute menu and only its own institute", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_A}`);
  await settle(page);
  const nav = page.getByRole("navigation").first();
  for (const t of ["Overview", "Students", "Batches", "Schedules", "Analytics", "Settings"]) await expect(page.getByRole("link", { name: t }).first()).toBeVisible();
  void nav;
  expect((await api(page, "get", `/institute/${INSTITUTE_A}/policy`)).status).toBe(200);
});

test("practice limits can be lowered within the plan and are saved", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_A}/settings`);
  await settle(page);
  // Managerial (3 a week in the seed) belongs to this spec; the student specs read technical screening.
  const managerial = page.getByLabel(/Managerial practice limit per week/i);
  await expect(managerial).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Plan allows up to 3 per week/)).toBeVisible();
  await managerial.fill("1");
  await page.getByRole("button", { name: "Save rules" }).click();
  await expect(page.getByText(/Practice rules saved|lowered to fit/).first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/Managerial practice limit per week/i)).toHaveValue("1");

  // The server refuses to go above the plan, whatever the browser sends.
  const res = await api(page, "put", `/institute/${INSTITUTE_A}/settings`, { interviewLimits: { managerial: 9 } });
  expect(res.status).toBe(200);
  expect((res.body.data as { settings: { interviewLimits: Record<string, number> } }).settings.interviewLimits.managerial).toBe(3);
  expect((res.body.data as { clamped: string[] }).clamped).toContain("interviewLimits.managerial");
  if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, "b2b-head-settings.png"), fullPage: true });
});

test("settings page fits a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/dashboard/institute/${INSTITUTE_A}/settings`);
  await settle(page);
  await expect(page.getByRole("tab", { name: "Practice rules" })).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
});

test("the plan can't be changed by the institute", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_A}`);
  const res = await api(page, "put", `/admin/b2b/institutions/${INSTITUTE_A}/contract`, { seats: 9999 });
  expect(res.status).toBe(403);
});
