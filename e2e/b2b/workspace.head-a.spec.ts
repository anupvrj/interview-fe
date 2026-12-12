import { expect, test } from "@playwright/test";
import { INSTITUTE_A, api } from "./helpers";

/** Institute staff are never offered a personal trial in the institute workspace. */
test("the institute overview shows no trial popup, and the server offers no trial", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_A}`);
  await idle(page);
  const e = (await api(page, "get", "/entitlements")).body.data as { showTrialUpsell: boolean; workspace: { role: string } | null };
  expect(e.workspace?.role).toBe("staff");
  expect(e.showTrialUpsell).toBe(false);
  // Give a delayed promo time to appear, then check it never did.
  await page.waitForTimeout(3_000);
  await expect(page.getByRole("button", { name: "Maybe later" })).toHaveCount(0);
  expect((await api(page, "post", "/trial/start", {})).status).toBe(409);
});

/** Waits for the page without closing popups (settle() would hide a trial popup). */
async function idle(page: import("@playwright/test").Page) {
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
}

test("institute staff can't buy a personal plan or trial in the workspace", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_A}`);
  await idle(page);
  for (const [path, body] of [["/payments/create-order", { plan: "general_pass" }], ["/payments/create-trial-order", {}]] as const) {
    const res = await api(page, "post", path, body);
    expect(res.status, path).toBe(409);
    expect(res.body.code, path).toBe("MANAGED_BY_INSTITUTE");
  }
});

