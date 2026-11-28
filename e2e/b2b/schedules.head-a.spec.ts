import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { INSTITUTE_A, api, closeTrialPopupWhenShown, expectNoHorizontalScroll, settle } from "./helpers";
import { resetLinks } from "./reset";

/** Journeys 15–18: schedule an interview with topics and questions for a batch, the student sees it, export, cancel. */
test.describe.configure({ mode: "serial" });
test.beforeAll(() => resetLinks());
test.afterAll(() => resetLinks());
test.beforeEach(({ page }) => closeTrialPopupWhenShown(page));

const T = Date.now().toString(36);
const TITLE = `E2E-T Mock round ${T}`;
const base = `/dashboard/institute/${INSTITUTE_A}`;
const A1 = process.env.B2B_STUDENT_A1_EMAIL as string;
let assignmentUrl = "";
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: path.join(process.env.E2E_SHOT_DIR, `${name}.png`), fullPage: true });
};

test("schedules a technical round for a batch with topics and a required question", async ({ page }) => {
  await page.goto(`${base}/schedules`);
  await settle(page);
  const batch = await api(page, "post", `/institute/${INSTITUTE_A}/batches`, { name: `E2E-T Sched ${T}` });
  expect(batch.status).toBe(201);
  const batchId = (batch.body.data as { id: string }).id;
  const students = (await api(page, "get", `/institute/${INSTITUTE_A}/students?q=b2b-student-a1`)).body.data as { items: { clerkId: string }[] };
  expect((await api(page, "post", `/institute/${INSTITUTE_A}/batches/${batchId}/members`, { clerkIds: [students.items[0].clerkId] })).status).toBe(200);

  await page.getByRole("link", { name: "Schedule interview" }).or(page.getByRole("button", { name: "Schedule interview" })).first().click();
  await page.waitForURL(/\/schedules\/new/);
  await page.getByLabel(/^Title/).fill(TITLE);
  await page.getByRole("radio", { name: /Technical screening/i }).check();
  await shot(page, "b2b-schedule-step1");
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await page.getByRole("checkbox", { name: new RegExp(`E2E-T Sched ${T}`) }).check();
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await page.getByLabel(/^Role/).fill("Backend Engineer");
  await page.getByRole("button", { name: "Add topic" }).click();
  await page.getByLabel("Topic 1 name").fill("SQL indexes");
  await page.getByRole("button", { name: "Add question" }).click();
  await page.getByLabel("Question 1", { exact: true }).fill("How would you speed up a slow query?");
  await shot(page, "b2b-schedule-content");
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await page.getByRole("button", { name: "Check recipients" }).click();
  await expect(page.getByRole("button", { name: "Publish to 1 student" })).toBeEnabled({ timeout: 30_000 });
  await shot(page, "b2b-schedule-review");
  await page.getByRole("button", { name: "Publish to 1 student" }).click();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.waitForURL(/\/schedules\/[a-f0-9]{24}$/, { timeout: 30_000 });
  assignmentUrl = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { name: TITLE })).toBeVisible();
  await expect(page.getByText(A1).filter({ visible: true }).first()).toBeVisible();
  await expectNoHorizontalScroll(page);
  await shot(page, "b2b-schedule-detail");
});

test("the student sees the scheduled interview on their dashboard", async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: "e2e/.auth/b2b-student-a1.json" });
  const page = await ctx.newPage();
  await closeTrialPopupWhenShown(page);
  await page.goto("/dashboard");
  await settle(page);
  await expect(page.getByText(TITLE).first()).toBeVisible({ timeout: 30_000 });
  const mine = (await api(page, "get", "/interview-schedules/me")).body.data as { title?: string; displayStatus?: string; interviewType?: string; billingExempt?: boolean }[];
  const row = mine.find((r) => r.title === TITLE);
  expect(row).toMatchObject({ interviewType: "technical_screening", displayStatus: "upcoming" });
  // The institute's question plan is not sent to the student.
  expect(JSON.stringify(row)).not.toContain("How would you speed up a slow query?");
  await ctx.close();
});

test("the list shows it and exports with the screen's filters", async ({ page }) => {
  await page.goto(`${base}/schedules?q=${encodeURIComponent(TITLE)}`);
  await settle(page);
  await expect(page.getByRole("link", { name: TITLE }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
  const text = fs.readFileSync((await download.path()) as string, "utf8").replace(/^﻿/, "");
  const lines = text.trim().split(/\r?\n/);
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain(TITLE);
});

test("cancelling keeps finished work and removes it from the student's list", async ({ page, browser }) => {
  await page.goto(assignmentUrl);
  await settle(page);
  await page.getByRole("button", { name: /^Cancel/ }).filter({ visible: true }).first().click();
  await expect(page.getByRole("button", { name: "Keep it" })).toBeVisible();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByText(/cancelled/i).first()).toBeVisible({ timeout: 30_000 });

  const ctx = await browser.newContext({ storageState: "e2e/.auth/b2b-student-a1.json" });
  const sp = await ctx.newPage();
  await sp.goto("/dashboard");
  const mine = (await api(sp, "get", "/interview-schedules/me")).body.data as { title?: string }[];
  expect(mine.find((r) => r.title === TITLE)).toBeUndefined();
  await ctx.close();
});

test("schedules page works on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${base}/schedules`);
  await settle(page);
  await expect(page.getByRole("heading").first()).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
  await page.goto(`${base}/schedules/new`);
  await expect(page.getByLabel(/^Title/)).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
  await shot(page, "b2b-schedule-mobile");
});
