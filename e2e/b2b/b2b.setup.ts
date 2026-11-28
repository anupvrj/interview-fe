import { test as setup, expect, type Page } from "@playwright/test";
import path from "node:path";

/**
 * Signs in every B2B test user once and saves one session per role under e2e/.auth/ (git-ignored).
 * Users come from interview-core/src/scripts/b2b/seedE2E.ts (Clerk development + QA database).
 */
export const B2B_ROLES = ["super", "head-a", "coord-a", "faculty-a", "student-a1", "student-a2", "head-b"] as const;
export type B2BRole = (typeof B2B_ROLES)[number];
export const authFile = (role: B2BRole) => path.join(__dirname, "..", ".auth", `b2b-${role}.json`);
const envKey = (role: B2BRole) => role.toUpperCase().replace(/-/g, "_");
const CLERK_TEST_CODE = "424242";

/** The workspace each role should land in (role picker choice). */
const PICK: Partial<Record<B2BRole, RegExp>> = {
  super: /^Super Admin/i,
  "head-a": /^Institution Admin/i,
  "coord-a": /^Institution Admin/i,
  "faculty-a": /^Institution Admin/i,
  "head-b": /^Institution Admin/i,
  "student-a1": /Candidate/i,
  "student-a2": /Candidate/i,
};

async function signIn(page: Page, role: B2BRole) {
  const email = process.env[`B2B_${envKey(role)}_EMAIL`];
  const password = process.env[`B2B_${envKey(role)}_PASSWORD`];
  if (!email || !password) throw new Error(`Missing B2B_${envKey(role)}_EMAIL/PASSWORD in .env.e2e — run interview-core seedE2E first`);
  await page.goto("/sign-in?redirect_url=%2Fdashboard");
  await page.getByLabel(/email/i).first().fill(email);
  await page.getByRole("button", { name: /^continue$/i }).click();
  const passwordField = page.getByLabel(/^password$/i);
  const codeField = page.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first();
  const landed = () => /\/(dashboard|select-role|super-admin|onboarding)(\/|\?|$)/.test(new URL(page.url()).pathname + "/");
  for (let step = 0; step < 4; step++) {
    if (landed()) break;
    const next = await Promise.race([
      page.waitForURL(/\/(dashboard|select-role|super-admin|onboarding)(\/|\?|$)/, { timeout: 30_000 }).then(() => "done" as const),
      passwordField.waitFor({ timeout: 30_000 }).then(() => "password" as const),
      codeField.waitFor({ timeout: 30_000 }).then(() => "code" as const),
    ]);
    if (next === "done" || landed()) break;
    // A field can disappear as Clerk moves on; don't wait on a detached element.
    if (next === "password") {
      await passwordField.fill(password, { timeout: 5_000 }).catch(() => {});
      await page.getByRole("button", { name: /^continue$/i }).click({ timeout: 5_000 }).catch(() => {});
    } else {
      await codeField.click({ timeout: 5_000 }).catch(() => {});
      if (!landed()) await page.keyboard.type(CLERK_TEST_CODE);
    }
    await page.waitForTimeout(1500);
  }
  await page.waitForURL(/\/(dashboard|select-role|super-admin|onboarding)(\/|\?|$)/, { timeout: 60_000 });
  // A brand-new student is asked how they'll use InterviewTrix once (staff skip this).
  if (/\/onboarding/.test(page.url())) {
    await page.getByRole("button", { name: /^Popular Candidate|^Candidate/i }).first().click();
    await page.waitForURL(/\/dashboard(\/|$)/, { timeout: 30_000 });
  }
  // The app may still redirect to the workspace picker after landing on /dashboard.
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await page.waitForURL(/\/select-role/, { timeout: 6_000 }).catch(() => {});
  if (/\/select-role/.test(page.url()) && PICK[role]) {
    await page.getByRole("button", { name: PICK[role] }).first().click();
    await page.waitForURL(/\/(dashboard|super-admin)(\/|$)/, { timeout: 30_000 });
  }
  await expect(page).toHaveURL(/\/(dashboard|super-admin)(\/|$)/);
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  await page.context().storageState({ path: authFile(role) });
}

for (const role of B2B_ROLES) {
  setup(`sign in ${role}`, async ({ page }) => {
    setup.setTimeout(120_000);
    await signIn(page, role);
  });
}
