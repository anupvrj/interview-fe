import { expect, test } from "@playwright/test";
import { INSTITUTE_A, api, closeTrialPopupWhenShown, expectNoHorizontalScroll, settle } from "./helpers";
import { seedPhase10Data } from "./reset";
import { API_URL, session } from "../fixtures/api";

/**
 * Phase 10 journeys: the institute dashboard, drill-down that reconciles with the number shown,
 * toppers, the batch dashboard and CSV exports. Seeds two finished practice interviews for A1 today.
 */
test.describe.configure({ mode: "serial" });
test.beforeAll(() => seedPhase10Data());
test.beforeEach(({ page }) => closeTrialPopupWhenShown(page));

const base = `/dashboard/institute/${INSTITUTE_A}`;
const A1 = process.env.B2B_STUDENT_A1_EMAIL as string;

type Overview = { interviews: { completed: { value: number | null; drill?: { metric: string } }; averageScore: number | null }; timezone: string };

test("the dashboard shows institute activity, and each number reconciles with its records", async ({ page }) => {
  await page.goto(`${base}/analytics`);
  await settle(page);
  await expect(page.getByText("Key numbers")).toBeVisible({ timeout: 30_000 });
  const o = (await api(page, "get", `/institute/${INSTITUTE_A}/analytics/overview`)).body.data as Overview;
  expect(o.interviews.completed.value).toBeGreaterThanOrEqual(2);
  expect(o.interviews.averageScore).not.toBeNull();

  // Every drillable number equals the row count of its records list (same filters).
  const metrics = ["completed", "started", "participating_students", "active_students", "scheduled", "missed", "self_practice", "resumes_created", "activated_students"];
  const full = (await api(page, "get", `/institute/${INSTITUTE_A}/analytics/overview`)).body.data as Record<string, Record<string, { value: number | null; drill?: { metric: string } }>>;
  const numbers = [...Object.values(full.interviews ?? {}), ...Object.values(full.adoption ?? {}), ...Object.values(full.resumes ?? {})].filter(
    (n): n is { value: number; drill: { metric: string } } => !!n && typeof n === "object" && "drill" in n && !!n.drill && typeof n.value === "number",
  );
  expect(numbers.length).toBeGreaterThanOrEqual(5);
  for (const n of numbers) {
    expect(metrics).toContain(n.drill.metric);
    const r = (await api(page, "get", `/institute/${INSTITUTE_A}/analytics/records?metric=${n.drill.metric}&pageSize=1`)).body.data as { total: number };
    expect(r.total, n.drill.metric).toBe(n.value);
  }

  // Clicking "Completed" opens the records behind it.
  await page.getByRole("link", { name: /Completed/ }).first().click();
  await page.waitForURL(/analytics\/records\?.*metric=completed/, { timeout: 30_000 });
  await expect(page.getByText(A1).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
});

test("this week's toppers rank a student with two scored interviews", async ({ page }) => {
  await page.goto(`${base}/analytics`);
  const t = (await api(page, "get", `/institute/${INSTITUTE_A}/analytics/toppers?period=week`)).body.data as {
    ranked: { email: string; completed: number; average: number; rank: number }[];
    notEnough: { email: string }[];
  };
  const a1 = t.ranked.find((r) => r.email === A1);
  expect(a1, "A1 is ranked").toBeTruthy();
  expect(a1!.completed).toBeGreaterThanOrEqual(2);
  expect(t.notEnough.find((r) => r.email === A1)).toBeUndefined();
  await settle(page);
  await expect(page.getByRole("button", { name: "Week", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
});

test("the batch dashboard and exports work", async ({ page }) => {
  await page.goto(`${base}/batches`);
  const batches = (await api(page, "get", `/institute/${INSTITUTE_A}/batches`)).body.data as { items: { id: string }[] };
  await page.goto(`${base}/batches/${batches.items[0].id}/report`);
  await settle(page);
  await expect(page.getByText("Key numbers")).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);

  const { token } = await session(page);
  for (const dataset of ["summary", "batches", "toppers"]) {
    const res = await page.request.get(`${API_URL}/institute/${INSTITUTE_A}/exports/analytics/${dataset}.csv?period=week`, { headers: { Authorization: `Bearer ${token}` } });
    expect(res.status(), dataset).toBe(200);
    expect((await res.text()).length, dataset).toBeGreaterThan(20);
  }
});

test("analytics fit a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${base}/analytics`);
  await settle(page);
  await expect(page.getByText("Key numbers")).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
  await page.goto(base);
  await settle(page);
  await expectNoHorizontalScroll(page);
});

test("custom dates from the calendar, compare with the previous period, and the phone sheet", async ({ page }) => {
  await page.goto(`${base}/analytics`);
  await settle(page);
  const dates = page.locator('button[aria-haspopup="dialog"]').first();
  await expect(dates).toBeVisible({ timeout: 30_000 });
  await dates.click();
  const dialog = page.getByRole("dialog", { name: "Choose dates" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Custom", exact: true }).click();
  // First and last enabled day of the visible (current) month: a real range up to today.
  const days = dialog.locator('[role="grid"]').last().locator("button:not([disabled])");
  await days.first().click();
  await days.last().click();
  if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: `${process.env.E2E_SHOT_DIR}/b2b-analytics-dates.png` });
  await dialog.getByRole("button", { name: /^Apply/ }).click();
  await page.waitForURL(/range=custom&from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/, { timeout: 15_000 });
  await expect(page.getByText("Key numbers")).toBeVisible({ timeout: 30_000 });

  await page.getByRole("switch", { name: "Compare with previous period" }).click();
  await page.waitForURL(/compare=1/, { timeout: 15_000 });
  await expect(page.getByText(/[▲▼] |no change/).first()).toBeVisible({ timeout: 30_000 });
  if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: `${process.env.E2E_SHOT_DIR}/b2b-analytics-compare.png`, fullPage: true });

  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator('button[aria-haspopup="dialog"]').first().click();
  await expect(page.getByRole("dialog", { name: "Choose dates" })).toBeVisible();
  await expectNoHorizontalScroll(page);
  if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: `${process.env.E2E_SHOT_DIR}/b2b-analytics-dates-phone.png` });
});
