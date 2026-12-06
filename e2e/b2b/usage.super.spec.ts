import { expect, test } from "@playwright/test";
import { api, expectNoHorizontalScroll, settle } from "./helpers";

/** Phase 10: InterviewTrix super admins see usage across institutes. */
test("platform usage lists the E2E institutes with their activity", async ({ page }) => {
  await page.goto("/super-admin/institutions/usage");
  await settle(page);
  const u = (await api(page, "get", "/admin/b2b/analytics/usage")).body.data as { institutes: { name: string; scoredAttempts: number }[] };
  expect(u.institutes.find((i) => i.name === "E2E Sunrise Engineering College")).toBeTruthy();
  await expect(page.getByText("E2E Sunrise Engineering College").filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
});
