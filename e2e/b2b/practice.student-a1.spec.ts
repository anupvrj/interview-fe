import { expect, test, type Page } from "@playwright/test";
import { INSTITUTE_A, api, closeTrialPopupWhenShown, expectNoHorizontalScroll, settle } from "./helpers";

/** Journeys 19–20: self-practice allowance shows in the institute workspace and blocks when it's used up or off. */
test.describe.configure({ mode: "serial" });
test.beforeEach(({ page }) => closeTrialPopupWhenShown(page));

type Practice = { context: string; types: { key: string; limit: number | null; window: string; remaining: number | null; allowed: boolean; reason: string | null }[] };

test("the student sees their institute's practice allowance", async ({ page }) => {
  await page.goto("/dashboard");
  await settle(page);
  const p = (await api(page, "get", "/b2b/me/practice")).body.data as Practice;
  expect(p.context).toBe("institute");
  expect(p.types.find((t) => t.key === "technical_screening")).toMatchObject({ window: "week", limit: 2, remaining: 2, allowed: true });
  await expect(page.getByText(/2 of 2 left this week/i).first()).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
});

test("when the institute's plan allows none, the start page explains and the server refuses", async ({ page, browser }) => {
  const sup = await browser.newContext({ storageState: "e2e/.auth/b2b-super.json" });
  const sp = await sup.newPage();
  await sp.goto("/super-admin/institutions");
  const inst = (await api(sp, "get", `/admin/b2b/institutions/${INSTITUTE_A}`)).body.data as { contract: { interviewTypes: Record<string, { enabled: boolean; selfPractice: { window: string; limit: number | null } }> } };
  const original = inst.contract.interviewTypes;
  // general_screening: no other spec reads this round, so this can run in parallel with them.
  const blocked = { ...original, general_screening: { ...original.general_screening, selfPractice: { window: "week", limit: 0 } } };
  expect((await api(sp, "put", `/admin/b2b/institutions/${INSTITUTE_A}/contract`, { interviewTypes: blocked })).status).toBe(200);
  try {
    await page.goto("/dashboard/interviews/new?category=general_screening");
    await settle(page);
    const p = (await api(page, "get", "/b2b/me/practice")).body.data as Practice;
    expect(p.types.find((t) => t.key === "general_screening")).toMatchObject({ allowed: false });
    // The institute's notice is shown, and never the personal paywall.
    await expect(page.getByText("Self-practice is switched off").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Unlock AI Interview Practice")).toHaveCount(0);
    // The server refuses too (no interview is created).
    const userId = await page.evaluate(() => (window as unknown as { Clerk: { user: { id: string } } }).Clerk.user.id);
    const res = await page.request.post(`${process.env.E2E_API_URL}/interviews?userId=${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${await page.evaluate(async () => (await (window as unknown as { Clerk: { session: { getToken: () => Promise<string> } } }).Clerk.session.getToken()))}`, "x-ix-context": "institute" },
      multipart: { resume: { name: "cv.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") }, interviewCategory: "general_screening", role: "Engineer", experience: "1", interviewDuration: "10" },
    });
    const body = await res.text();
    expect(res.status(), body).toBe(403);
    expect((JSON.parse(body) as { code: string }).code).toMatch(/SELF_PRACTICE_OFF|SELF_PRACTICE_LIMIT/);
  } finally {
    const restored = await api(sp, "put", `/admin/b2b/institutions/${INSTITUTE_A}/contract`, { interviewTypes: original });
    await sup.close();
    expect(restored.status, JSON.stringify(restored.body)).toBe(200);
  }
});

// Student menu: personal-account items are hidden unless InterviewTrix switches them on. These run
// in this serial file because the next test edits institute A's contract.
const idle = (page: Page) => page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
test("hidden by default: not in the menu, pages redirect, the server refuses", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/dashboard");
  await idle(page);
  await expect(page.getByRole("link", { name: "AI Interview Practice" }).first()).toBeVisible({ timeout: 30_000 });
  for (const name of ["Peer Interviews", "Affiliate", "Become a Recruiter", "Become an Interviewer"]) {
    await expect(menuNav(page).getByRole("link", { name, exact: true })).toHaveCount(0);
  }
  await page.goto("/dashboard/affiliate");
  await page.waitForURL((u) => u.pathname === "/dashboard", { timeout: 30_000 });

  const refused = await api(page, "post", "/affiliate/register", {});
  expect(refused.status).toBe(403);
  expect(refused.body.code).toBe("NOT_IN_INSTITUTE_PLAN");
});

// Lives in this serial file with the other test that edits institute A's contract, so the two
// contract edits never run at the same time.
const menuNav = (page: Page) => page.locator("aside, nav").first();
test("when InterviewTrix switches peer interviews on, students see it", async ({ page, browser }) => {
  const sup = await browser.newContext({ storageState: "e2e/.auth/b2b-super.json" });
  const sp = await sup.newPage();
  await sp.goto("/super-admin/institutions");
  const set = (on: boolean) => api(sp, "put", `/admin/b2b/institutions/${INSTITUTE_A}/contract`, { studentMenu: { peer_interviews: on } });
  expect((await set(true)).status).toBe(200);
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/dashboard");
    await settle(page);
    await expect(menuNav(page).getByRole("link", { name: "Peer Interviews", exact: true })).toBeVisible({ timeout: 30_000 });
    // The others stay hidden.
    await expect(menuNav(page).getByRole("link", { name: "Affiliate", exact: true })).toHaveCount(0);
  } finally {
    const restored = await set(false);
    await sup.close();
    expect(restored.status).toBe(200);
  }
});
