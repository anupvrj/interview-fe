import { expect, test } from "@playwright/test";
import { api, expectNoHorizontalScroll } from "./helpers";

/**
 * In the institute workspace the institute pays: students practise from the institute's contract
 * with no personal plan, credits or trial prompts. (No trial-popup handler here on purpose: a popup
 * would block the page and fail the test.)
 */

type Entitlements = {
  showTrialUpsell: boolean;
  canPurchaseTrial: boolean;
  entitlements: Record<string, unknown>;
  workspace: { context: string; role: string; institution: { name: string }; products: Record<string, boolean> | null } | null;
};

test("access comes from the institute, and no trial is offered or can be started", async ({ page }) => {
  await page.goto("/dashboard");
  await idle(page);
  const e = (await api(page, "get", "/entitlements")).body.data as Entitlements;
  expect(e.workspace).toMatchObject({ context: "institute", role: "student" });
  expect(e).toMatchObject({ showTrialUpsell: false, canPurchaseTrial: false });
  expect(e.entitlements.aiMockInterview).toBe(e.workspace?.products?.aiMockInterview);

  const limit = (await api(page, "get", "/payments/check-limit?type=aiMockInterview")).body.data as { allowed: boolean; instituteManaged?: boolean };
  expect(limit).toMatchObject({ allowed: true, instituteManaged: true });

  const trial = await api(page, "post", "/trial/start", {});
  expect(trial.status).toBe(409);
  expect((trial.body as { code: string }).code).toBe("MANAGED_BY_INSTITUTE");

  await expect(page.getByRole("button", { name: "Maybe later" })).toHaveCount(0);
});

test("the interview setup page opens with no paywall, credit or plan prompts", async ({ page }) => {
  await page.goto("/dashboard/interviews/new?category=technical_screening");
  await idle(page);
  await expect(page.getByText("Role you're applying for")).toBeVisible({ timeout: 30_000 });
  for (const blocked of ["Unlock AI Interview Practice", "Start free trial", "Not enough credits", "Upgrade required", "View plans"]) {
    await expect(page.getByText(blocked)).toHaveCount(0);
  }
  await expect(page.getByRole("button", { name: "Maybe later" })).toHaveCount(0);
  await expectNoHorizontalScroll(page);
});

/** Waits for the page without closing popups (settle() would hide a trial popup). */
async function idle(page: import("@playwright/test").Page) {
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
}
