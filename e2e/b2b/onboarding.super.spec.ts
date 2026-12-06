import { expect, test } from "@playwright/test";
import path from "node:path";
import { api, expectNoHorizontalScroll, settle, pickOption } from "./helpers";

/**
 * Journeys 1–2: InterviewTrix super admin onboards an institute (plan, seats, batch limit,
 * interview types, practice limits, resume policy), edits the contract, moves it through its
 * lifecycle, and sees every change in the activity log.
 */
test.describe.configure({ mode: "serial" });

const name = `E2E Wizard College ${Date.now().toString(36)}`;
let institutionId = "";

test.afterAll(async ({ browser }) => {
  if (!institutionId) return;
  const page = await browser.newPage({ storageState: "e2e/.auth/b2b-super.json" });
  await page.goto("/super-admin/institutions");
  await api(page, "delete", `/admin/institutions/${institutionId}`);
  await page.close();
});

test("directory lists institutes with status and seat use", async ({ page }) => {
  await page.goto("/super-admin/institutions");
  await settle(page);
  await expect(page.getByRole("heading", { name: /Colleges and/ })).toBeVisible();
  await expect(page.getByText("E2E Sunrise Engineering College").first()).toBeVisible({ timeout: 30_000 });
  await page.getByPlaceholder("Search by name or domain").fill("lakeside");
  await expect(page.getByText("E2E Lakeside University").first()).toBeVisible();
  await expect(page.getByText("E2E Sunrise Engineering College")).toHaveCount(0);
});

test("onboard an institute with a reviewed contract", async ({ page }) => {
  await page.goto("/super-admin/institutions/new");
  await settle(page);
  // Step 1: details (validation first)
  await page.getByRole("button", { name: /^Next/ }).click();
  await expect(page.getByText("Enter the institute's name")).toBeVisible();
  await page.getByLabel(/Institute name/).fill(name);
  await page.getByLabel(/City/).fill("Pune");
  await page.getByLabel(/^Email$/).fill("not-an-email");
  await page.getByRole("button", { name: /^Next/ }).click();
  await expect(page.getByText("Enter a valid email").first()).toBeVisible();
  await page.getByLabel(/^Email$/).fill("tpo@wizard.test");
  await page.getByRole("button", { name: /^Next/ }).click();
  // Step 2: seats and batch limit
  await page.getByLabel(/Student seats/).fill("75");
  await page.getByLabel(/Active batches allowed/).fill("4");
  // Personal-account items for students start off; switch the affiliate programme on.
  await expect(page.getByText("Personal-account items for students")).toBeVisible();
  for (const name of [/Peer interviews/, /Become an interviewer/, /Become a recruiter/]) {
    await expect(page.getByRole("switch", { name })).toHaveAttribute("aria-checked", "false");
  }
  await page.getByRole("switch", { name: /Affiliate programme/ }).click();
  await page.getByRole("button", { name: /^Next/ }).click();
  // Step 3: switch salary negotiation off; 3 technical screening practices a week
  await page.getByRole("switch", { name: /Salary negotiation.* allowed/i }).click();
  const tech = page.getByRole("listitem").filter({ hasText: /Technical screening/i });
  await pickOption(page, tech.getByRole("combobox").first(), /week/i);
  await tech.getByRole("spinbutton").fill("3");
  await page.getByRole("button", { name: /^Next/ }).click();
  // Step 4: resumes limited to 4 per student
  await page.getByRole("radio", { name: /Limited/ }).click();
  await page.getByLabel(/Resumes per student/).fill("4");
  await page.getByRole("button", { name: /^Next/ }).click();
  // Step 5: review
  await expect(page.getByText(`${name}`).first()).toBeVisible();
  await expect(page.getByText("75").first()).toBeVisible();
  await expect(page.getByText(/4 per student/)).toBeVisible();
  await expect(page.getByText(/Technical screening.*3 per week/i)).toBeVisible();
  await expect(page.getByText("Affiliate programme", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Create institute" }).click();
  await page.waitForURL(/\/super-admin\/institutions\/[a-f0-9]{24}/, { timeout: 30_000 });
  institutionId = page.url().split("/").pop()!.split("?")[0];
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText("In setup").first()).toBeVisible();

  // The server stored exactly what was reviewed.
  const { body } = await api(page, "get", `/admin/b2b/institutions/${institutionId}`);
  const c = (body.data as { contract: Record<string, any> }).contract;
  expect(c.seats).toBe(75);
  expect(c.maxActiveBatches).toBe(4);
  expect(c.interviewTypes.salary_negotiation.enabled).toBe(false);
  expect(c.interviewTypes.technical_screening.selfPractice).toEqual({ window: "week", limit: 3 });
  expect(c.resume).toEqual({ mode: "limit", limit: 4 });
  expect(c.studentMenu).toEqual({ peer_interviews: false, become_interviewer: false, affiliate: true, become_recruiter: false });
});

test("edit the contract, then move through go-live, suspend and reactivate", async ({ page }) => {
  test.skip(!institutionId, "needs the institute from the previous test");
  await page.goto(`/super-admin/institutions/${institutionId}?tab=contract`);
  await settle(page);
  await page.getByLabel(/Student seats/).fill("90");
  await page.getByRole("button", { name: "Save contract" }).click();
  await expect(page.getByText("Contract saved.").first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/Student seats/)).toHaveValue("90");
  // The institute page has the same student-menu switches, kept as saved.
  await expect(page.getByRole("switch", { name: /Affiliate programme/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("switch", { name: /Peer interviews/ })).toHaveAttribute("aria-checked", "false");

  await page.getByRole("tab", { name: "Overview" }).click();
  await page.getByRole("button", { name: "Go live" }).click();
  await expect(page.getByText("The institute is live.").first()).toBeVisible();
  await page.getByRole("button", { name: "Suspend access" }).click();
  await page.getByRole("button", { name: /^Suspend$/ }).click();
  await expect(page.getByText("Give a reason first.").first()).toBeVisible();
  await page.getByLabel(/Reason/).fill("E2E: contract on hold");
  await page.getByRole("button", { name: /^Suspend$/ }).click();
  await expect(page.getByText("Access suspended.").first()).toBeVisible();
  await expect(page.getByText("E2E: contract on hold").first()).toBeVisible();
  await page.getByRole("button", { name: "Reactivate" }).click();
  await expect(page.getByText("Access restored.").first()).toBeVisible();

  await page.getByRole("tab", { name: "Activity" }).click();
  for (const t of ["Institute created", "Contract changed", "Went live", "Suspended", "Reactivated"]) await expect(page.getByText(t).first()).toBeVisible();
  if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, "b2b-super-detail.png"), fullPage: true });
});

test("directory and detail fit a phone screen @mobile-width", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/super-admin/institutions");
  await settle(page);
  // Phones get stacked cards (the desktop table is in the page but hidden).
  await expect(page.getByText("E2E Sunrise Engineering College").filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
  if (institutionId) {
    await page.goto(`/super-admin/institutions/${institutionId}?tab=contract`);
    await expect(page.getByLabel(/Student seats/)).toBeVisible();
    await expectNoHorizontalScroll(page);
  }
});
