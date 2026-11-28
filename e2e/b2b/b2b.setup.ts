import { test as setup, expect, type Page } from "@playwright/test";
import path from "node:path";
import { clerkSignIn } from "./helpers";

/**
 * Signs in every B2B test user once and saves one session per role under e2e/.auth/ (git-ignored).
 * Users come from interview-core/src/scripts/b2b/seedE2E.ts (Clerk development + QA database).
 */
export const B2B_ROLES = ["super", "head-a", "coord-a", "faculty-a", "student-a1", "student-a2", "head-b"] as const;
export type B2BRole = (typeof B2B_ROLES)[number];
export const authFile = (role: B2BRole) => path.join(__dirname, "..", ".auth", `b2b-${role}.json`);
const envKey = (role: B2BRole) => role.toUpperCase().replace(/-/g, "_");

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
  await clerkSignIn(page, email, password);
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
