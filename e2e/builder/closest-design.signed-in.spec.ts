import { expect, test, type Page } from "@playwright/test";
import { dismissPopups } from "../fixtures/api";

test.beforeEach(async ({ page }) => {
  await dismissPopups(page);
});

/** Old resume first: it's read, and the check step opens by itself with the closest design chosen. */
async function uploadAndOpenDesigns(page: Page, file: string) {
  await page.goto("/dashboard/resumes/new");
  await expect(page.getByRole("heading", { name: "How do you want to start?" })).toBeVisible({ timeout: 30_000 });
  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.getByRole("heading", { name: "Check and build" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/sections found/)).toBeVisible();
  await expect(page.getByText("The closest one to your old resume").filter({ visible: true }).first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Change design" }).click();
  await expect(page.getByRole("dialog")).toContainText("Closest to yours first");
}
const designs = (page: Page) => page.getByRole("dialog").locator("button[aria-pressed]");

test("a dark-sidebar resume gets the dark-sidebar design first, selected", async ({ page }) => {
  await uploadAndOpenDesigns(page, "e2e/fixtures/files/design-dark-sidebar.pdf");
  await expect(designs(page).first()).toContainText(/atlantic blue/i);
  await expect(designs(page).first()).toHaveAttribute("aria-pressed", "true");
  // every other design is still offered
  expect(await designs(page).count()).toBeGreaterThan(8);
});

test("a plain serif one-column resume gets a classic serif design first", async ({ page }) => {
  await uploadAndOpenDesigns(page, "e2e/fixtures/files/design-plain-serif.pdf");
  await expect(designs(page).first()).toContainText(/classic|corporate|executive|harvard/i);
  await expect(designs(page).first()).toHaveAttribute("aria-pressed", "true");
});

test("no old resume (LinkedIn): Classic, in the usual order", async ({ page }) => {
  await page.goto("/dashboard/resumes/new");
  await page.getByRole("button", { name: /Import from LinkedIn/ }).click({ timeout: 30_000 });
  await page.getByLabel("Your LinkedIn link").fill("https://www.linkedin.com/in/example-name/");
  await page.getByRole("button", { name: "Import my profile" }).click();
  await page.getByRole("button", { name: "Change design" }).click();
  await expect(page.getByRole("dialog")).not.toContainText("Closest to yours first");
  await expect(designs(page).filter({ hasText: /^Classic$/ })).toHaveAttribute("aria-pressed", "true");
});
