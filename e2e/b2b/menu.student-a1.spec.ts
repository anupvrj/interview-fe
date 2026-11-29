import { expect, test, type Page } from "@playwright/test";
import { INSTITUTE_A, api } from "./helpers";

/**
 * Personal-account items (peer interviews, become an interviewer, affiliate, become a recruiter) are
 * hidden from students in the institute workspace unless InterviewTrix switches them on.
 */
test.describe.configure({ mode: "serial" });

const idle = (page: Page) => page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
const nav = (page: Page) => page.locator("aside, nav").first();

test("hidden by default: not in the menu, pages redirect, the server refuses", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/dashboard");
  await idle(page);
  await expect(page.getByRole("link", { name: "AI Interview Practice" }).first()).toBeVisible({ timeout: 30_000 });
  for (const name of ["Peer Interviews", "Affiliate", "Become a Recruiter", "Become an Interviewer"]) {
    await expect(nav(page).getByRole("link", { name, exact: true })).toHaveCount(0);
  }
  await page.goto("/dashboard/affiliate");
  await page.waitForURL((u) => u.pathname === "/dashboard", { timeout: 30_000 });

  const refused = await api(page, "post", "/affiliate/register", {});
  expect(refused.status).toBe(403);
  expect(refused.body.code).toBe("NOT_IN_INSTITUTE_PLAN");
});

test("when InterviewTrix switches peer interviews on, students see it", async ({ page, browser }) => {
  const sup = await browser.newContext({ storageState: "e2e/.auth/b2b-super.json" });
  const sp = await sup.newPage();
  await sp.goto("/super-admin/institutions");
  const set = (on: boolean) => api(sp, "put", `/admin/b2b/institutions/${INSTITUTE_A}/contract`, { studentMenu: { peer_interviews: on } });
  expect((await set(true)).status).toBe(200);
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/dashboard");
    await idle(page);
    await expect(nav(page).getByRole("link", { name: "Peer Interviews", exact: true })).toBeVisible({ timeout: 30_000 });
    // The others stay hidden.
    await expect(nav(page).getByRole("link", { name: "Affiliate", exact: true })).toHaveCount(0);
  } finally {
    const restored = await set(false);
    await sup.close();
    expect(restored.status).toBe(200);
  }
});
