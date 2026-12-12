import { expect, test as setup } from "@playwright/test";
import path from "node:path";
import { API_URL } from "./fixtures/api";

/**
 * One-time sign-in for the signed-in suites (local app, QA database only). The session is
 * saved to e2e/.auth/user.json (git-ignored).
 *
 * With E2E_CLERK_USER_EMAIL / E2E_CLERK_USER_PASSWORD in the git-ignored .env.e2e (a dummy
 * user in Clerk's development instance), it signs in by itself. Without them, it waits for
 * a person to sign in in the visible browser.
 *
 *   npx playwright test --project=setup-auth
 */
export const AUTH_FILE = path.join(__dirname, ".auth", "user.json");

// Clerk's development instance accepts this fixed code for "+clerk_test" emails.
const CLERK_TEST_CODE = "424242";

setup("sign in once and save the session", async ({ page }) => {
  const email = process.env.E2E_CLERK_USER_EMAIL;
  const password = process.env.E2E_CLERK_USER_PASSWORD;
  setup.setTimeout(email ? 120_000 : 10 * 60 * 1000);
  await page.goto("/sign-in?redirect_url=%2Fdashboard%2Fresumes");

  if (email && password) {
    await page.getByLabel(/email/i).first().fill(email);
    await page.getByRole("button", { name: /^continue$/i }).click();
    // The page asks for either the password or an emailed code (sometimes both, e.g. a
    // new-device check). Test emails accept the fixed code, so no inbox is needed.
    const passwordField = page.getByLabel(/^password$/i);
    const rolePicker = page.getByRole("button", { name: /^Popular Candidate/i });
    for (let step = 0; step < 3; step++) {
      const next = await Promise.race([
        page.waitForURL(/\/dashboard(\/|$)/, { timeout: 30_000 }).then(() => "done" as const),
        rolePicker.waitFor({ timeout: 30_000 }).then(() => "done" as const),
        passwordField.waitFor({ timeout: 30_000 }).then(() => "password" as const),
        page.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first().waitFor({ timeout: 30_000 }).then(() => "code" as const),
      ]);
      if (next === "done") break;
      if (next === "password") {
        await passwordField.fill(password);
        await page.getByRole("button", { name: /^continue$/i }).click();
      } else {
        // The code box stays a moment after the code goes in, then the page moves on: a second
        // pass must not try to click it again (it detaches mid-click and the setup hangs).
        const codeBox = page.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first();
        const typed = await codeBox.click({ timeout: 5_000 }).then(() => true, () => false);
        if (typed) await page.keyboard.type(CLERK_TEST_CODE);
        await codeBox.waitFor({ state: "detached", timeout: 30_000 }).catch(() => {});
      }
      await page.waitForTimeout(1500);
    }
  }

  // A brand-new (or reset) test user lands on the role picker. Picking "Candidate" only opens
  // the onboarding steps, and the app keeps sending a not-onboarded user back to the picker
  // (mid-test, over the editor). Finish onboarding as a candidate instead, the way
  // "Build my resume" does, then carry on to the dashboard.
  const candidate = page.getByRole("button", { name: /^Popular Candidate/i });
  if (email && (await candidate.waitFor({ timeout: 10_000 }).then(() => true, () => false))) {
    await page.waitForFunction(() => Boolean((window as unknown as { Clerk?: { session?: unknown } }).Clerk?.session), null, { timeout: 30_000 });
    const token = await page.evaluate(() =>
      (window as unknown as { Clerk: { session: { getToken: () => Promise<string> } } }).Clerk.session.getToken(),
    );
    const res = await page.request.post(`${API_URL}/users/me/onboarding`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { name: "E2E Test" },
    });
    expect(res.ok(), `finishing onboarding: ${res.status()} ${(await res.text()).slice(0, 200)}`).toBe(true);
    await page.goto("/dashboard/resumes");
  }

  await expect(page).toHaveURL(/\/dashboard(\/|$)/, { timeout: email ? 60_000 : 10 * 60 * 1000 });
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  await page.context().storageState({ path: AUTH_FILE });
});
