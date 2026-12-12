import { test as setup, expect, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";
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

/** Saved sessions are reused for this long (Clerk development sessions last days). */
const REUSE_MS = 12 * 60 * 60 * 1000;

/**
 * True when the saved session still signs this role in: open the dashboard with it and check that
 * Clerk has a user with the expected email. Much faster than signing in again (~3s vs ~30s).
 */
async function savedSessionWorks(browser: Browser, role: B2BRole): Promise<boolean> {
  const file = authFile(role);
  if (process.env.B2B_FRESH_LOGIN === "1" || !fs.existsSync(file)) return false;
  if (Date.now() - fs.statSync(file).mtimeMs > REUSE_MS) return false;
  const email = (process.env[`B2B_${envKey(role)}_EMAIL`] ?? "").toLowerCase();
  const context = await browser.newContext({ storageState: file });
  try {
    const page = await context.newPage();
    await page.goto(role === "super" ? "/super-admin" : "/dashboard");
    const signedInAs = await page
      .waitForFunction(
        () => (window as unknown as { Clerk?: { loaded?: boolean; user?: { primaryEmailAddress?: { emailAddress?: string } } | null } }).Clerk?.loaded
          ? ((window as unknown as { Clerk: { user?: { primaryEmailAddress?: { emailAddress?: string } } | null } }).Clerk.user?.primaryEmailAddress?.emailAddress ?? "")
          : false,
        undefined,
        { timeout: 20_000 },
      )
      .then((h) => h.jsonValue() as Promise<string>)
      .catch(() => "");
    if (signedInAs.toLowerCase() !== email) return false;
    // Keep the refreshed session (Clerk rotates its short-lived token).
    await context.storageState({ path: file });
    return true;
  } finally {
    await context.close();
  }
}

// Each role signs in on its own, so the sign-ins run in parallel.
setup.describe.configure({ mode: "parallel" });

for (const role of B2B_ROLES) {
  setup(`sign in ${role}`, async ({ page, browser }) => {
    setup.setTimeout(120_000);
    if (await savedSessionWorks(browser, role)) return;
    await signIn(page, role);
  });
}
