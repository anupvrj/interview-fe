import { expect, test } from "@playwright/test";
import path from "node:path";
import { INSTITUTE_A, api, expectNoHorizontalScroll, settle } from "./helpers";

const base = `/dashboard/institute/${INSTITUTE_A}`;
const shot = async (page: import("@playwright/test").Page, name: string) => {
  if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, name), fullPage: true });
};

/** Journey 3 + the redesigned admin menu: Manage group, Profile pinned, only this institute. */
test("placement head sees the new menu with a Manage group and Profile", async ({ page }) => {
  await page.goto(base);
  await settle(page);
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const t of ["Overview", "Students", "Batches", "Schedules", "Analytics", "Academic structure", "Team", "Configuration", "Activity log", "Plan & seats", "Profile"]) {
    await expect(nav.getByRole("link", { name: t, exact: true })).toBeVisible({ timeout: 30_000 });
  }
  await expect(nav.getByText("Manage", { exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);
  expect((await api(page, "get", `/institute/${INSTITUTE_A}/policy`)).status).toBe(200);
});

test("old settings links open the new pages", async ({ page }) => {
  await page.goto(`${base}/settings?tab=team`);
  await expect(page).toHaveURL(new RegExp(`${base}/team$`), { timeout: 30_000 });
  await page.goto(`${base}/settings`);
  await expect(page).toHaveURL(new RegExp(`${base}/configuration$`), { timeout: 30_000 });
});

test("practice limits can be lowered within the plan and are saved from the save bar", async ({ page }) => {
  await page.goto(`${base}/configuration`);
  await settle(page);
  // Managerial (3 a week in the seed) belongs to this spec; the student specs read technical screening.
  const managerial = page.getByRole("spinbutton", { name: /Managerial/i });
  await expect(managerial).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Plan allows up to 3 per week/).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Unsaved changes" })).toHaveCount(0);
  await managerial.fill("1");
  const bar = page.getByRole("region", { name: "Unsaved changes" });
  await expect(bar).toBeVisible();
  await expect(bar).toContainText("1 setting edited");
  await bar.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/Configuration saved|lowered to fit/).first()).toBeVisible();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("spinbutton", { name: /Managerial/i })).toHaveValue("1", { timeout: 30_000 });

  // The server refuses to go above the plan, whatever the browser sends.
  const res = await api(page, "put", `/institute/${INSTITUTE_A}/settings`, { interviewLimits: { managerial: 9 } });
  expect(res.status).toBe(200);
  expect((res.body.data as { settings: { interviewLimits: Record<string, number> } }).settings.interviewLimits.managerial).toBe(3);
  expect((res.body.data as { clamped: string[] }).clamped).toContain("interviewLimits.managerial");
  await shot(page, "b2b-head-configuration.png");
});

test("discarding edits brings back the saved values", async ({ page }) => {
  await page.goto(`${base}/configuration`);
  await settle(page);
  const managerial = page.getByRole("spinbutton", { name: /Managerial/i });
  await expect(managerial).toBeVisible({ timeout: 30_000 });
  const before = await managerial.inputValue();
  await managerial.fill(before === "2" ? "1" : "2");
  await page.getByRole("region", { name: "Unsaved changes" }).getByRole("button", { name: "Discard" }).click();
  await expect(managerial).toHaveValue(before);
});

test("activity log shows the configuration change with before → after", async ({ page }) => {
  await page.goto(`${base}/activity`);
  await settle(page);
  await expect(page.getByText(/changed the configuration/).first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /\d+ changes?/ }).first().click();
  await expect(page.getByText(/limit/i).first()).toBeVisible();
  await shot(page, "b2b-head-activity.png");
});

test("team page lists members, invites and what each role can do", async ({ page }) => {
  await page.goto(`${base}/team`);
  await settle(page);
  await expect(page.getByRole("heading", { name: "Invite people", exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("table", { name: "Permissions by role" })).toBeVisible();
  await expect(page.getByRole("tab", { name: /Active/ })).toBeVisible();
  await page.getByRole("tab", { name: /Pending invites/ }).click();
  await expect(page.getByRole("heading", { name: "Pending invites", exact: true })).toBeVisible();
  // Several emails become chips; nothing is sent in this test.
  await page.getByLabel("Emails").fill("one+clerk_test@example.com two+clerk_test@example.com ");
  await expect(page.getByRole("button", { name: "Send 2 invites" })).toBeVisible();
  await shot(page, "b2b-head-team.png");
});

test("plan page shows seats, the plan and that payment is offline", async ({ page }) => {
  await page.goto(`${base}/billing`);
  await settle(page);
  await expect(page.getByRole("heading", { name: "Student seats" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Your plan" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Payment is handled offline" })).toBeVisible();
  await expect(page.getByText("Available", { exact: true })).toBeVisible();
  await shot(page, "b2b-head-plan.png");
});

for (const seg of ["configuration", "team", "activity", "billing", "profile"]) {
  test(`${seg} page fits a phone screen`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${base}/${seg}`);
    await settle(page);
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(800);
    await expectNoHorizontalScroll(page);
  });
}

test("the plan can't be changed by the institute", async ({ page }) => {
  await page.goto(base);
  const res = await api(page, "put", `/admin/b2b/institutions/${INSTITUTE_A}/contract`, { seats: 9999 });
  expect(res.status).toBe(403);
});
