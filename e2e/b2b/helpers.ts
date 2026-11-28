import { expect, type Page } from "@playwright/test";
import { API_URL, session } from "../fixtures/api";

export const INSTITUTE_A = process.env.B2B_INSTITUTE_A_ID ?? "";
export const INSTITUTE_B = process.env.B2B_INSTITUTE_B_ID ?? "";

/** Call the B2B API as the signed-in user; returns status and body (doesn't throw on 4xx). */
export async function api(page: Page, method: "get" | "post" | "put" | "delete", path: string, data?: unknown) {
  const s = await session(page);
  const res = await page.request[method](`${API_URL}${path}`, { headers: { Authorization: `Bearer ${s.token}` }, data });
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
