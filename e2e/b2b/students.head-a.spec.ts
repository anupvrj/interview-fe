import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { INSTITUTE_A, api, closeTrialPopupWhenShown, expectNoHorizontalScroll, settle, pickOption } from "./helpers";

/** Journeys 6, 12–14: add students (CSV import, invitations, temporary password), roster actions, export. */
test.describe.configure({ mode: "serial" });
test.beforeEach(({ page }) => closeTrialPopupWhenShown(page));

const T = Date.now().toString(36);
const base = `/dashboard/institute/${INSTITUTE_A}`;
const A1 = process.env.B2B_STUDENT_A1_EMAIL as string;
const NEW = `b2b-tmp-imp-${T}+clerk_test@example.com`;
let batchId = "";
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, `${name}.png`), fullPage: true });
};

test("CSV import: preview first, then invite new students and add existing ones to a batch", async ({ page }, info) => {
  await page.goto(`${base}/candidates`);
  await settle(page);
  const created = await api(page, "post", `/institute/${INSTITUTE_A}/batches`, { name: `E2E-T Import ${T}`, code: `i${T}` });
  expect(created.status).toBe(201);
  batchId = (created.body.data as { id: string }).id;

  await page.getByRole("button", { name: "Add students" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Add students" });
  await sheet.getByRole("tab", { name: "Import CSV" }).click();
  const csv = path.join(info.outputDir, "students.csv");
  fs.mkdirSync(info.outputDir, { recursive: true });
  fs.writeFileSync(csv, `email,name,batch\n${NEW},Imported Student,I${T}\n${A1},Arjun,i${T}\nnot-an-email,Bad,\n`);
  await sheet.locator('input[type="file"]').setInputFiles(csv);
  await expect(sheet.getByText("1 new")).toBeVisible({ timeout: 30_000 });
  await expect(sheet.getByText("1 already here")).toBeVisible();
  await expect(sheet.getByText("1 bad email")).toBeVisible();
  await shot(page, "b2b-import-preview");
  await sheet.getByRole("button", { name: "Import 2 students" }).click();
  await expect(sheet.getByText("Import finished")).toBeVisible({ timeout: 30_000 });
  await expect(sheet.getByText("1 invited")).toBeVisible();
  await expect(sheet.getByText("1 added")).toBeVisible();
  await expect(sheet.getByText(/Row 4: not-an-email/)).toBeVisible();
  await page.keyboard.press("Escape");

  // A1 is now in the batch; the new student is invited.
  await page.goto(`${base}/candidates?batch=${batchId}`);
  await expect(page.getByText(A1).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: /Invitations/ }).click();
  await expect(page.getByText(NEW).filter({ visible: true }).first()).toBeVisible();
  await page.getByRole("button", { name: `Cancel invitation for ${NEW}` }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Cancel invitation" }).click();
  await expect(page.getByText("Invitation cancelled").first()).toBeVisible();
});

test("suspend and restore a student; filters follow the URL", async ({ page }) => {
  // Its own throwaway student (removed by the run's reset): suspending student A1 would break the
  // student specs running at the same time.
  const email = `b2b-tmp-sus-${T}+clerk_test@example.com`;
  await page.goto(`${base}/candidates`);
  expect((await api(page, "post", `/institute/${INSTITUTE_A}/students/with-password`, { email, name: "Suspend Me" })).status).toBe(201);
  await page.goto(`${base}/candidates?q=${encodeURIComponent(`b2b-tmp-sus-${T}`)}`);
  await settle(page);
  const row = page.getByText(email).filter({ visible: true }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /^Actions for / }).filter({ visible: true }).first().click();
  await page.getByRole("menuitem", { name: "Suspend" }).click();
  await expect(page.getByText(/suspended$/).first()).toBeVisible();
  await pickOption(page, page.getByLabel("Status"), /suspended/i);
  await expect(page).toHaveURL(/status=suspended/);
  // Wait for the filtered list (the row now shows its Suspended badge) before opening its menu.
  await expect(page.getByText("Suspended", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await page.waitForLoadState("networkidle").catch(() => {});
  // The list may re-render once more as data settles; open the menu again if it closed.
  await expect(async () => {
    await page.getByRole("button", { name: /^Actions for / }).filter({ visible: true }).first().click();
    await page.getByRole("menuitem", { name: "Restore access" }).click({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByText(/restored$/).first()).toBeVisible();
});

test("exports students as CSV with the batch filter applied", async ({ page }) => {
  await page.goto(`${base}/candidates?batch=${batchId}`);
  await settle(page);
  await expect(page.getByText(A1).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
  const text = fs.readFileSync((await download.path()) as string, "utf8").replace(/^﻿/, "");
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe("Name,Email,Status,Batches,Departments,Joined,Interviews started,Interviews completed,Last interview,Resumes,Linked personal account,Password change pending");
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain(A1);
  expect(lines[1]).toContain(`E2E-T Import ${T}`);

  // The batch page exports its roster too.
  await page.goto(`${base}/batches/${batchId}`);
  const [roster] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export students" }).click()]);
  expect(roster.suggestedFilename()).toMatch(/^e2e-t-import-.*-students-\d{4}-\d{2}-\d{2}\.csv$/);
});

test("creates one account with a temporary password, shown once", async ({ page }) => {
  await page.goto(`${base}/candidates`);
  await settle(page);
  await page.getByRole("button", { name: "Add students" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Add students" });
  await sheet.getByRole("tab", { name: "Temporary password" }).click();
  await sheet.getByLabel(/^Full name/).fill("Temp Password Student");
  await sheet.getByLabel(/^Email/).fill(`b2b-tmp-pw-${T}+clerk_test@example.com`);
  await sheet.getByRole("button", { name: "Create account" }).click();
  await expect(sheet.getByText("Account created")).toBeVisible({ timeout: 30_000 });
  expect(((await sheet.getByTestId("temp-password").textContent()) ?? "").length).toBeGreaterThanOrEqual(10);
});

test("students page works on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${base}/candidates`);
  await settle(page);
  await expect(page.getByRole("button", { name: "Add students" }).first()).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
  await shot(page, "b2b-students-mobile");
});
