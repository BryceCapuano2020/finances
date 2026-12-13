import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";

const dollars = (text: string): number => Number(text.replace(/[^0-9.-]/g, "") || 0);

test.beforeEach(async ({ page }) => openDemo(page, "/plan"));

const plan = (page: Page) => page.getByRole("button", { name: "Against plan", exact: true });

test("left is never below planned minus spent in any row", async ({ page }) => {
  await page.getByRole("button", { name: "Next period" }).click();
  await expect(page.getByRole("heading", { name: "Budget Jan 2031" })).toBeVisible();
  await page.getByRole("button", { name: "Copy last month" }).click();
  await plan(page).click();
  const rows = page.locator(
    'section[aria-label="Flexible"] tbody tr, section[aria-label="Non-monthly"] tbody tr',
  );
  const n = await rows.count();
  expect(n).toBeGreaterThan(3);
  for (let i = 0; i < n; i++) {
    const cells = rows.nth(i).locator("td");
    const planned = dollars((await cells.nth(2).innerText()).replace("Set", ""));
    const spent = dollars(await cells.nth(1).innerText());
    const leftText = await cells.nth(3).innerText();
    if (planned === 0) continue;
    const left = (leftText.includes("over") ? -1 : 1) * dollars(leftText);
    expect(left).toBeGreaterThanOrEqual(planned - spent);
  }
});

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
  await openDemo(page, "/plan");
  await plan(page).click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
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
    await plan(page).click();
    const rows = page.locator('section[aria-label="Flexible"] tbody tr');
    expect(await rows.count()).toBeGreaterThan(1);
    await expect(rows.first().getByRole("button", { name: /^Set plan for/ })).toBeVisible();
  });
}
