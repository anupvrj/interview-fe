import { expect, type Page } from "@playwright/test";
import { API_URL, session } from "../fixtures/api";

export const INSTITUTE_A = process.env.B2B_INSTITUTE_A_ID ?? "";
export const INSTITUTE_B = process.env.B2B_INSTITUTE_B_ID ?? "";

/** Call the B2B API as the signed-in user; returns status and body (doesn't throw on 4xx). */
export async function api(page: Page, method: "get" | "post" | "put" | "delete", path: string, data?: unknown) {
  const s = await session(page);
  // Same as the app's axios interceptor: send the remembered workspace (ix_ctx cookie) as x-ix-context.
  const ctx = (await page.context().cookies()).find((c) => c.name === "ix_ctx")?.value;
  const headers: Record<string, string> = { Authorization: `Bearer ${s.token}` };
  if (ctx) headers["x-ix-context"] = ctx;
  const res = await page.request[method](`${API_URL}${path}`, { headers, data });
  const body = (await res.json().catch(() => ({}))) as { data?: unknown; message?: string; code?: string };
  return { status: res.status(), body };
}

/** No sideways page scroll (the check used across the e2e suite). */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "page should not scroll sideways").toBeLessThanOrEqual(1);
}

/** Close one-off popups (trial offers, tours) that can cover the page. */
export async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
  for (const name of [/^skip$/i, /^close$/i, /no thanks/i, /maybe later/i]) {
    const b = page.getByRole("button", { name }).first();
    if (await b.isVisible({ timeout: 500 }).catch(() => false)) await b.click().catch(() => {});
  }
}

const CLERK_TEST_CODE = "424242";
const SIGNED_IN = /\/(dashboard|select-role|super-admin|onboarding|change-password|choose-context)(\/|\?|$)/;

/**
 * Sign in through our Clerk sign-in page with email + password. Clerk may ask for the password or
 * an email code (development instance: +clerk_test emails accept 424242), in either order.
 */
export async function clerkSignIn(page: Page, email: string, password: string) {
  await page.goto("/sign-in?redirect_url=%2Fdashboard");
  await page.getByLabel(/email/i).first().fill(email);
  await page.getByRole("button", { name: /^continue$/i }).click();
  const passwordField = page.getByLabel(/^password$/i);
  const codeField = page.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first();
  const landed = () => SIGNED_IN.test(new URL(page.url()).pathname + "/");
  for (let step = 0; step < 4; step++) {
    if (landed()) break;
    const next = await Promise.race([
      page.waitForURL(SIGNED_IN, { timeout: 30_000 }).then(() => "done" as const),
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
  await page.waitForURL(SIGNED_IN, { timeout: 60_000 });
}

/**
 * The candidate free-trial popup can open over institute pages after a delay (to be removed for
 * institute users in Phase 12). Close it whenever it shows up so it doesn't block a click.
 */
export async function closeTrialPopupWhenShown(page: Page) {
  await page.addLocatorHandler(page.getByRole("heading", { name: "Start your free trial" }), async () => {
    await page.getByRole("button", { name: "Maybe later" }).click();
  });
}

/** Choose an option in a themed (Radix) select, or a native <select> where one is still used. */
export async function pickOption(page: Page, control: import("@playwright/test").Locator, option: RegExp) {
  const tag = await control.evaluate((el) => el.tagName.toLowerCase());
  if (tag === "select") {
    const value = await control.evaluate((el, src) => {
      const re = new RegExp(src.source, src.flags);
      return Array.from((el as HTMLSelectElement).options).find((o) => re.test(o.textContent ?? "") || re.test(o.value))?.value ?? "";
    }, { source: option.source, flags: option.flags });
    await control.selectOption(value);
    return;
  }
  await control.click();
  await page.getByRole("option", { name: option }).first().click();
}
