import { expect, test } from "@playwright/test";
import { INSTITUTE_A, closeTrialPopupWhenShown, expectNoHorizontalScroll, settle } from "./helpers";

/** Academic structure page: level tabs in the URL, add with a suggested code, search, archive/restore, phone layout. */
test.describe.configure({ mode: "serial" });
test.beforeEach(({ page }) => closeTrialPopupWhenShown(page));

const T = Date.now().toString(36).toUpperCase();
const base = `/dashboard/institute/${INSTITUTE_A}/academic`;
const degree = `E2E Degree ${T}`;

test("shows the hero, KPIs and level tabs, with the tab kept in the URL", async ({ page }) => {
  await page.goto(base);
  await settle(page);
  await expect(page.getByRole("heading", { level: 1, name: /Academic\s+structure/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Sections & years")).toBeVisible();
  const tabs = page.getByRole("tablist", { name: "Academic lists" });
  await tabs.getByRole("tab", { name: /Departments/ }).click();
  await expect(page).toHaveURL(/level=departments/);
  await expect(page.getByRole("heading", { level: 2, name: "Departments" })).toBeVisible();
  await page.reload();
  await expect(tabs.getByRole("tab", { name: /Departments/ })).toHaveAttribute("aria-selected", "true");
});

test("adds a degree with a suggested short code and rejects a duplicate", async ({ page }) => {
  await page.goto(`${base}?level=degrees`);
  await settle(page);
  await page.getByRole("button", { name: "Add degree" }).filter({ visible: true }).first().click();
  const sheet = page.getByRole("dialog", { name: "Add degree" });
  await sheet.getByLabel(/^Name/).fill(degree);
  await expect(sheet.getByLabel(/^Short code/)).toHaveValue(/^E2ED/);
  await sheet.getByRole("button", { name: "Save & add another" }).click();
  await expect(page.getByText(`${degree} added`).first()).toBeVisible();
  // Panel stays open and clears for the next one; the same name again is a duplicate.
  await expect(sheet.getByLabel(/^Name/)).toHaveValue("");
  await sheet.getByLabel(/^Name/).fill(degree);
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet.locator("[aria-invalid=true]").first()).toBeVisible();
  await sheet.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("searchbox", { name: "Search degrees" }).fill(T);
  await expect(page.getByText(degree, { exact: true }).filter({ visible: true }).first()).toBeVisible();
});

test("archives and restores an unused degree", async ({ page }) => {
  await page.goto(`${base}?level=degrees`);
  await settle(page);
  await page.getByRole("searchbox", { name: "Search degrees" }).fill(T);
  await page.getByRole("button", { name: `Actions for ${degree}` }).filter({ visible: true }).first().click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByText(`${degree} archived`).first()).toBeVisible();
  await page.getByRole("combobox", { name: "Filter by status" }).click();
  await page.getByRole("option", { name: "All" }).click();
  await page.getByRole("button", { name: `Actions for ${degree}` }).filter({ visible: true }).first().click();
  await page.getByRole("menuitem", { name: "Restore" }).click();
  await expect(page.getByText(`${degree} restored`).first()).toBeVisible();
});

test("opens the CSV import dialog on the first step", async ({ page }) => {
  await page.goto(`${base}?level=departments`);
  await settle(page);
  await page.getByRole("button", { name: "Import CSV" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Import departments from CSV" });
  await expect(dialog.getByRole("list", { name: "Import steps" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Choose file" })).toBeVisible();
});

test("fits a 375px phone without sideways scroll @mobile", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${base}?level=degrees`);
  await settle(page);
  await expect(page.getByRole("heading", { level: 1, name: /Academic\s+structure/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Add degree" }).filter({ visible: true })).toBeVisible();
  await expectNoHorizontalScroll(page);
});
