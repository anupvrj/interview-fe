import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { INSTITUTE_A, api, closeTrialPopupWhenShown, expectNoHorizontalScroll, settle } from "./helpers";

/** Journeys 9–11: academic structure, batches with academic fields, the plan's batch limit, archive, export. */
test.describe.configure({ mode: "serial" });
test.beforeEach(({ page }) => closeTrialPopupWhenShown(page));

const T = Date.now().toString(36);
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, `${name}.png`), fullPage: true });
};
const base = `/dashboard/institute/${INSTITUTE_A}`;

type Item = { id: string; level: string; name: string; parentId: string | null; status: string };

/** Pick a value in a linked select (Radix combobox) or type it when the level has no list yet. */
async function choose(page: Page, scope: import("@playwright/test").Locator, label: RegExp, value: string) {
  // The form starts with text boxes and swaps in linked selects once the academic lists load.
  const combo = scope.getByRole("combobox", { name: label }).first();
  const isCombo = await combo.waitFor({ state: "visible", timeout: 8_000 }).then(() => true, () => false);
  const control = isCombo ? combo : scope.getByLabel(label).first();
  if (isCombo) {
    const esc = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const option = page.getByRole("option", { name: new RegExp(`^${esc}`, "i") }).first();
    // A late re-render (lists arriving) can close the list as it opens; try a few times.
    for (let i = 0; i < 4; i++) {
      await control.click();
      if (await option.waitFor({ state: "visible", timeout: 3_000 }).then(() => true, () => false)) break;
      await page.keyboard.press("Escape").catch(() => {});
    }
    await option.click();
  } else {
    await control.fill(value);
  }
}

test("the admin keeps an academic structure used when creating batches", async ({ page }) => {
  await page.goto(base);
  await settle(page);
  // Make sure B.Tech → E2E Computer Science exists as linked items (idempotent).
  const list = async () => ((await api(page, "get", `/institute/${INSTITUTE_A}/academic-items`)).body.data as { items: Item[] }).items;
  let items = await list();
  let degree = items.find((i) => i.level === "degrees" && i.name.toLowerCase() === "b.tech");
  if (!degree) degree = (await api(page, "post", `/institute/${INSTITUTE_A}/academic-items`, { level: "degrees", name: "B.Tech" })).body.data as Item;
  if (degree.status === "archived") await api(page, "post", `/institute/${INSTITUTE_A}/academic-items/${degree.id}/restore`);
  items = await list();
  const dept = items.find((i) => i.level === "departments" && i.name === "E2E Computer Science");
  if (!dept) expect((await api(page, "post", `/institute/${INSTITUTE_A}/academic-items`, { level: "departments", name: "E2E Computer Science", parentId: degree.id })).status).toBe(201);
  else if (dept.status === "archived") await api(page, "post", `/institute/${INSTITUTE_A}/academic-items/${dept.id}/restore`);

  await page.goto(`${base}/academic?level=departments`);
  await settle(page);
  await expect(page.getByText("E2E Computer Science", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
});

test("creates a batch with academic details and sees it in the list and detail page", async ({ page }) => {
  await page.goto(`${base}/batches`);
  await settle(page);
  await page.getByRole("button", { name: "New batch" }).first().click();
  const sheet = page.getByRole("dialog", { name: "New batch" });
  await sheet.getByLabel(/^Name/).fill(`E2E-T CSE ${T}`);
  await sheet.getByLabel(/^Code/).fill(`c${T}`);
  await choose(page, sheet, /^Degree/, "B.Tech");
  await choose(page, sheet, /^Department/, "E2E Computer Science");
  await choose(page, sheet, /^Section/, "b");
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
