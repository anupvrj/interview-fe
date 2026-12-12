import { expect, test, type Page } from "@playwright/test";
import { dismissPopups, fictionalContent, resumes, session, type TestResume } from "../fixtures/api";

/**
 * Undo / redo after every action in the item menu (the ⋮⋮ handle beside an entry). Each one
 * must be a single undo step: Ctrl/⌘ Z puts the resume back exactly, Ctrl/⌘ Shift Z redoes it.
 * "Add item below" puts the caret in the new item, so its undo is pressed from inside a field.
 */
const FIRST = "Northwind Labs";
const SECOND = "Contoso Media";

function twoJobs() {
  const content = fictionalContent();
  content.experience.push({
    id: "exp-2",
    company: SECOND,
    position: "Marketing Executive",
    startDate: "Jun 2018",
    endDate: "Dec 2020",
    description: "<ul><li>Ran 40 email campaigns a year for B2B clients.</li></ul>",
  } as unknown as (typeof content.experience)[number]);
  return content;
}

/** Companies of the experience entries, top to bottom, as shown on the page. */
async function companies(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen = new Map<string, string>();
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('.resume-page [data-rx-path^="experience."][data-rx-path$=".company"]'))) {
      if (el.getClientRects().length === 0) continue;
      const path = el.dataset.rxPath!;
      if (!seen.has(path)) seen.set(path, (el.textContent ?? "").trim());
    }
    return [...seen.entries()].sort(([a], [b]) => Number(a.split(".")[1]) - Number(b.split(".")[1])).map(([, v]) => v);
  });
}

async function openItemMenu(page: Page, company: string) {
  await page.locator(".resume-page [data-rx-path$='.company']", { hasText: company }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Item options" }).filter({ visible: true }).first().click();
}

async function runMenu(page: Page, company: string, item: string) {
  await openItemMenu(page, company);
  await page.getByRole("menuitem", { name: new RegExp(`^${item}`) }).filter({ visible: true }).first().click();
}

const undo = (page: Page) => page.keyboard.press("ControlOrMeta+z");
const redo = (page: Page) => page.keyboard.press("ControlOrMeta+Shift+z");

test.describe("editor undo for item actions", () => {
  let created: TestResume | undefined;
  let api: ReturnType<typeof resumes>;

  test.beforeEach(async ({ page, request }) => {
    api = resumes(request, await session(page));
    created = await api.create(`E2E undo ${Date.now()}`, twoJobs());
    await page.goto(`/dashboard/resumes/${created.resumeId}/edit`);
    await expect(page.getByText("Riya Test").filter({ visible: true }).first()).toBeVisible({ timeout: 45_000 });
    await dismissPopups(page);
    // The first-visit tour opens a moment after load and takes focus (typing would be lost).
    const tour = page.getByRole("dialog", { name: "Editor tour" });
    if (await tour.waitFor({ timeout: 8_000 }).then(() => true, () => false)) {
      for (let i = 0; i < 3 && (await tour.count()); i++) await page.keyboard.press("Escape");
    }
    await expect.poll(() => companies(page)).toEqual([FIRST, SECOND]);
  });

  test.afterEach(async () => {
    if (created) await api.remove(created.resumeId);
  });

  test("Add item below: undo from inside the new item removes it, redo brings it back", async ({ page }) => {
    await runMenu(page, FIRST, "Add item below");
    await expect.poll(async () => (await companies(page)).length).toBe(3);
    // The caret is in the new item, as a user would have it.
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("data-rx-path") ?? "")).toMatch(/^experience\.1\./);

    await undo(page);
    await expect.poll(() => companies(page)).toEqual([FIRST, SECOND]);
    await redo(page);
    await expect.poll(async () => (await companies(page)).length).toBe(3);
  });

  test("typing then Add item below: undo removes only the new item, the typing stays", async ({ page }) => {
    const field = page.locator(".resume-page [data-rx-path='experience.0.company']").filter({ visible: true }).first();
    // Caret at the end of the company, then type, as a user would.
    await field.click();
    await expect(field).toBeFocused();
    await field.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
    });
    await page.keyboard.type(" Inc");
    await expect(field).toHaveText(`${FIRST} Inc`);
    await runMenu(page, `${FIRST} Inc`, "Add item below");
    await expect.poll(async () => (await companies(page)).length).toBe(3);

    await undo(page);
    await expect.poll(() => companies(page)).toEqual([`${FIRST} Inc`, SECOND]);
    await undo(page);
    await expect.poll(() => companies(page)).toEqual([FIRST, SECOND]);
  });

  test("Duplicate: undo removes the copy", async ({ page }) => {
    await runMenu(page, FIRST, "Duplicate");
    await expect.poll(() => companies(page)).toEqual([FIRST, FIRST, SECOND]);
    await page.mouse.click(5, 5); // caret out of the page
    await undo(page);
    await expect.poll(() => companies(page)).toEqual([FIRST, SECOND]);
  });

  test("Move down: undo puts the order back", async ({ page }) => {
    await runMenu(page, FIRST, "Move down");
    await expect.poll(() => companies(page)).toEqual([SECOND, FIRST]);
    await page.mouse.click(5, 5);
    await undo(page);
    await expect.poll(() => companies(page)).toEqual([FIRST, SECOND]);
  });

  test("Delete this item: undo restores it", async ({ page }) => {
    await runMenu(page, SECOND, "Delete this item");
    await expect.poll(() => companies(page)).toEqual([FIRST]);
    await page.mouse.click(5, 5);
    await undo(page);
    await expect.poll(() => companies(page)).toEqual([FIRST, SECOND]);
  });

  test("Hide section: undo shows it again", async ({ page }) => {
    await runMenu(page, FIRST, "Hide section");
    await expect.poll(async () => (await companies(page)).length).toBe(0);
    await page.mouse.click(5, 5);
    await undo(page);
    await expect.poll(() => companies(page)).toEqual([FIRST, SECOND]);
  });
});
