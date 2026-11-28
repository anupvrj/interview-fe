import { expect, test } from "@playwright/test";
import path from "node:path";
import { INSTITUTE_A, api, clerkSignIn } from "./helpers";
import { resetLinks } from "./reset";

/** Journey 6 (password variant): admin creates a student with a temporary password; the student must change it first. */
test.afterAll(() => resetLinks());

test("a student created with a temporary password must choose their own at first sign-in", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await page.goto(`/dashboard/institute/${INSTITUTE_A}`);
  const email = `b2b-tmp-${Date.now().toString(36)}+clerk_test@example.com`;
  const res = await api(page, "post", `/institute/${INSTITUTE_A}/students/with-password`, { email, name: "Temp Student" });
  expect(res.status).toBe(201);
  const temp = (res.body.data as { temporaryPassword: string }).temporaryPassword;
  // The same email can't be created twice (it must be invited instead).
  expect((await api(page, "post", `/institute/${INSTITUTE_A}/students/with-password`, { email, name: "Again" })).body.code).toBe("HAS_ACCOUNT");

  // Signed out: new contexts would otherwise reuse this project's saved sign-in.
  const student = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const sp = await student.newPage();
  await clerkSignIn(sp, email, temp);
  await sp.waitForURL(/\/change-password/, { timeout: 60_000 });
  await expect(sp.getByRole("heading", { name: "Choose your password" })).toBeVisible();
  // Validation, then a real change.
  await sp.getByLabel(/^Temporary password/).fill(temp);
  await sp.getByLabel(/^New password/).fill("short");
  await sp.getByLabel(/^Confirm new password/).fill("short");
  await sp.getByRole("button", { name: "Save and continue" }).click();
  await expect(sp.getByText("Use at least 10 characters")).toBeVisible();
  const mine = `Mine-${Date.now().toString(36)}-42x`;
  await sp.getByLabel(/^New password/).fill(mine);
  await sp.getByLabel(/^Confirm new password/).fill(mine);
  if (process.env.E2E_SHOT_DIR) await sp.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, "b2b-change-password.png") });
  await sp.getByRole("button", { name: "Save and continue" }).click();
  await sp.waitForURL(/\/dashboard(\/|$)/, { timeout: 60_000 });
  await sp.goto("/dashboard");
  await sp.waitForTimeout(1500);
  expect(sp.url()).not.toContain("/change-password");
  await student.close();
});
