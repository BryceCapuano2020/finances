import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";

test.beforeEach(async ({ page }) => openDemo(page, "/budget"));

const plan = (page: Page) => page.getByRole("button", { name: "Against plan", exact: true });

test("the groups share one column grid", async ({ page }) => {
  const xs = async (name: string) =>
    page
      .locator(`section[aria-label="${name}"] thead th`)
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  const flexible = await xs("Flexible");
  expect(flexible.length).toBeGreaterThanOrEqual(5);
  expect(await xs("Bills")).toEqual(flexible);
  expect(await xs("Non-monthly")).toEqual(flexible);
});

test("sinking funds have no caption, show the date once and focus the new target", async ({
  page,
}) => {
  const funds = page.locator('section[aria-label="Sinking funds"]');
  await expect(funds).not.toContainText("Set aside a little");
  await expect(funds).not.toContainText(/\w{3}, \w{3} \d{1,2}, \d{4}/);
  await funds.getByRole("button", { name: "Remove fund Travel" }).click();
  await pick(funds, "Add a fund", "Travel");
  await funds.getByRole("button", { name: "Add fund" }).click();
  const target = funds.getByLabel("Budget for Travel target");
  await expect(target).toBeFocused();
  await expect(target).toHaveValue("0");
  await page.keyboard.type("1200");
  await page.keyboard.press("Escape");
  await expect(target).toHaveValue("$0");
  await target.click();
  await page.keyboard.type("1200");
  await page.keyboard.press("Enter");
  await expect(target).toHaveValue("$1,200");
});

test("investment tiles drop the in and out sub-line", async ({ page }: { page: Page }) => {
  await page.goto("/?demo#/wealth");
  const s = page.locator('section[aria-label="Investment performance"]');
  await expect(s).toContainText("Net contributions", { ignoreCase: true });
  await expect(s).not.toContainText(/in, \$/);
});

test("on a phone every plan figure is visible and nothing overflows", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openDemo(page, "/budget");
  await plan(page).click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Choose categories", exact: true }).click();
  const row = page.locator('section[aria-label="Flexible"] tbody tr').first();
  for (const sel of ["th", "td:nth-child(3)", "td:nth-child(4)", "td:nth-child(5)", ".switch"]) {
    const box = (await row.locator(sel).first().boundingBox()) ?? { x: -1, width: 9999 };
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
  }
  await expect(page.locator('section[aria-label="Flexible"] thead')).toBeHidden();
});

test("the sinking fund due date is not clipped", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const date = page.getByLabel("Due date for Travel");
  const box = (await date.boundingBox()) ?? { width: 0 };
  expect(box.width).toBeGreaterThanOrEqual(100);
  expect(
    await date.evaluate((el) => (el as HTMLInputElement).scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
});

for (const size of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test(`an empty month lists spending with no plan at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.getByRole("button", { name: "Next period" }).click();
    await expect(page.getByRole("heading", { name: "January 2031" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Suggest a budget" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy last month" })).toBeVisible();
    await plan(page).click();
    const rows = page.locator('section[aria-label="Unplanned"] tbody tr');
    expect(await rows.count()).toBeGreaterThan(1);
    await expect(rows.first().getByRole("button", { name: /^Set plan for/ })).toBeVisible();
  });
}

test("the plan tiles leave no empty gap on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openDemo(page, "/budget");
  const box = await page.locator('section[aria-label="Budget pace"]').boundingBox();
  expect(box?.height ?? 0).toBeLessThan(260);
});

test("Tab commits a plan cell and opens the next one with its text selected", async ({ page }) => {
  await page.getByRole("button", { name: "Edit plan for Rent" }).click();
  const rent = page.getByLabel("Plan for Rent");
  await rent.fill("123");
  await page.keyboard.press("Tab");
  const next = page.locator("input.plan-input");
  await expect(next).toHaveCount(1);
  await expect(next).toBeFocused();
  const selection = await next.evaluate((el: HTMLInputElement) => [
    el.selectionStart,
    el.selectionEnd,
    el.value.length,
  ]);
  expect(selection[0]).toBe(0);
  expect(selection[1]).toBe(selection[2]);
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByLabel("Plan for Rent")).toBeFocused();
  // Rent is paid, so its cell shows the charge. The reopened input holds the saved plan.
  await expect(page.getByLabel("Plan for Rent")).toHaveValue("123");
});

test("Tab with an invalid plan value keeps the input open", async ({ page }) => {
  await page.getByRole("button", { name: "Edit plan for Rent" }).click();
  await page.getByLabel("Plan for Rent").fill("abc");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Plan for Rent")).toBeFocused();
  await expect(page.getByRole("alert")).toBeVisible();
});

test("an invalid value keeps focus on Tab in the last cell and Shift+Tab in the first", async ({
  page,
}) => {
  const cells = page.locator(
    'button[aria-label^="Edit plan for "], button[aria-label^="Set plan for "]',
  );
  await cells.last().click();
  await page.locator("input.plan-input").fill("xx");
  await page.keyboard.press("Tab");
  await expect(page.locator("input.plan-input")).toBeFocused();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.keyboard.press("Escape");
  await cells.first().click();
  await page.locator("input.plan-input").fill("xx");
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator("input.plan-input")).toBeFocused();
  await expect(page.getByRole("alert")).toBeVisible();
});
