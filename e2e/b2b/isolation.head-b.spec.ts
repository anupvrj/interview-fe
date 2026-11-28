import { expect, test } from "@playwright/test";
import { INSTITUTE_A, INSTITUTE_B, api, settle } from "./helpers";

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
