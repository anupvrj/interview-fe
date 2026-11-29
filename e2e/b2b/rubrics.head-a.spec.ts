import { expect, test, type Page } from "@playwright/test";
import { INSTITUTE_A, api, closeTrialPopupWhenShown, expectNoHorizontalScroll, settle } from "./helpers";
import { seedPhase8Result } from "./reset";
import { API_URL, session } from "../fixtures/api";

/**
 * Phase 8 journeys: a rubric with versions, an interview scheduled with it, admin-only results and
 * coverage (per assignment and per student), exports, and students never receiving the assessment.
 * The finished interview is seeded (a browser test can't hold a voice interview).
 */
test.describe.configure({ mode: "serial" });
test.beforeEach(({ page }) => closeTrialPopupWhenShown(page));

const T = Date.now().toString(36);
const base = `/dashboard/institute/${INSTITUTE_A}`;
const RUBRIC = `E2E-T Rubric ${T}`;
let familyId = "";
let assignmentId = "";
let interviewId = "";

const A1 = process.env.B2B_STUDENT_A1_EMAIL as string;

test("a rubric is created, and editing it saves a new version", async ({ page }) => {
  await page.goto(`${base}/schedules/rubrics/new`);
  await settle(page);
  await page.getByLabel(/^Name/).fill(RUBRIC);
  await page.getByRole("button", { name: "Start from a sample" }).click();
  await page.getByRole("button", { name: "Create rubric" }).click();
  // Back on the list; open the new rubric.
  await page.waitForURL((u) => u.pathname.endsWith("/schedules/rubrics"), { timeout: 30_000 });
  await page.getByRole("link", { name: RUBRIC }).filter({ visible: true }).first().click();
  await page.waitForURL((u) => /\/schedules\/rubrics\/(?!new)[^/]+$/.test(u.pathname), { timeout: 30_000 });
  familyId = new URL(page.url()).pathname.split("/").pop()!;
  await expect(page.getByText("Rubric · version 1")).toBeVisible();

  await page.getByLabel("Criterion 1 name").fill("Clear communication");
  await page.getByRole("button", { name: "Save as version 2" }).click();
  await expect(page.getByText("Rubric · version 2")).toBeVisible({ timeout: 30_000 });
  const detail = (await api(page, "get", `/institute/${INSTITUTE_A}/rubrics/${familyId}`)).body.data as { version: number; versions: unknown[]; criteria: { label: string }[] };
  expect(detail.version).toBe(2);
  expect(detail.versions).toHaveLength(2);
  expect(detail.criteria[0].label).toBe("Clear communication");

  // Listed under Schedules › Rubrics.
  await page.goto(`${base}/schedules/rubrics`);
  await expect(page.getByText(RUBRIC).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
});

test("an interview scheduled with the rubric freezes its version", async ({ page }) => {
  await page.goto(`${base}/schedules`);
  const students = (await api(page, "get", `/institute/${INSTITUTE_A}/students?q=b2b-student-a1`)).body.data as { items: { clerkId: string }[] };
  const now = Date.now();
  const created = await api(page, "post", `/institute/${INSTITUTE_A}/assignments`, {
    title: `E2E-T Rubric round ${T}`,
    interviewType: "technical_screening",
    durationMinutes: 10,
    role: "Backend Engineer",
    topics: [{ name: "SQL indexes", weight: 3, depth: "intermediate" }, { name: "Caching", weight: 2, depth: "basic" }],
    questions: [{ text: "Tell me about a project you are proud of.", required: true }, { text: "How do you test your code?", required: true }],
    passingScore: 60,
    rubricFamilyId: familyId,
    audience: { clerkIds: [students.items[0].clerkId] },
    opensAt: new Date(now - 60_000).toISOString(),
    closesAt: new Date(now + 2 * 86_400_000).toISOString(),
    publish: true,
  });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const a = created.body.data as { id: string; status: string; rubric: { version: number | null; name: string } };
  assignmentId = a.id;
  expect(a.status).toBe("published");
  expect(a.rubric).toMatchObject({ name: RUBRIC, version: 2 });

  // Editing the rubric afterwards doesn't change the published interview.
  const r = (await api(page, "get", `/institute/${INSTITUTE_A}/rubrics/${familyId}`)).body.data as { name: string; description: string; interviewTypes: string[]; criteria: unknown[] };
  expect((await api(page, "put", `/institute/${INSTITUTE_A}/rubrics/${familyId}`, { ...r, description: "Changed later", expectedVersion: 2 })).status).toBe(200);
  const again = (await api(page, "get", `/institute/${INSTITUTE_A}/assignments/${assignmentId}`)).body.data as { rubric: { version: number } };
  expect(again.rubric.version).toBe(2);
});

test("staff see results and what was missed; the student page shows evidence", async ({ page }) => {
  seedPhase8Result(assignmentId);
  await page.goto(`${base}/schedules/${assignmentId}`);
  await settle(page);
  await expect(page.getByRole("heading", { name: "Results" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("What was missed most").first()).toBeVisible();
  await expect(page.getByText("How do you test your code?").first()).toBeVisible();

  const results = (await api(page, "get", `/institute/${INSTITUTE_A}/assignments/${assignmentId}/results`)).body.data as {
    summary: { completed: number; assessed: number; averageOverall: number | null };
    rows: { clerkId: string; interviewId: string | null; assessmentStatus: string; missedCount: number }[];
  };
  expect(results.summary).toMatchObject({ completed: 1, assessed: 1 });
  expect(results.summary.averageOverall).not.toBeNull();
  const row = results.rows[0];
  expect(row).toMatchObject({ assessmentStatus: "complete", missedCount: 1 });
  interviewId = row.interviewId!;

  await page.goto(`${base}/schedules/${assignmentId}/students/${row.clerkId}`);
  await settle(page);
  await expect(page.getByText("cut page load time in half").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Covered", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Not asked by interviewer", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Partly covered", { exact: true }).first()).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("results and coverage export as CSV", async ({ page }) => {
  await page.goto(`${base}/schedules/${assignmentId}`);
  const read = async (path: string) => {
    const { token } = await session(page);
    const res = await page.request.get(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    expect(res.status()).toBe(200);
    return (await res.text()).replace(/^﻿/, "");
  };
  const results = await read(`/institute/${INSTITUTE_A}/exports/assignments/${assignmentId}/results.csv`);
  expect(results.split("\r\n")[0]).toContain("Clear communication (weight");
  expect(results).toContain(A1);
  const coverage = await read(`/institute/${INSTITUTE_A}/exports/assignments/${assignmentId}/coverage.csv`);
  expect(coverage).toContain("Not asked by interviewer");
  expect(coverage).toContain("SQL indexes");
});

test("the student never receives the assessment or the institute's plan", async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: "e2e/.auth/b2b-student-a1.json" });
  const sp = await ctx.newPage();
  try {
    await sp.goto("/dashboard");
    const report = await api(sp, "get", `/interviews/${interviewId}/report`);
    expect(report.status).toBe(200);
    expect(JSON.stringify(report.body)).not.toContain("institutionAssessment");
    expect(JSON.stringify(report.body)).not.toContain("cut page load time in half");
    const interview = await api(sp, "get", `/interviews/${interviewId}`);
    expect(interview.status).toBe(200);
    expect(JSON.stringify(interview.body)).not.toMatch(/institutionGuidance|institutionRubric/);
    // The admin results API is closed to students.
    expect((await api(sp, "get", `/institute/${INSTITUTE_A}/assignments/${assignmentId}/results`)).status).toBe(404);
  } finally {
    await ctx.close();
  }
});

test("faculty can read results but can't export, regenerate or edit rubrics", async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: "e2e/.auth/b2b-faculty-a.json" });
  const fp: Page = await ctx.newPage();
  try {
    await fp.goto(`${base}/schedules/${assignmentId}`);
    await settle(fp);
    await expect(fp.getByRole("heading", { name: "Results" })).toBeVisible({ timeout: 30_000 });
    await expect(fp.getByRole("button", { name: /results.*csv|export results/i })).toHaveCount(0);
    expect((await api(fp, "post", `/institute/${INSTITUTE_A}/assignments/${assignmentId}/students/x/assessment/regenerate`)).status).toBe(403);
    // Refused (the rubric routes answer "not found" for a missing permission, like Phase 7's).
    expect([403, 404]).toContain((await api(fp, "post", `/institute/${INSTITUTE_A}/rubrics`, { name: "E2E-T Nope", criteria: [{ label: "A", description: "B", weight: 3 }] })).status);
  } finally {
    await ctx.close();
  }
});

test("results fit a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${base}/schedules/${assignmentId}`);
  await settle(page);
  await expect(page.getByRole("heading", { name: "Results" })).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
});

test("the student's profile shows their institute activity and exports it", async ({ page }) => {
  await page.goto(`${base}/candidates`);
  const students = (await api(page, "get", `/institute/${INSTITUTE_A}/students?q=b2b-student-a1`)).body.data as { items: { clerkId: string }[] };
  const clerkId = students.items[0].clerkId;
  await page.goto(`${base}/candidates/${clerkId}`);
  await settle(page);
  await expect(page.getByText(A1).first()).toBeVisible({ timeout: 30_000 });
  const profile = (await api(page, "get", `/institute/${INSTITUTE_A}/students/${clerkId}/profile`)).body.data as {
    interviews: { title: string; status: string; kind: string }[];
    summary: { scheduledCompleted: number };
  };
  expect(profile.interviews.find((i) => i.title === `E2E-T Rubric round ${T}`)).toMatchObject({ kind: "scheduled", status: "completed" });
  expect(profile.summary.scheduledCompleted).toBeGreaterThanOrEqual(1);
  await page.getByRole("tab", { name: /Interviews/ }).click();
  await expect(page.getByText(`E2E-T Rubric round ${T}`).filter({ visible: true }).first()).toBeVisible();
  await expectNoHorizontalScroll(page);

  const { token } = await session(page);
  const csv = await page.request.get(`${API_URL}/institute/${INSTITUTE_A}/exports/students/${clerkId}/activity.csv`, { headers: { Authorization: `Bearer ${token}` } });
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain(`E2E-T Rubric round ${T}`);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(page.getByText(A1).first()).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalScroll(page);
});
