import { expect, test } from "@playwright/test";
import { INSTITUTE_A, api } from "./helpers";

/** Wrong account, cancelled and invalid invitations (the paused-institute journey is in institute-b.head-b). */
test.describe.configure({ mode: "serial" });

test("someone signed in with another email can't accept the invitation", async ({ page, browser }) => {
  const head = await browser.newContext({ storageState: "e2e/.auth/b2b-head-a.json" });
  const hp = await head.newPage();
  await hp.goto(`/dashboard/institute/${INSTITUTE_A}`);
  const res = await api(hp, "post", `/institute/${INSTITUTE_A}/invitations`, { email: "b2b-wrong-target+clerk_test@example.com" });
  const url = (res.body.data as { inviteUrl: string }).inviteUrl;
  // Revoke a second one to check its page.
  const res2 = await api(hp, "post", `/institute/${INSTITUTE_A}/invitations`, { email: "b2b-revoked+clerk_test@example.com" });
  const url2 = (res2.body.data as { inviteUrl: string; invitation: { id: string } }).inviteUrl;
  await api(hp, "delete", `/institute/${INSTITUTE_A}/invitations/${(res2.body.data as { invitation: { id: string } }).invitation.id}`);
  await head.close();

  await page.goto(new URL(url).pathname);
  await page.getByRole("button", { name: /Join E2E Sunrise/ }).click();
  await expect(page.getByText(/This invitation is for b\*+t@example\.com/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out and use the invited email" })).toBeVisible();

  await page.goto(new URL(url2).pathname);
  await expect(page.getByRole("heading", { name: "This invitation was cancelled" })).toBeVisible();
  await page.goto("/invite/not-a-real-token-at-all-123456");
  await expect(page.getByRole("heading", { name: "This link isn't valid" })).toBeVisible();
});
