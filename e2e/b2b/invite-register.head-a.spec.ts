import { expect, test } from "@playwright/test";
import path from "node:path";
import { INSTITUTE_A, api, expectNoHorizontalScroll } from "./helpers";

/**
 * A new person joins from the emailed link in one step: name + password → account created, joined
 * and signed in. No sign-up page, Google or email code.
 */
test("a new person sets a password on the invite page and lands in the institute workspace", async ({ page, browser }) => {
  const email = `b2b-new-${Date.now().toString(36)}+clerk_test@example.com`;
  await page.goto(`/dashboard/institute/${INSTITUTE_A}`);
  const res = await api(page, "post", `/institute/${INSTITUTE_A}/invitations`, { email, name: "Neha New" });
  expect(res.status).toBe(201);
  const url = (res.body.data as { inviteUrl: string }).inviteUrl;

  const guest = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const g = await guest.newPage();
  await g.goto(new URL(url).pathname);
  await expect(g.getByRole("heading", { name: /Join E2E Sunrise Engineering College/ })).toBeVisible({ timeout: 30_000 });
  await expect(g.getByLabel("Invited email")).toHaveText(email);
  await expect(g.getByLabel("Your name")).toHaveValue("Neha New");
  await expectNoHorizontalScroll(g);
  // Server-side rule is shown live and enforced.
  await g.getByLabel("Create a password").fill("short1");
  await g.getByRole("button", { name: "Accept & join" }).click();
  await expect(g.getByText("Use at least 10 characters with letters and numbers")).toBeVisible();
  await g.getByLabel("Create a password").fill("Sunrise-2026-pass");
  await g.getByRole("button", { name: "Accept & join" }).click();
  await expect(g.getByRole("heading", { name: /You're in/ })).toBeVisible({ timeout: 45_000 });
  if (process.env.E2E_SHOT_DIR) await g.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, "b2b-invite-new.png") });
  await g.waitForURL(/\/(dashboard|onboarding)(\/|$|\?)/, { timeout: 45_000 });
  const me = (await api(g, "get", "/users/me/profile")).body.data as { membership: { status: string; linkedExistingAccount: boolean; institutionId: string }; activeContext: string };
  expect(me.membership).toMatchObject({ status: "active", linkedExistingAccount: false, institutionId: INSTITUTE_A });
  expect(me.activeContext).toBe("institute");

  // The link is single-use: opening it again says so.
  const again = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await again.goto(new URL(url).pathname);
  await expect(again.getByRole("heading", { name: "Already accepted" })).toBeVisible({ timeout: 30_000 });
  await guest.close();
});
