import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { INSTITUTE_A, api, closeTrialPopupWhenShown, expectNoHorizontalScroll, settle } from "./helpers";
import { resetLinks } from "./reset";

/** Journeys 9–11: academic structure, batches with academic fields, the plan's batch limit, archive, export. */
test.describe.configure({ mode: "serial" });
test.beforeAll(() => resetLinks());
test.afterAll(() => resetLinks());
test.beforeEach(({ page }) => closeTrialPopupWhenShown(page));

const T = Date.now().toString(36);
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, `${name}.png`), fullPage: true });
};
const base = `/dashboard/institute/${INSTITUTE_A}`;

test("the admin keeps an academic structure used when creating batches", async ({ page }) => {
  await page.goto(`${base}/settings?tab=academic`);
  await settle(page);
  const add = page.getByLabel("Add to Departments / branches");
  await expect(add).toBeVisible({ timeout: 30_000 });
  const dept = "E2E Computer Science";
  if (!(await page.getByRole("list", { name: "Departments / branches" }).getByText(dept, { exact: true }).isVisible())) {
    await add.fill(`${dept}, Electronics`);
    await add.press("Enter");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Academic structure saved").first()).toBeVisible();
  }
  await page.reload();
  await expect(page.getByRole("list", { name: "Departments / branches" }).getByText(dept, { exact: true })).toBeVisible({ timeout: 30_000 });
});

test("creates a batch with academic details and sees it in the list and detail page", async ({ page }) => {
  await page.goto(`${base}/batches`);
  await settle(page);
  await page.getByRole("button", { name: "New batch" }).first().click();
  const sheet = page.getByRole("dialog", { name: "New batch" });
  await sheet.getByLabel(/^Name/).fill(`E2E-T CSE ${T}`);
  await sheet.getByLabel(/^Code/).fill(`c${T}`);
  await sheet.getByLabel(/^Department/).fill("E2E Computer Science");
  await sheet.getByLabel(/^Degree/).fill("B.Tech");
  await sheet.getByLabel(/^Section/).fill("b");
  await sheet.getByLabel(/^Graduation year/).fill("2028");
  await sheet.getByLabel(/^Year of study/).click();
  await page.getByRole("option", { name: "Year 3" }).click();
  await sheet.getByLabel(/^Semester/).click();
  await page.getByRole("option", { name: "Semester 5", exact: true }).click();
  await sheet.getByLabel(/^Capacity/).fill("40");
  await shot(page, "b2b-batch-form");
  // Validation is shown on the field.
  await sheet.getByLabel(/^Graduation year/).fill("28");
  await sheet.getByRole("button", { name: "Create batch" }).click();
  await expect(sheet.getByText("Use a 4-digit year")).toBeVisible();
  await sheet.getByLabel(/^Graduation year/).fill("2028");
  await sheet.getByRole("button", { name: "Create batch" }).click();
  await expect(page.getByText(`Batch “E2E-T CSE ${T}” created`).first()).toBeVisible();

  const link = page.getByRole("link", { name: `E2E-T CSE ${T}` }).filter({ visible: true }).first();
  await expect(link).toBeVisible();
  await expect(page.getByText("B.Tech · E2E Computer Science · Sec B").first()).toBeVisible();
  await shot(page, "b2b-batches-list");
  await link.click();
  await page.waitForURL(/\/batches\/[a-f0-9]{24}/);
  await expect(page.getByRole("heading", { name: `E2E-T CSE ${T}` })).toBeVisible();
  await page.getByRole("tab", { name: "Details" }).click();
  await expect(page.getByText(`C${T}`.toUpperCase()).first()).toBeVisible();
  await expect(page.getByText("Semester 5").first()).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("the plan's batch limit is enforced; archiving frees a slot", async ({ page }) => {
  await page.goto(`${base}/batches`);
  await settle(page);
  const before = (await api(page, "get", `/institute/${INSTITUTE_A}/batches`)).body.data as { summary: { active: number; limit: number } };
  for (let i = before.summary.active; i < before.summary.limit; i++) {
    expect((await api(page, "post", `/institute/${INSTITUTE_A}/batches`, { name: `E2E-T Fill ${T} ${i}` })).status).toBe(201);
  }
  const over = await api(page, "post", `/institute/${INSTITUTE_A}/batches`, { name: `E2E-T Over ${T}` });
  expect(over.status).toBe(409);
  expect(over.body.code).toBe("BATCH_LIMIT");

  await page.reload();
  await expect(page.getByText(/You're using all \d+ active batches/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "New batch" }).first()).toBeDisabled();
  await page.getByRole("button", { name: new RegExp(`^Archive E2E-T Fill ${T}`) }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Archive batch" }).click();
  await expect(page.getByText(/archived$/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "New batch" }).first()).toBeEnabled();
  await page.getByLabel("Status").selectOption("archived");
  await expect(page.getByRole("link", { name: new RegExp(`E2E-T Fill ${T}`) }).filter({ visible: true }).first()).toBeVisible();
});

test("exports the batch list as CSV, with the screen's filters", async ({ page }) => {
  await page.goto(`${base}/batches?q=${encodeURIComponent(`E2E-T CSE ${T}`)}`);
  await settle(page);
  await expect(page.getByRole("link", { name: `E2E-T CSE ${T}` }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^e2e-sunrise-engineering-college-batches-\d{4}-\d{2}-\d{2}\.csv$/);
  const text = fs.readFileSync((await download.path()) as string, "utf8").replace(/^﻿/, "");
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toContain("Batch,Code,Status,Department,Degree");
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain(`E2E-T CSE ${T}`);
  expect(lines[1]).toContain("E2E Computer Science");
  await expect(page.getByText("Exported 1 row").first()).toBeVisible();
});

test("batch pages work on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${base}/batches`);
  await settle(page);
  await expect(page.getByRole("heading", { name: /batches/i }).first()).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
  await shot(page, "b2b-batches-mobile");
});
