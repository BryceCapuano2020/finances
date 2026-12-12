import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";

const dollars = (text: string): number => Number(text.replace(/[^0-9.-]/g, "") || 0);

test.beforeEach(async ({ page }) => openDemo(page, "/plan"));

test("versus usual is honest mid-month and silent for future months", async ({ page }) => {
  const internet = page.locator("tbody tr").filter({ hasText: "Internet" }).first();
  await expect(internet).not.toContainText("100% below");
  await expect(page.locator("tbody").first()).not.toContainText("100% below usual");
  await page.getByRole("button", { name: "Next period" }).click();
  await expect(page.getByRole("heading", { name: "Budget Jan 2031" })).toBeVisible();
  await expect(page.locator("td.drift").filter({ hasText: /usual/ })).toHaveCount(0);
});

test("left reconciles with planned, rollover and spent in every row", async ({ page }) => {
  await page.getByRole("button", { name: "Next period" }).click();
  await expect(page.getByRole("heading", { name: "Budget Jan 2031" })).toBeVisible();
  await page.getByRole("button", { name: "Copy last month" }).click();
  const rows = page.locator(
    'section[aria-label="Fixed"] tbody tr, section[aria-label="Flex"] tbody tr, section[aria-label="Non-monthly"] tbody tr',
  );
  const n = await rows.count();
  expect(n).toBeGreaterThan(5);
  for (let i = 0; i < n; i++) {
    const row = rows.nth(i);
    const planned = dollars(await row.locator(".cell-input").inputValue());
    const rollover = dollars(await row.locator("td.rollover").innerText());
    const spent = dollars(await row.locator("td.spent").innerText());
    const left = dollars(await row.locator("td.left").innerText());
    expect(left).toBe(planned + rollover - spent);
  }
});

test("the three tables share one column grid", async ({ page }) => {
  const xs = async (name: string) =>
    page
      .locator(`section[aria-label="${name}"] thead th`)
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  const fixed = await xs("Fixed");
  expect(fixed.length).toBeGreaterThanOrEqual(7);
  expect(await xs("Flex")).toEqual(fixed);
  expect(await xs("Non-monthly")).toEqual(fixed);
});

test("sinking funds have no caption, show the date once and focus the new target", async ({
  page,
}) => {
  const funds = page.locator('section[aria-label="Sinking funds"]');
  await expect(funds).not.toContainText("Set aside a little");
  await expect(funds).not.toContainText(/\w{3}, \w{3} \d{1,2}, \d{4}/);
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

test("the savings headline is label-over-number tiles with no sentence", async ({ page }) => {
  const savings = page.locator('section[aria-label="Savings"]');
  for (const label of ["Saved", "Target", "Savings rate"]) {
    await expect(
      savings.locator(".tile .label").filter({ hasText: new RegExp(`^${label}$`, "i") }),
    ).toHaveCount(1);
  }
  await expect(savings).not.toContainText("of a");
  const target = savings.getByLabel("Budget for savings target");
  await target.click();
  await page.keyboard.type("2,500");
  await page.keyboard.press("Enter");
  await expect(target).toHaveValue("$2,500");
});

test("investment tiles drop the in and out sub-line", async ({ page }: { page: Page }) => {
  await page.goto("/?demo#/wealth");
  const s = page.locator('section[aria-label="Investment performance"]');
  await expect(s).toContainText("Net contributions", { ignoreCase: true });
  await expect(s).not.toContainText(/in, \$/);
});

test("on a phone budget rows are stacked cards with every figure visible", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openDemo(page, "/plan");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  const row = page.locator('section[aria-label="Flex"] tbody tr').first();
  for (const sel of ["th", "td.planned .cell-input", "td.spent", "td.left", ".cap-btn"]) {
    const box = (await row.locator(sel).first().boundingBox()) ?? { x: -1, width: 9999 };
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
  }
  const tops = await row
    .locator("th, td.spent, td.planned")
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(14);
  await expect(page.locator('section[aria-label="Flex"] thead')).toBeHidden();
});

test("the sinking fund due date is not clipped", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const date = page.getByLabel("Due date for Insurance");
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
    await expect(page.getByRole("heading", { name: "Budget Jan 2031" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Suggest a budget" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy last month" })).toBeVisible();
    const rows = page.locator('section[aria-label="Fixed"] tbody tr');
    expect(await rows.count()).toBeGreaterThan(1);
    await expect(rows.first().locator(".cell-input")).toHaveValue("");
  });
}
