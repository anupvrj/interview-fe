import { expect, test } from "@playwright/test";
import { INSTITUTE_B, api, closeTrialPopupWhenShown, settle } from "./helpers";

/**
 * Journey 10: the plan's batch limit. Runs on institute B (limit 2), where no other spec creates
 * batches, so it can run in parallel with the institute A specs.
 */
test.beforeEach(({ page }) => closeTrialPopupWhenShown(page));

const T = Date.now().toString(36);

test("the plan's batch limit is enforced; archiving frees a slot", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_B}/batches`);
  await settle(page);
  const before = (await api(page, "get", `/institute/${INSTITUTE_B}/batches`)).body.data as { summary: { active: number; limit: number } };
  for (let i = before.summary.active; i < before.summary.limit; i++) {
    expect((await api(page, "post", `/institute/${INSTITUTE_B}/batches`, { name: `E2E-T Fill ${T} ${i}` })).status).toBe(201);
  }
  const over = await api(page, "post", `/institute/${INSTITUTE_B}/batches`, { name: `E2E-T Over ${T}` });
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
