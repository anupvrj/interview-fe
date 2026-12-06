import { expect, test } from "@playwright/test";
import { INSTITUTE_A, api, settle } from "./helpers";

/** Faculty (view only) can see students and batches but can't change them or export. */
test("faculty see the roster without add, edit or export", async ({ page }) => {
  const base = `/dashboard/institute/${INSTITUTE_A}`;
  await page.goto(`${base}/candidates`);
  await settle(page);
  await expect(page.getByRole("heading", { name: /students/i }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Add students" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Export CSV" })).toHaveCount(0);
  await page.goto(`${base}/batches`);
  await expect(page.getByRole("heading", { name: /batches/i }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "New batch" })).toHaveCount(0);
  expect((await api(page, "get", `/institute/${INSTITUTE_A}/students`)).status).toBe(200);
  expect((await api(page, "post", `/institute/${INSTITUTE_A}/batches`, { name: "E2E-T Nope" })).status).toBe(404);
  expect((await api(page, "get", `/institute/${INSTITUTE_A}/exports/students.csv`)).status).toBe(404);
});
