import { expect, test } from "@playwright/test";
import { INSTITUTE_A, INSTITUTE_B, api, closeTrialPopupWhenShown, settle, pickOption } from "./helpers";

/**
 * Everything that runs as institute B's admin against institute B, in one serial file: the
 * suspension journey pauses institute B, so it must never overlap the others (it runs last).
 */
test.describe.configure({ mode: "serial" });
test.beforeEach(({ page }) => closeTrialPopupWhenShown(page));

const T = Date.now().toString(36);

/** Journey 21 (first slice): Institute B's admin can't reach Institute A by changing the URL or API ids. */
test("institute B can't open or read institute A", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_B}`);
  await settle(page);
  expect((await api(page, "get", `/institute/${INSTITUTE_B}/policy`)).status).toBe(200);
  // API: another institute looks like it doesn't exist.
  for (const path of [`/institute/${INSTITUTE_A}/policy`, `/institute/${INSTITUTE_A}/audit`]) {
    expect((await api(page, "get", path)).status, path).toBe(404);
  }
  expect((await api(page, "put", `/institute/${INSTITUTE_A}/settings`, { selfPracticeEnabled: false })).status).toBe(404);
  // Page: sent back to its own dashboard.
  await page.goto(`/dashboard/institute/${INSTITUTE_A}/settings`);
  await page.waitForURL((u) => !u.pathname.includes(INSTITUTE_A), { timeout: 30_000 });
});

test("another institute's batches, students and exports are not reachable", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_B}`);
  for (const p of ["batches", "students", "academic-config", "exports/students.csv", "exports/batches.csv"]) {
    expect((await api(page, "get", `/institute/${INSTITUTE_A}/${p}`)).status, p).toBe(404);
  }
  expect((await api(page, "post", `/institute/${INSTITUTE_A}/batches`, { name: "E2E-T Hijack" })).status).toBe(404);
});

test("the plan's batch limit is enforced; archiving frees a slot", async ({ page }) => {
  await page.goto(`/dashboard/institute/${INSTITUTE_B}/batches`);
  await settle(page);
  const before = (await api(page, "get", `/institute/${INSTITUTE_B}/batches`)).body.data as { summary: { active: number; limit: number } };
  for (let i = before.summary.active; i < before.summary.limit; i++) {
    expect((await api(page, "post", `/institute/${INSTITUTE_B}/batches`, { name: `E2E-T Fill ${T} ${i}` })).status).toBe(201);
  }
  const over = await api(page, "post", `/institute/${INSTITUTE_B}/batches`, { name: `E2E-T Over ${T}` });
  expect(over.status).toBe(409);
  expect(over.body.code).toBe("BATCH_LIMIT");

  await page.reload();
  await expect(page.getByText(/You're using all \d+ active batches/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "New batch" }).first()).toBeDisabled();
  await page.getByRole("button", { name: new RegExp(`^Archive E2E-T Fill ${T}`) }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Archive batch" }).click();
  await expect(page.getByText(/archived$/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "New batch" }).first()).toBeEnabled();
  await pickOption(page, page.getByLabel("Status"), /archived/i);
  await expect(page.getByRole("link", { name: new RegExp(`E2E-T Fill ${T}`) }).filter({ visible: true }).first()).toBeVisible();
});

test("when InterviewTrix suspends the institute, its staff are blocked until it's restored", async ({ page, browser }) => {
  const sup = await browser.newContext({ storageState: "e2e/.auth/b2b-super.json" });
  const sp = await sup.newPage();
  await sp.goto("/super-admin/institutions");
  expect((await api(sp, "post", `/admin/b2b/institutions/${INSTITUTE_B}/lifecycle`, { action: "suspend", reason: "E2E pause" })).status).toBe(200);
  try {
    await page.goto(`/dashboard/institute/${INSTITUTE_B}`);
    await expect(page.getByText(/access is paused/).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Reason: E2E pause")).toBeVisible();
    const blocked = await api(page, "get", `/institute/${INSTITUTE_B}/policy`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe("INSTITUTE_SUSPENDED");
    expect((await api(page, "get", `/admin/institutions/${INSTITUTE_B}/dashboard`)).status).toBe(403);
  } finally {
    await api(sp, "post", `/admin/b2b/institutions/${INSTITUTE_B}/lifecycle`, { action: "reactivate" });
    await sup.close();
  }
  await page.reload();
  expect((await api(page, "get", `/institute/${INSTITUTE_B}/policy`)).status).toBe(200);
});
