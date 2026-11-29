import { expect, test } from "@playwright/test";
import path from "node:path";
import { INSTITUTE_A, api, expectNoHorizontalScroll } from "./helpers";
import { unlinkStudentA2 } from "./reset";

/**
 * Journeys 7–8: an existing personal user is invited by Institute A, accepts with their own sign-in,
 * gets the Personal / Institute choice, and the choice is remembered on the next visit. Their
 * personal plan isn't changed and no duplicate account is created.
 */
test.describe.configure({ mode: "serial" });
test.beforeAll(() => unlinkStudentA2());
test.afterAll(() => unlinkStudentA2());

let inviteUrl = "";

test("institute admin invites a student who already has a personal account", async ({ browser }) => {
  const head = await browser.newContext({ storageState: "e2e/.auth/b2b-head-a.json" });
  const page = await head.newPage();
  await page.goto(`/dashboard/institute/${INSTITUTE_A}`);
  const res = await api(page, "post", `/institute/${INSTITUTE_A}/invitations`, { email: process.env.B2B_STUDENT_A2_EMAIL, name: "Diya Student" });
  expect(res.status).toBe(201);
  inviteUrl = (res.body.data as { inviteUrl: string }).inviteUrl;
  expect(inviteUrl).toContain("/invite/");
  await head.close();
});

test("the student accepts, chooses the institute workspace, and it's remembered", async ({ page }) => {
  const before = await (async () => {
    await page.goto("/dashboard");
    return (await api(page, "get", "/users/me/profile")).body.data as { _id: string; subscription?: { plan?: string } };
  })();
  await page.goto(new URL(inviteUrl).pathname);
  await expect(page.getByRole("heading", { name: /Join E2E Sunrise Engineering College/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/b\*+2@example\.com|b\*+.+@example\.com/)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.getByRole("button", { name: /Join E2E Sunrise/ }).click();

  await page.waitForURL(/\/choose-context/, { timeout: 30_000 });
  await expect(page.getByText("My personal account")).toBeVisible();
  if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, "b2b-choose-context.png") });
  await page.getByRole("listitem").filter({ hasText: "E2E Sunrise Engineering College" }).click();
  await page.waitForURL(/\/dashboard(\/|$)/, { timeout: 30_000 });
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name === "ix_ctx")?.value).toBe("institute");

  // Next visit: no chooser, institute context, same account, plan untouched.
  await page.goto("/dashboard");
  await page.waitForTimeout(2000);
  expect(page.url()).not.toContain("/choose-context");
  const after = (await api(page, "get", "/users/me/profile")).body.data as {
    _id: string;
    activeContext: string;
    membership: { status: string; linkedExistingAccount: boolean; institutionId: string };
    subscription?: { plan?: string };
  };
  expect(after._id).toBe(before._id);
  expect(after.membership).toMatchObject({ status: "active", linkedExistingAccount: true, institutionId: INSTITUTE_A });
  expect(after.activeContext).toBe("institute");
  expect(after.subscription?.plan).toBe(before.subscription?.plan);

  // Switching to personal from the top bar is remembered too.
  await page.getByRole("button", { name: /Workspace: .*Switch workspace/ }).click();
  await page.getByRole("menuitem", { name: "Personal" }).click();
  await page.waitForURL(/\/dashboard/);
  expect((await page.context().cookies()).find((c) => c.name === "ix_ctx")?.value).toBe("personal");
  expect(((await api(page, "get", "/users/me/profile")).body.data as { activeContext: string }).activeContext).toBe("personal");
});

test("the server ignores a forged institute context after the membership is gone", async ({ page }) => {
  unlinkStudentA2();
  await page.context().addCookies([{ name: "ix_ctx", value: "institute", url: page.url().startsWith("http") ? page.url() : "http://localhost:3011" }]);
  await page.goto("/dashboard");
  const me = (await api(page, "get", "/users/me/profile")).body.data as { activeContext: string; membership: unknown };
  expect(me.membership).toBeNull();
  expect(me.activeContext).toBe("personal");
});
