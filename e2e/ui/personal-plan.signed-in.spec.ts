import { expect, test } from "@playwright/test";

/** Phase 12: a personal account (no institute) still sees its own plan page, never the institute message. */
test("a personal user's plan page is unchanged", async ({ page }) => {
  await page.goto("/dashboard/plan");
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await expect(page.getByText(/Your plan is managed by/)).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator("main")).toContainText(/plan|credits|free/i, { timeout: 30_000 });
});
